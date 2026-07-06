use tauri::{CursorIcon, Manager, WebviewWindow};

#[tauri::command]
pub fn set_passthrough(app: tauri::AppHandle, passthrough: bool) -> Result<(), String> {
    let win: WebviewWindow = app
        .get_webview_window("main")
        .ok_or("main window not found")?;
    win.set_ignore_cursor_events(passthrough)
        .map_err(|e| format!("set_ignore_cursor_events: {e}"))
}

/// Set the OS-level cursor icon on the overlay window.
/// Valid Tauri v2 CursorIcon variants (from tauri_runtime / winit):
///   Default, Crosshair, Hand, Arrow, Move, Text, Wait, Help, Progress,
///   NotAllowed, ContextMenu, Cell, VerticalText, Alias, Copy, NoDrop,
///   Grab, Grabbing, AllScroll, ZoomIn, ZoomOut,
///   EResize, NResize, NeResize, NwResize, SResize, SeResize, SwResize, WResize,
///   EwResize, NsResize, NeswResize, NwseResize, ColResize, RowResize
#[tauri::command]
pub fn set_cursor(app: tauri::AppHandle, cursor: String) -> Result<(), String> {
    let win: WebviewWindow = app
        .get_webview_window("main")
        .ok_or("main window not found")?;

    let icon = match cursor.as_str() {
        "crosshair"   => CursorIcon::Crosshair,
        "hand"        => CursorIcon::Hand,
        "text"        => CursorIcon::Text,
        "move"        => CursorIcon::Move,
        "grab"        => CursorIcon::Grab,
        "grabbing"    => CursorIcon::Grabbing,
        "not-allowed" => CursorIcon::NotAllowed,
        "zoom-in"     => CursorIcon::ZoomIn,
        "zoom-out"    => CursorIcon::ZoomOut,
        _             => CursorIcon::Default,
    };

    win.set_cursor_icon(icon)
        .map_err(|e| format!("set_cursor_icon: {e}"))
}

#[tauri::command]
pub fn fit_to_primary_monitor(app: tauri::AppHandle) -> Result<(), String> {
    let win: WebviewWindow = app
        .get_webview_window("main")
        .ok_or("main window not found")?;

    let monitor = win
        .primary_monitor()
        .map_err(|e| format!("monitor error: {e}"))?
        .ok_or("no primary monitor")?;

    let size = monitor.size();
    let pos  = monitor.position();

    win.set_size(tauri::PhysicalSize::new(size.width, size.height))
        .map_err(|e| format!("set_size: {e}"))?;
    win.set_position(tauri::PhysicalPosition::new(pos.x, pos.y))
        .map_err(|e| format!("set_position: {e}"))?;

    Ok(())
}