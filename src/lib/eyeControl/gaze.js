/**
 * The maths of eye control: from the points of a face and two tiny grey eye
 * pictures to a point on the screen. Nothing here touches the page or the
 * camera, so all of it runs in the unit tests.
 *
 * How it learns: the person looks at a few dots (Trainer), and a ridge
 * regression finds which eye positions belong to which place. What is left
 * afterwards is a list of numbers, no picture. Only those numbers are saved
 * (training.js).
 */

export const PATCH_W = 10;
export const PATCH_H = 6;
const PATCH = PATCH_W * PATCH_H;
/** How many numbers one look is (lookOf). */
export const LOOK_SIZE = 15 + PATCH * 2;

// Points of the face model, per eye: corners as they sit in the picture (left,
// right), the two lids, and the middle of the iris.
const EYES = [
  { left: 33, right: 133, top: 159, bottom: 145, iris: 468 },
  { left: 362, right: 263, top: 386, bottom: 374, iris: 473 },
];

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
};

/** Where to cut the two eye pictures out: middle, width and tilt, in picture pixels. */
export function eyeBoxes(pts) {
  return EYES.map(({ left, right }) => {
    const a = pts[left], b = pts[right];
    const [cx, cy] = mid(a, b);
    return { cx, cy, width: Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.2, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  });
}

// An eye in its own frame (its corners are the x axis, its width is 1), so the
// numbers stay the same when the head is tilted or further away.
function eyeShape(pts, { left, right, top, bottom, iris }) {
  const a = pts[left], b = pts[right], m = mid(a, b);
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / w, uy = (b[1] - a[1]) / w;
  const local = (p) => [((p[0] - m[0]) * ux + (p[1] - m[1]) * uy) / w, ((p[1] - m[1]) * ux - (p[0] - m[0]) * uy) / w];
  const [x, y] = local(pts[iris]);
  return { x, y, open: Math.abs(local(pts[bottom])[1] - local(pts[top])[1]) };
}

/**
 * One look as a list of numbers. `face` is what the face reader returns
 * ({ pts, right, up }), `size` the camera picture's [width, height], `grey` the
 * two eye pictures (PATCH_W x PATCH_H each, one after the other).
 *
 * Every number is divided by about how much it changes when someone looks
 * around. The scales are fixed on purpose: someone who sits very still while
 * training would otherwise get wild jumps from the smallest head movement.
 */
export function lookOf(face, size, grey) {
  const { pts } = face;
  const [l, r] = EYES.map((e) => eyeShape(pts, e));
  const [ex, ey] = mid(pts[EYES[0].left], pts[EYES[1].right]);
  const span = Math.hypot(pts[263][0] - pts[33][0], pts[263][1] - pts[33][1]);
  const roll = Math.atan2(pts[263][1] - pts[33][1], pts[263][0] - pts[33][0]);
  const x = (l.x + r.x) / 2 / 0.06, y = (l.y + r.y) / 2 / 0.04;
  const f = [
    l.x / 0.06, r.x / 0.06, l.y / 0.04, r.y / 0.04, l.open / 0.06, r.open / 0.06,
    x * x * 0.3, y * y * 0.3, x * y * 0.3,
    face.right / 0.15, face.up / 0.15, roll / 0.15,
    (ex / size[0] - 0.5) / 0.08, (ey / size[1] - 0.5) / 0.08, (span / size[0]) / 0.05,
  ];
  for (let e = 0; e < 2; e++) {
    const part = grey ? grey.slice(e * PATCH, (e + 1) * PATCH) : new Array(PATCH).fill(0);
    const mean = part.reduce((s, v) => s + v, 0) / PATCH;
    const dev = Math.sqrt(part.reduce((s, v) => s + (v - mean) ** 2, 0) / PATCH) || 1;
    for (const v of part) f.push(((v - mean) / dev) * 0.3);
  }
  return { f, open: (l.open + r.open) / 2, iris: [x, y] };
}

/** Lids (almost) shut: the look during a blink says nothing about the place. */
export const isBlink = (look, usualOpen) => look.open < (usualOpen ? usualOpen * 0.6 : 0.1);

// Solves A w = b for a symmetric A (Cholesky), b with several columns.
function solve(A, B, n) {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
    }
  }
  return B.map((b) => {
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let s = b[i];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * w[k];
      w[i] = s / L[i * n + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = w[i];
      for (let k = i + 1; k < n; k++) s -= L[k * n + i] * w[k];
      w[i] = s / L[i * n + i];
    }
    return w;
  });
}

