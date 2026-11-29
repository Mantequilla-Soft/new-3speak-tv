/**
 * The "dither" skeleton: every loading placeholder fills with a faint field of
 * block characters (░░░░▒), and a band of denser ones (▒▓▓█▓▒) sweeps across
 * it left to right, flickering between two patterns. The look of the
 * ascii-reveal "dither" skeleton (MIT, github.com/quanhoangindex/ascii-reveal),
 * written for our placeholders instead of adding that package.
 *
 * One driver for the whole app (startDitherSkeletons, from main.jsx). It finds
 * placeholders by class: an element whose class names a skeleton ("skel",
 * "Skel", "__ghost") and every empty box inside one. Each gets a canvas child
 * and the `is-dither` class (design-system.scss: a flat tint replaces the
 * stripes and the pulse). Only placeholders on screen are drawn, about 30 times
 * a second, nothing while the tab is hidden; with reduced motion the
 * characters stand still.
 */

export const BASE_GLYPHS = '░░░░▒';
export const WAVE_GLYPHS = '▒▓▓█▓▒';
const BIAS = 0.9; // < 1 leans towards the denser end of each glyph set
const FONT_PX = 10; // one character cell is FONT_PX tall
const TILE_COLS = 64;
const TILE_ROWS = 24;
const BASE_ALPHA = 0.3;
const BASE_ALPHA_DARK = 0.16; // light characters on a dark theme read much stronger
const WAVE_ALPHA = 0.9;
const BAND = 0.45; // of the placeholder's width
const SPEED_MS = 1800; // one sweep
const STAGGER_MS = 90; // per 20px further down the page
const FLICKER_MS = 120; // the band swaps its two patterns
const FRAME_MS = 33;
const SLICES = 16; // the band fades in and out over this many steps

const SELECTOR = '[class*="skel"], [class*="Skel"], [class*="__ghost"]';
const CANVAS_CLASS = 'dither-skeleton';

