import { createElement } from 'react';
import { toastIn } from './toast';
import { Icon } from '../components/v2/Icon';
import { addOffer, removeOffer } from '../lib/offers';

/** How long an offer stays up before it goes away by itself. */
export const OFFER_MS = 15000;

/**
 * Information as a toast that opens the full popup on a click (owner
 * 2026-12-08: only a popup that asks for consent may open by itself; one that
 * just tells something is offered as a toast first). Several that arrive
 * together stack open (the <Toaster/> in App.jsx shows them all), each with
 * enough of its content in `description` to say what it is about.
 *
 * The whole toast is the click target (toast.css `.ts-open`), with a close
 * button on top. The offer also waits in the bell (lib/offers.js) until it is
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
  addOffer({ id, title, description, icon, open: onOpen });
  return toastIn(category)(title, {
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
}

/** The component that made the offer is going away: take it out of the bell too. */
export const withdrawOffer = (id) => removeOffer(id);
