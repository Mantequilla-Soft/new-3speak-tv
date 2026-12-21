import { SHAPE_TOOLS, arrowHead, boxRect, smoothPieces, strokeWidth } from './sketch';

/**
 * Pixels for the storyboard sketch pad (lib/sketch holds the drawing itself):
 * strokes onto a canvas, the frame's picture under them, and the finished
 * picture as a file for the storyboard's usual upload.
 */

/** The size a drawing is saved at, like the frames show it (Shorts stand up). */
export const exportSize = (short) => (short ? { w: 720, h: 1280 } : { w: 1280, h: 720 });

/**
 * Draw one stroke on `ctx` (paper of w x h px). The eraser takes strokes away
 * (destination-out), so it never touches the picture under the drawing when
 * the strokes have their own layer.
 */
export function drawStroke(ctx, stroke, w, h) {
  if (!ctx || !stroke?.points?.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.tool === 'eraser' ? '#000' : stroke.color;
  ctx.fillStyle = ctx.strokeStyle;
  const X = (pt) => pt[0] * w;
  const Y = (pt) => pt[1] * h;
  if (SHAPE_TOOLS.includes(stroke.tool)) {
    const [a, b] = stroke.points;
    const lw = strokeWidth(stroke, w, h);
    ctx.lineWidth = lw;
    if (stroke.tool === 'rect') {
      const r = boxRect([X(a), Y(a)], [X(b), Y(b)]);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    } else {
      ctx.beginPath();
      ctx.moveTo(X(a), Y(a));
      ctx.lineTo(X(b), Y(b));
      if (stroke.tool === 'arrow') {
        const len = Math.max(lw * 3.5, Math.min(w, h) * 0.035);
        const [l, r] = arrowHead(X(a), Y(a), X(b), Y(b), len);
        ctx.moveTo(l[0], l[1]);
        ctx.lineTo(X(b), Y(b));
        ctx.lineTo(r[0], r[1]);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const pieces = smoothPieces(stroke.points);
  if (pieces.length === 1 && stroke.points.length === 1) {
    // A tap: a dot.
    const pt = stroke.points[0];
    ctx.beginPath();
    ctx.arc(X(pt), Y(pt), strokeWidth(stroke, w, h, pt[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  for (const piece of pieces) {
    ctx.lineWidth = strokeWidth(stroke, w, h, piece.p);
    ctx.beginPath();
    ctx.moveTo(X(piece.from), Y(piece.from));
    ctx.quadraticCurveTo(X(piece.ctrl), Y(piece.ctrl), X(piece.to), Y(piece.to));
    ctx.stroke();
  }
  ctx.restore();
}

/** All strokes, in order, on a clear layer. */
export function renderStrokes(ctx, strokes, w, h) {
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);
  for (const s of strokes || []) drawStroke(ctx, s, w, h);
}

/** Paint the paper: white, or the picture filling it like the frame shows it (cover). */
export function drawPaper(ctx, background, w, h) {
  if (!ctx) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const iw = background?.naturalWidth || background?.width || 0;
  const ih = background?.naturalHeight || background?.height || 0;
  if (iw > 0 && ih > 0) {
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(background, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
  ctx.restore();
}

// Same-origin routes to the picture servers (nginx on preview and 3speak.tv,
// the dev server's proxy in development): a picture loaded through them can be
// drawn on and saved again. Only these hosts; anything else loads as itself.
const SAME_ORIGIN = { 'images.3speak.tv': '/image-api', 'images.hive.blog': '/hive-image-api' };

/** Where to load a frame's picture to draw on it: { src, crossOrigin } or null. */
export function sketchImageUrl(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const base = SAME_ORIGIN[u.hostname];
  if (base) return { src: `${base}${u.pathname}${u.search}`, crossOrigin: null };
  return { src: u.href, crossOrigin: 'anonymous' };
}

/** Load the frame's picture to draw on it; null when it cannot be drawn on. */
export function loadSketchBackground(url, { ImageCtor = typeof Image !== 'undefined' ? Image : null } = {}) {
  const where = sketchImageUrl(url);
  if (!where || !ImageCtor) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new ImageCtor();
    if (where.crossOrigin) img.crossOrigin = where.crossOrigin;
    img.decoding = 'async';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = where.src;
  });
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => {
  try { canvas.toBlob(resolve, type, quality); } catch { resolve(null); }
});

/**
 * The finished picture: paper (white or the picture), then the strokes, at the
 * frame's size, as WebP (PNG where the browser has no WebP). Rejects when the
 * browser cannot draw it.
 */
export async function exportSketch({ strokes, background = null, short = false, doc = document } = {}) {
  const { w, h } = exportSize(short);
  const canvas = doc.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const layer = doc.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const ctx = canvas.getContext('2d');
  const lctx = layer.getContext('2d');
  if (!ctx || !lctx) throw new Error('canvas');
  drawPaper(ctx, background, w, h);
  renderStrokes(lctx, strokes, w, h);
  ctx.drawImage(layer, 0, 0);
  let blob = await toBlob(canvas, 'image/webp', 0.92);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/png');
  if (!blob) throw new Error('export');
  const ext = blob.type === 'image/webp' ? 'webp' : 'png';
  try {
    return new File([blob], `storyboard-sketch.${ext}`, { type: blob.type });
  } catch {
    return blob;
  }
}