// The sums a dot adds to the regression. Kept per dot, so leaving one out is a
// subtraction and the whole training stays quick on a phone.
function sums(group) {
  const n = group[0].f.length;
  const { x, y } = group[0];
  const sq = new Float64Array(n * n), one = new Float64Array(n);
  for (const { f } of group) {
    for (let i = 0; i < n; i++) {
      one[i] += f[i];
      for (let j = 0; j <= i; j++) sq[i * n + j] += f[i] * f[j];
    }
  }
  return { n, m: group.length, x, y, sq, one };
}

function fit(parts, strength) {
  const { n } = parts[0];
  const m = parts.reduce((s, p) => s + p.m, 0);
  const mx = parts.reduce((s, p) => s + p.x * p.m, 0) / m, my = parts.reduce((s, p) => s + p.y * p.m, 0) / m;
  const mean = new Float64Array(n), A = new Float64Array(n * n), bx = new Float64Array(n), by = new Float64Array(n);
  for (const p of parts) {
    for (let i = 0; i < n; i++) {
      mean[i] += p.one[i] / m;
      bx[i] += (p.one[i] * (p.x - mx)) / m;
      by[i] += (p.one[i] * (p.y - my)) / m;
    }
    for (let i = 0; i < n * n; i++) A[i] += p.sq[i] / m;
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) A[i * n + j] -= mean[i] * mean[j];
    A[i * n + i] += strength;
  }
  const [wx, wy] = solve(A, [bx, by], n);
  // The mean goes into one number per direction, so saving stays small.
  let cx = mx, cy = my;
  for (let i = 0; i < n; i++) { cx -= wx[i] * mean[i]; cy -= wy[i] * mean[i]; }
  return { wx: Array.from(wx), wy: Array.from(wy), cx, cy };
}

const apply = (net, f) => {
  let x = net.cx, y = net.cy;
  for (let i = 0; i < f.length; i++) { x += net.wx[i] * f[i]; y += net.wy[i] * f[i]; }
  return [x, y];
};

// Someone's eyes slip off the dot now and then: leave those looks out.
function steady(group) {
  const mx = median(group.map((s) => s.iris[0])), my = median(group.map((s) => s.iris[1]));
  const off = group.map((s) => Math.hypot(s.iris[0] - mx, s.iris[1] - my));
  const limit = Math.max(0.35, median(off) * 3);
  return group.filter((_, i) => off[i] <= limit);
}

/**
 * Learns from the looks of a training: [{ f, open, iris, x, y, dot }], x and y
 * in pixels from the middle of the window. Tries a few strengths, each time
 * leaving one dot out and guessing it, and keeps the best. That also gives an
 * honest `error`: about how many pixels off it is at a place it has not seen.
 */
export function learn(samples) {
  const byDot = {};
  for (const s of samples) (byDot[s.dot] ||= []).push(s);
  const groups = Object.values(byDot).map(steady).filter((g) => g.length >= 3);
  if (groups.length < 5) return null;
  const parts = groups.map(sums);
  let best = null;
  for (const strength of [0.01, 0.03, 0.1, 0.3, 1, 3]) {
    const off = groups.map((g, i) => {
      const net = fit(parts.filter((_, j) => j !== i), strength);
      const seen = g.map((s) => apply(net, s.f));
      return Math.hypot(median(seen.map((p) => p[0])) - g[0].x, median(seen.map((p) => p[1])) - g[0].y);
    });
    const score = off.reduce((s, v) => s + v, 0) / off.length;
    if (!best || score < best.score) best = { strength, score, error: median(off) };
  }
  return { ...fit(parts, best.strength), dx: 0, dy: 0, error: Math.round(best.error), open: median(groups.flat().map((s) => s.open)) };
}

/** Where someone looks: pixels from the middle of the window. */
export function lookAt(net, look) {
  const [x, y] = apply(net, look.f);
  return [x + net.dx, y + net.dy];
}

/** A quick check with one dot: moves everything by how far off it is there. */
export function straighten(net, samples) {
  if (samples.length < 3) return net;
  const seen = steady(samples).map((s) => [s.x - lookAt(net, s)[0], s.y - lookAt(net, s)[1]]);
  return { ...net, dx: net.dx + median(seen.map((p) => p[0])), dy: net.dy + median(seen.map((p) => p[1])) };
}

/**
 * Nine dots over the window, the middle first. In percent, with room at the
 * edges so the dots are never cut off.
 */
export const DOTS = [[50, 50], [8, 10], [50, 10], [92, 10], [92, 50], [92, 90], [50, 90], [8, 90], [8, 50]];
export const MIDDLE = [[50, 50]];

/**
 * Walks through the dots by looking alone: each one needs `seconds` of looking.
 * The time only runs while the eyes are seen, and the first moment of a dot is
 * not used, because the eyes are still on their way.
 */
export class Trainer {
  constructor(dots = DOTS, { seconds = 5, settle = 1 } = {}) {
    Object.assign(this, { dots, seconds, settle, i: 0, spent: 0, last: null, lost: 0, samples: [] });
  }

