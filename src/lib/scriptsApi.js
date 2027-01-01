import axios from 'axios';
import { CHECKER_URL } from '../utils/config';
import { pointsAuthHeaders } from '../utils/pointsApi';
import { creatorKey } from '../utils/creatorSettings';
import { fetchSessionVouch } from './sessionVouch';

/**
 * The checker's /scripts routes (Scripts: ideas, scripts, shot lists and
 * storyboards; lib/scriptsModel.js has the shapes). Every call goes as the
 * signed-in account, with the session vouch our API hands out
 * (utils/pointsApi.js pointsAuthHeaders, the X-Points-* headers), to the main
 * checker (CHECKER_URL; utils/checkerHost.js keeps /scripts there): projects are
 * private, so there is no public part.
 *
 * Every login type: a Hive account (Keychain, PeakVault, HiveAuth, Ledger,
 * HiveSigner, Butter Auth) goes as its name; a warm-up account as `~handle`
 * (scriptsAccount). A call the person started (`interactive`, every write) may
 * have a wallet login whose server session is gone sign in once; HiveSigner
 * trades its token for one, Butter Auth has its own.
 *
 * Errors are ScriptsApiError with `status` and `code` from the server
 * ({ message, code }): session 401, not_found 404, forbidden 403, invalid 400
 * (+ `field`), stale 409 (+ `current`, the part as stored now), limit 409
 * (+ `limit`), too_many 429. No answer at all is code 'network'.
 */

const TIMEOUT_MS = 15000;
const WARMUP_REUSE_MS = 20 * 3600 * 1000;

/** Who Scripts calls go as: the Hive account, else a warm-up user's `~handle`, else null. */
export const scriptsAccount = (user, incubationHandle) => creatorKey(user, incubationHandle);

// Our API vouches for a warm-up `~handle` only when the page names no account (a
// named vouch is for Hive accounts), so warm-up users get their own day-long one.
let warmupVouch = null;
async function warmupHeaders(user) {
  if (!(warmupVouch && warmupVouch.user === user && Date.now() - warmupVouch.at < WARMUP_REUSE_MS)) {
    const v = await fetchSessionVouch('progress', user);
    if (!v) return null;
    warmupVouch = { ...v, at: Date.now() };
  }
  return {
    'X-Points-User': warmupVouch.user,
    'X-Points-Signature': warmupVouch.signature,
    'X-Points-Timestamp': String(warmupVouch.timestamp),
  };
}

/** The X-Points-* headers for `user`, or null when the session can't be proven. */
export async function scriptsAuthHeaders(user, { interactive = false } = {}) {
  if (!user) return null;
  if (String(user).startsWith('~')) return warmupHeaders(user);
  return pointsAuthHeaders(user, { signIn: interactive });
}

/** Forget the warm-up vouch (tests, logout). */
export function _resetScriptsAuth() { warmupVouch = null; }
const base = () => `${CHECKER_URL}/scripts`;
// The content plan's settings (lib/contentPlan.js), next to Scripts on the checker.
const planBase = () => `${CHECKER_URL}/script-plan`;
const enc = encodeURIComponent;

export class ScriptsApiError extends Error {
  constructor(message, { status = 0, code = 'error', field, current, limit } = {}) {
    super(message || code);
    this.name = 'ScriptsApiError';
    this.status = status;
    this.code = code;
    if (field !== undefined) this.field = field;
    if (current !== undefined) this.current = current;
    if (limit !== undefined) this.limit = limit;
  }
}

async function call(user, method, path = '', data, opts = {}, root = base()) {
  // Writes are always something the person did; reads only when they asked (a retry).
  const interactive = opts.interactive ?? (method !== 'get' && !path.endsWith('/ping'));
  const headers = await scriptsAuthHeaders(user, { interactive });
  if (!headers) throw new ScriptsApiError('No session', { status: 401, code: 'session' });
  try {
    const res = await axios({ method, url: `${root}${path}`, data, headers, timeout: TIMEOUT_MS });
    return res.data;
  } catch (err) {
    const r = err?.response;
    if (!r) throw new ScriptsApiError(err?.message || 'network', { code: 'network' });
    const body = r.data && typeof r.data === 'object' ? r.data : {};
    throw new ScriptsApiError(body.message || `HTTP ${r.status}`, {
      status: r.status,
      code: body.code || (r.status === 401 ? 'session' : r.status === 404 ? 'not_found' : 'error'),
      field: body.field,
      current: body.current,
      limit: body.limit,
    });
  }
}

/** The content plan's settings: { plan: { cadence: { video, short, audio, live }, weekStart, updatedAt } } */
export const getPlan = (user, opts) => call(user, 'get', '', undefined, opts, planBase());
/** Saves { cadence, weekStart } -> { plan } */
export const putPlan = (user, body) => call(user, 'put', '', body, {}, planBase());

/** { mine: [Summary], shared: [Summary] } */
export const listScripts = (user, opts) => call(user, 'get', '', undefined, opts);
/** -> the new Project */
export const createScript = (user, body) => call(user, 'post', '', body);
export const getScript = (user, id, opts) => call(user, 'get', `/${enc(id)}`, undefined, opts);
/** Changed meta fields only (idea merged field by field). -> Project */
export const patchScript = (user, id, patch) => call(user, 'patch', `/${enc(id)}`, patch);
/** part: script | shots | frames | mood; body has `rev`. -> { rev, updatedAt, updatedBy } */
export const putPart = (user, id, part, body) => call(user, 'put', `/${enc(id)}/${part}`, body);
export const deleteScript = (user, id) => call(user, 'delete', `/${enc(id)}`);
/** "I am here, on `part`" -> { metaRev, script, shots, frames, mood, comments, openComments, here } */
export const pingScript = (user, id, part = '') => call(user, 'post', `/${enc(id)}/ping`, { part });

export const listVersions = (user, id) => call(user, 'get', `/${enc(id)}/versions`);
export const getVersion = (user, id, vid) => call(user, 'get', `/${enc(id)}/versions/${enc(vid)}`);
export const saveVersion = (user, id, label) => call(user, 'post', `/${enc(id)}/versions`, { label });

/** -> { collaborators } */
export const setCollaborator = (user, id, name, role) => call(user, 'put', `/${enc(id)}/collaborators`, { user: name, role });
export const removeCollaborator = (user, id, name) => call(user, 'delete', `/${enc(id)}/collaborators/${enc(name)}`);

export const listComments = (user, id) => call(user, 'get', `/${enc(id)}/comments`);
export const addComment = (user, id, target, text) => call(user, 'post', `/${enc(id)}/comments`, { target, text });
export const resolveComment = (user, id, cid, resolved) => call(user, 'patch', `/${enc(id)}/comments/${enc(cid)}`, { resolved });
export const deleteComment = (user, id, cid) => call(user, 'delete', `/${enc(id)}/comments/${enc(cid)}`);
