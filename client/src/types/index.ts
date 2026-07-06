// ── Application modes ────────────────────────────────────────────────────────

export type AppMode =
  | 'idle'           // overlay hidden
  | 'listening'      // default — HUD visible, audio on, passthrough=true
  | 'mouse-track'    // M held — pointer changes, movements recorded
  | 'drawing-slate'  // Alt+D toggle — fullscreen canvas, passthrough=false
  | 'selection'      // C held — drag-select region, passthrough=false
  | 'screen-share'   // S hold / Alt+S toggle — interval captures, passthrough=true
  | 'screen-draw';   // D held inside screen-share — draw on live screen, passthrough=false

// Hold modes — return to previous mode on key release
export const HOLD_MODES: AppMode[] = ['mouse-track', 'selection', 'screen-draw'];

// Toggle modes — Alt+key to enter, same key to exit
export const TOGGLE_MODES: AppMode[] = ['drawing-slate', 'screen-share'];

// ── Session ──────────────────────────────────────────────────────────────────

export interface SessionState {
  id:         string | null;
  path:       string | null;
  startedAt:  string | null;
  isActive:   boolean;
}

// ── Mouse tracking ───────────────────────────────────────────────────────────

export interface MousePoint {
  t: string;   // ISO timestamp, ms precision
  x: number;
  y: number;
}

// ── Drawing ──────────────────────────────────────────────────────────────────

export interface DrawingPath {
  id:        string;
  color:     string;
  lineWidth: number;
  d:         string;  // SVG path data string "M x,y L x,y …"
  pressure?: number[];  // per-segment pressure samples (stylus)
}

export type DrawingColor = {
  label: string;
  value: string;
};

export const DRAWING_COLORS: DrawingColor[] = [
  { label: 'White',  value: '#FFFFFF' },
  { label: 'Red',    value: '#EF4444' },
  { label: 'Yellow', value: '#FACC15' },
  { label: 'Cyan',   value: '#22D3EE' },
];

// ── Selection ────────────────────────────────────────────────────────────────

export interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ── Screen share ─────────────────────────────────────────────────────────────

export const DEFAULT_CAPTURE_INTERVAL_MS = 3000;

// ── Cursor icons ─────────────────────────────────────────────────────────────

export const CURSOR_BY_MODE: Record<AppMode, string> = {
  'idle':          'default',
  'listening':     'default',
  'mouse-track':   'crosshair',
  'drawing-slate': 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'24\' height=\'24\'%3E%3Ccircle cx=\'12\' cy=\'12\' r=\'4\' fill=\'white\' stroke=\'black\' stroke-width=\'1\'/%3E%3C/svg%3E") 12 12, crosshair',
  'selection':     'crosshair',
  'screen-share':  'default',
  'screen-draw':   'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\'%3E%3Ccircle cx=\'8\' cy=\'8\' r=\'3\' fill=\'white\'/%3E%3C/svg%3E") 8 8, crosshair',
};

// ── Keyboard key names (emitted by rdev) ─────────────────────────────────────

export type KeyName = 'm' | 'c' | 's' | 'd' | 'enter' | 'escape';
export type KeyCombo = 'alt+u' | 'alt+d' | 'alt+s';

// ── Orchestrator (voice loop) ───────────────────────────────────────────────

export interface SuggestionItem {
  id: string;
  text: string;
}

export interface OrchestratorState {
  connected:   boolean;
  transcript:  string;
  suggestions: SuggestionItem[];
  finalPrompt: string | null;
  error:       string | null;
}