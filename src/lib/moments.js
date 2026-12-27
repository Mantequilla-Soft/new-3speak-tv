/**
 * Moments: a part of a video somebody saved ("Save this part" in the player), with
 * one line on why it is worth watching, in a named stash others can follow.
 *
 * A moment is a Hive comment under the video, so votes, replies and payouts are
 * Hive's own. It is a timed comment like any other (parentTimestamp, the
 * "replied to 14:20" line, and under it the player at that second for other Hive
 * sites: utils/timestamps.js momentPlayerUrl), plus
 *
 *   json_metadata['3speak'].moment = { start, end, stash }
 *
 * The checker reads it back from Hive and lists it (3speakchecks utils/moments.js,
 * routes/moments.js); the limits and `stashKey` are the same there.
 */
import axios from 'axios';
import { CHECKER_URL } from '../utils/config';
import { useAppStore } from './store';
import { pointsAuthHeaders } from '../utils/pointsApi';
import { getHiveClient } from '../utils/hiveNode';
import { commentWithAioha } from '../hive-api/aioha';
import { formatStamp, momentPlayerUrl, watchTimeUrl } from '../utils/timestamps';
import { watchPath } from '../utils/urls';

export const MIN_SECONDS = 3;
export const MAX_SECONDS = 120;
export const DEFAULT_SECONDS = 30;
export const MAX_NOTE = 200;
export const MAX_STASH = 40;
const MOMENT_APP = '3speak/moment';

/** A stash name as shown: one line, single spaces, at most MAX_STASH characters. */
export function cleanStash(name) {
  return typeof name === 'string' ? [...name.replace(/\s+/g, ' ').trim()].slice(0, MAX_STASH).join('').trim() : '';
}

/** The stash's address, letters and digits of any language: "Creator tips!" -> "creator-tips"; '' = no name. */
export function stashKey(name) {
  return cleanStash(name).normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export const cleanNote = (note) => [...String(note || '').replace(/\s+/g, ' ').trim()].slice(0, MAX_NOTE).join('').trim();

const whole = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** What "Save this part" starts with: the last 30 seconds before `currentTime`. */
export function defaultRange(currentTime, duration) {
  const total = whole(duration);
  const now = Math.min(whole(currentTime), total || Infinity);
  // Too close to the start for a part that ends here: the first 30 seconds.
  const end = now >= MIN_SECONDS ? now : Math.min(DEFAULT_SECONDS, total || DEFAULT_SECONDS);
  return { start: Math.max(0, end - DEFAULT_SECONDS), end };
}

/** The stretch of the video the handles move in: a minute and a half each side of the part. */
export function trimWindow({ start, end }, duration) {
  const total = whole(duration);
  return { from: Math.max(0, start - 90), to: Math.max(end, Math.min(total || end + 90, end + 90)) };
}

/** Move one handle to `value`; the other one follows when the part gets too short or too long. */
export function moveHandle(range, handle, value, { from, to }) {
  const v = Math.min(to, Math.max(from, Math.round(Number(value) || 0)));
  if (handle === 'start') {
    const start = Math.min(v, to - MIN_SECONDS);
    return { start, end: Math.min(to, Math.max(start + MIN_SECONDS, Math.min(range.end, start + MAX_SECONDS))) };
  }
  const end = Math.max(v, from + MIN_SECONDS);
  return { start: Math.max(from, Math.min(end - MIN_SECONDS, Math.max(range.start, end - MAX_SECONDS))), end };
}

/** What is said in the part (transcript lines that overlap it), as one text of whole words up to `max`; '' when nothing is. */
export function wordsIn(cues, { start, end }, max = Infinity) {
  const text = (Array.isArray(cues) ? cues : [])
    .filter((c) => c && c.end > start && c.start < end)
    .map((c) => String(c.text || '').trim()).filter(Boolean).join(' ');
  return text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : text;
}

/** The comment a moment is posted as: { permlink, body, metadata }. */
export function momentComment({ author, permlink, start, end, note, stash, now = Date.now() }) {
  return {
    // As every comment on the site: re-<parent>-<time>, inside Hive's 255 characters.
    permlink: `${`re-${permlink}`.slice(0, 230).replace(/-+$/, '')}-${now}`,
    body: `${cleanNote(note)}\n<br><sup>replied to [${formatStamp(start)}](${watchTimeUrl(author, permlink, start)}) on [3speak.tv](https://3speak.tv)</sup>\n\n${momentPlayerUrl(author, permlink, start)}`,
    metadata: {
      app: MOMENT_APP,
      format: 'markdown',
      tags: ['3speak', 'moment'],
      parentTimestamp: start,
      '3speak': { moment: { start, end, stash: cleanStash(stash) } },
    },
  };
}

/** The moment block of a comment's json_metadata (object or string), or null. */
export function momentOfMeta(meta) {
  let jm = meta;
  if (typeof jm === 'string') { try { jm = JSON.parse(jm || '{}'); } catch { return null; } }
  const m = jm?.['3speak']?.moment;
  const stash = cleanStash(m?.stash);
  return m && stashKey(stash) && Number.isFinite(m.start) && Number.isFinite(m.end) && m.end > m.start
    ? { start: m.start, end: m.end, stash } : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Saves the checker has not confirmed yet (the tab was closed, the network was gone):
// kept in this browser and finished by retryPending the next time Moments is used.
const PENDING_KEY = 'moments.pending';
const pendingList = () => {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]');
    return Array.isArray(list) ? list.filter((p) => p?.author && p?.permlink) : [];
  } catch { return []; }
};
const setPending = (author, permlink, on) => {
  const rest = pendingList().filter((p) => p.author !== author || p.permlink !== permlink);
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(on ? [...rest, { author, permlink }].slice(-20) : rest)); } catch { /* storage off */ }
};

