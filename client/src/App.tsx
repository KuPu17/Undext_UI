import React, { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { useAppStore }         from './store/appStore';
import { useGlobalHotkeys }    from './hooks/useGlobalHotkeys';
import { useMouseTracker }     from './features/useMouseTracker';
import { useSettings }         from './hooks/useSettings';
import { CURSOR_BY_MODE }      from './types';

import { Hud }                 from './voice/Hud/Hud';
import { DrawingSlate }        from './features/DrawingSlate/DrawingSlate';
import { SelectionOverlay }    from './features/SelectionOverlay/SelectionOverlay';
import { ScreenShareOverlay }  from './features/ScreenShareOverlay/ScreenShareOverlay';

export default function App() {
  const mode = useAppStore((s) => s.mode);

  // ── Global hotkey listener (drives mode state machine) ───────────────────
  useGlobalHotkeys();

  // ── Persistent settings (capture interval etc.)
  useSettings();

  // ── Mouse-track event collector ──────────────────────────────────────────
  useMouseTracker();

  // ── Update document cursor based on active mode ──────────────────────────
  useEffect(() => {
    document.body.style.cursor = CURSOR_BY_MODE[mode] ?? 'default';
  }, [mode]);

  // ── Show/hide the Tauri window based on session state ────────────────────
  // openSession/abandonSession/completeSession control visibility from the
  // hotkey hook; here we sync it in case React re-mounts.
  useEffect(() => {
    const win = getCurrentWindow();
    if (mode === 'idle') {
      win.hide().catch(console.error);
    }
  }, [mode]);

  if (mode === 'idle') return null;

  return (
    <div
      style={{
        // Root fills the entire screen transparently.
        // Individual overlay components use position:fixed.
        position:   'fixed',
        inset:       0,
        background: 'transparent',
        overflow:   'hidden',
      }}
    >
      {/* Always-visible mode indicator */}
      <Hud />

      {/* Drawing slate — fullscreen translucent canvas */}
      <DrawingSlate />

      {/* Region selection overlay */}
      <SelectionOverlay />

      {/* Screen share indicator + ephemeral draw layer */}
      <ScreenShareOverlay />
    </div>
  );
}