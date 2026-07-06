import React, { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '../../store/appStore';
import { DrawingPath } from '../../types';
import { isoNow } from '../../utils/timestamp';

// ── DrawingSlate ──────────────────────────────────────────────────────────────
//
// Visible only when mode === 'drawing-slate'.
//
// Rendering: HTML Canvas (fast, low-latency).
// Data:      SVG path strings accumulated in the store, flushed to disk on exit.
//
// Pointer Events API gives us pressure from a stylus via e.pressure (0–1).
// We store pressure values per-segment for potential downstream use.

interface ActivePath {
  id:       string;
  color:    string;
  width:    number;
  points:   { x: number; y: number }[];
  pressure: number[];
  svgD:     string;
}

export const DrawingSlate: React.FC = () => {
  const mode           = useAppStore((s) => s.mode);
  const activeColor    = useAppStore((s) => s.activeDrawColor);
  const activeWidth    = useAppStore((s) => s.activeDrawWidth);
  const addPath        = useAppStore((s) => s.addDrawingPath);

  const canvasRef      = useRef<HTMLCanvasElement>(null);
  const activePaths    = useRef<Map<number, ActivePath>>(new Map()); // keyed by pointerId

  const visible = mode === 'drawing-slate';

  // ── Canvas helpers ────────────────────────────────────────────────────────

  const getCtx = () => canvasRef.current?.getContext('2d') ?? null;

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width  = window.innerWidth  * dpr;
    canvas.height = window.innerHeight * dpr;
    canvas.style.width  = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    const ctx = getCtx();
    if (ctx) ctx.scale(dpr, dpr);
  }, []);

  useEffect(() => {
    if (!visible) return;
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    return () => window.removeEventListener('resize', resizeCanvas);
  }, [visible, resizeCanvas]);

  // Redraw entire scene from activePaths (only needed for multi-touch, otherwise
  // incremental drawing via lineTo is used).
  const redrawAll = useCallback(() => {
    const ctx = getCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const ap of activePaths.current.values()) {
      if (ap.points.length < 2) continue;
      ctx.beginPath();
      ctx.strokeStyle = ap.color;
      ctx.lineWidth   = ap.width;
      ctx.lineCap     = 'round';
      ctx.lineJoin    = 'round';
      ctx.moveTo(ap.points[0].x, ap.points[0].y);
      for (let i = 1; i < ap.points.length; i++) {
        ctx.lineTo(ap.points[i].x, ap.points[i].y);
      }
      ctx.stroke();
    }
  }, []);

  // ── Pointer event handlers ────────────────────────────────────────────────

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!visible) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const ap: ActivePath = {
      id:       `${isoNow()}-${e.pointerId}`,
      color:    activeColor,
      width:    activeWidth * (e.pressure > 0 ? 0.5 + e.pressure : 1),
      points:   [{ x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY }],
      pressure: [e.pressure],
      svgD:     `M ${e.nativeEvent.offsetX},${e.nativeEvent.offsetY}`,
    };
    activePaths.current.set(e.pointerId, ap);
  }, [visible, activeColor, activeWidth]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const ap = activePaths.current.get(e.pointerId);
    if (!ap) return;

    const x = e.nativeEvent.offsetX;
    const y = e.nativeEvent.offsetY;

    ap.points.push({ x, y });
    ap.pressure.push(e.pressure);
    ap.svgD += ` L ${x},${y}`;

    // Incremental draw — only the new segment
    const ctx = getCtx();
    if (!ctx) return;
    const prev = ap.points[ap.points.length - 2];
    const pressureWidth = ap.width * (e.pressure > 0 ? 0.5 + e.pressure : 1);
    ctx.beginPath();
    ctx.strokeStyle = ap.color;
    ctx.lineWidth   = pressureWidth;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(x, y);
    ctx.stroke();
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const ap = activePaths.current.get(e.pointerId);
    if (!ap) return;
    activePaths.current.delete(e.pointerId);

    if (ap.points.length < 2) return;

    const drawingPath: DrawingPath = {
      id:        ap.id,
      color:     ap.color,
      lineWidth: ap.width,
      d:         ap.svgD,
      pressure:  ap.pressure,
    };
    addPath(drawingPath);
  }, [addPath]);

  if (!visible) return null;

  return (
    <div
      style={{
        position:    'fixed',
        inset:        0,
        zIndex:       100,
        // Blurry-dark version of the screen beneath acts as the slate background
        background:  'rgba(0, 0, 0, 0.35)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          position:    'absolute',
          inset:        0,
          cursor:      'crosshair',
          touchAction: 'none',   // prevent scroll/zoom gestures on the canvas
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
    </div>
  );
};