import React, { useEffect, useState } from 'react';
import { useAppStore } from '../../store/appStore';
import { AppMode, DRAWING_COLORS } from '../../types';
import { formatDuration } from '../../utils/timestamp';

const MODE_CONFIG: Record<AppMode, { label: string; accent: string; hint: string }> = {
  idle:           { label: '',              accent: 'transparent', hint: '' },
  listening:      { label: 'Listening',     accent: '#22D3EE',     hint: 'M · C · S · Alt+D · Enter · Esc' },
  'mouse-track':  { label: 'Mouse Track',   accent: '#A78BFA',     hint: 'release M to exit' },
  'drawing-slate':{ label: 'Drawing Slate', accent: '#F97316',     hint: 'Alt+D to exit · 1-4 change colour' },
  selection:      { label: 'Selection',     accent: '#3B82F6',     hint: 'drag to select · release C to exit' },
  'screen-share': { label: 'Screen Share',  accent: '#FACC15',     hint: 'D to draw · release S or Alt+S to exit' },
  'screen-draw':  { label: 'Screen Draw',   accent: '#EC4899',     hint: 'release D to exit' },
};

// ── Component ─────────────────────────────────────────────────────────────────

export const Hud: React.FC = () => {
  const mode          = useAppStore((s) => s.mode);
  const activeColor   = useAppStore((s) => s.activeDrawColor);
  const setDrawColor  = useAppStore((s) => s.setDrawColor);
  const session       = useAppStore((s) => s.session);
  const orchestrator  = useAppStore((s) => s.orchestrator);
  const dismissSuggestions = useAppStore((s) => s.dismissSuggestions);
  const [elapsed, setElapsed] = useState(0);

  // Session timer
  useEffect(() => {
    if (!session.isActive || !session.startedAt) return;
    const start = new Date(session.startedAt).getTime();
    const id = setInterval(() => setElapsed(Date.now() - start), 1000);
    return () => clearInterval(id);
  }, [session.isActive, session.startedAt]);

  // Colour hotkeys 1-4 while in drawing modes
  useEffect(() => {
    if (mode !== 'drawing-slate' && mode !== 'screen-draw') return;
    const handler = (e: KeyboardEvent) => {
      const idx = parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < DRAWING_COLORS.length) {
        setDrawColor(DRAWING_COLORS[idx].value);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mode]);

  if (mode === 'idle') return null;

  const cfg = MODE_CONFIG[mode];

  return (
    <div
      style={{
        position:       'fixed',
        top:            0,
        left:           '50%',
        transform:      'translateX(-50%)',
        zIndex:         9999,
        display:        'flex',
        flexDirection:  'column',
        alignItems:     'center',
        gap:            0,
        pointerEvents:  'none',   // HUD never blocks clicks
        userSelect:     'none',
      }}
    >
      {/* Main pill */}
      <div
        style={{
          display:        'flex',
          alignItems:     'center',
          gap:            10,
          background:     'rgba(0,0,0,0.72)',
          backdropFilter: 'blur(12px)',
          border:         `1px solid ${cfg.accent}44`,
          borderRadius:   '0 0 16px 16px',
          padding:        '6px 18px 8px',
          minWidth:       220,
          justifyContent: 'center',
        }}
      >
        {/* Live indicator dot */}
        <span
          style={{
            width:        8,
            height:       8,
            borderRadius: '50%',
            background:   cfg.accent,
            boxShadow:    `0 0 6px ${cfg.accent}`,
            flexShrink:   0,
          }}
        />

        {/* Mode name */}
        <span
          style={{
            color:       cfg.accent,
            fontSize:    13,
            fontWeight:  600,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}
        >
          {cfg.label}
        </span>

        {/* Timer */}
        {session.isActive && (
          <span style={{ color: 'rgba(255,255,255,0.4)', fontSize: 11, marginLeft: 4 }}>
            {formatDuration(elapsed)}
          </span>
        )}

        {/* Audio always-on indicator */}
        <span style={{ marginLeft: 4, fontSize: 10, color: '#EF4444', letterSpacing: '0.08em' }}>
          ● REC
        </span>
      </div>

      {/* Hint bar */}
      {cfg.hint && (
        <div
          style={{
            background:   'rgba(0,0,0,0.5)',
            borderRadius: '0 0 8px 8px',
            padding:      '3px 14px',
            fontSize:     10,
            color:        'rgba(255,255,255,0.38)',
            letterSpacing: '0.05em',
          }}
        >
          {cfg.hint}
        </div>
      )}

      {/* Live transcript snippet */}
      {orchestrator.transcript && mode === 'listening' && (
        <div
          style={{
            marginTop: 8,
            maxWidth: 420,
            background: 'rgba(0,0,0,0.65)',
            borderRadius: 10,
            padding: '8px 14px',
            fontSize: 12,
            color: 'rgba(255,255,255,0.75)',
            lineHeight: 1.4,
            textAlign: 'center',
          }}
        >
          {orchestrator.transcript.slice(-180)}
        </div>
      )}

      {/* Suggestion chips */}
      {orchestrator.suggestions.length > 0 && (
        <div
          style={{
            marginTop: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            alignItems: 'center',
            pointerEvents: 'auto',
          }}
        >
          {orchestrator.suggestions.map((s) => (
            <div
              key={s.id}
              style={{
                background: 'rgba(34,211,238,0.12)',
                border: '1px solid rgba(34,211,238,0.45)',
                borderRadius: 12,
                padding: '8px 16px',
                fontSize: 12,
                color: '#A5F3FC',
                maxWidth: 360,
                textAlign: 'center',
              }}
            >
              {s.text}
            </div>
          ))}
          <button
            type="button"
            onClick={dismissSuggestions}
            style={{
              marginTop: 2,
              background: 'transparent',
              border: 'none',
              color: 'rgba(255,255,255,0.35)',
              fontSize: 10,
              cursor: 'pointer',
            }}
          >
            dismiss
          </button>
        </div>
      )}

      {/* Colour swatches (drawing modes only) */}
      {(mode === 'drawing-slate' || mode === 'screen-draw') && (
        <div
          style={{
            display:      'flex',
            gap:          6,
            marginTop:    6,
            background:   'rgba(0,0,0,0.6)',
            borderRadius: 20,
            padding:      '5px 10px',
            pointerEvents: 'auto',  // swatches are clickable
          }}
        >
          {DRAWING_COLORS.map((c, i) => (
            <button
              key={c.value}
              title={`${c.label} (${i + 1})`}
              onClick={() => setDrawColor(c.value)}
              style={{
                width:        22,
                height:       22,
                borderRadius: '50%',
                background:   c.value,
                border:       activeColor === c.value
                  ? '2px solid white'
                  : '2px solid transparent',
                cursor:       'pointer',
                padding:      0,
                outline:      'none',
                transition:   'transform 0.1s',
                transform:    activeColor === c.value ? 'scale(1.2)' : 'scale(1)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};