/**
 * Tell the checker about a comment just posted or edited. It reads the comment
 * from Hive, which takes a few seconds to answer with a fresh one (404 / 409
 * with `retry`). After an edit the old text is readable meanwhile, which looks like
 * a success: `waitMs` first. Never throws; true when the checker has it.
 */
export async function registerMoment(author, permlink, { expect, attempts = 6, delayMs = 3000, waitMs = 0 } = {}) {
  if (!expect) setPending(author, permlink, true);
  if (waitMs) await sleep(waitMs);
  for (let i = 0; i < attempts; i += 1) {
    if (i) await sleep(delayMs);
    try {
      const { data } = await axios.post(`${CHECKER_URL}/moments/register`, { author, permlink, ...(expect ? { expect } : {}) }, { timeout: 15000 });
      setPending(author, permlink, false);
      return data?.success === true;
    } catch (err) {
      const status = err?.response?.status;
      // A clear no: asking again later would not change it.
      if (!err?.response?.data?.retry && status && status < 500) { setPending(author, permlink, false); return false; }
    }
  }
  return false;
}

/** Finish what an earlier visit could not. True when anything new was listed. */
export async function retryPending() {
  const done = await Promise.all(pendingList().map((p) => registerMoment(p.author, p.permlink, { attempts: 1 })));
  return done.some(Boolean);
}

/** Post the moment. Resolves to { author, permlink, body, metadata, stash, listed }; `listed` settles once the checker has it. */
export async function saveMoment({ user, author, permlink, start, end, note, stash }) {
  const c = momentComment({ author, permlink, start, end, note, stash });
  const result = await commentWithAioha(author, permlink, c.permlink, '', c.body, c.metadata);
  if (!result?.success) throw new Error('rejected');
  rememberStash(user, stash);
  return { author: user, ...c, stash: cleanStash(stash), listed: registerMoment(user, c.permlink) };
}

/** Take a moment out of its stash. The comment stays under the video, as a plain timed comment. */
export async function removeMoment(user, permlink) {
  const post = await getHiveClient().call('condenser_api', 'get_content', [user, permlink]);
  if (!post?.author) throw new Error('not_found');
  let meta = {};
  try { meta = typeof post.json_metadata === 'string' ? JSON.parse(post.json_metadata || '{}') : (post.json_metadata || {}); } catch { /* start clean */ }
  const { moment: _gone, ...rest } = meta['3speak'] || {};
  const next = { ...meta, tags: (Array.isArray(meta.tags) ? meta.tags : []).filter((x) => x !== 'moment') };
  if (Object.keys(rest).length) next['3speak'] = rest; else delete next['3speak'];
  const result = await commentWithAioha(post.parent_author, post.parent_permlink, permlink, post.title || '', post.body, next);
  if (!result?.success) throw new Error('rejected');
  return registerMoment(user, permlink, { expect: 'removed' });
}

