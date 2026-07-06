//! Audio recording — mic → WAV file.
//!
//! Architecture:
//!   cpal callback  ──(Vec<i16> channel)──▶  writer thread  ──▶  WAV file
//!
//! No Arc<Mutex<WavWriter>> needed. The channel close IS the finalization signal.
//! cpal::Stream is !Send so it stays entirely inside a dedicated OS thread.

use std::{path::PathBuf, sync::Mutex};
use cpal::{
    traits::{DeviceTrait, HostTrait, StreamTrait},
    SampleFormat, StreamConfig,
};
use hound::{SampleFormat as HoundFmt, WavSpec, WavWriter};
use tauri::State;

use crate::{AppState, commands::session::fs_timestamp};

// ── Managed state (Send + Sync) ───────────────────────────────────────────────

pub struct AudioAppState {
    pub stop_sender: Mutex<Option<std::sync::mpsc::SyncSender<()>>>,
    pub saved_path:  Mutex<Option<PathBuf>>,
}

// ── Helper ────────────────────────────────────────────────────────────────────

fn session_path(state: &AppState) -> Result<PathBuf, String> {
    state.session.current_path.lock().unwrap()
        .clone()
        .ok_or_else(|| "no active session".into())
}

// Error handler as a plain fn so it's Copy — one definition used across all arms.
fn stream_err(e: cpal::StreamError) { eprintln!("[audio] stream error: {e}"); }

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn start_audio(state: State<'_, AppState>) -> Result<String, String> {
    if state.audio.stop_sender.lock().unwrap().is_some() {
        return Err("already recording".into());
    }

    let folder   = session_path(&state)?;
    let filename = format!("audio_{}.wav", fs_timestamp());
    let path     = folder.join(&filename);
    let path_str = path.to_string_lossy().to_string();

    // Resolve device + config on the calling thread so errors surface early.
    let host      = cpal::default_host();
    let device    = host.default_input_device()
        .ok_or("no input device available")?;
    let supported = device.default_input_config()
        .map_err(|e| format!("config error: {e}"))?;

    let channels    = supported.channels();
    let sample_rate = supported.sample_rate().0;
    let fmt         = supported.sample_format();
    let stream_cfg: StreamConfig = supported.into(); // consume once here

    // Channel: cpal callback → writer thread (Vec<i16> batches)
    let (sample_tx, sample_rx) = std::sync::mpsc::channel::<Vec<i16>>();

    // Stop signal channel: main → audio OS thread
    let (stop_tx, stop_rx) = std::sync::mpsc::sync_channel::<()>(1);

    let path_for_writer = path.clone();
    let path_for_state  = path.clone();

    std::thread::spawn(move || {
        // ── Writer thread ────────────────────────────────────────────────────
        // Runs independently; exits when sample_rx channel closes.
        let spec = WavSpec {
            channels,
            sample_rate,
            bits_per_sample: 16,
            sample_format:   HoundFmt::Int,
        };
        let writer_path = path_for_writer.clone();
        let write_thread = std::thread::spawn(move || {
            let mut w = match WavWriter::create(&writer_path, spec) {
                Ok(w)  => w,
                Err(e) => { eprintln!("[audio] WavWriter::create: {e}"); return; }
            };
            // Drain the channel until it's closed
            while let Ok(batch) = sample_rx.recv() {
                for s in batch {
                    let _ = w.write_sample(s);
                }
            }
            // Channel closed → write RIFF header with correct size
            if let Err(e) = w.finalize() {
                eprintln!("[audio] finalize: {e}");
            }
        });

        // ── cpal stream ──────────────────────────────────────────────────────
        // Each arm gets its own clone of sample_tx so the stream closure owns it.
        let stream = match fmt {
            SampleFormat::F32 => {
                let tx = sample_tx.clone();
                device.build_input_stream(
                    &stream_cfg,
                    move |data: &[f32], _| {
                        let batch: Vec<i16> = data.iter()
                            .map(|&s| (s.clamp(-1.0, 1.0) * i16::MAX as f32) as i16)
                            .collect();
                        let _ = tx.send(batch);
                    },
                    stream_err, None,
                )
            }
            SampleFormat::I16 => {
                let tx = sample_tx.clone();
                device.build_input_stream(
                    &stream_cfg,
                    move |data: &[i16], _| {
                        let _ = tx.send(data.to_vec());
                    },
                    stream_err, None,
                )
            }
            _ => {
                let tx = sample_tx.clone();
                device.build_input_stream(
                    &stream_cfg,
                    move |data: &[u16], _| {
                        let batch: Vec<i16> = data.iter()
                            .map(|&s| s as i16)
                            .collect();
                        let _ = tx.send(batch);
                    },
                    stream_err, None,
                )
            }
        };

        // Drop the original sender — closures above hold clones.
        // When the stream is dropped, those clones drop too, closing the channel.
        drop(sample_tx);

        let stream = match stream {
            Ok(s)  => s,
            Err(e) => { eprintln!("[audio] build_input_stream: {e}"); return; }
        };
        if let Err(e) = stream.play() {
            eprintln!("[audio] stream.play: {e}");
            return;
        }

        // Block until stop signal
        let _ = stop_rx.recv();

        // Drop stream → cpal callback stops → tx clones inside closures drop
        // → sample channel closes → writer thread exits → WAV finalized
        drop(stream);
        write_thread.join().ok();
    });

    *state.audio.stop_sender.lock().unwrap() = Some(stop_tx);
    *state.audio.saved_path.lock().unwrap()  = Some(path_for_state);
    Ok(path_str)
}

#[tauri::command]
pub fn stop_audio(state: State<'_, AppState>) -> Result<String, String> {
    let sender = state.audio.stop_sender.lock().unwrap().take()
        .ok_or("not recording")?;

    // Signal the audio OS thread to stop. It will finalize the WAV before exiting.
    let _ = sender.send(());

    let path = state.audio.saved_path.lock().unwrap().take()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    Ok(path)
}