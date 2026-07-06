use std::{fs, path::PathBuf, sync::Mutex};
use serde::{Deserialize, Serialize};
use tauri::State;
use xcap::Monitor;

use crate::{AppState, commands::session::fs_timestamp};

// ── State ─────────────────────────────────────────────────────────────────────

pub struct CaptureAppState {
    pub interval_cancel: Mutex<Option<tokio::sync::oneshot::Sender<()>>>,
}

// ── Types ─────────────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MouseEvent {
    pub t: String,
    pub x: f64,
    pub y: f64,
}

// ── Helpers ───────────────────────────────────────────────────────────────────

fn session_path(state: &AppState) -> Result<PathBuf, String> {
    state.session.current_path.lock().unwrap()
        .clone()
        .ok_or_else(|| "no active session".into())
}

fn primary_monitor() -> Result<Monitor, String> {
    Monitor::all()
        .map_err(|e| format!("cannot enumerate monitors: {e}"))?
        .into_iter()
        .find(|m| m.is_primary())
        .ok_or_else(|| "no primary monitor found".into())
}

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn capture_screen(state: State<'_, AppState>) -> Result<String, String> {
    let folder  = session_path(&state)?;
    let monitor = primary_monitor()?;
    let image   = monitor.capture_image()
        .map_err(|e| format!("capture failed: {e}"))?;

    let path = folder.join(format!("screen_{}.png", fs_timestamp()));
    image.save(&path).map_err(|e| format!("save failed: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Start periodic screen capture. Uses tokio::spawn so must remain async.
#[tauri::command]
pub async fn start_interval_capture(
    app:         tauri::AppHandle,
    state:       State<'_, AppState>,
    interval_ms: u64,
) -> Result<(), String> {
    let folder = session_path(&state)?;
    let (tx, mut rx) = tokio::sync::oneshot::channel::<()>();
    *state.capture.interval_cancel.lock().unwrap() = Some(tx);

    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(
            tokio::time::Duration::from_millis(interval_ms)
        );
        loop {
            tokio::select! {
                _ = ticker.tick() => {
                    if let Ok(m) = primary_monitor() {
                        if let Ok(img) = m.capture_image() {
                            let p = folder.join(format!("screen_{}.png", fs_timestamp()));
                            let _ = img.save(&p);
                            let _ = tauri::Emitter::emit(&app, "screen-captured",
                                p.to_string_lossy().to_string());
                        }
                    }
                }
                _ = &mut rx => {
                    // Final frame on exit
                    if let Ok(m) = primary_monitor() {
                        if let Ok(img) = m.capture_image() {
                            let p = folder.join(
                                format!("screen_{}_final.png", fs_timestamp())
                            );
                            let _ = img.save(&p);
                            let _ = tauri::Emitter::emit(&app, "screen-captured",
                                p.to_string_lossy().to_string());
                        }
                    }
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub fn stop_interval_capture(state: State<'_, AppState>) -> Result<(), String> {
    drop(state.capture.interval_cancel.lock().unwrap().take());
    Ok(())
}

#[tauri::command]
pub fn save_drawing(
    state:       State<'_, AppState>,
    svg_content: String,
) -> Result<String, String> {
    let folder = session_path(&state)?;
    let path   = folder.join(format!("drawing_{}.svg", fs_timestamp()));
    fs::write(&path, &svg_content).map_err(|e| format!("write failed: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn save_mouse_events(
    state:  State<'_, AppState>,
    events: Vec<MouseEvent>,
) -> Result<String, String> {
    let folder = session_path(&state)?;
    let path   = folder.join(format!("mouse_{}.jsonl", fs_timestamp()));

    let content = events
        .iter()
        .filter_map(|e| serde_json::to_string(e).ok())
        .collect::<Vec<_>>()
        .join("\n");

    fs::write(&path, content).map_err(|e| format!("write failed: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn save_selection(
    state:        State<'_, AppState>,
    x: u32, y: u32, w: u32, h: u32,
    window_title: Option<String>,
    source_url:   Option<String>,
) -> Result<String, String> {
    let folder  = session_path(&state)?;
    let monitor = primary_monitor()?;
    let full    = monitor.capture_image()
        .map_err(|e| format!("capture failed: {e}"))?;

    use image::GenericImageView;
    let cropped = full.view(x, y, w, h).to_image();

    let ts           = fs_timestamp();
    let img_filename = format!("selection_{}.png",  ts);
    let meta_filename= format!("selection_{}.json", ts);

    cropped.save(folder.join(&img_filename))
        .map_err(|e| format!("save failed: {e}"))?;

    #[derive(Serialize)]
    struct SelectionMeta {
        t:            String,
        region:       [u32; 4],
        window_title: Option<String>,
        source_url:   Option<String>,
        image_file:   String,
    }
    let meta = SelectionMeta {
        t:            crate::commands::session::iso_now(),
        region:       [x, y, w, h],
        window_title,
        source_url,
        image_file:   img_filename.clone(),
    };
    fs::write(
        folder.join(&meta_filename),
        serde_json::to_string_pretty(&meta).unwrap(),
    ).map_err(|e| format!("write meta failed: {e}"))?;

    Ok(folder.join(img_filename).to_string_lossy().to_string())
}