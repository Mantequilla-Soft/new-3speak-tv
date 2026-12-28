// The tabs of the Shorts feed (page/Short.jsx): Discover, My interests, Ideas.
// The feed keeps the open one in the store (shortsFeedMode), not in the address.

export const SHORTS_FEED_TABS = ['discover', 'interests', 'ideas'];

// Fired by the top bar's Shorts menu (components/nav/Nav.jsx) while the Shorts
// feed is open, with the tab to show; the page switches to it.
export const SHORTS_FEED_EVENT = '3speak:shorts-feed';

/**
 * The feed tab the top bar's Shorts menu asked for, or null when it is the one
 * already showing (that stays as it is) or not a tab at all. Any stored mode
 * other than My interests or Ideas shows Discover.
 */
export function feedToSwitchTo(mode, current) {
  if (!SHORTS_FEED_TABS.includes(mode)) return null;
  const showing = current === 'interests' || current === 'ideas' ? current : 'discover';
  return mode === showing ? null : mode;
}
