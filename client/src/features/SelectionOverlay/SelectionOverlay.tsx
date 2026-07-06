import React, { useCallback, useRef, useState } from 'react';
import { useAppStore } from '../../store/appStore';

interface DragState {
  startX: number;
  startY: number;
}

// ── Source detection ──────────────────────────────────────────────────────────
//
// When the user releases the selection, we read the clipboard for a SourceURL
// header that Chrome/Edge/Firefox include in clipboard HTML (set by the OS when
// the user last copied text from a web page).
//
// Format: "SourceURL: https://example.com/page\n..."

async function extractSourceUrl(): Promise<string | undefined> {
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('text/html')) {
        const blob = await item.getType('text/html');
        const html = await blob.text();
        const match = html.match(/SourceURL:\s*(\S+)/);
        if (match) return match[1];
      }
    }
  } catch {
    // Clipboard permission denied or nothing useful — that's fine
  }
  return undefined;
}

async function getWindowTitle(): Promise<string | undefined> {
  // Tauri provides the focused window's title via the OS; best we can do
  // from the webview side is document.title of OUR window.
  // The actual target window title is captured on the Rust side where xcap
  // gives us the active window — for now we pass undefined and let the
  // backend fill it in from the active window at capture time.
  return undefined;
}

// ── Component ─────────────────────────────────────────────────────────────────

export const SelectionOverlay: React.FC = () => {
  const mode           = useAppStore((s) => s.mode);
  const setRect        = useAppStore((s) => s.setSelectionRect);
  const confirmSel     = useAppStore((s) => s.confirmSelection);
  const selRect        = useAppStore((s) => s.selectionRect);

  const drag = useRef<DragState | null>(null);
  const [live, setLive] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const visible = mode === 'selection';

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!visible) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY };
    setLive({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
  }, [visible]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const { startX, startY } = drag.current;
    const x = Math.min(e.clientX, startX);
    const y = Math.min(e.clientY, startY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    setLive({ x, y, w, h });
  }, []);

  const onPointerUp = useCallback(async (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !live) return;
    drag.current = null;

    if (live.w < 4 || live.h < 4) {
      setLive(null);
      setRect(null);
      return;
    }

    setRect(live);

    const sourceUrl   = await extractSourceUrl();
    const windowTitle = await getWindowTitle();

    await confirmSel(windowTitle, sourceUrl);
    setLive(null);
  }, [live, setRect, confirmSel]);

  if (!visible) return null;

  return (
    <div
      style={{
        position:    'fixed',
        inset:        0,
        zIndex:       200,
        cursor:      'crosshair',
        touchAction: 'none',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {/* Dim the rest of the screen */}
      {live && (
        <>
          {/* Top stripe */}
          <div style={{ position:'absolute', left:0, top:0, right:0, height:live.y, background:'rgba(0,0,0,0.35)' }} />
          {/* Bottom stripe */}
          <div style={{ position:'absolute', left:0, top:live.y+live.h, right:0, bottom:0, background:'rgba(0,0,0,0.35)' }} />
          {/* Left stripe */}
          <div style={{ position:'absolute', left:0, top:live.y, width:live.x, height:live.h, background:'rgba(0,0,0,0.35)' }} />
          {/* Right stripe */}
          <div style={{ position:'absolute', left:live.x+live.w, top:live.y, right:0, height:live.h, background:'rgba(0,0,0,0.35)' }} />

          {/* Selection box */}
          <div
            style={{
              position:    'absolute',
              left:         live.x,
              top:          live.y,
              width:        live.w,
              height:       live.h,
              border:      '1.5px solid rgba(255,255,255,0.85)',
              boxShadow:   '0 0 0 1px rgba(0,0,0,0.5)',
              boxSizing:   'border-box',
            }}
          />

          {/* Size readout */}
          <div
            style={{
              position:     'absolute',
              left:          live.x + live.w + 6,
              top:           live.y + live.h + 4,
              fontSize:      11,
              color:         'rgba(255,255,255,0.7)',
              background:    'rgba(0,0,0,0.55)',
              padding:       '2px 6px',
              borderRadius:  4,
              pointerEvents: 'none',
              whiteSpace:    'nowrap',
            }}
          >
            {Math.round(live.w)} × {Math.round(live.h)}
          </div>
        </>
      )}
    </div>
  );
};