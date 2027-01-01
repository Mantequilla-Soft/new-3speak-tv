/**
 * A training as text and back. Numbers only: how much each part of a look
 * (gaze.js lookOf) counts for left/right and up/down. On its own so the start of
 * the app does not have to load the rest of eye control.
 */
const LOOK_SIZE = 135; // gaze.js; a test keeps the two in step

const short = (v) => Number(v.toPrecision(5));
export function pack(net, view, at = net.at || Date.now()) {
  return JSON.stringify({ v: 1, at, w: Math.round(view.width), h: Math.round(view.height), wx: net.wx.map(short), wy: net.wy.map(short), cx: short(net.cx), cy: short(net.cy), dx: Math.round(net.dx), dy: Math.round(net.dy), error: net.error, open: short(net.open) });
}
export function unpack(text) {
  try {
    const o = JSON.parse(text);
    const ok = o?.v === 1 && [o.wx, o.wy].every((w) => Array.isArray(w) && w.length === LOOK_SIZE && w.every(Number.isFinite)) && [o.cx, o.cy, o.dx, o.dy, o.error, o.open, o.w, o.h].every(Number.isFinite);
    return ok ? o : null;
  } catch { return null; }
}
/** A training belongs to the window it was made in: turned or much larger = train again. */
export const fitsView = (saved, view) => Math.abs(view.width / saved.w - 1) < 0.15 && Math.abs(view.height / saved.h - 1) < 0.2;
