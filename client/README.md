# UNDEXT Desktop Client

Tauri v2 + React overlay for voice capture, live suggestions, and context modes (selection, drawing, screen share).

## Quick start

```bash
npm install
npm run tauri dev
```

## Hotkeys

| Key | Action |
|-----|--------|
| `Alt+U` | Open / close overlay (start / abandon session) |
| `Enter` | Complete session → final prompt to clipboard |
| `Esc` | Exit current mode or abandon |
| `C` hold | Selection mode (phase 2) |
| `Alt+D` | Drawing slate (phase 2) |
| `S` hold / `Alt+S` | Screen share (phase 2) |

## Orchestrator

Requires the local orchestrator running on port 8000:

```
VITE_ORCHESTRATOR_URL=ws://127.0.0.1:8000/ws/session
```

## Session data

```
{AppData}/UNDEXT/sessions/
  2026-07-06T11-00-00/
    meta.json
    audio_*.wav
    selection_*.png
    ...
```

## macOS permissions

- **Accessibility** — global hotkeys (`rdev`)
- **Screen Recording** — screen capture (`xcap`)
