/**
 * "Seen until" for the notification sections that are not on Hive (the bell
 * and /notifications): 24h stories, outside podcast episodes, the checker's own
 * feed ("went live", collab invites) and channel points earned. Kept on the
 * checker (POST /notify/seen/get, POST /notify/seen, the session vouch like
 * lib/notifyLevels.js), so a second device shows what the first one saw as
 * read. Each cursor only moves forward on the server.
 *
 * Only these cursors leave the browser: which story or episode was watched
 * never does (the per-story ring stays in localStorage, lib/stories.js).
 *
 * localStorage keeps the same cursors as an offline fallback, and the values
 * this browser kept before (podcasts, the checker feed) go up once per account,
 * so nobody sees old items as new again.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CHECKER_URL } from '../utils/config';
import { sessionVouch } from './podcastProgress';

export const SEEN_SECTIONS = ['stories', 'podcasts', 'checker', 'points'];

const LOCAL_KEY = (user) => `notify-seen:${user}`;
const MIGRATED_KEY = (user) => `notify-seen-migrated:${user}`;
// What podcasts and the checker feed kept in this browser before (ms).
const LEGACY_KEYS = {
  podcasts: (user) => `podcast-notifs-seen:${user}`,
  checker: (user) => `checker-notifs-seen:${user}`,
};

const toMs = (v) => {
  if (v === null || v === undefined || v === '') return 0;
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
};

/** The newest time among `items` (each read with `pick`), in ms; 0 for none. */
export function newestMs(items, pick = (it) => it?.at) {
  let best = 0;
  for (const it of items || []) best = Math.max(best, toMs(pick(it)));
  return best;
}

// ─── This browser ───────────────────────────────────────────────────────────

const listeners = new Set();
let version = 0;
const bump = () => { version += 1; listeners.forEach((fn) => fn()); };
const subscribe = (fn) => {
  listeners.add(fn);
  const onStorage = (e) => { if (String(e.key || '').startsWith('notify-seen:')) bump(); };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
};

/** { section: ms } this browser holds for `user`, legacy keys included. */
export function readLocalSeen(user) {
  const out = {};
  if (!user) return out;
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_KEY(user)) || '{}');
    for (const s of SEEN_SECTIONS) out[s] = toMs(raw?.[s]);
  } catch { /* private mode or junk: start empty */ }
  for (const [s, key] of Object.entries(LEGACY_KEYS)) {
    try { out[s] = Math.max(out[s] || 0, Number(localStorage.getItem(key(user))) || 0); } catch { /* storage off */ }
  }
  return out;
}

function writeLocalSeen(user, sections) {
  if (!user) return;
  const cur = readLocalSeen(user);
  const next = {};
  for (const s of SEEN_SECTIONS) next[s] = Math.max(cur[s] || 0, toMs(sections?.[s]));
  try { localStorage.setItem(LOCAL_KEY(user), JSON.stringify(next)); } catch { /* private mode */ }
  bump();
}

// ─── The checker ────────────────────────────────────────────────────────────

