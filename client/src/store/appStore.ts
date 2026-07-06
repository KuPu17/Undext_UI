import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import {
  AppMode,
  DrawingPath,
  MousePoint,
  OrchestratorState,
  SessionState,
  SelectionRect,
  SuggestionItem,
  DEFAULT_CAPTURE_INTERVAL_MS,
} from '../types';
import {
  getOrchestratorClient,
  OrchestratorEvent,
  resetOrchestratorClient,
} from '../voice/orchestratorClient';

const ORCHESTRATOR_URL = import.meta.env.VITE_ORCHESTRATOR_URL ?? 'ws://127.0.0.1:8000/ws/session';

let endSessionResolver: ((text: string) => void) | null = null;
let endSessionRejecter: ((err: Error) => void) | null = null;

// ── Store shape ───────────────────────────────────────────────────────────────

interface AppStore {
  mode:     AppMode;
  prevMode: AppMode;

  session:           SessionState;
  captureIntervalMs: number;
  mouseEvents:       MousePoint[];
  drawingPaths:      DrawingPath[];
  activeDrawColor:   string;
  activeDrawWidth:   number;
  selectionRect:     SelectionRect | null;
  orchestrator:      OrchestratorState;

  openSession:       () => Promise<void>;
  completeSession:   () => Promise<void>;
  abandonSession:    () => Promise<void>;

  setMode:           (mode: AppMode) => void;
  pushMouseEvent:    (pt: MousePoint) => void;
  flushMouseEvents:  () => Promise<void>;
  addDrawingPath:    (path: DrawingPath) => void;
  flushDrawingPaths: () => Promise<void>;
  setDrawColor:      (color: string) => void;
  setSelectionRect:  (rect: SelectionRect | null) => void;
  confirmSelection:  (windowTitle?: string, sourceUrl?: string) => Promise<void>;
  setCaptureInterval:(ms: number) => void;
  dismissSuggestions: () => void;
}

function handleOrchestratorEvent(ev: OrchestratorEvent) {
  const store = useAppStore.getState();

  switch (ev.type) {
    case 'transcript.partial':
    case 'transcript.commit':
      useAppStore.setState({
        orchestrator: {
          ...store.orchestrator,
          transcript: ev.text,
        },
      });
      break;
    case 'suggestion.show':
      useAppStore.setState({
        orchestrator: {
          ...store.orchestrator,
          suggestions: ev.items,
        },
      });
      break;
    case 'session.final_prompt':
      useAppStore.setState({
        orchestrator: {
          ...store.orchestrator,
          finalPrompt: ev.text,
        },
      });
      endSessionResolver?.(ev.text);
      endSessionResolver = null;
      endSessionRejecter = null;
      break;
    case 'error':
      useAppStore.setState({
        orchestrator: {
          ...store.orchestrator,
          error: ev.message,
        },
      });
      endSessionRejecter?.(new Error(ev.message));
      endSessionResolver = null;
      endSessionRejecter = null;
      break;
    case 'session.closed':
      useAppStore.setState({
        orchestrator: { ...store.orchestrator, connected: false },
      });
      break;
  }
}

async function pasteToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    console.log('[paste] copied to clipboard — Ctrl+V in target app');
  } catch (err) {
    console.error('[paste] clipboard failed:', err);
  }
}

// ── Cursor helper (OS-level via Tauri) ───────────────────────────────────────

const CURSOR_BY_MODE: Record<AppMode, string> = {
  'idle':           'default',
  'listening':      'default',
  'mouse-track':    'crosshair',
  'drawing-slate':  'crosshair',
  'selection':      'crosshair',
  'screen-share':   'default',
  'screen-draw':    'crosshair',
};

function applyCursor(mode: AppMode) {
  // 1. CSS cursor — works when passthrough=false (drawing/selection)
  document.body.style.cursor = CURSOR_BY_MODE[mode];
  // 2. OS-level cursor via Tauri — works in all modes
  invoke('set_cursor', { cursor: CURSOR_BY_MODE[mode] }).catch(() => {});
}

