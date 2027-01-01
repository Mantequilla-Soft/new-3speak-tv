/**
 * Finds a face in the camera picture and reads its points, on the visitor's own
 * processor. The models and the engine are files of this build; nothing about
 * the picture goes anywhere (tests/unit/eyeControl.test.js watches that).
 *
 * LiteRT on WebAssembly on purpose, not the graphics chip: Google's ready-made
 * MediaPipe package needs WebGL, which fails in some phone browsers.
 */
import { loadLiteRt, loadAndCompile, Tensor } from '@litertjs/core';
import engineJs from '@litertjs/core/wasm/litert_wasm_compat_internal.js?url';
import engineWasm from '@litertjs/core/wasm/litert_wasm_compat_internal.wasm?url';
import faceUrl from '../../assets/eyeControl/face_detector.tflite?url';
import pointsUrl from '../../assets/eyeControl/face_landmarks_detector.tflite?url';
import mimicUrl from '../../assets/eyeControl/face_blendshapes.tflite?url';
import { eyeBoxes, PATCH_W, PATCH_H } from './gaze';

const URLS = { face: faceUrl, points: pointsUrl, mimic: mimicUrl };
let engine = null;
const models = new Map();

function startEngine() {
  // The engine asks for its .wasm by its plain name; the build gave it another
  // one. Its start-up lines go to console.error, which would look like faults.
  engine ||= (() => {
    window.Module = { locateFile: (f) => (f.endsWith('.wasm') ? engineWasm : f), print: () => {}, printErr: () => {} };
    return loadLiteRt(new URL(engineJs, window.location.href).href).catch((e) => { engine = null; throw e; });
  })();
  return engine;
}

function load(name) {
  if (!models.has(name)) {
    models.set(name, (async () => {
      await startEngine();
      const res = await fetch(URLS[name]);
      if (!res.ok) throw new Error(`eye control: ${name} model ${res.status}`);
      return loadAndCompile(new Uint8Array(await res.arrayBuffer()), { accelerator: 'wasm' });
    })().catch((e) => { models.delete(name); throw e; }));
  }
  return models.get(name);
}

async function run(name, data, shape) {
  const model = await load(name);
  const input = new Tensor(data, shape);
  const out = await model.run(input);
  const res = out.map((t) => Float32Array.from(t.toTypedArray()));
  input.delete();
  out.forEach((t) => t.delete());
  return res;
}

// ─── Pictures as numbers ───
const pads = new Map();
function pad(w, h = w) {
  const key = `${w}x${h}`;
  if (!pads.has(key)) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    pads.set(key, c.getContext('2d', { willReadFrequently: true }));
  }
  return pads.get(key);
}
const numbers = (x, size, low) => {
  const px = x.getImageData(0, 0, size, size).data;
  const out = new Float32Array(size * size * 3);
  const k = (1 - low) / 255;
  for (let i = 0, o = 0; i < px.length; i += 4) {
    out[o++] = px[i] * k + low;
    out[o++] = px[i + 1] * k + low;
    out[o++] = px[i + 2] * k + low;
  }
  return out;
};
export const sizeOf = (v) => [v.videoWidth || v.width, v.videoHeight || v.height];

// Cuts a turned square out of the picture.
function cut(src, { cx, cy, size, angle }, out) {
  const x = pad(out);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#000';
  x.fillRect(0, 0, out, out);
  x.translate(out / 2, out / 2);
  x.scale(out / size, out / size);
  x.rotate(-angle);
  x.translate(-cx, -cy);
  x.drawImage(src, 0, 0, ...sizeOf(src));
  return numbers(x, out, 0);
}

/** Two tiny grey pictures of the eyes, as numbers; they are gone with the next camera picture. */
export function eyePictures(src, pts) {
  const W = PATCH_W * 2, H = PATCH_H * 2, x = pad(W, H), out = [];
  for (const { cx, cy, width, angle } of eyeBoxes(pts)) {
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, W, H);
    x.translate(W / 2, H / 2);
    x.scale(W / width, W / width);
    x.rotate(-angle);
    x.translate(-cx, -cy);
    x.drawImage(src, 0, 0, ...sizeOf(src));
    const px = x.getImageData(0, 0, W, H).data;
    const grey = (c, r) => { const i = (r * W + c) * 4; return px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; };
    for (let r = 0; r < H; r += 2) {
      for (let c = 0; c < W; c += 2) out.push((grey(c, r) + grey(c + 1, r) + grey(c, r + 1) + grey(c + 1, r + 1)) / 4);
    }
  }
  return out;
}

/** Some privacy settings hand websites scrambled pixels; nothing here can work then. */
export function pixelsAreReal() {
  const x = pad(16);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = 'rgb(40, 120, 200)';
  x.fillRect(0, 0, 16, 16);
  const px = x.getImageData(0, 0, 16, 16).data;
  let off = 0;
  for (let i = 0; i < px.length; i += 4) off += Math.abs(px[i] - 40) + Math.abs(px[i + 1] - 120) + Math.abs(px[i + 2] - 200);
  return off / 256 < 30;
}

