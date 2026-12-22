// Helper score: how much higher an account's own videos rank because it helps
// OTHER creators (long comments written on 3Speak, remixes, boosts and tags on
// their posts, last 30 days). The checker works it out (services/helperScore.js)
// and serves one account's score at GET /helper/:username. The profile menu shows
// it beside the points.
import { useEffect, useState } from 'react';
import { CHECKER_URL } from '../utils/config';

const TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // username → { at, data }

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * One account's helper score, or null: no name, a checker without the route
 * (an older one), the score switched off, or any failure. Never throws.
 */
export async function fetchHelperScore(username) {
  const name = String(username || '').trim().toLowerCase().replace(/^@/, '');
  if (!name || !CHECKER_URL) return null;
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  try {
    const res = await fetch(`${CHECKER_URL}/helper/${encodeURIComponent(name)}`);
    if (!res.ok) return null;
    const body = await res.json();
    if (!body || body.success === false || body.enabled === false) return null;
    const data = {
      percent: num(body.percent),
      maxPercent: num(body.max_percent, 33) || 33,
      days: num(body.window_days, 30) || 30,
      helped: num(body.helped),
      comments: num(body.comments),
      remixes: num(body.remixes),
      boosts: num(body.boosts),
      tags: num(body.tags),
    };
    cache.set(name, { at: Date.now(), data });
    return data;
  } catch {
    return null;
  }
}

/**
 * React: `{ helper, loading }` for `username`. `helper` is null while loading or
 * when unknown; `loading` is true until the first answer (or failure) is in, so
 * the wallet card can hold its place meanwhile.
 */
export function useHelperScoreStatus(username) {
  // Kept with the name it belongs to, so another account never shows a stale score.
  const [state, setState] = useState({ user: null, data: null });
  useEffect(() => {
    if (!username) return undefined;
    let gone = false;
    fetchHelperScore(username).then((data) => { if (!gone) setState({ user: username, data }); });
    return () => { gone = true; };
  }, [username]);
  const read = !!username && state.user === username;
  return { helper: read ? state.data : null, loading: !!username && !read };
}

/** React: the helper score of `username` (null while loading or when unknown). */
export function useHelperScore(username) {
  return useHelperScoreStatus(username).helper;
}

/** Test hook: forget cached scores. */
export function clearHelperScoreCache() { cache.clear(); }