// ---- Stash names used here, so the next save offers them at once -------------------

const recentKey = (user) => `moments.stashes.${user}`;

export function recentStashes(user) {
  try {
    const list = JSON.parse(localStorage.getItem(recentKey(user)) || '[]');
    return Array.isArray(list) ? list.map(cleanStash).filter(stashKey) : [];
  } catch { return []; }
}

export function rememberStash(user, stash) {
  const name = cleanStash(stash);
  const key = stashKey(name);
  if (!user || !key) return;
  try {
    localStorage.setItem(recentKey(user), JSON.stringify([name, ...recentStashes(user).filter((s) => stashKey(s) !== key)].slice(0, 12)));
  } catch { /* storage off */ }
}

/** Names from several lists, each stash once, in order. */
export function mergeStashNames(...lists) {
  const seen = new Set();
  return lists.flat().filter((s) => {
    const key = stashKey(s);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---- Reading ----------------------------------------------------------------------

const enc = encodeURIComponent;
const nsfwParam = () => (useAppStore.getState().showNsfw ? { nsfw: 'true' } : {});

/**
 * An account's stashes ([{ owner, key, name, count, followers, latest, covers }]) and
 * how many moments other people saved from its videos (`saved`).
 */
export async function fetchStashes(user) {
  const { data } = await axios.get(`${CHECKER_URL}/moments/user/${enc(user)}`, { params: nsfwParam(), timeout: 15000 });
  return { stashes: Array.isArray(data?.stashes) ? data.stashes : [], saved: Number(data?.saved) || 0 };
}

/** One page of the moments other people saved from an account's videos: { items, page, hasMore }. */
export async function fetchSavedFrom(user, page = 1) {
  const { data } = await axios.get(`${CHECKER_URL}/moments/saved/${enc(user)}`, { params: { page, ...nsfwParam() }, timeout: 15000 });
  return { items: data?.items || [], page, hasMore: !!data?.hasMore };
}

/** What is new everywhere: { stashes: [{ owner, key, name, added, moment }], quotes: [quote cards] }. */
export async function fetchRecent(user) {
  const { data } = await axios.get(`${CHECKER_URL}/moments/recent`, { params: { ...(user ? { currentuser: user } : {}), ...nsfwParam() }, timeout: 15000 });
  return { stashes: data?.stashes || [], quotes: data?.quotes || [] };
}

/** One page of a stash: { stash, items, hasMore, page }, or null when there is no such stash. */
export async function fetchStash(user, key, page = 1) {
  try {
    const { data } = await axios.get(`${CHECKER_URL}/moments/stash/${enc(user)}/${enc(key)}`, { params: { page, ...nsfwParam() }, timeout: 15000 });
    return data?.stash ? data : null;
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

/** The stashes `user` follows and the newest moments in them (their own list: needs the session). */
export async function fetchFollowing(user, { signIn = false } = {}) {
  const headers = await pointsAuthHeaders(user, { signIn });
  if (!headers) throw new Error('session');
  const { data } = await axios.get(`${CHECKER_URL}/moments/following/${enc(user)}`, { headers, params: nsfwParam(), timeout: 15000 });
  return { stashes: data?.stashes || [], items: data?.items || [] };
}

/** Follow or unfollow a stash: { following, followers }. */
export async function followStash({ user, owner, stash, follow }) {
  const headers = await pointsAuthHeaders(user, { signIn: true });
  if (!headers) throw new Error('session');
  const { data } = await axios.put(`${CHECKER_URL}/moments/follow`, { user, owner, stash, follow }, { headers, timeout: 15000 });
  return data;
}

// ---- Addresses --------------------------------------------------------------------

export const stashPath = (user, stash, permlink = null) => `/moments/${user}/${enc(stashKey(stash))}${permlink ? `?m=${enc(permlink)}` : ''}`;
/** The original video, from where the moment starts. */
export const watchFromPath = (m) => watchPath(m.source_author, m.source_permlink, m.start > 0 ? `t=${m.start}` : '');
/** The watch page with the Shorts editor opened on the part. */
export const clipPath = (m) => watchPath(m.source_author, m.source_permlink, `clip=${m.start}-${m.end}`);
