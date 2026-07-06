use std::{fs, path::PathBuf, sync::Mutex};
use chrono::Local;
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};   // <-- Manager brings .path() into scope

use crate::AppState;

// ── State ─────────────────────────────────────────────────────────────────────

pub struct SessionAppState {
    pub current_path: Mutex<Option<PathBuf>>,
}

// ── Types ─────────────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct SessionMeta {
    pub session_id: String,
    pub started_at: String,
    pub ended_at:   Option<String>,
    pub outcome:    Option<String>,
    pub mode_log:   Vec<ModeLogEntry>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ModeLogEntry {
    pub t:    String,
    pub mode: String,
}

// ── Helpers ───────────────────────────────────────────────────────────────────

fn sessions_base(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // Manager::path() is now in scope via the use statement above
    let base = app.path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {e}"))?
        .join("sessions");
    fs::create_dir_all(&base)
        .map_err(|e| format!("cannot create sessions dir: {e}"))?;
    Ok(base)
}

pub fn fs_timestamp() -> String {
    Local::now().format("%Y-%m-%dT%H-%M-%S-%3f").to_string()
}

pub fn iso_now() -> String {
    Local::now().to_rfc3339()
}

// ── Commands ──────────────────────────────────────────────────────────────────

#[tauri::command]
pub fn create_session(
    app:   tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let base   = sessions_base(&app)?;
    let ts     = Local::now().format("%Y-%m-%dT%H-%M-%S").to_string();
    let folder = base.join(&ts);
    fs::create_dir_all(&folder)
        .map_err(|e| format!("cannot create session folder: {e}"))?;

    let meta = SessionMeta {
        session_id: ts.clone(),
        started_at: iso_now(),
        ended_at:   None,
        outcome:    None,
        mode_log:   vec![],
    };
    fs::write(
        folder.join("meta.json"),
        serde_json::to_string_pretty(&meta).unwrap(),
    ).map_err(|e| format!("cannot write meta.json: {e}"))?;

    let path_str = folder.to_string_lossy().to_string();
    *state.session.current_path.lock().unwrap() = Some(folder);
    Ok(path_str)
}

#[tauri::command]
pub fn close_session(
    state:   State<'_, AppState>,
    outcome: String,
) -> Result<(), String> {
    let guard     = state.session.current_path.lock().unwrap();
    let folder    = guard.as_ref().ok_or("no active session")?;
    let meta_path = folder.join("meta.json");

    let raw      = fs::read_to_string(&meta_path).map_err(|e| e.to_string())?;
    let mut meta: SessionMeta = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    meta.ended_at = Some(iso_now());
    meta.outcome  = Some(outcome);

    fs::write(&meta_path, serde_json::to_string_pretty(&meta).unwrap())
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn write_meta(
    state: State<'_, AppState>,
    mode:  String,
) -> Result<(), String> {
    let guard     = state.session.current_path.lock().unwrap();
    let folder    = guard.as_ref().ok_or("no active session")?;
    let meta_path = folder.join("meta.json");

    let raw      = fs::read_to_string(&meta_path).map_err(|e| e.to_string())?;
    let mut meta: SessionMeta = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    meta.mode_log.push(ModeLogEntry { t: iso_now(), mode });

    fs::write(&meta_path, serde_json::to_string_pretty(&meta).unwrap())
        .map_err(|e| e.to_string())?;
    Ok(())
}