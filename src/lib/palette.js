/**
 * The main colours of a picture, for the Scripts mood board: the picture is
 * drawn 96 px wide in a canvas and its pixels are counted in 512 boxes
 * (3 bits a channel; a box's colour is the mean of its pixels). The palette is the main tones (the fullest boxes, 2 of
 * 5) and then the accents (colourful boxes, bright and vivid first;
 * colourfulness as in HSV, so a dim red counts), so the neon in a dark street
 * shows and not five shades of night. Near twins once.
 *
 * A picture from another site can only be read when that site allows it (CORS):
 * Commons does, images.3speak.tv does not, so an
 * upload is read from the file before it goes up. Any failure gives [].
 */

const SIZE = 96;
const NEAR = 48; // closer than this counts as the same colour (RGB distance + 120 x saturation gap)
const TIMEOUT_MS = 8000;

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
export const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
export const HEX_RE = /^#[0-9a-f]{6}$/;

/**
 * RGBA pixels (a canvas ImageData's `data`) -> up to `max` hex colours: the
 * main tones first, then the accents. Transparent pixels do not count.
 */
export function quantize(data, max = 5) {
  const boxes = new Map();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const box = boxes.get(k);
    if (box) { box.n += 1; box.r += r; box.g += g; box.b += b; } else boxes.set(k, { n: 1, r, g, b });
  }
  const all = [...boxes.values()].map((box) => {
    const c = [box.r / box.n, box.g / box.n, box.b / box.n];
    const hi = Math.max(...c);
    // HSV saturation; near-black has no colour worth naming
    const sat = hi >= 48 ? (hi - Math.min(...c)) / hi : 0;
    return { c, n: box.n, sat, light: hi / 255 };
  });
  const total = all.reduce((n, x) => n + x.n, 0);
  const byCount = [...all].sort((a, b) => b.n - a.n);
  // Bright and vivid beats big and brownish: sqrt(count) x saturation x light².
  const accent = (x) => Math.sqrt(x.n) * x.sat * x.light * x.light;
  const accents = all.filter((x) => x.sat >= 0.35 && x.n >= total * 0.003).sort((a, b) => accent(b) - accent(a));
  const out = [];
  // A dim red is no twin of a dark grey: how colourful counts as well as RGB.
  const near = (a, b) => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1], a.c[2] - b.c[2]) + 120 * Math.abs(a.sat - b.sat) < NEAR;
  const take = (x) => {
    if (out.length >= max || out.some((o) => near(o, x))) return;
    out.push(x);
  };
  const tones = Math.max(1, Math.round(max * 0.4));
  for (const x of byCount) { if (out.length >= tones) break; take(x); }
  for (const x of accents) take(x);
  for (const x of byCount) take(x);
  return out.map((x) => toHex(...x.c));
}

function pixelsOf(source, w, h) {
  const scale = Math.min(1, SIZE / Math.max(w || SIZE, h || SIZE));
  const cw = Math.max(1, Math.round((w || SIZE) * scale));
  const ch = Math.max(1, Math.round((h || SIZE) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, cw, ch);
  return ctx.getImageData(0, 0, cw, ch).data;
}

/** The colours of a picture on the web (only when its site allows reading it). */
export function paletteFromUrl(url, max = 5) {
  if (!url || typeof document === 'undefined' || typeof Image === 'undefined') return Promise.resolve([]);
  return new Promise((resolve) => {
    const img = new Image();
    const done = (v) => { clearTimeout(timer); img.onload = null; img.onerror = null; resolve(v); };
    const timer = setTimeout(() => done([]), TIMEOUT_MS);
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try { done(quantize(pixelsOf(img, img.naturalWidth, img.naturalHeight), max)); } catch { done([]); }
    };
    img.onerror = () => done([]);
    img.src = url;
  });
}

/** The colours and size of a picture file (an upload, before it goes up). */
export async function paletteFromFile(file, max = 5) {
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return { palette: [], w: 0, h: 0 };
    const bmp = await createImageBitmap(file);
    try {
      return { palette: quantize(pixelsOf(bmp, bmp.width, bmp.height), max), w: bmp.width, h: bmp.height };
    } finally {
      bmp.close?.();
    }
  } catch {
    return { palette: [], w: 0, h: 0 };
  }
}
