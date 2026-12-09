import { create } from 'zustand';

/**
 * Information offered as a toast (utils/offerToast.js) also waits in the bell
 * (owner 2026-12-08), so several that arrive together can be opened one after
 * the other: "We shipped an update", the points intro, the witness vote check,
 * linking social profiles, picking interests.
 *
 * Kept for this page load only, newest first. An offer leaves the list when it
 * is opened (from the toast or the bell), when it is removed in the bell, or
 * when the component that made it goes away (a sign-out). The bell's dot lights
 * for an offer it has not shown yet.
 *
 * An offer: { id, title, description, icon (Material Symbol name), open() }.
 */
export const useOffers = create((set) => ({
  offers: [],
  seen: new Set(),
  add: (offer) => set((s) => ({ offers: [offer, ...s.offers.filter((o) => o.id !== offer.id)] })),
  remove: (id) => set((s) => (s.offers.some((o) => o.id === id) ? { offers: s.offers.filter((o) => o.id !== id) } : s)),
  markSeen: () => set((s) => ({ seen: new Set([...s.seen, ...s.offers.map((o) => o.id)]) })),
}));

export const addOffer = (offer) => useOffers.getState().add(offer);
export const removeOffer = (id) => useOffers.getState().remove(id);

/** Open an offer: it leaves the list and its popup shows. */
export function openOffer(id) {
  const offer = useOffers.getState().offers.find((o) => o.id === id);
  if (!offer) return;
  removeOffer(id);
  offer.open();
}
