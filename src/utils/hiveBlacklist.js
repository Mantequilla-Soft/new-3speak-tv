/**
 * Accounts on @hiveio's blacklist are hidden from ALL of 3Speak (owner 2026-12-03):
 * videos, shorts, stories, audio, comments, Discover, profiles, chat, wallet
 * history, everything.
 *
 * The list is Hive's own: bridge.get_follow_list { observer: 'hiveio',
 * follow_type: 'blacklisted' }. The CHECKER reads it from Hive and hides the same
 * accounts in its own answers (checker utils/hiveBlacklist.js); the app takes the
 * list from the checker (GET /hive-blacklist) and never asks a Hive node for it,
 * so opening 3Speak does not depend on one. It is read again every time 3Speak
 * opens (loadHiveBlacklist, from main.jsx), and every 6 h in a tab that stays open.
 * Until that answer is in, the last list this browser saw (localStorage) or the
 * SEED below applies, so nothing slips through on the first paint.
 *
 * How the hiding works, so it reaches every corner without touching each page:
 *  1. installBlacklistTransport() filters every JSON answer the app receives,
 *     through fetch, XHR (axios) and dhive: any list item that belongs to a
 *     listed account (author, owner, voter, sender, ...) is taken out of the
 *     list. See stripBlacklisted.
 *  2. A single object (a profile, one video) is not in a list, so the pages a
 *     URL points at are gated by name: blacklistedUserInLocation feeds the
 *     route gate in App.jsx, and isCreatorHidden (utils/hiddenCreators) says yes.
 *  3. Stream chat arrives over LiveKit, not HTTP: a generated style hides
 *     those lines by their avatar URL (installBlacklistStyle).
 *
 * The signed-in viewer is never hidden from themselves.
 */

// The list as of 2026-12-09 (the checker's seed too), so a first visit is covered
// before the live list arrives. The live list replaces it entirely, removals included.
export const SEED = [
  'airdrop-notice', 'airdrop.notice', 'airdroprewards', 'akinventor', 'alol',
  'bemybaby', 'bunker.hive', 'communityrewards', 'daimusic95', 'danielito19',
  'der.prophet', 'dianypds', 'dreeyorr', 'grecki-bazar-ewy', 'hellene8',
  'hive-notice', 'hive-reward', 'hive.airdrop', 'hive.airdrops', 'hive.blog.reward',
  'hive.notice', 'hiveblock.reward', 'iscrak', 'jessica-khol', 'juanvelez',
  'juwel2018', 'karenb54', 'kcd', 'king.saviour', 'laestacion', 'loyalty.reward',
  'mencho', 'paul.robert', 'smogg', 'sps.airdrop', 'sps.rewards', 'stefany0720',
  'wahacoce',
];

const STORE_KEY = 'hive-blacklist-v1';
const REFRESH_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
// Bigger answers are passed through unread rather than held up.
const MAX_FILTER_BYTES = 8 * 1024 * 1024;

const norm = (n) => String(n || '').trim().replace(/^@/, '').toLowerCase();

function readStored() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    return Array.isArray(raw?.names) ? raw.names.map(norm).filter(Boolean) : null;
  } catch { return null; }
}

let names = new Set(readStored() || SEED.map(norm));
let version = 0;
const listeners = new Set();

function setNames(list) {
  const next = new Set(list.map(norm).filter(Boolean));
  const same = next.size === names.size && [...next].every((n) => names.has(n));
  if (same) return;
  names = next;
  version += 1;
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break the rest */ } });
}

