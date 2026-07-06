import { useEffect } from 'react';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useAppStore } from '../store/appStore';
import { KeyName, KeyCombo } from '../types';

// ── Helpers ───────────────────────────────────────────────────────────────────

// Always read live Zustand state — avoids stale closure bugs in async callbacks
const s = () => useAppStore.getState();

// ── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Wires two key sources:
 *  1. Tauri events from the rdev OS-level listener (lib.rs) — always active,
 *     regardless of window focus. Handles Alt+combos and hold keys.
 *  2. DOM keydown/keyup — active when the webview has focus (drawing slate,
 *     selection). Provides a reliable fallback for the same keys.
 *
 * Both sources call the same handlers so there's no double-firing risk —
 * setMode() is idempotent (no-op if mode is unchanged).
 */
export function useGlobalHotkeys() {
  useEffect(() => {
    const win = getCurrentWindow();
    const unsubs: UnlistenFn[] = [];

    // Track held keys to prevent repeat-fires from key-repeat events
    const held = new Set<string>();

    // ── Shared handlers ───────────────────────────────────────────────────

    function handleCombo(combo: KeyCombo) {
      const store = s();
      console.log('[hotkey] combo:', combo, '| mode:', store.mode);

      switch (combo) {
        case 'alt+u':
          if (store.mode === 'idle') {
            win.show()
              .then(() => s().openSession())
              .catch(console.error);
          } else {
            s().abandonSession()
              .then(() => win.hide())
              .catch(console.error);
          }
          break;

        case 'alt+d':
          if (store.mode === 'idle') break;
          if (store.mode === 'drawing-slate') {
            s().setMode('listening');
          } else {
            // Enter drawing slate from any non-idle mode except selection
            if (store.mode !== 'selection') {
              s().setMode('drawing-slate');
            }
          }
          break;

        case 'alt+s':
          if (store.mode === 'idle') break;
          if (store.mode === 'screen-share') {
            s().setMode('listening');
          } else if (store.mode !== 'selection' && store.mode !== 'drawing-slate') {
            s().setMode('screen-share');
          }
          break;
      }
    }

    function handleKeyDown(key: KeyName) {
      if (held.has(key)) return; // suppress key-repeat
      held.add(key);

      const store = s();
      console.log('[hotkey] key-down:', key, '| mode:', store.mode);

      if (store.mode === 'idle') return;

      switch (key) {
        case 'm':
          if (store.mode !== 'drawing-slate' && store.mode !== 'selection') {
            s().setMode('mouse-track');
          }
          break;
        case 'c':
          if (store.mode !== 'drawing-slate') {
            s().setMode('selection');
          }
          break;
        case 's':
          if (store.mode !== 'drawing-slate' && store.mode !== 'selection') {
            s().setMode('screen-share');
          }
          break;
        case 'd':
          if (store.mode === 'screen-share') {
            s().setMode('screen-draw');
          }
          break;
        case 'enter':
          s().completeSession()
            .then(() => win.hide())
            .catch(console.error);
          break;
        case 'escape':
          if (store.mode === 'listening') {
            s().abandonSession()
              .then(() => win.hide())
              .catch(console.error);
          } else {
            s().setMode('listening');
          }
          break;
      }
    }

    function handleKeyUp(key: KeyName) {
      held.delete(key);
      const store = s();

      const holdMap: Partial<Record<KeyName, string>> = {
        m: 'mouse-track',
        c: 'selection',
        s: 'screen-share',
        d: 'screen-draw',
      };
      const holdMode = holdMap[key];
      if (holdMode && store.mode === holdMode) {
        const prev = store.prevMode;
        s().setMode(prev === 'idle' ? 'listening' : prev as any);
      }
    }

    // ── Source 1: rdev → Tauri events ─────────────────────────────────────

    listen<KeyCombo>('key-combo', ({ payload }) => {
      handleCombo(payload);
    }).then(u => unsubs.push(u));

    listen<KeyName>('key-down', ({ payload }) => {
      handleKeyDown(payload);
    }).then(u => unsubs.push(u));

    listen<KeyName>('key-up', ({ payload }) => {
      handleKeyUp(payload);
    }).then(u => unsubs.push(u));

    // ── Source 2: DOM keyboard events (works when webview has focus) ───────

    const domDown = (e: KeyboardEvent) => {
      // Don't double-fire if target is an input/textarea
      if (e.target instanceof HTMLInputElement) return;

      if (e.altKey) {
        const comboMap: Record<string, KeyCombo> = {
          u: 'alt+u', d: 'alt+d', s: 'alt+s',
        };
        const combo = comboMap[e.key.toLowerCase()];
        if (combo) {
          e.preventDefault();
          handleCombo(combo);
        }
        return;
      }

      const keyMap: Record<string, KeyName> = {
        m: 'm', c: 'c', s: 's', d: 'd',
        Enter: 'enter', Escape: 'escape',
      };
      const key = keyMap[e.key];
      if (key) handleKeyDown(key);
    };

    const domUp = (e: KeyboardEvent) => {
      const keyMap: Record<string, KeyName> = {
        m: 'm', c: 'c', s: 's', d: 'd',
      };
      const key = keyMap[e.key];
      if (key) handleKeyUp(key);
    };

    window.addEventListener('keydown', domDown);
    window.addEventListener('keyup',   domUp);

    return () => {
      unsubs.forEach(u => u());
      window.removeEventListener('keydown', domDown);
      window.removeEventListener('keyup',   domUp);
    };
  }, []); // intentionally empty — always uses live state via s()
}