  get done() { return this.i >= this.dots.length; }

  /** The dot's place in the window, in pixels from its middle. */
  place(view, i = this.i) {
    const [l, t] = this.dots[Math.min(i, this.dots.length - 1)];
    return { x: (l / 100 - 0.5) * view.width, y: (t / 100 - 0.5) * view.height };
  }

  /** Once per camera picture; `look` null = no eyes seen (or a blink). `now` in ms. */
  step(look, now, view) {
    const dt = this.last == null ? 0 : clamp((now - this.last) / 1000, 0, 0.4);
    this.last = now;
    if (this.done) return this;
    if (!look || isBlink(look)) { this.lost += dt; return this; }
    this.lost = 0;
    this.spent += dt;
    if (this.spent > this.settle) this.samples.push({ ...look, ...this.place(view), dot: this.i });
    if (this.spent >= this.seconds) { this.i += 1; this.spent = 0; }
    return this;
  }

  /** 0 to 1 for the dot that is on now. */
  get progress() { return this.done ? 1 : clamp(this.spent / this.seconds, 0, 1); }
}

/**
 * Calms the point down: heavy smoothing while the eyes rest, almost none while
 * they jump (a One Euro filter over a median of three).
 */
export class Calm {
  constructor({ slow = 0.55, quick = 0.0035 } = {}) { this.slow = slow; this.quick = quick; this.reset(); }

  reset() { this.raw = []; this.at = null; this.speed = 0; this.last = null; }

  add([x, y], now) {
    this.raw.push([x, y]);
    if (this.raw.length > 3) this.raw.shift();
    const p = [median(this.raw.map((r) => r[0])), median(this.raw.map((r) => r[1]))];
    if (!this.at) { this.at = p; this.last = now; return this.at; }
    const dt = clamp((now - this.last) / 1000, 0.005, 0.5);
    this.last = now;
    const part = (cut) => 1 - Math.exp(-2 * Math.PI * cut * dt);
    const v = Math.hypot(p[0] - this.at[0], p[1] - this.at[1]) / dt;
    this.speed += (v - this.speed) * part(1);
    const a = part(this.slow + this.quick * this.speed);
    this.at = [this.at[0] + (p[0] - this.at[0]) * a, this.at[1] + (p[1] - this.at[1]) * a];
    return this.at;
  }
}

/**
 * Looking at the same thing for a while = pressing it. `add(key, now)` with what
 * is looked at now (null = nothing) returns 0 to 1, and 1 exactly once; then the
 * eyes have to leave it first. A slip of less than `slip` ms does not count.
 */
export class Dwell {
  constructor(ms = 1500, slip = 250) { this.ms = ms; this.slip = slip; this.clear(); }

  clear() { this.key = null; this.held = 0; this.away = 0; this.fired = false; this.last = null; }

  add(key, now) {
    const dt = this.last == null ? 0 : clamp(now - this.last, 0, 400);
    this.last = now;
    if (key == null || key !== this.key) {
      this.away += dt;
      if (this.key != null && this.away < this.slip) return this.fired ? 0 : this.progress;
      this.key = key ?? null;
      this.held = 0;
      this.away = 0;
      this.fired = false;
      return 0;
    }
    this.away = 0;
    this.held += dt;
    if (this.fired) return 0;
    if (this.held >= this.ms) { this.fired = true; return 1; }
    return this.progress;
  }

  get progress() { return this.fired ? 0 : clamp(this.held / this.ms, 0, 0.999); }
}

/**
 * Are the eyes resting? They count as resting on one place until they leave a
 * circle of `radius` around it. `add` returns a number that changes with every
 * new place; `at` is the middle of the looks at this one.
 */
export class Resting {
  constructor(radius = 80) { this.radius = radius; this.id = 0; this.clear(); }

  clear() { this.at = null; this.n = 0; this.id += 1; }

  add([x, y]) {
    if (!this.at || Math.hypot(x - this.at[0], y - this.at[1]) > this.radius) { this.clear(); this.at = [x, y]; }
    this.n += 1;
    const part = Math.max(1 / this.n, 0.08);
    this.at = [this.at[0] + (x - this.at[0]) * part, this.at[1] + (y - this.at[1]) * part];
    return this.id;
  }
}

/** Raised eyebrows: true once each time they go up and stay up for a moment. */
export class Brows {
  constructor({ up = 0.5, down = 0.3, ms = 180 } = {}) { Object.assign(this, { up, down, ms, since: null, fired: false }); }

  add(v, now) {
    if (v < this.down) { this.since = null; this.fired = false; return false; }
    if (v < this.up || this.fired) return false;
    this.since ??= now;
    if (now - this.since < this.ms) return false;
    this.fired = true;
    return true;
  }
}
