/**
 * The per-feed "Watched videos" filter on Home's For you and Following tabs.
 *
 * "Hide watched videos" in Settings is the default for every feed. These two tabs
 * carry a filter beside them that overrides it for that one feed only, in either
 * direction: "Show watched" on Following while Settings hides them, or "Hide
 * watched" on For you while Settings shows them. The choice is kept in the app
 * store (`feedSeen`), so the next visit opens on it, and it is dropped again when
 * the Settings switch itself changes (store.setHideWatched).
 */

// The Home sections that have the filter, by section key.
export const SEEN_FILTER_FEEDS = ['discover', 'home'];

/**
 * Should `feed` hide videos the viewer already watched? The feed's own choice if
 * it has one, else the Settings switch.
 * @param {{ hideWatched?: boolean, feedSeen?: Record<string, 'show'|'hide'> }} state
 * @param {string} feed a Home section key ('discover', 'home')
 */
export function hideSeenIn(state, feed) {
  const choice = state?.feedSeen?.[feed];
  if (choice === 'show') return false;
  if (choice === 'hide') return true;
  return !!state?.hideWatched;
}

/**
 * The next `feedSeen` after picking `value` for `feed`. A pick that matches the
 * Settings switch is not an override, so it is removed rather than stored.
 */
export function nextFeedSeen(state, feed, value) {
  const next = { ...(state?.feedSeen || {}) };
  if (!SEEN_FILTER_FEEDS.includes(feed)) return next;
  const wantHide = value === 'hide';
  if (wantHide === !!state?.hideWatched) delete next[feed];
  else next[feed] = wantHide ? 'hide' : 'show';
  return next;
}
