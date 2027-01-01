/**
 * One run of eye control: opens the camera, teaches, then moves the ring and
 * presses things. React only draws what `state` says (components/EyeControl);
 * the ring and what is looked at change too often for that and are set here.
 *
 * 🔒 The camera picture is read frame by frame and forgotten. No sending, no
 * recording, no logging in here, ever.
 */
import { FaceReader, eyePictures, pixelsAreReal, sizeOf } from './faceReader';
import {
  lookOf, isBlink, learn, lookAt, straighten, Trainer, Calm, Dwell, Resting, Brows, DOTS, MIDDLE,
} from './gaze';
import { fitsView } from './training';
import { targetsNear, bigVideo, press, scrollStep, goBack, playOrPause } from './targets';
import { readTraining } from './store';

const view = () => ({ width: window.innerWidth, height: window.innerHeight });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const REPEAT_MS = 900; // Up and Down go on while they are looked at
const LEAVE_MS = 3500; // looking past the tiles for this long closes them
const ARRIVE_MS = 1500; // one of our buttons that comes up right under the eyes waits this long first

const reasonOf = (e) => {
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return 'denied';
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return 'noCamera';
  if (e?.name === 'NotReadableError' || e?.name === 'AbortError') return 'busy';
  return e?.reason || 'failed';
};

export class EyeSession {
  /** `options()` reads the current settings, `onSave(net, view)` keeps a training. */
  constructor({ wish = 'go', options, onSave }) {
    Object.assign(this, { wish, options, onSave });
    // phase: loading, face (looking for it), teach, ready (first use), on, rest, error
    this.state = { phase: 'loading', reason: null, dot: 0, dots: MIDDLE, count: null, lost: false, off: null, picker: null, playing: null };
    this.listeners = new Set();
    this.net = null;
    this.calm = new Calm();
    this.dwell = new Dwell();
    this.resting = new Resting();
    this.brows = new Brows();
    this.seenSince = null;
    this.goneSince = null;
    this.quietUntil = 0;
    this.leave = null;
    this.near = [];
    this.nearAt = 0;
    this.els = {};
  }

  // The elements it moves by itself (ref callbacks).
  attach = {
    root: (el) => { this.els.root = el; },
    ring: (el) => { this.els.ring = el; },
    frame: (el) => { this.els.frame = el; },
  };

