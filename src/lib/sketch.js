/**
 * The storyboard sketch pad's drawing, without a canvas (FrameSketch draws it,
 * lib/sketchRender turns it into pixels). A drawing is a list of strokes in
 * page-independent units: x and y from 0 to 1 across the paper, sizes as a
 * share of the paper's shorter side, so it looks the same on a phone, a big
 * screen and in the exported picture. Undo and Redo walk a history of whole
 * stroke lists.
 *
 *   stroke = { tool: 'pen'|'eraser'|'line'|'arrow'|'rect', color: '#rrggbb', size: 0.016, points: [[x, y, p], ...] }
 *
 * p is the pen pressure (0..1); a mouse or a finger gives 0.5, which draws the
 * stroke at its plain size.
 */

export const SKETCH_TOOLS = ['pen', 'eraser', 'line', 'arrow', 'rect'];
/** Tools that draw a shape from where the press starts to where it ends. */
export const SHAPE_TOOLS = ['line', 'arrow', 'rect'];
export const SKETCH_COLORS = [
  { key: 'black', hex: '#111111' },
  { key: 'white', hex: '#ffffff' },
  { key: 'grey', hex: '#9e9e9e' },
  { key: 'red', hex: '#ff5252' },
  { key: 'cyan', hex: '#22d3ee' },
  { key: 'yellow', hex: '#ffd600' },
];
/** Thin, medium, thick: a share of the paper's shorter side. */
export const SKETCH_SIZES = [0.008, 0.016, 0.032];
export const ERASER_SIZE = 0.06;
/** Undo steps kept. */
export const HISTORY_MAX = 200;
/** A drawing holds at most this many strokes (keeps a page fast). */
export const STROKES_MAX = 1500;
/** Points closer than this (in paper units) to the last one are skipped. */
export const MIN_STEP = 0.0015;

export const emptySketch = () => ({ past: [], present: [], future: [] });

const cap = (list) => (list.length > HISTORY_MAX ? list.slice(list.length - HISTORY_MAX) : list);
const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const pressureOf = (p) => (Number.isFinite(p) && p > 0 ? Math.min(1, p) : 0.5);

/** A point on the paper from a pointer position inside a box of w x h. */
export function toPoint(x, y, w, h, pressure) {
  if (!(w > 0) || !(h > 0)) return null;
  return [clamp01(x / w), clamp01(y / h), pressureOf(pressure)];
}

/** A new stroke for `tool` starting at `point`. */
export function startStroke(tool, { color = SKETCH_COLORS[0].hex, size = SKETCH_SIZES[1] } = {}, point) {
  if (!SKETCH_TOOLS.includes(tool) || !point) return null;
  const s = { tool, color: tool === 'eraser' ? '' : color, size: tool === 'eraser' ? ERASER_SIZE : size, points: [point] };
  if (SHAPE_TOOLS.includes(tool)) s.points = [point, point];
  return s;
}

/**
 * The stroke with one more point: a pen or the eraser adds it (when it moved
 * far enough), a shape moves its end there.
 */
export function extendStroke(stroke, point) {
  if (!stroke || !point) return stroke;
  if (SHAPE_TOOLS.includes(stroke.tool)) return { ...stroke, points: [stroke.points[0], point] };
  const last = stroke.points[stroke.points.length - 1];
  if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_STEP) return stroke;
  return { ...stroke, points: [...stroke.points, point] };
}

/** Is there anything to keep? (A shape needs a length; a tap with the pen is a dot.) */
export function isDrawable(stroke) {
  if (!stroke?.points?.length) return false;
  if (!SHAPE_TOOLS.includes(stroke.tool)) return true;
  const [a, b] = stroke.points;
  return !!b && Math.hypot(b[0] - a[0], b[1] - a[1]) >= MIN_STEP * 4;
}

export function addStroke(s, stroke) {
  if (!isDrawable(stroke) || s.present.length >= STROKES_MAX) return s;
  return { past: cap([...s.past, s.present]), present: [...s.present, stroke], future: [] };
}

export function undo(s) {
  if (!s.past.length) return s;
  return { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] };
}

export function redo(s) {
  if (!s.future.length) return s;
  return { past: cap([...s.past, s.present]), present: s.future[0], future: s.future.slice(1) };
}

/** Clear everything (Undo brings it back). */
export function clearSketch(s) {
  if (!s.present.length) return s;
  return { past: cap([...s.past, s.present]), present: [], future: [] };
}

export const canUndo = (s) => s.past.length > 0;
export const canRedo = (s) => s.future.length > 0;
/** Something drawn that closing would lose. */
export const hasDrawing = (s) => s.present.length > 0;

/** The line width in pixels for a point of `stroke` on paper of w x h. */
export function strokeWidth(stroke, w, h, pressure = 0.5) {
  const base = (stroke?.size || SKETCH_SIZES[1]) * Math.min(w, h);
  if (stroke?.tool !== 'pen') return Math.max(1, base);
  // A stylus presses from light (thinner) to hard (thicker); 0.5 is the plain size.
  return Math.max(1, base * (0.4 + 1.2 * pressureOf(pressure)));
}

/** The two ends of an arrow's head at (x2, y2), coming from (x1, y1). */
export function arrowHead(x1, y1, x2, y2, len, spread = Math.PI / 7) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  return [
    [x2 - len * Math.cos(a - spread), y2 - len * Math.sin(a - spread)],
    [x2 - len * Math.cos(a + spread), y2 - len * Math.sin(a + spread)],
  ];
}

/** A box from two corners in any order: { x, y, w, h }. */
export function boxRect([ax, ay], [bx, by]) {
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

/**
 * A pen or eraser line as smooth pieces: each runs from the middle of one step
 * to the middle of the next, bent through the point between them, so a shaky
 * hand draws a calm line. Every piece keeps its own pressure.
 * Returns [{ from: [x, y], ctrl: [x, y], to: [x, y], p }].
 */
export function smoothPieces(points) {
  if (!points?.length) return [];
  if (points.length === 1) return [{ from: points[0], ctrl: points[0], to: points[0], p: points[0][2] }];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const out = [];
  let from = points[0];
  for (let i = 1; i < points.length - 1; i += 1) {
    const to = mid(points[i], points[i + 1]);
    out.push({ from, ctrl: points[i], to, p: points[i][2] });
    from = to;
  }
  const last = points[points.length - 1];
  out.push({ from, ctrl: from, to: last, p: last[2] });
  return out;
}