// ─── Finding a face ───
const ANCHORS = [];
for (const [n, per] of [[16, 2], [8, 6]]) {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < per; k++) ANCHORS.push([(x + 0.5) / n, (y + 0.5) / n]);
}

async function findFace(src) {
  const S = 128, [w, h] = sizeOf(src), k = S / Math.max(w, h), ox = (S - w * k) / 2, oy = (S - h * k) / 2, x = pad(S);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#000';
  x.fillRect(0, 0, S, S);
  x.drawImage(src, ox, oy, w * k, h * k);
  const out = await run('face', numbers(x, S, -1), [1, S, S, 3]);
  const scores = out.find((o) => o.length === ANCHORS.length), raw = out.find((o) => o.length > ANCHORS.length);
  const per = raw.length / ANCHORS.length;
  let best = 0;
  scores.forEach((s, i) => { if (s > scores[best]) best = i; });
  if (scores[best] < 0) return null; // less than 50% sure
  const at = best * per, [ax, ay] = ANCHORS[best];
  const X = (v) => (v + ax * S - ox) / k, Y = (v) => (v + ay * S - oy) / k;
  const right = [X(raw[at + 4]), Y(raw[at + 5])], left = [X(raw[at + 6]), Y(raw[at + 7])];
  return { cx: X(raw[at]), cy: Y(raw[at + 1]), size: (Math.max(raw[at + 2], raw[at + 3]) / k) * 1.5, angle: Math.atan2(left[1] - right[1], left[0] - right[0]) };
}

// The turned square around all points: where to look for the face next time.
function around(pts, angle) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  let a = Infinity, b = Infinity, d = -Infinity, e = -Infinity;
  for (const [x, y] of pts) {
    const u = x * c - y * s, v = x * s + y * c;
    a = Math.min(a, u); b = Math.min(b, v); d = Math.max(d, u); e = Math.max(e, v);
  }
  const u = (a + d) / 2, v = (b + e) / 2, C = Math.cos(angle), S = Math.sin(angle);
  return { cx: u * C - v * S, cy: u * S + v * C, size: Math.max(d - a, e - b) * 1.5, angle };
}

// Where the head points, in radians.
function direction(p) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const r = sub(p[454], p[234]), d = sub(p[152], p[10]);
  const n = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
  return { right: Math.atan2(-n[0], n[2]), up: Math.atan2(n[1], n[2]) };
}

// The points the eyebrow model wants, out of the 478.
const MIMIC_POINTS = [0, 1, 4, 5, 6, 7, 8, 10, 13, 14, 17, 21, 33, 37, 39, 40, 46, 52, 53, 54, 55, 58, 61, 63, 65, 66, 67, 70, 78, 80, 81, 82, 84, 87, 88, 91, 93, 95, 103, 105, 107, 109, 127, 132, 133, 136, 144, 145, 146, 148, 149, 150, 152, 153, 154, 155, 157, 158, 159, 160, 161, 162, 163, 168, 172, 173, 176, 178, 181, 185, 191, 195, 197, 234, 246, 249, 251, 263, 267, 269, 270, 276, 282, 283, 284, 285, 288, 291, 293, 295, 296, 297, 300, 308, 310, 311, 312, 314, 317, 318, 321, 323, 324, 332, 334, 336, 338, 356, 361, 362, 365, 373, 374, 375, 377, 378, 379, 380, 381, 382, 384, 385, 386, 387, 388, 389, 390, 397, 398, 400, 402, 405, 409, 415, 454, 466, 468, 469, 470, 471, 472, 473, 474, 475, 476, 477];

export class FaceReader {
  constructor({ brows = false } = {}) { this.brows = brows; this.area = null; }

  ready() { return Promise.all(['face', 'points', ...(this.brows ? ['mimic'] : [])].map(load)); }

  /** The face in this picture ({ pts, right, up, brow }), or null. */
  async read(src) {
    this.area ||= await findFace(src);
    if (!this.area) return null;
    const { cx, cy, size, angle } = this.area;
    const out = await run('points', cut(src, this.area, 256), [1, 256, 256, 3]);
    const raw = out.find((o) => o.length === 478 * 3), sure = out.find((o) => o.length === 1)[0];
    if (sure < 0) { this.area = null; return null; }
    const k = size / 256, c = Math.cos(angle), s = Math.sin(angle), pts = [];
    for (let i = 0; i < 478; i++) {
      const x = (raw[i * 3] - 128) * k, y = (raw[i * 3 + 1] - 128) * k;
      pts.push([cx + x * c - y * s, cy + x * s + y * c, raw[i * 3 + 2] * k]);
    }
    this.area = around(pts, Math.atan2(pts[263][1] - pts[33][1], pts[263][0] - pts[33][0]));
    const face = { pts, ...direction(pts), brow: 0 };
    if (this.brows) {
      const p = new Float32Array(MIMIC_POINTS.length * 2);
      MIMIC_POINTS.forEach((n, i) => { p[i * 2] = pts[n][0]; p[i * 2 + 1] = pts[n][1]; });
      const [m] = await run('mimic', p, [1, MIMIC_POINTS.length, 2]);
      face.brow = Math.max(m[3], (m[4] + m[5]) / 2); // inner, outer left and right
    }
    return face;
  }
}
