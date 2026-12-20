import axios from 'axios';
import { CHECKER_URL } from '../utils/config';
import { pointsAuthHeaders } from '../utils/pointsApi';

/**
 * The checker's /scripts routes (Scripts: ideas, scripts, shot lists and
 * storyboards; lib/scriptsModel.js has the shapes). Every call goes as the
 * signed-in account, with the session vouch our API hands out
 * (utils/pointsApi.js pointsAuthHeaders, the X-Points-* headers), to the main
 * checker (CHECKER_URL): projects are private, so there is no public part.
 *
 * Errors are ScriptsApiError with `status` and `code` from the server
 * ({ message, code }): session 401, not_found 404, forbidden 403, invalid 400
 * (+ `field`), stale 409 (+ `current`, the part as stored now), limit 409
 * (+ `limit`), too_many 429. No answer at all is code 'network'.
 */

const TIMEOUT_MS = 15000;
const base = () => `${CHECKER_URL}/scripts`;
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

async function call(user, method, path = '', data) {
  const headers = await pointsAuthHeaders(user);
  if (!headers) throw new ScriptsApiError('No session', { status: 401, code: 'session' });
  try {
    const res = await axios({ method, url: `${base()}${path}`, data, headers, timeout: TIMEOUT_MS });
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

/** { mine: [Summary], shared: [Summary] } */
export const listScripts = (user) => call(user, 'get');
/** -> the new Project */
export const createScript = (user, body) => call(user, 'post', '', body);
export const getScript = (user, id) => call(user, 'get', `/${enc(id)}`);
/** Changed meta fields only (idea merged field by field). -> Project */
export const patchScript = (user, id, patch) => call(user, 'patch', `/${enc(id)}`, patch);
/** part: script | shots | frames; body has `rev`. -> { rev, updatedAt, updatedBy } */
export const putPart = (user, id, part, body) => call(user, 'put', `/${enc(id)}/${part}`, body);
export const deleteScript = (user, id) => call(user, 'delete', `/${enc(id)}`);
/** "I am here, on `part`" -> { metaRev, script, shots, frames, comments, openComments, here } */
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
