/**
 * Where 3Speak Points live: the checker (CHECKER_URL), unless
 * VITE_POINTS_API_URL names another server. Live streams stay on the hangouts
 * server (the room SDK talks to it); every points call of the site goes here.
 *
 * Who is asking is the session vouch our API hands out without a wallet
 * prompt (lib/podcastProgress.js sessionVouch, the same one listening progress
 * and the bell use), sent as the X-Points-* headers below. There is no points
 * session to open any more.
 */

const trim = (u) => String(u || '').replace(/\/+$/, '');

/**
 * The points server's base URL, without a trailing slash. Read at call time,
 * so tests can stub the env. The checker default is the same as
 * utils/config.js CHECKER_URL (read here directly: no import of config, so
 * test mocks of config need not know about points).
 */
export function pointsApiBase() {
  return trim(import.meta.env.VITE_POINTS_API_URL)
    || trim(import.meta.env.VITE_CHECKER_URL)
    || 'https://checker.3speak.tv';
}

// Loaded on first use (once, shared by concurrent callers): the many modules
// that only need the base URL do not pull in the progress store.
let vouchModule = null;
const loadVouch = () => (vouchModule ??= import('../lib/podcastProgress')
  .catch((err) => { vouchModule = null; throw err; }));

const loadWallet = () => import('../hive-api/aioha');

/**
 * The headers that say who `user` is to the points server (the checker's
 * utils/pointsAuth.js), or null when the session can't be proven (signed out,
 * another account, our API down). Never asks the wallet, unless `signIn`: then,
 * with no session our API can prove for `user` (a wallet login whose sign-in
 * cookie expired, or belongs to the account used before a switch), the wallet
 * signs in once (establishWalletSession) and the vouch is asked for again. Only
 * for something the user started, like sending or spending points.
 */
export async function pointsAuthHeaders(user, { signIn = false } = {}) {
  if (!user) return null;
  let v;
  try {
    const vouchApi = await loadVouch();
    v = await vouchApi.sessionVouch(user);
    if (!v?.signature && signIn) {
      const { establishWalletSession } = await loadWallet();
      if (await establishWalletSession(user)) {
        vouchApi.forgetFailedVouch?.(user);
        v = await vouchApi.sessionVouch(user);
      }
    }
  } catch {
    return null; // the chunk did not load (offline): no vouch this time
  }
  if (!v?.signature) return null;
  return {
    'X-Points-User': v.user,
    'X-Points-Signature': v.signature,
    'X-Points-Timestamp': String(v.timestamp),
  };
}

/**
 * A signed-in request on the points server as `user`: resolves the JSON body,
 * or throws an Error with the server's message (`code`, `status` on it; code
 * 'session' when no vouch could be had).
 */
export async function pointsAuthedFetch({ user, path, method = 'GET', body, signIn = false }) {
  const auth = await pointsAuthHeaders(user, { signIn });
  if (!auth) throw Object.assign(new Error('session'), { code: 'session' });
  const res = await fetch(`${pointsApiBase()}${path}`, {
    method,
    headers: { ...auth, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json?.message || `Failed (${res.status})`), { code: json?.code, status: res.status });
  return json;
}

/** Tell every points view that a balance changed (a transfer, a promotion). */
export const POINTS_CHANGED = 'points:changed';
export function notifyPointsChanged() {
  try { window.dispatchEvent(new Event(POINTS_CHANGED)); } catch { /* no window */ }
}
