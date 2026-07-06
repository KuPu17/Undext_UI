use std::sync::Mutex;
use tauri::{Emitter, Manager, WebviewWindow};   // <-- Emitter must be in scope for .emit()

pub mod commands;
use commands::{audio::AudioAppState, capture::CaptureAppState, session::SessionAppState};

// ── Shared app state ─────────────────────────────────────────────────────────
// Every field must be Send + Sync for Tauri managed state.
// cpal::Stream is !Send, so audio.rs keeps it on a dedicated thread instead.

pub struct AppState {
    pub session: SessionAppState,
    pub audio:   AudioAppState,
    pub capture: CaptureAppState,
}

// ── rdev keyboard listener ────────────────────────────────────────────────────
// Passive global listener — does NOT consume events.
// macOS: grant Accessibility in System Settings → Privacy & Security.

fn start_key_listener(app_handle: tauri::AppHandle) {
    let alt_pressed = std::sync::Arc::new(
        std::sync::atomic::AtomicBool::new(false)
    );

    std::thread::spawn(move || {
        let alt = alt_pressed.clone();

        if let Err(e) = rdev::listen(move |event| {
            use rdev::{EventType, Key};
            use std::sync::atomic::Ordering;

            match event.event_type {
                EventType::KeyPress(Key::Alt) | EventType::KeyPress(Key::AltGr) => {
                    alt.store(true, Ordering::Relaxed);
                }
                EventType::KeyRelease(Key::Alt) | EventType::KeyRelease(Key::AltGr) => {
                    alt.store(false, Ordering::Relaxed);
                }
                EventType::KeyPress(ref key) if alt.load(Ordering::Relaxed) => {
                    let name = match key {
                        Key::KeyU => Some("alt+u"),
                        Key::KeyD => Some("alt+d"),
                        Key::KeyS => Some("alt+s"),
                        _ => None,
                    };
                    if let Some(name) = name {
                        let _ = app_handle.emit("key-combo", name);
                    }
                }
                EventType::KeyPress(ref key) => {
                    if let Some(name) = key_name(key) {
                        let _ = app_handle.emit("key-down", name);
                    }
                }
                EventType::KeyRelease(ref key) => {
                    if let Some(name) = key_name(key) {
                        let _ = app_handle.emit("key-up", name);
                    }
                }
                _ => {}
            }
        }) {
            eprintln!("[rdev] listener error: {:?}", e);
            eprintln!("macOS: grant Accessibility in System Settings → Privacy & Security");
        }
    });
}

fn key_name(key: &rdev::Key) -> Option<&'static str> {
    use rdev::Key;
    match key {
        Key::KeyM   => Some("m"),
        Key::KeyC   => Some("c"),
        Key::KeyS   => Some("s"),
        Key::KeyD   => Some("d"),
        Key::Return => Some("enter"),
        Key::Escape => Some("escape"),
        _ => None,
    }
}

// ── Entry point ───────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())

        .manage(AppState {
            session: SessionAppState {
                current_path: Mutex::new(None),
            },
            audio: AudioAppState {
                // stop_sender: sending () into this channel stops the audio thread
                stop_sender: Mutex::new(None),
                saved_path:  Mutex::new(None),
            },
            capture: CaptureAppState {
                interval_cancel: Mutex::new(None),
            },
        })

        .invoke_handler(tauri::generate_handler![
            commands::session::create_session,
            commands::session::close_session,
            commands::session::write_meta,
            commands::capture::capture_screen,
            commands::capture::start_interval_capture,
            commands::capture::stop_interval_capture,
            commands::capture::save_drawing,
            commands::capture::save_mouse_events,
            commands::capture::save_selection,
            commands::audio::start_audio,
            commands::audio::stop_audio,
            commands::window::set_passthrough,
            commands::window::set_cursor,
            commands::window::fit_to_primary_monitor,
        ])

        .setup(|app| {
            let win: WebviewWindow = app.get_webview_window("main").unwrap();

            if let Ok(Some(monitor)) = win.primary_monitor() {
                let size = monitor.size();
                let pos  = monitor.position();
                let _ = win.set_size(tauri::PhysicalSize::new(size.width, size.height));
                let _ = win.set_position(tauri::PhysicalPosition::new(pos.x, pos.y));
            }

            let _ = win.set_ignore_cursor_events(true);
            start_key_listener(app.handle().clone());
            Ok(())
        })

        .run(tauri::generate_context!())
        .expect("error while running context-layer");
}