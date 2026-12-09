/**
 * Home feed tabs addressed from the URL (/?tab=...). The ids are the Home
 * section keys (page/HomeGrouped); the other names are the retired standalone
 * feed pages (/trend, /home-feed, /follow-feed, /new, /firstupload), which now
 * redirect here, plus a spelled-out "for you" for the renamed first tab.
 */
const ALIASES = {
  discover: 'discover',
  foryou: 'discover',
  'for-you': 'discover',
  home: 'home',
  following: 'home',
  follow: 'home',
  trending: 'home',
  interests: 'interests',
  new: 'new',
};

/**
 * The Home section key a `?tab=` value asks for, or null for "no preference"
 * (the remembered tab then applies). Trending is the second tab only for a
 * signed-out visitor; signed in, that tab is the follow feed, so trending falls
 * to the first tab instead.
 */
export function resolveHomeTab(value, { authenticated = false } = {}) {
  const k = String(value || '').trim().toLowerCase();
  if (!k) return null;
  if (k === 'trending' && authenticated) return 'discover';
  return ALIASES[k] || null;
}

/** "/?tab=<tab>" with the other query params of `search` kept (utm and the like). */
export function homeTabPath(tab, search = '') {
  const params = new URLSearchParams(search);
  params.set('tab', tab);
  return `/?${params.toString()}`;
}

/** Builds the follow feed request: "newest" asks the checker for date order. */
export function followFeedQuery(sort) {
  return sort === 'newest' ? '&chrono=1' : '';
}