/** The listed names (lowercase), as a new array. */
export const blacklistedNames = () => [...names];
/** Changes each time the list changes (for useSyncExternalStore). */
export const blacklistVersion = () => version;
/** Called after every change of the list. Returns the unsubscribe. */
export function subscribeBlacklist(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function viewer() {
  try { return norm(localStorage.getItem('user_id')); } catch { return ''; }
}

/** Is this account on the list (and not the signed-in viewer)? */
export function isBlacklisted(name, me = viewer()) {
  const n = norm(name);
  return !!n && names.has(n) && n !== me;
}

// ---------------------------------------------------------------- the filter

// Fields that name the account an item belongs to, or comes from.
const ID_KEYS = [
  'author', 'owner', 'username', 'user', 'creator', 'account', 'name', 'voter',
  'follower', 'following', 'from', 'sender', 'actor', 'identity', 'streamer',
  'host', 'peer', 'uploader',
];
// Fields that hold the real item inside a wrapper ({ video: { author } }).
const WRAP_KEYS = [
  'video', 'post', 'short', 'story', 'item', 'content', 'entry', 'comment',
  'audio', 'track', 'stream', 'playlist',
];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Hive notifications name the actor only in their text: "@alice replied to you".
const MSG_ACTOR = /^@([a-z0-9.-]{3,16})\b/;

function idHit(v, hit) {
  if (typeof v === 'string') return hit(v);
  if (isObj(v)) {
    return (typeof v.username === 'string' && hit(v.username))
      || (typeof v.name === 'string' && hit(v.name));
  }
  return false;
}

function objectHit(o, hit) {
  for (const k of ID_KEYS) if (k in o && idHit(o[k], hit)) return true;
  if (typeof o.msg === 'string') {
    const m = MSG_ACTOR.exec(o.msg);
    if (m && hit(m[1])) return true;
  }
  for (const k of WRAP_KEYS) {
    const w = o[k];
    if (isObj(w)) for (const id of ID_KEYS) if (typeof w[id] === 'string' && hit(w[id])) return true;
  }
  return false;
}

// A tuple inside a list: Hive account history ([index, { op: ['transfer',
// { from }] }]), community subscribers (['alice', 'guest', ...]), ...
function tupleHit(arr, hit, depth = 0) {
  if (depth > 3) return false;
  if (typeof arr[0] === 'string' && hit(arr[0])) return true;
  for (const m of arr) {
    if (Array.isArray(m) && tupleHit(m, hit, depth + 1)) return true;
    if (isObj(m)) {
      if (objectHit(m, hit)) return true;
      if (Array.isArray(m.op) && tupleHit(m.op, hit, depth + 1)) return true;
      if (isObj(m.value) && objectHit(m.value, hit)) return true;
    }
  }
  return false;
}

/** Does this one item (a video, a comment, a track, ...) belong to a listed account? */
export function isBlacklistedItem(item, me = viewer()) {
  if (!names.size || !isObj(item)) return false;
  return objectHit(item, (n) => isBlacklisted(n, me));
}

function strip(value, hit) {
  if (Array.isArray(value)) {
    // Only LISTS lose items. A tuple (['transfer', {...}], [3, {...}]) keeps its
    // shape, or its readers would find the wrong thing at an index.
    const allStrings = value.length > 0 && value.every((v) => typeof v === 'string');
    const allObjects = value.length > 0 && value.every((v) => isObj(v) || v === null);
    const allArrays = value.length > 0 && value.every((v) => Array.isArray(v));
    let changed = false;
    const out = [];
    for (const v of value) {
      if (allStrings && hit(v)) { changed = true; continue; }
      if (allObjects && v && objectHit(v, hit)) { changed = true; continue; }
      if (allArrays && tupleHit(v, hit)) { changed = true; continue; }
      const s = strip(v, hit);
      if (s !== v) changed = true;
      out.push(s);
    }
    return changed ? out : value;
  }
  if (isObj(value)) {
    let out = value;
    for (const k of Object.keys(value)) {
      const v = value[k];
      if (v === null || typeof v !== 'object') continue;
      const s = strip(v, hit);
      if (s !== v) {
        if (out === value) out = { ...value };
        out[k] = s;
      }
    }
    return out;
  }
  return value;
}

/**
 * The same data without anything that belongs to a listed account, at any depth.
 * Returns the very same value when nothing was taken out (so callers can skip a
 * re-encode), else a copy: the input is never changed.
 */
export function stripBlacklisted(value, me = viewer()) {
  if (!names.size || value === null || typeof value !== 'object') return value;
  const hit = (n) => isBlacklisted(n, me);
  return strip(value, hit);
}

/** Does raw text mention any listed name at all? A cheap test before parsing. */
export function mentionsBlacklisted(text) {
  if (!names.size || typeof text !== 'string' || !text) return false;
  const low = text.toLowerCase();
  for (const n of names) if (low.includes(n)) return true;
  return false;
}

/** stripBlacklisted for a JSON text: the same string when nothing changed. */
export function stripBlacklistedText(text) {
  if (!mentionsBlacklisted(text)) return text;
  try {
    const data = JSON.parse(text);
    const out = stripBlacklisted(data);
    return out === data ? text : JSON.stringify(out);
  } catch { return text; }
}

// ---------------------------------------------------------------- the URL gate

// Pages whose address names the account they show (besides /@user/...).
const PATH_USER = [
  /^\/(?:post|audio|embed|tip)\/@?([^/]+)/,
  /^\/(?:recap|galaxy|wallet|curation|watched|b|badge|links|p|user)\/@?([^/]+)/,
  /^\/@?([^/]+)\/links\/?$/,
  /^\/@([^/]+)/,
];
const QUERY_PATH = ['v', 'a']; // "author/permlink"
const QUERY_USER = ['user', 'author', 'creator', 'owner', 'account', 'username', 'channel'];

/** The listed account a page address points at, or null. */
export function blacklistedUserInLocation(pathname, search = '') {
  if (!names.size) return null;
  const me = viewer();
  let path = String(pathname || '');
  try { path = decodeURIComponent(path); } catch { /* keep it raw */ }
  for (const re of PATH_USER) {
    const m = re.exec(path);
    if (m && isBlacklisted(m[1], me)) return norm(m[1]);
  }
  let q;
  try { q = new URLSearchParams(search || ''); } catch { return null; }
  for (const k of QUERY_PATH) {
    const a = (q.get(k) || '').split('/')[0];
    if (a && isBlacklisted(a, me)) return norm(a);
  }
  for (const k of QUERY_USER) {
    const u = q.get(k);
    if (u && isBlacklisted(u, me)) return norm(u);
  }
  return null;
}

// ---------------------------------------------------------------- loading

// The checker whose GET /hive-blacklist the list comes from (set by startHiveBlacklist).
let checkerBase = '';

/**
 * Read the list from the checker and apply it. Only a list the checker has from
 * Hive counts (source 'hive'): its built-in seed or a switched-off checker leaves
 * ours alone. Fails quietly: the stored or seed list stays in force.
 */
export async function loadHiveBlacklist({ checkerUrl = checkerBase, fetchImpl = rawFetch } = {}) {
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!doFetch || !checkerUrl) return blacklistedNames();
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS) : null;
  try {
    const res = await doFetch(`${String(checkerUrl).replace(/\/+$/, '')}/hive-blacklist`, { signal: ctrl?.signal });
    const data = await res.json();
    if (data?.source === 'hive' && Array.isArray(data.names) && data.names.length > 0) {
      setNames(data.names.filter((n) => typeof n === 'string'));
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ names: blacklistedNames(), at: Date.now() })); } catch { /* storage off */ }
    }
  } catch {
    /* the checker didn't answer: keep the list we have */
  } finally {
    if (timer) clearTimeout(timer);
  }
  return blacklistedNames();
}

