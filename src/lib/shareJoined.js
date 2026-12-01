/**
 * Which Share & earn pools a signed-in viewer has joined from this browser: they
 * copied or shared their personal link (`?v=author/permlink&s=name`). The Home
 * card (ShareBounty/ShareEarnStrip.jsx) leaves those pools out (owner 2026-12-01:
 * "when a user already participated, hide it"), together with the pools the
 * checker already counted views for (GET /share-bounties/sharer/:name).
 *
 * Kept per sharer as `author/permlink` keys, newest last, at most MAX. It is a
 * record of the viewer's own actions inside a feature they are using, so it is
 * essential storage (lib/consent.js). The card prunes keys whose pool has ended.
 *
 * rememberShareJoined() takes ANY share URL and only records one carrying `&s=`,
 * so every share path can call it without checking first.
 */
const KEY = (sharer) => `3speak_share_joined:${sharer}`;
const MAX = 200;

const clean = (s) => String(s || '').trim().toLowerCase().replace(/^@/, '');
export const poolKey = (author, permlink) => `${clean(author)}/${String(permlink || '').trim()}`;

/** `{ sharer, key }` from a personal share link, or null for any other URL. */
export function parseShareLink(url) {
  try {
    const u = new URL(String(url), 'https://3speak.tv');
    const sharer = clean(u.searchParams.get('s'));
    const v = u.searchParams.get('v') || '';
    const slash = v.indexOf('/');
    if (!sharer || slash < 1 || slash === v.length - 1) return null;
    return { sharer, key: poolKey(v.slice(0, slash), v.slice(slash + 1)) };
  } catch {
    return null;
  }
}

export function readShareJoined(sharer) {
  const name = clean(sharer);
  if (!name) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY(name)) || '[]');
    return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

function write(sharer, keys) {
  try { localStorage.setItem(KEY(sharer), JSON.stringify(keys.slice(-MAX))); } catch { /* no storage: the card simply keeps showing */ }
}

/** Record that a personal share link left the page. Ignores every other URL. */
export function rememberShareJoined(url) {
  const p = parseShareLink(url);
  if (!p) return;
  const keys = readShareJoined(p.sharer).filter((k) => k !== p.key);
  keys.push(p.key);
  write(p.sharer, keys);
}

/** Keep only the keys still in `running` (a Set of pool keys); returns what is left. */
export function pruneShareJoined(sharer, running) {
  const name = clean(sharer);
  const keys = readShareJoined(name);
  const kept = keys.filter((k) => running.has(k));
  if (kept.length !== keys.length) write(name, kept);
  return kept;
}