/** A small seeded hash in [0, 1): the same seed always draws the same glyphs. */
export function rand(i, seed, salt) {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(salt, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** One row of `n` glyphs from `set`. */
export function glyphRow(seed, n, set) {
  let s = '';
  for (let i = 0; i < n; i += 1) s += set[Math.min(set.length - 1, Math.floor(Math.pow(rand(i, seed, 29), BIAS) * set.length))];
  return s;
}

// The sweep eases in and out (a cubic bezier .45,.05 / .55,.95 sampled into a table).
const EASE = (() => {
  const table = new Float32Array(257);
  const bez = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  for (let k = 0; k <= 256; k += 1) {
    const x = k / 256;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let n = 0; n < 28; n += 1) {
      t = (lo + hi) / 2;
      if (bez(t, 0.45, 0.55) < x) lo = t; else hi = t;
    }
    table[k] = bez(t, 0.05, 0.95);
  }
  return (p) => table[Math.round(Math.min(1, Math.max(0, p)) * 256)];
})();

/**
 * Where the band is at time `t` (ms) on a placeholder `w` px wide whose sweep
 * starts `delay` ms late: its left edge (it starts and ends off the box) and width.
 */
export function bandAt(t, w, delay = 0) {
  const p = (((t - delay) % SPEED_MS) + SPEED_MS) % SPEED_MS / SPEED_MS;
  const width = w * BAND;
  return { left: (w - width) * (-1.2 + 3.4 * EASE(p)), width };
}

/** How opaque slice `k` of the band is: up over the first 45%, down over the last. */
export function sliceAlpha(k) {
  const f = (k + 0.5) / SLICES;
  return (f < 0.45 ? f / 0.45 : f > 0.55 ? (1 - f) / 0.45 : 1) * WAVE_ALPHA;
}

/** An empty box with a visible background: a placeholder, not a wrapper. */
export function isPlaceholderBox(el) {
  for (const child of el.children) if (!child.classList.contains(CANVAS_CLASS)) return false;
  if ((el.textContent || '').trim()) return false;
  if (el.closest('[data-no-dither]')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  const bg = cs.backgroundColor || '';
  const tinted = bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg);
  return el.classList.contains('is-dither') || tinted || (cs.backgroundImage && cs.backgroundImage !== 'none');
}

/** The placeholders in `root` (itself included): skeleton boxes, and the empty boxes inside skeleton wrappers. */
export function findPlaceholders(root) {
  const found = new Set();
  if (!root || root.nodeType !== 1) return found;
  const hits = root.matches(SELECTOR) ? [root, ...root.querySelectorAll(SELECTOR)] : [...root.querySelectorAll(SELECTOR)];
  // Inside a skeleton wrapper that was already there, a new box is a placeholder too.
  if (!hits.length && root.closest(SELECTOR)) hits.push(root);
  for (const el of hits) {
    if (el.classList.contains(CANVAS_CLASS)) continue;
    const boxes = [el, ...el.querySelectorAll('*')];
    for (const b of boxes) if (!b.classList.contains(CANVAS_CLASS) && isPlaceholderBox(b)) found.add(b);
  }
  return found;
}

/** True for a light colour (the text colour of a dark theme). */
export function isLight(color) {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(color || '');
  if (!m) return false;
  return (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 > 0.5;
}

// ── drawing ─────────────────────────────────────────────────────────────────

const items = new Map(); // element -> state
const tiles = new Map(); // `${kind}|${color}|${dpr}` -> canvas
let raf = 0;
let last = 0;
let started = 0;
let mo = null;
let io = null;
let ro = null;
let reduced = false;
let cellW = 6;

function tile(kind, color, dpr) {
  const key = `${kind}|${color}|${dpr}`;
  let c = tiles.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.ceil(TILE_COLS * cellW * dpr);
  c.height = Math.ceil(TILE_ROWS * FONT_PX * dpr);
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `${FONT_PX}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const set = kind === 'base' ? BASE_GLYPHS : WAVE_GLYPHS;
  const seed = kind === 'base' ? 1 : kind === 'wave0' ? 301 : 601;
  for (let r = 0; r < TILE_ROWS; r += 1) {
    const row = glyphRow(seed + r * 13, TILE_COLS, set);
    for (let i = 0; i < TILE_COLS; i += 1) ctx.fillText(row[i], i * cellW, r * FONT_PX + FONT_PX / 2);
  }
  if (tiles.size > 24) tiles.clear(); // theme switches leave old colours behind
  tiles.set(key, c);
  return c;
}

function pattern(ctx, kind, color, dpr, ox, oy) {
  const t = tile(kind, color, dpr);
  if (!t) return null;
  const p = ctx.createPattern(t, 'repeat');
  if (p && p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, ox, oy]));
  return p;
}

function layout(s) {
  s.dirty = false;
  const r = s.el.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  s.dpr = dpr;
  s.delay = (Math.floor((r.top + window.scrollY) / 20) * STAGGER_MS) % SPEED_MS;
  s.canvas.width = Math.max(1, Math.ceil(r.width * dpr));
  s.canvas.height = Math.max(1, Math.ceil(r.height * dpr));
  // Draw over the whole buffer, the rounded-up last pixel row included: a row
  // left half outside the cleared area piles up every frame into a dark line.
  s.w = s.canvas.width / dpr;
  s.h = s.canvas.height / dpr;
  s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const color = getComputedStyle(s.el).color || '#888';
  s.baseAlpha = isLight(color) ? BASE_ALPHA_DARK : BASE_ALPHA;
  // A different corner of the tile for each box, so neighbours don't match.
  const ox = -Math.floor(rand(s.n, 7, 3) * TILE_COLS) * cellW;
  const oy = -Math.floor(rand(s.n, 11, 5) * TILE_ROWS) * FONT_PX;
  s.base = pattern(s.ctx, 'base', color, dpr, ox, oy);
  s.waves = [pattern(s.ctx, 'wave0', color, dpr, ox, oy), pattern(s.ctx, 'wave1', color, dpr, ox, oy)];
}

function draw(s, t) {
  const { ctx, w, h } = s;
  if (!w || !h || !s.base) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, s.canvas.width, s.canvas.height);
  ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  ctx.globalAlpha = s.baseAlpha;
  ctx.fillStyle = s.base;
  ctx.fillRect(0, 0, w, h);
  if (reduced) { ctx.globalAlpha = 1; return; }
  const { left, width } = bandAt(t, w, s.delay);
  ctx.fillStyle = s.waves[Math.floor(t / FLICKER_MS) % 2] || s.base;
  for (let k = 0; k < SLICES; k += 1) {
    const x0 = Math.max(0, left + (width * k) / SLICES);
    const x1 = Math.min(w, left + (width * (k + 1)) / SLICES);
    if (x1 <= x0) continue;
    ctx.globalAlpha = sliceAlpha(k);
    ctx.fillRect(x0, 0, x1 - x0, h);
  }
  ctx.globalAlpha = 1;
}

function attach(el) {
  if (items.has(el)) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return; // no canvas (tests, very old browsers): keep the CSS placeholder
  canvas.className = CANVAS_CLASS;
  canvas.setAttribute('aria-hidden', 'true');
  const s = { el, canvas, ctx, n: items.size + 1, dirty: true, visible: true, staticPos: false };
  if (getComputedStyle(el).position === 'static') { el.style.position = 'relative'; s.staticPos = true; }
  el.classList.add('is-dither');
  el.appendChild(canvas);
  items.set(el, s);
  io?.observe(el);
  ro?.observe(el);
  if (!raf) raf = requestAnimationFrame(tick);
}

function detach(el) {
  const s = items.get(el);
  if (!s) return;
  items.delete(el);
  io?.unobserve(el);
  ro?.unobserve(el);
  s.canvas.remove();
  el.classList.remove('is-dither');
  if (s.staticPos) el.style.position = '';
}

function tick(now) {
  raf = items.size ? requestAnimationFrame(tick) : 0;
  if (document.hidden || now - last < FRAME_MS) return;
  last = now;
  const t = now - started;
  for (const [el, s] of items) {
    // Gone, or no longer an empty box (its content arrived in place).
    if (!el.isConnected || [...el.children].some((c) => c !== s.canvas) || (el.textContent || '').trim()) { detach(el); continue; }
    if (!s.visible) continue;
    if (s.dirty) layout(s);
    if (reduced && s.drawn) continue;
    draw(s, t);
    s.drawn = true;
  }
}

function scan(root) {
  for (const el of findPlaceholders(root)) attach(el);
}

/** Start the driver once; returns a stop function (tests, hot reload). */
export function startDitherSkeletons() {
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const probe = document.createElement('canvas').getContext?.('2d');
  if (!probe) return () => {};
  probe.font = `${FONT_PX}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
  cellW = Math.max(4, probe.measureText('█').width || 6);
  started = performance.now();
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  reduced = !!mq?.matches;
  const onMotion = (e) => { reduced = e.matches; for (const s of items.values()) s.drawn = false; };
  mq?.addEventListener?.('change', onMotion);
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const s = items.get(e.target);
        if (s) { s.visible = e.isIntersecting; if (e.isIntersecting) { s.dirty = true; s.drawn = false; } }
      }
    });
  }
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver((entries) => {
      for (const e of entries) { const s = items.get(e.target); if (s) { s.dirty = true; s.drawn = false; } }
    });
  }
  mo = new MutationObserver((records) => {
    for (const r of records) {
      // A theme switch (on <html>) recolours everything.
      if (r.type === 'attributes') { for (const s of items.values()) { s.dirty = true; s.drawn = false; } continue; }
      for (const n of r.addedNodes) if (n.nodeType === 1 && !n.classList.contains(CANVAS_CLASS)) scan(n);
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  scan(document.body);
  return () => {
    mo?.disconnect();
    io?.disconnect();
    ro?.disconnect();
    mq?.removeEventListener?.('change', onMotion);
    for (const el of [...items.keys()]) detach(el);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    started = 0;
    mo = io = ro = null;
  };
}
