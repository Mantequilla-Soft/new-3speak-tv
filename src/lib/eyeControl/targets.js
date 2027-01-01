/**
 * What can be pressed near a place on the page, and pressing it.
 *
 * Eyes are read to within a finger's width or two, much less exactly than a
 * mouse. So nothing here asks "what is under the point" but "what is around it";
 * the person then picks from large tiles (components/EyeControl).
 */
const PRESSABLE = 'a[href],button,input,select,textarea,summary,[role="button"],[role="tab"],[role="menuitem"],[role="menuitemradio"],[role="option"],[role="radio"],[role="checkbox"],[role="switch"],[role="link"],[contenteditable="true"]';
const OWN = '[data-eye-control]';
const TYPING = 'textarea,select,[contenteditable="true"],input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([type="range"])';

const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 90);

// The text a person sees. Icons are words in our icon font ("play_arrow") and
// sit in aria-hidden, like everything else that is only decoration.
function textOf(el) {
  let out = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.nodeValue;
    else if (n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true' && !n.classList.contains('material-symbols-rounded')) out += ` ${textOf(n)} `;
  }
  return out;
}

// "0:22 My video": the length on a card's picture is no name.
const noLength = (s) => s.replace(/^(\d+:)+\d\d (?=\S)/, '');

export function nameOf(el) {
  const by = el.getAttribute('aria-labelledby');
  return tidy(el.getAttribute('aria-label'))
    || tidy(by && by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent).join(' '))
    || tidy(el.labels?.[0] && textOf(el.labels[0]))
    || noLength(tidy(textOf(el))) || tidy(el.getAttribute('title')) || tidy(el.getAttribute('placeholder'))
    || tidy([...el.querySelectorAll('img[alt]')].map((i) => i.alt).find(Boolean));
}

const off = (el) => el.disabled || el.getAttribute('aria-disabled') === 'true' || !!el.closest('[inert]');
const gap = (r, x, y) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));

// The silent clips on cards, in the Spotlight and over a seek bar are decoration.
const isPreview = (v) => v.disablePictureInPicture || v.closest('[aria-hidden="true"]');

/** The large video that is on screen now, or null. */
export function bigVideo(doc = document) {
  const { innerWidth: W, innerHeight: H } = doc.defaultView;
  let best = null, most = 0;
  for (const v of doc.querySelectorAll('video')) {
    if (v.closest(OWN) || !(v.currentSrc || v.srcObject) || isPreview(v)) continue;
    const r = v.getBoundingClientRect();
    const seen = Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0));
    if (r.width >= 200 && seen > most) { most = seen; best = v; }
  }
  return best;
}

/**
 * Everything pressable within `reach` pixels of (x, y), nearest first, each
 * thing once: [{ el, name, rect, away, picture }]. Looks at what is really on
 * top there, so nothing behind an open window is offered. Looking at a playing
 * video is watching, not pressing: over a large video only what is close counts.
 */
export function targetsNear(x, y, reach, { max = 6, doc = document } = {}) {
  const video = bigVideo(doc), vr = video?.getBoundingClientRect();
  const watching = vr && gap(vr, x, y) === 0;
  const near = watching ? reach * 0.55 : reach;
  const found = new Map();
  const steps = 4;
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const px = x + (i / steps) * near, py = y + (j / steps) * near;
      const el = doc.elementFromPoint(px, py)?.closest?.(PRESSABLE);
      if (!el || found.has(el) || el.closest(OWN) || off(el)) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      // The player's own "tap anywhere" layer is the video, not a button.
      if (watching && rect.width * rect.height > vr.width * vr.height * 0.4) continue;
      const name = nameOf(el);
      if (!name) continue;
      found.set(el, { el, name, rect, away: gap(rect, x, y), picture: el.querySelector('img')?.currentSrc || null });
    }
  }
  // A card's picture and its title lead to the same page: keep one, with the
  // picture of the one and the longer name.
  const list = [], byPlace = new Map();
  for (const t of [...found.values()].sort((a, b) => a.away - b.away || a.rect.width * a.rect.height - b.rect.width * b.rect.height)) {
    const place = t.el.tagName === 'A' ? `to ${t.el.href}` : `at ${t.name} ${Math.round(t.rect.top)}`;
    const same = byPlace.get(place);
    if (same) {
      if (t.name.length > same.name.length) same.name = t.name;
      same.picture ||= t.picture;
    } else {
      byPlace.set(place, t);
      list.push(t);
    }
  }
  return list.slice(0, max);
}

/** Presses it the way a mouse would, so menus that react to the button going down work too. */
export function press(el) {
  const doc = el.ownerDocument, win = doc.defaultView;
  const r = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const Pointer = win.PointerEvent || win.MouseEvent;
  el.dispatchEvent(new Pointer('pointerdown', { ...at, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new win.MouseEvent('mousedown', at));
  el.focus?.({ preventScroll: true });
  el.dispatchEvent(new Pointer('pointerup', { ...at, pointerType: 'mouse', isPrimary: true }));
  el.dispatchEvent(new win.MouseEvent('mouseup', at));
  if (!el.matches(TYPING)) el.click();
}

const dialogOpen = (doc) => [...doc.querySelectorAll('[data-dialog]')].some((d) => d.getClientRects().length > 0);
const key = (doc, name) => doc.body.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

/** Up (-1) or down (1): the next short, or most of a screen of whatever scrolls in the middle. */
export function scrollStep(dir, doc = document) {
  const win = doc.defaultView;
  if (/^\/shorts\/?$/.test(win.location.pathname) && !dialogOpen(doc)) {
    doc.activeElement?.blur?.();
    key(doc, dir > 0 ? 'ArrowDown' : 'ArrowUp');
    return;
  }
  let el = doc.elementFromPoint(win.innerWidth / 2, win.innerHeight / 2);
  for (; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
    const room = dir > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 4 : el.scrollTop > 4;
    if (room && /auto|scroll/.test(win.getComputedStyle(el).overflowY)) break;
  }
  const box = el && el !== doc.body && el !== doc.documentElement ? el : doc.scrollingElement;
  box?.scrollBy({ top: dir * 0.65 * Math.min(box.clientHeight, win.innerHeight), behavior: 'smooth' });
}

/** Closes the window that is open, else goes one page back. */
export function goBack(doc = document) {
  if (dialogOpen(doc)) key(doc, 'Escape');
  else doc.defaultView.history.back();
}

/** Plays or pauses the large video on screen. False when the browser refused to play. */
export async function playOrPause(doc = document) {
  const v = bigVideo(doc);
  if (!v) return false;
  if (!v.paused) { v.pause(); return true; }
  try { await v.play(); return true; } catch { return false; }
}