// ── Passthrough helper ────────────────────────────────────────────────────────

function applyPassthrough(mode: AppMode) {
  const needsPointer =
    mode === 'drawing-slate' ||
    mode === 'selection'     ||
    mode === 'screen-draw';
  invoke('set_passthrough', { passthrough: !needsPointer }).catch(console.error);
}

// ── Store ─────────────────────────────────────────────────────────────────────

export const useAppStore = create<AppStore>((set, get) => ({
  mode:     'idle',
  prevMode: 'idle',
  session: { id: null, path: null, startedAt: null, isActive: false },
  captureIntervalMs: DEFAULT_CAPTURE_INTERVAL_MS,
  mouseEvents:       [],
  drawingPaths:      [],
  activeDrawColor:   '#FFFFFF',
  activeDrawWidth:   3,
  selectionRect:     null,
  orchestrator: {
    connected: false,
    transcript: '',
    suggestions: [],
    finalPrompt: null,
    error: null,
  },

  // ── Session ──────────────────────────────────────────────────────────────

  openSession: async () => {
    try {
      const path: string = await invoke('create_session');
      console.log('[session] created at:', path);

      const id = path.split(/[/\\]/).pop() ?? 'unknown';
      set({
        session: { id, path, startedAt: new Date().toISOString(), isActive: true },
        mode:    'listening',
        prevMode:'idle',
      });

      applyCursor('listening');
      applyPassthrough('listening');

      await invoke('write_meta', { mode: 'listening' });
      const audioPath = await invoke('start_audio');
      console.log('[session] audio recording to:', audioPath);

      const orch = getOrchestratorClient(ORCHESTRATOR_URL);
      orch.connect(id, handleOrchestratorEvent, 'chatgpt');
      set({
        orchestrator: {
          connected: true,
          transcript: '',
          suggestions: [],
          finalPrompt: null,
          error: null,
        },
      });
    } catch (err) {
      console.error('[session] openSession failed:', err);
    }
  },

  completeSession: async () => {
    const { session } = get();
    if (!session.isActive) return;
    try {
      const orch = getOrchestratorClient(ORCHESTRATOR_URL);
      const finalText = await new Promise<string>((resolve, reject) => {
        endSessionResolver = resolve;
        endSessionRejecter = reject;
        orch.endSession();
        setTimeout(() => reject(new Error('final prompt timeout')), 45000);
      });

      await pasteToClipboard(finalText);

      await get().flushMouseEvents();
      await get().flushDrawingPaths();
      await invoke('stop_audio');
      await invoke('stop_interval_capture');
      await invoke('close_session', { outcome: 'complete' });
      console.log('[session] completed:', session.id);
    } catch (err) {
      console.error('[session] completeSession error:', err);
    } finally {
      resetOrchestratorClient();
      endSessionResolver = null;
      endSessionRejecter = null;
      set({
        mode: 'idle', prevMode: 'idle',
        session: { id: null, path: null, startedAt: null, isActive: false },
        mouseEvents: [], drawingPaths: [], selectionRect: null,
        orchestrator: {
          connected: false, transcript: '', suggestions: [],
          finalPrompt: null, error: null,
        },
      });
    }
  },

  abandonSession: async () => {
    const { session } = get();
    if (!session.isActive) return;
    try {
      getOrchestratorClient(ORCHESTRATOR_URL).abandonSession();
      await invoke('stop_audio');
      await invoke('stop_interval_capture');
      await invoke('close_session', { outcome: 'abandoned' });
      console.log('[session] abandoned:', session.id);
    } catch (err) {
      console.error('[session] abandonSession error:', err);
    } finally {
      resetOrchestratorClient();
      set({
        mode: 'idle', prevMode: 'idle',
        session: { id: null, path: null, startedAt: null, isActive: false },
        mouseEvents: [], drawingPaths: [], selectionRect: null,
        orchestrator: {
          connected: false, transcript: '', suggestions: [],
          finalPrompt: null, error: null,
        },
      });
    }
  },

  // ── Mode switching ────────────────────────────────────────────────────────

  setMode: (mode) => {
    const { mode: current, captureIntervalMs } = get();
    if (mode === current) return;

    const prev = current;
    console.log('[mode]', current, '→', mode);

    set({ mode, prevMode: prev });
    applyCursor(mode);
    applyPassthrough(mode);
    invoke('write_meta', { mode }).catch(console.error);

    // Screen share: start/stop interval captures
    if (mode === 'screen-share') {
      invoke('start_interval_capture', { intervalMs: captureIntervalMs })
        .catch(console.error);
    }
    // Leaving screen-share (but not into screen-draw which is a sub-mode)
    if (prev === 'screen-share' && mode !== 'screen-draw') {
      invoke('stop_interval_capture').catch(console.error);
    }
    // Also stop interval capture when leaving screen-draw back to non-share
    if (prev === 'screen-draw' && mode !== 'screen-share') {
      invoke('stop_interval_capture').catch(console.error);
    }

    // Flush data on mode exit
    if (prev === 'mouse-track') {
      get().flushMouseEvents().catch(console.error);
    }
    if (prev === 'drawing-slate' || prev === 'screen-draw') {
      get().flushDrawingPaths().catch(console.error);
    }
  },

  // ── Mouse tracking ────────────────────────────────────────────────────────

  pushMouseEvent: (pt) =>
    set((s) => ({ mouseEvents: [...s.mouseEvents, pt] })),

  flushMouseEvents: async () => {
    const { mouseEvents, session } = get();
    if (!session.isActive || mouseEvents.length === 0) return;
    try {
      await invoke('save_mouse_events', { events: mouseEvents });
      set({ mouseEvents: [] });
    } catch (err) {
      console.error('[mouse] flush failed:', err);
    }
  },

  // ── Drawing ───────────────────────────────────────────────────────────────

  addDrawingPath: (path) =>
    set((s) => ({ drawingPaths: [...s.drawingPaths, path] })),

  flushDrawingPaths: async () => {
    const { drawingPaths, session } = get();
    if (!session.isActive || drawingPaths.length === 0) return;
    try {
      const vb = `0 0 ${window.screen.width} ${window.screen.height}`;
      const pathEls = drawingPaths.map((p) =>
        `  <path d="${p.d}" stroke="${p.color}" stroke-width="${p.lineWidth}" ` +
        `fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      ).join('\n');
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" ` +
        `width="${window.screen.width}" height="${window.screen.height}">\n` +
        `${pathEls}\n</svg>`;
      await invoke('save_drawing', { svgContent: svg });
      set({ drawingPaths: [] });
    } catch (err) {
      console.error('[drawing] flush failed:', err);
    }
  },

  setDrawColor: (color) => set({ activeDrawColor: color }),

  // ── Selection ─────────────────────────────────────────────────────────────

  setSelectionRect: (rect) => set({ selectionRect: rect }),

  confirmSelection: async (windowTitle, sourceUrl) => {
    const { selectionRect, session } = get();
    if (!session.isActive || !selectionRect) return;
    try {
      const { x, y, w, h } = selectionRect;
      const dpr = window.devicePixelRatio ?? 1;
      await invoke('save_selection', {
        x: Math.round(x * dpr),
        y: Math.round(y * dpr),
        w: Math.round(w * dpr),
        h: Math.round(h * dpr),
        windowTitle: windowTitle ?? null,
        sourceUrl:   sourceUrl   ?? null,
      });
      set({ selectionRect: null });
    } catch (err) {
      console.error('[selection] save failed:', err);
    }
  },

  setCaptureInterval: (ms) => set({ captureIntervalMs: ms }),

  dismissSuggestions: () =>
    set((s) => ({
      orchestrator: { ...s.orchestrator, suggestions: [] },
    })),
}));