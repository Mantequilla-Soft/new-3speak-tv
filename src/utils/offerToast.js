import { createElement } from 'react';
import { toastIn } from './toast';
import { Icon } from '../components/v2/Icon';
import { addOffer, removeOffer, useOffers } from '../lib/offers';

/** How long an offer stays up before it goes away by itself (owner 2026-12-08:
 * longer than the 15 s it had, since offers behind the front one in the stack
 * count down too). Sonner pauses it while the stack is hovered or touched. */
export const OFFER_MS = 30000;

/** A press that moved further than this is a swipe, not a tap. */
const TAP_SLOP_PX = 10;

let tapsInstalled = false;
/**
 * A tap anywhere on an offer toast presses its button. One listener for the
 * page, installed with the first offer. The button is not stretched over the
 * toast instead: sonner starts no swipe from a button, so the toast could not
 * be swiped away. A press that moved (a swipe, also one that snapped back) is
 * not a tap; the close button and the button itself handle their own clicks.
 */
export function installOfferTaps(doc = document) {
  if (tapsInstalled || !doc) return;
  tapsInstalled = true;
  let down = null;
  doc.addEventListener('pointerdown', (e) => {
    const toastEl = e.target instanceof Element ? e.target.closest('[data-sonner-toast]') : null;
    // A toast peeking out from behind the front one while the stack is closed:
    // the tap only opens the stack (sonner does that), it does not open the offer.
    const peeking = toastEl?.dataset.expanded === 'false' && toastEl.dataset.front === 'false';
    down = { x: e.clientX, y: e.clientY, peeking };
  }, true);
  doc.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target : null;
    const toastEl = el?.closest('[data-sonner-toast].ts-open');
    if (!toastEl || el.closest('button')) return;
    if (down && (down.peeking || Math.hypot(e.clientX - down.x, e.clientY - down.y) > TAP_SLOP_PX)) return;
    toastEl.querySelector('[data-button]')?.click();
  });
}

/**
 * Information as a toast that opens the full popup on a click (owner
 * 2026-12-08: only a popup that asks for consent may open by itself; one that
 * just tells something is offered as a toast first). Several that arrive
 * together stack as a deck (owner 2026-12-08, the <Toaster/> in App.jsx): the
 * newest in front, the others peeking out under it; hovering or tapping the
 * stack spreads it out. Each has enough of its content in `description` to say
 * what it is about.
 *
 * A tap anywhere on the toast opens it (installOfferTaps), a swipe or the close
 * button sends it away. The offer also waits in the bell (lib/offers.js) until it is
 * opened, so it can still be reached after the toast is gone.
 *
 * `onOpen` runs on a click, here or in the bell. `onGone` runs once when the
 * toast goes away unclicked, with `how` = 'dismissed' (the close button or a
 * swipe) or 'timeout' (it ran out).
 *
 * @param {string} category toast category (utils/toast.js), for its tone
 * @param {object} offer id, title, description, icon (Material Symbol name),
 *   label (the button), onOpen, onGone
 * @returns sonner's toast id
 */
export function offerToast(category, {
  id, title, description, icon, label, onOpen, onGone, duration = OFFER_MS,
}) {
  let settled = false; // clicked, or already gone: the rest is a no-op
  const gone = (how) => () => {
    if (settled) return;
    settled = true;
    onGone?.(how);
  };
  if (typeof document !== 'undefined') installOfferTaps(document);
  addOffer({ id, title, description, icon, open: onOpen });
  const show = () => toastIn(category)(title, {
    id,
    duration,
    closeButton: true,
    className: 'ts-open',
    icon: createElement(Icon, { name: icon, size: 24 }),
    description,
    action: { label, onClick: () => { settled = true; removeOffer(id); onOpen(); } },
    onDismiss: gone('dismissed'),
    onAutoClose: gone('timeout'),
  });
  // Nothing pops up over a video in fullscreen, where toasts now show (the
  // player's action row raises them there, utils/portalDocument InFullscreen).
  // The offer is in the bell already; its toast waits until fullscreen ends,
  // and stays away if the offer was opened or withdrawn meanwhile.
  if (typeof document !== 'undefined' && inFullscreen(document)) {
    const later = () => {
      if (inFullscreen(document)) return;
      document.removeEventListener('fullscreenchange', later);
      if (useOffers.getState().offers.some((o) => o.id === id)) show();
    };
    document.addEventListener('fullscreenchange', later);
    return id;
  }
  return show();
}

// An element in fullscreen (the video player); the whole page in fullscreen is no video.
function inFullscreen(doc) {
  const fs = doc.fullscreenElement;
  return !!fs && fs !== doc.documentElement && fs !== doc.body;
}

/** The component that made the offer is going away: take it out of the bell too. */
export const withdrawOffer = (id) => removeOffer(id);
