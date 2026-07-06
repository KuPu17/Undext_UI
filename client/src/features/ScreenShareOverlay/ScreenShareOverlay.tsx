import React, { useCallback, useRef } from 'react';
import { useAppStore } from '../../store/appStore';
import { DrawingPath } from '../../types';
import { isoNow } from '../../utils/timestamp';

// ── ScreenShareOverlay ────────────────────────────────────────────────────────
//
// Shown during 'screen-share' AND 'screen-draw'.
//
// In screen-share:  passthrough=true, the user works normally; a subtle corner
//                   badge shows capture is running.
//
// In screen-draw:   passthrough=false, the canvas becomes active for drawing.
//                   Paths are flushed to disk when the user releases D and the
//                   mode reverts.  The canvas clears immediately so drawings are
//                   ephemeral on screen, but saved as SVG.

interface ActivePath {
  id:     string;
  points: { x: number; y: number }[];
  svgD:   string;
}

export const ScreenShareOverlay: React.FC = () => {
  const mode       = useAppStore((s) => s.mode);
  const addPath    = useAppStore((s) => s.addDrawingPath);

  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const active     = useRef<Map<number, ActivePath>>(new Map());

  // Screen-draw: single bright colour (white)
  const DRAW_COLOR = '#FFFFFF';
  const DRAW_WIDTH = 3;

  const isSharing = mode === 'screen-share' || mode === 'screen-draw';
  const isDrawing = mode === 'screen-draw';

  // Setup canvas size once
  const setupCanvas = useCallback((el: HTMLCanvasElement | null) => {
    (canvasRef as React.MutableRefObject<HTMLCanvasElement | null>).current = el;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1;
    el.width  = window.innerWidth  * dpr;
    el.height = window.innerHeight * dpr;
    el.style.width  = `${window.innerWidth}px`;
    el.style.height = `${window.innerHeight}px`;
    const ctx = el.getContext('2d');
    if (ctx) ctx.scale(dpr, dpr);
  }, []);

  // ── Pointer handlers (screen-draw mode) ──────────────────────────────────

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ap: ActivePath = {
      id:     `${isoNow()}-${e.pointerId}`,
      points: [{ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY }],
      svgD:   `M ${e.nativeEvent.offsetX},${e.nativeEvent.offsetY}`,
    };
    active.current.set(e.pointerId, ap);
  }, [isDrawing]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const ap = active.current.get(e.pointerId);
    if (!ap) return;
    const x = e.nativeEvent.offsetX;
    const y = e.nativeEvent.offsetY;
    const prev = ap.points[ap.points.length - 1];
    ap.points.push({ x, y });
    ap.svgD += ` L ${x},${y}`;

    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ctx.strokeStyle = DRAW_COLOR;
    ctx.lineWidth   = DRAW_WIDTH;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(x, y);
    ctx.stroke();
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const ap = active.current.get(e.pointerId);
    if (!ap) return;
    active.current.delete(e.pointerId);

    if (ap.points.length < 2) return;

    const dp: DrawingPath = {
      id:        ap.id,
      color:     DRAW_COLOR,
      lineWidth: DRAW_WIDTH,
      d:         ap.svgD,
    };
    addPath(dp);
  }, [addPath]);

  // When leaving screen-draw, clear the ephemeral canvas
  const prevMode = useRef(mode);
  if (prevMode.current === 'screen-draw' && mode !== 'screen-draw') {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }
  prevMode.current = mode;

  if (!isSharing) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 150, pointerEvents: 'none' }}>
      {/* Drawing canvas — only receives pointer events in screen-draw mode */}
      <canvas
        ref={setupCanvas}
        style={{
          position:      'absolute',
          inset:          0,
          pointerEvents: isDrawing ? 'auto' : 'none',
          cursor:        isDrawing ? 'crosshair' : 'inherit',
          touchAction:   'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      {/* Corner badge — always visible during screen share */}
      <div
        style={{
          position:    'fixed',
          bottom:       24,
          right:        24,
          display:     'flex',
          alignItems:  'center',
          gap:          6,
          background:  'rgba(0,0,0,0.65)',
          border:      '1px solid rgba(250,204,21,0.4)',
          borderRadius: 20,
          padding:     '5px 12px',
          fontSize:    11,
          color:       '#FACC15',
          pointerEvents:'none',
          letterSpacing:'0.06em',
        }}
      >
        <span
          style={{
            width:        6,
            height:       6,
            borderRadius: '50%',
            background:   '#FACC15',
            boxShadow:    '0 0 5px #FACC15',
            animation:    'pulse 1.5s ease-in-out infinite',
          }}
        />
        CAPTURING
        {isDrawing && (
          <span style={{ color: '#EC4899', marginLeft: 4 }}>· DRAWING</span>
        )}
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.4; }
        }
      `}</style>
    </div>
  );
};