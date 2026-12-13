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
const loadSessionVouch = () => import('../lib/sessionVouch');

/**
 * The headers that say who `user` is to the points server (the checker's
 * utils/pointsAuth.js), or null when the session can't be proven (signed out,
 * another account, our API down). Never asks the wallet, unless `signIn`: then,
 * with no session our API can prove for `user` (a wallet login whose sign-in
 * cookie expired, or belongs to the account used before a switch), the wallet
 * signs in once (establishWalletSession) and the vouch is asked for again. Only
 * for something the user started, like sending or spending points.
 *
 * `spend`: for a request that spends or sends points, a fresh spend vouch (good
 * for 15 minutes on the checker, utils/pointsAuth.js requirePointsSpender)
 * instead of the day-long one. Should our API not give one, the day-long vouch
 * goes instead; the checker takes that only while POINTS_SPEND_PROOF is 'log'.
 */
export async function pointsAuthHeaders(user, { signIn = false, spend = false } = {}) {
  if (!user) return null;
  let vouchApi;
  try {
    vouchApi = await loadVouch();
  } catch {
    return null; // the chunk did not load (offline): no vouch this time
  }
  // One wallet sign-in at most, and only for something the user started.
  let triedSignIn = false;
  const signInOnce = async () => {
    if (triedSignIn || !signIn) return false;
    triedSignIn = true;
    try {
      const { establishWalletSession } = await loadWallet();
      if (!(await establishWalletSession(user))) return false;
    } catch {
      return false;
    }
    try { vouchApi.forgetFailedVouch?.(user); } catch { /* the next ask goes to the API anyway */ }
    return true;
  };
  const ask = async (get) => {
    try {
      const v = await get();
      return v?.signature ? v : null;
    } catch {
      return null;
    }
  };
  const spendVouch = () => ask(async () => (await loadSessionVouch()).fetchSessionVouch('spend', user, { named: true }));
  const dayVouch = () => ask(() => vouchApi.sessionVouch(user));

  let v = null;
  if (spend) {
    v = await spendVouch();
    if (!v && await signInOnce()) v = await spendVouch();
  }
  if (!v) v = await dayVouch();
  if (!v && await signInOnce()) v = await dayVouch();
  if (!v) return null;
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
/**
 * The day-long vouch headers when `auth` carries another vouch (a spend vouch),
 * else null. For reads that follow a spend, and for sending a spend once more to
 * a points server that does not take the spend vouch yet (it answers 401).
 */
export async function dayVouchBesides(user, auth) {
  const day = await pointsAuthHeaders(user);
  return day && day['X-Points-Signature'] !== auth?.['X-Points-Signature'] ? day : null;
}

export async function pointsAuthedFetch({ user, path, method = 'GET', body, signIn = false, spend = false }) {
  const auth = await pointsAuthHeaders(user, { signIn, spend });
  if (!auth) throw Object.assign(new Error('session'), { code: 'session' });
  const send = (headers) => fetch(`${pointsApiBase()}${path}`, {
    method,
    headers: { ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let res = await send(auth);
  if (spend && res.status === 401) {
    const day = await dayVouchBesides(user, auth);
    if (day) res = await send(day);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json?.message || `Failed (${res.status})`), { code: json?.code, status: res.status });
  return json;
}

/** Tell every points view that a balance changed (a transfer, a promotion). */
export const POINTS_CHANGED = 'points:changed';
export function notifyPointsChanged() {
  try { window.dispatchEvent(new Event(POINTS_CHANGED)); } catch { /* no window */ }
}