  /** `items()` = the tiles of "Menu", in the current language. */
  setMenu(items) { this.menuItems = items; }

  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };

  getState = () => this.state;

  set(part) {
    if (Object.keys(part).every((k) => Object.is(this.state[k], part[k]))) return;
    this.state = { ...this.state, ...part };
    this.listeners.forEach((fn) => fn());
  }

  // ─── Start and stop ───
  async start() {
    try {
      if (!pixelsAreReal()) throw Object.assign(new Error('pixels'), { reason: 'pixels' });
      this.reader = new FaceReader({ brows: this.options().press === 'brow' });
      await Promise.all([this.openCamera(), this.reader.ready()]);
      if (this.stopped) return;
      this.begin(this.wish);
      this.loop();
    } catch (e) {
      this.fail(e);
    }
  }

  async openCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    if (this.stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => this.fail({ reason: 'busy' }));
    // In the page but not to be seen: some phones do not play a video that is not in it.
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.setAttribute('data-eye-control', '');
    v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    v.srcObject = stream;
    document.body.append(v);
    this.video = v;
    document.addEventListener('visibilitychange', this.onHidden);
    window.addEventListener('resize', this.onResize);
    await v.play();
  }

  // Another tab or app in front: the camera picture is not looked at.
  onHidden = () => {
    this.stream?.getVideoTracks().forEach((t) => { t.enabled = !document.hidden; });
    this.forget();
  };

  // Another window size moves everything: check the middle again, or train again.
  onResize = () => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      const now = view(), was = this.madeFor;
      if (!was || !['on', 'rest'].includes(this.state.phase)) return;
      if (Math.abs(now.width / was.width - 1) > 0.05 || Math.abs(now.height / was.height - 1) > 0.15) this.begin('go');
    }, 700);
  };

  fail(e) {
    if (this.stopped) return;
    const reason = reasonOf(e);
    if (reason === 'failed') console.warn('eye control:', e?.message || e);
    this.close();
    this.set({ phase: 'error', reason, picker: null });
  }

  close() {
    clearTimeout(this.timer);
    clearTimeout(this.resizeTimer);
    document.removeEventListener('visibilitychange', this.onHidden);
    window.removeEventListener('resize', this.onResize);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) { this.video.srcObject = null; this.video.remove(); this.video = null; }
    this.closed = true;
  }

  stop() { this.stopped = true; this.close(); this.listeners.clear(); }

  forget() {
    this.calm.reset();
    this.dwell.clear();
    this.resting.clear();
    this.near = [];
    this.look(null, 0);
  }

  /** 'go': the saved training plus one dot in the middle. 'teach': all dots. */
  begin(wish) {
    const saved = this.net || readTraining();
    const all = wish === 'teach' || !saved || !fitsView(saved, view());
    if (!all) this.net = saved;
    this.seenSince = null;
    this.trainer = null;
    this.forget();
    this.set({ phase: 'face', dots: all ? DOTS : MIDDLE, dot: 0, count: null, lost: false, picker: null, reason: null });
  }

  // ─── Every camera picture ───
  loop = async () => {
    if (this.closed) return;
    const t0 = performance.now();
    if (!document.hidden && this.video?.readyState >= 2 && this.video.videoWidth) {
      try {
        await this.tick(t0);
        this.wrong = 0;
      } catch (e) {
        this.wrong = (this.wrong || 0) + 1;
        if (this.wrong >= 5) { this.fail(e); return; }
      }
    }
    if (this.closed) return;
    // While teaching as quick as it goes, else at most half of the time, so the page stays smooth.
    const spent = performance.now() - t0, { phase } = this.state;
    const pause = phase === 'teach' ? 4 : phase === 'rest' || this.goneSince != null ? 120 : Math.max(40 - spent, spent, 8);
    this.timer = setTimeout(this.loop, pause);
  };

  async tick(now) {
    this.reader.brows = this.options().press === 'brow'; // may be changed while it runs
    const face = await this.reader.read(this.video);
    if (this.closed) return;
    const look = face && lookOf(face, sizeOf(this.video), eyePictures(this.video, face.pts));
    const { phase } = this.state;
    if (phase === 'face') this.waitForFace(look, now);
    else if (phase === 'teach') this.teach(look, now);
    else if (phase !== 'error') this.follow(face, look, now);
  }

  waitForFace(look, now) {
    if (!look) { this.seenSince = null; this.set({ count: null }); return; }
    this.seenSince ??= now;
    const left = Math.ceil((this.state.dots === DOTS ? 4 : 2) - (now - this.seenSince) / 1000);
    if (left > 0) { this.set({ count: left }); return; }
    this.trainer = new Trainer(this.state.dots, this.state.dots === DOTS ? {} : { seconds: 2.5, settle: 0.8 });
    this.set({ phase: 'teach', dot: 0, count: null });
  }

  teach(look, now) {
    const tr = this.trainer;
    tr.step(look, now, view());
    this.els.root?.style.setProperty('--eye-p', tr.progress.toFixed(3));
    this.set({ dot: tr.i, lost: tr.lost > 1.2 });
    if (!tr.done) return;
    const all = this.state.dots === DOTS;
    const net = all ? learn(tr.samples) : straighten(this.net, tr.samples);
    if (!net) { this.fail({ reason: 'eyes' }); return; }
    this.madeFor = view();
    if (all) { net.w = this.madeFor.width; net.h = this.madeFor.height; }
    this.net = net;
    this.onSave?.(net, { width: net.w, height: net.h });
    // As far as it can be off, the eyes may wander and it is still one place.
    this.reach = clamp(net.error * 1.6, 70, 170);
    this.resting = new Resting(clamp(net.error * 1.1, 55, 110));
    this.forget();
    this.set({ phase: all ? 'ready' : 'on', off: net.error, lost: false });
  }

  follow(face, look, now) {
    if (!look) {
      this.goneSince ??= now;
      if (now - this.goneSince > 1500) { this.set({ lost: true }); this.forget(); }
      return;
    }
    if (this.goneSince != null) { this.goneSince = null; this.set({ lost: false }); }
    const browsMode = this.options().press === 'brow';
    const raised = browsMode && this.brows.add(face.brow, now);
    // Going up, the eyebrows pull the lids along: the place from just before counts.
    if (!isBlink(look, this.net.open) && !(browsMode && face.brow > 0.25)) {
      const [dx, dy] = this.calm.add(lookAt(this.net, look), now);
      const { width, height } = view();
      this.at = [clamp(dx + width / 2, 0, width - 1), clamp(dy + height / 2, 0, height - 1)];
    }
    if (!this.at) return;
    const { phase, picker } = this.state;
    let own = this.ownAt(this.at);
    let key = own?.key ?? null;
    if (phase === 'on' && !picker && !own) {
      const id = this.resting.add(this.at);
      if (now - this.nearAt > 120) {
        this.nearAt = now;
        this.near = targetsNear(...this.resting.at, this.reach);
        this.set({ playing: this.playing() });
      }
      key = this.near.length ? `page ${id}` : null;
    }
    // Right after something changed under the eyes they are still where they were,
    // on whatever is there now. That is not looking at it: on a page they have to
    // move first, our own buttons only start to fill after a moment to read them.
    if (this.leave) {
      this.leaveSince ??= now;
      const moved = Math.hypot(this.at[0] - this.leave[0], this.at[1] - this.leave[1]) > this.resting.radius * 1.2;
      if (moved || ((picker || own) && now - this.leaveSince > ARRIVE_MS)) this.leave = null;
    }
    if (this.leave && !browsMode) { key = null; own = null; }
    this.dwell.ms = phase === 'rest' ? 2000 : /^(up|down)$/.test(key) ? REPEAT_MS : this.options().ms;
    let done = 0;
    if (now < this.quietUntil) this.dwell.last = now;
    else if (browsMode) done = raised && key ? 1 : 0;
    else done = this.dwell.add(key, now);
    this.look(own, done, key);
    // Looking past the tiles for a while: nothing of it was meant.
    if (picker) {
      if (own || this.leave) this.pastSince = null;
      else {
        this.pastSince ??= now;
        if (now - this.pastSince > LEAVE_MS) this.closePicker();
      }
    }
    if (done === 1) this.pressed(own?.key, now);
  }

  playing() { const v = bigVideo(); return v ? !v.paused : null; }

  // Our own large buttons: the nearest one, with a margin around each. The one
  // looked at now keeps a little more, so eyes on a border do not flip between two.
  ownAt([x, y]) {
    let best = null;
    for (const el of this.els.root?.querySelectorAll('[data-eye-key]') || []) {
      const r = el.getBoundingClientRect(), more = Number(el.dataset.eyeMargin || 40);
      const away = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) - (el.dataset.eyeKey === this.dwell.key ? 24 : 0);
      if (away <= more && (!best || away < best.away)) best = { el, key: el.dataset.eyeKey, away };
    }
    return best;
  }

  // Draws where the eyes are: the ring, and a frame around what a press would mean.
  look(own, done, key = null) {
    const { ring, frame } = this.els;
    if (this.looked && this.looked !== own?.el) this.looked.classList.remove('is-looked');
    this.looked = own?.el || null;
    this.looked?.classList.add('is-looked');
    if (ring && this.at) {
      ring.style.transform = `translate(${this.at[0]}px, ${this.at[1]}px)`;
      ring.style.setProperty('--eye-p', key ? (done || this.dwell.progress).toFixed(3) : '0');
      ring.classList.toggle('is-idle', !key);
    }
    const spot = !own && key ? this.near[0]?.rect : null;
    if (frame) {
      frame.hidden = !spot;
      if (spot) Object.assign(frame.style, { left: `${spot.left - 6}px`, top: `${spot.top - 6}px`, width: `${spot.width + 12}px`, height: `${spot.height + 12}px` });
    }
  }

  // ─── Pressing ───
  // Something new is under the eyes now (see `leave` in follow).
  stayed() { this.leave = this.at; this.leaveSince = null; }

  pressed(key, now = performance.now()) {
    // Up and Down go on while they are looked at; everything else is pressed once,
    // then the eyes have to leave it (Dwell), or Pause would turn into Play again.
    if (/^(up|down)$/.test(key)) this.dwell.clear();
    else this.quietUntil = now + 500;
    if (!key) { this.pressPage(); return; }
    this.act(key);
  }

  /** Also for a click or a key on one of our own buttons. */
  act(key) {
    if (key.startsWith('tile ')) {
      const item = this.state.picker?.items[Number(key.slice(5))];
      this.closePicker();
      item?.run?.();
      return;
    }
    if (key === 'close') this.closePicker();
    else if (key === 'up') scrollStep(-1);
    else if (key === 'down') scrollStep(1);
    else if (key === 'back') goBack();
    else if (key === 'play') playOrPause().then(() => this.set({ playing: this.playing() }));
    else if (key === 'rest') { this.forget(); this.set({ phase: 'rest', picker: null }); }
    else if (key === 'wake' || key === 'begin') { this.forget(); this.stayed(); this.set({ phase: 'on' }); }
    else if (key === 'straighten') this.begin('go');
    else if (key === 'teach') this.begin('teach');
    else if (key === 'menu') this.openPicker('menu', this.menuItems?.() || []);
  }

  // Raised eyebrows are meant; looking for a while may just be reading. So by
  // looking alone it always asks which one, and that is also when it is unsure.
  pressPage() {
    const [x, y] = this.resting.at || this.at;
    const found = targetsNear(x, y, this.reach);
    this.near = [];
    if (!found.length) return;
    const clear = found[0].away === 0 && (found.length === 1 || found[1].away > this.reach * 0.6);
    if (this.options().press === 'brow' && clear) { this.pressOne(found[0]); return; }
    this.openPicker('page', found.map((f) => ({ name: f.name, picture: f.picture, run: () => this.pressOne(f) })));
  }

  pressOne({ el, name, rect }) {
    // The page may have drawn it anew in the meantime.
    const now = el.isConnected ? el
      : targetsNear(rect.left + rect.width / 2, rect.top + rect.height / 2, 60).find((f) => f.name === name)?.el;
    if (now) press(now);
  }

  openPicker(kind, items) { this.pastSince = null; this.stayed(); this.set({ picker: { kind, items } }); }

  closePicker() { this.stayed(); this.resting.clear(); this.near = []; this.dwell.clear(); this.set({ picker: null }); }
}