let refreshTimer = null;
/** Load now from this checker, then again every 6 h while the tab stays open. */
export function startHiveBlacklist(checkerUrl) {
  checkerBase = checkerUrl || '';
  const p = loadHiveBlacklist();
  if (!refreshTimer && typeof setInterval === 'function') {
    refreshTimer = setInterval(() => { loadHiveBlacklist(); }, REFRESH_MS);
  }
  return p;
}

// ---------------------------------------------------------------- transport

// The fetch as it was before ours went in: the list itself is read through it.
let rawFetch = null;
let installed = false;

const JSON_TYPE = /^application\/(?:json|[\w.+-]*\+json)$/i;
const isJsonType = (ct) => JSON_TYPE.test(String(ct || '').split(';')[0].trim());

async function filterResponse(res) {
  try {
    if (!names.size || !res || res.type === 'opaque' || res.status === 204 || !res.body) return res;
    if (!isJsonType(res.headers.get('content-type'))) return res;
    const len = Number(res.headers.get('content-length'));
    if (len > MAX_FILTER_BYTES) return res;
    const text = await res.clone().text();
    const out = stripBlacklistedText(text);
    if (out === text) return res;
    const headers = new Headers(res.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    const next = new Response(out, { status: res.status, statusText: res.statusText, headers });
    try {
      Object.defineProperty(next, 'url', { value: res.url });
      Object.defineProperty(next, 'redirected', { value: res.redirected });
    } catch { /* read-only in this browser: keep the defaults */ }
    return next;
  } catch {
    return res; // never break a request over the filter
  }
}

// XHR (axios): the text and JSON a finished request hands out, filtered once.
function patchXhr() {
  if (typeof XMLHttpRequest === 'undefined') return;
  const proto = XMLHttpRequest.prototype;
  const textDesc = Object.getOwnPropertyDescriptor(proto, 'responseText');
  const respDesc = Object.getOwnPropertyDescriptor(proto, 'response');
  if (!textDesc?.get || !respDesc?.get) return;
  const memo = new WeakMap(); // xhr -> { raw, out }
  const jsonish = (xhr) => {
    try { return isJsonType(xhr.getResponseHeader('content-type')); } catch { return false; }
  };
  const filtered = (xhr, raw, fn) => {
    if (xhr.readyState !== 4 || !names.size || raw == null || !jsonish(xhr)) return raw;
    const m = memo.get(xhr);
    if (m && m.raw === raw) return m.out;
    let out;
    try { out = fn(raw); } catch { out = raw; }
    memo.set(xhr, { raw, out });
    return out;
  };
  Object.defineProperty(proto, 'responseText', {
    configurable: true,
    enumerable: textDesc.enumerable,
    get() {
      const raw = textDesc.get.call(this);
      return filtered(this, raw, stripBlacklistedText);
    },
  });
  Object.defineProperty(proto, 'response', {
    configurable: true,
    enumerable: respDesc.enumerable,
    get() {
      const raw = respDesc.get.call(this);
      const type = this.responseType;
      if (type === '' || type === 'text') return filtered(this, raw, stripBlacklistedText);
      if (type === 'json') return filtered(this, raw, (v) => stripBlacklisted(v));
      return raw;
    },
  });
}

/**
 * Filter every JSON answer the app receives (fetch + XHR). Install once, right
 * after checker routing in main.jsx, before any other module makes a call.
 */
export function installBlacklistTransport() {
  if (installed) return;
  installed = true;
  if (typeof globalThis.fetch === 'function') {
    const prev = globalThis.fetch;
    rawFetch = (...a) => prev.apply(globalThis, a);
    globalThis.fetch = function blacklistFetch(input, init) {
      return prev.call(globalThis, input, init).then(filterResponse);
    };
  }
  patchXhr();
}

/** dhive keeps its own fetch, so its answers are filtered at Client.call. */
export function patchDhiveClient(Client) {
  const proto = Client?.prototype;
  if (!proto || typeof proto.call !== 'function' || proto.call.__blacklist) return;
  const orig = proto.call;
  const call = async function blacklistCall(...a) {
    return stripBlacklisted(await orig.apply(this, a));
  };
  call.__blacklist = true;
  proto.call = call;
}

// ---------------------------------------------------------------- stream chat

const STYLE_ID = 'hive-blacklist-style';
const cssString = (s) => s.replace(/["\\]/g, '\\$&');

/** The CSS that hides listed accounts' lines in the LiveKit stream chat. */
export function blacklistCss(list = blacklistedNames(), me = viewer()) {
  return list.filter((n) => n && n !== me).map((n) => {
    const src = cssString(`/u/${n}/avatar`);
    return `.hh-chat__msg:has(> img[src*="${src}"]){display:none!important}`;
  }).join('\n');
}

/** Keep a <style> with blacklistCss() in the page, updated with the list. */
export function installBlacklistStyle() {
  if (typeof document === 'undefined') return;
  const apply = () => {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = blacklistCss();
  };
  apply();
  subscribeBlacklist(apply);
}

/** Tests only. */
export const _test = {
  STORE_KEY,
  setNames,
  reset(list = SEED) { names = new Set(list.map(norm)); version = 0; listeners.clear(); checkerBase = ''; },
};