async function post(path, user, body = {}) {
  const v = await sessionVouch(user);
  if (!v) throw new Error('not signed in');
  const res = await fetch(`${CHECKER_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, user, signature: v.signature, timestamp: v.timestamp }),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

const fromServer = (sections) => {
  const out = {};
  for (const s of SEEN_SECTIONS) out[s] = toMs(sections?.[s]);
  return out;
};

/** { section: ms } as the checker has it. */
export async function fetchNotifySeen(user) {
  return fromServer((await post('/notify/seen/get', user)).sections);
}

/** Move the given sections forward on the checker ({ section: ms | ISO }); resolves to the new cursors. */
export async function sendNotifySeen(user, sections) {
  const body = {};
  for (const s of SEEN_SECTIONS) {
    const ms = toMs(sections?.[s]);
    if (ms) body[s] = new Date(ms).toISOString();
  }
  if (!Object.keys(body).length) return null;
  return fromServer((await post('/notify/seen', user, { sections: body })).sections);
}

const seenKey = (user) => ['notify-seen', user];

/**
 * Up once per account: what this browser saw before the server kept it, when
 * it is newer than the server's. Never throws; tries again next load on a failure.
 */
export async function migrateLocalSeen(user, server) {
  if (!user) return null;
  try { if (localStorage.getItem(MIGRATED_KEY(user))) return null; } catch { return null; }
  const local = readLocalSeen(user);
  const up = {};
  for (const s of SEEN_SECTIONS) if ((local[s] || 0) > (server?.[s] || 0)) up[s] = local[s];
  try {
    const out = Object.keys(up).length ? await sendNotifySeen(user, up) : null;
    try { localStorage.setItem(MIGRATED_KEY(user), '1'); } catch { /* private mode */ }
    return out;
  } catch {
    return null;
  }
}

/**
 * `{ section: ms }` for `user`: the later of the checker's cursor and this
 * browser's, so an offline device and the server both count. 0 for a section
 * never seen (and signed out).
 */
export function useNotifySeen(user) {
  const qc = useQueryClient();
  // `version` only changes when this browser's cursors do.
  const v = useSyncExternalStore(subscribe, () => version, () => 0);
  const { data } = useQuery({
    queryKey: seenKey(user),
    enabled: !!user,
    staleTime: 30 * 1000,
    refetchInterval: 60 * 1000,
    retry: 1,
    queryFn: () => fetchNotifySeen(user),
  });

  useEffect(() => {
    if (!user || !data) return;
    migrateLocalSeen(user, data).then((out) => { if (out) qc.setQueryData(seenKey(user), out); });
  }, [user, data, qc]);

  void v;
  const local = readLocalSeen(user);
  const out = {};
  for (const s of SEEN_SECTIONS) out[s] = Math.max(local[s] || 0, data?.[s] || 0);
  return out;
}

/** One section's cursor in ms (see useNotifySeen). */
export function useSeenCursor(user, section) {
  return useNotifySeen(user)[section] || 0;
}

/**
 * `{ send, apply, markAll }` for `user`. `send(sections)` tells the checker
 * (one POST) and resolves true when it took them; `apply(sections)` makes this
 * browser show them seen (local fallback + the cached cursors); `markAll`
 * does both. The bell sends when it opens and applies when it closes, so the
 * new rows keep their highlight while someone reads them.
 */
export function useMarkNotifySeen(user) {
  const qc = useQueryClient();
  const send = useCallback(async (sections) => {
    if (!user) return false;
    try {
      // The cache is left alone here: the rows keep their highlight until
      // apply() (the next refetch brings the server's cursors anyway).
      return !!(await sendNotifySeen(user, sections));
    } catch {
      return false;
    }
  }, [user]);

  const apply = useCallback((sections) => {
    if (!user) return;
    writeLocalSeen(user, sections);
    qc.setQueryData(seenKey(user), (cur) => {
      const next = { ...(cur || {}) };
      for (const s of SEEN_SECTIONS) next[s] = Math.max(next[s] || 0, toMs(sections?.[s]));
      return next;
    });
  }, [user, qc]);

  const markAll = useCallback(async (sections) => {
    apply(sections);
    return send(sections);
  }, [apply, send]);

  return { send, apply, markAll };
}

/**
 * The newest `at` of each section the bell (or /notifications) shows, in ms,
 * from the lists the hooks return: stories (and the checker's feed riding in
 * the same list, useStoryNotifications), podcast episodes and points.
 */
export function newestBySection({ stories = [], episodes = [], points = [] } = {}) {
  return {
    stories: newestMs(stories.filter((s) => !s._checker), (s) => s.posted_at),
    checker: newestMs(stories.filter((s) => s._checker)),
    podcasts: newestMs(episodes, (e) => e.first_seen_at),
    points: newestMs(points),
  };
}

/**
 * While `open` (the bell opened with a click, /notifications on screen): send
 * the checker every section whose newest item is past its cursor, in one POST
 * (and again only when something newer arrives). The rows keep their
 * highlight until it closes or unmounts, then this browser shows them seen.
 */
export function useSeenWhileOpen(user, open, newest) {
  const seen = useNotifySeen(user);
  const { send, apply } = useMarkNotifySeen(user);
  // What was sent while open and is not shown seen yet (applied on close).
  const pending = useRef(null);
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; }, [apply]);

  // Plain strings, so the effect below runs when a time changes, not on every render.
  const newestSig = open && user ? SEEN_SECTIONS.map((s) => newest?.[s] || 0).join(',') : '';
  const seenSig = SEEN_SECTIONS.map((s) => seen[s] || 0).join(',');

  useEffect(() => {
    if (!newestSig) return;
    const n = newestSig.split(',').map(Number);
    const had = seenSig.split(',').map(Number);
    const up = {};
    SEEN_SECTIONS.forEach((s, i) => {
      if (n[i] > Math.max(had[i] || 0, pending.current?.[s] || 0)) up[s] = n[i];
    });
    if (!Object.keys(up).length) return;
    pending.current = { ...(pending.current || {}), ...up };
    send(up);
  }, [newestSig, seenSig, send]);

  useEffect(() => {
    const settle = () => {
      if (!pending.current) return;
      applyRef.current(pending.current);
      pending.current = null;
    };
    // Closing settles them; so does leaving the page while open.
    if (!open) settle();
    return open ? settle : undefined;
  }, [open]);
}
