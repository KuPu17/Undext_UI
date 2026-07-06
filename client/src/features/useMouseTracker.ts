import { useEffect, useRef } from 'react';
import { useAppStore } from '../store/appStore';

const FLUSH_EVERY = 200; // flush to Rust every N events to avoid huge memory build-up

/**
 * When mode === 'mouse-track', attaches a window-level pointermove listener
 * and batches events into the store. Auto-flushes to disk every FLUSH_EVERY
 * events and on mode exit.
 */
export function useMouseTracker() {
  const mode         = useAppStore((s) => s.mode);
  const pushEvent    = useAppStore((s) => s.pushMouseEvent);
  const flushEvents  = useAppStore((s) => s.flushMouseEvents);
  const bufLen       = useRef(0);

  useEffect(() => {
    if (mode !== 'mouse-track') return;

    const handler = (e: PointerEvent) => {
      pushEvent({ t: new Date().toISOString(), x: e.screenX, y: e.screenY });
      bufLen.current += 1;
      if (bufLen.current >= FLUSH_EVERY) {
        bufLen.current = 0;
        flushEvents().catch(console.error);
      }
    };

    window.addEventListener('pointermove', handler, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handler);
      // Final flush when mode exits — store.setMode already calls this, but
      // belt-and-suspenders in case this hook unmounts first.
      flushEvents().catch(console.error);
      bufLen.current = 0;
    };
  }, [mode]);
}