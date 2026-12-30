import { useEffect, useState } from 'react';
import { pointsApiBase, POINTS_CHANGED } from '../../utils/pointsApi';
import { formatNumber } from '../../i18n';
import { questTitle } from './pointsEarn';

// Channel points from the points server's public routes (the checker,
// utils/pointsApi.js): the balance card (PointsCard) and the movements in the
// wallet's Activity list (PointsHistory) read them from here.

export const POINTS_PAGE = 20;

// Ledger kinds (hangouts lib/pointsLedger.ts) to their icon and label key.
export const POINTS_KIND = {
  watch: { icon: 'visibility', key: 'watch' },
  stream: { icon: 'videocam', key: 'stream' },
  chat: { icon: 'chat', key: 'chat' },
  raid: { icon: 'groups', key: 'raid' },
  battle: { icon: 'swords', key: 'battle' },
  boost: { icon: 'rocket_launch', key: 'boost' },
  spend: { icon: 'rocket_launch', key: 'spend' },
  refund: { icon: 'undo', key: 'refund' },
  prediction: { icon: 'casino', key: 'prediction' },
  expire: { icon: 'hourglass_empty', key: 'expire' },
  login: { icon: 'login', key: 'login' },
  rank: { icon: 'emoji_events', key: 'rank' },
  remix: { icon: 'movie_edit', key: 'remix', ref: 'post' },
  // The earn ideas (hangouts lib/pointsAwards.ts). `ref` says what the
  // movement's ref is: a post (author/permlink), an account, a playlist, a
  // community; nothing links for the others.
  streak: { icon: 'local_fire_department', key: 'streak' },
  week5: { icon: 'event_repeat', key: 'week5' },
  anniv: { icon: 'event', key: 'anniv' },
  first5: { icon: 'play_circle', key: 'first5' },
  vodtime: { icon: 'smart_display', key: 'vodtime' },
  finish: { icon: 'check_circle', key: 'finish', ref: 'post' },
  listen: { icon: 'headphones', key: 'listen' },
  premiere: { icon: 'theaters', key: 'premiere', ref: 'post' },
  playlist: { icon: 'playlist_play', key: 'playlist', ref: 'playlist' },
  first: { icon: 'stars', key: 'first' },
  // A published video or Short (owner 2026-12-01: 50 / 25); ref = the post.
  upload: { icon: 'upload', key: 'upload', ref: 'post' },
  reach: { icon: 'trending_up', key: 'reach', ref: 'post' },
  storystreak: { icon: 'auto_stories', key: 'storystreak' },
  challenge: { icon: 'trophy', key: 'challenge', ref: 'post' },
  // The week's Shorts challenge winner (the approved entry with the most unique watch time).
  challengewin: { icon: 'emoji_events', key: 'challengewin', ref: 'post' },
  collab: { icon: 'diversity_3', key: 'collab', ref: 'user' },
  premheld: { icon: 'schedule', key: 'premheld' },
  clip: { icon: 'content_cut', key: 'clip', ref: 'user' },
  tag: { icon: 'sell', key: 'tag', ref: 'post' },
  pollvote: { icon: 'how_to_vote', key: 'pollvote' },
  reply: { icon: 'reply', key: 'reply', ref: 'user' },
  community: { icon: 'communities', key: 'community', ref: 'community' },
  tip: { icon: 'volunteer_activism', key: 'tip', ref: 'user' },
  remixed: { icon: 'call_split', key: 'remixed', ref: 'post' },
  raided: { icon: 'group_add', key: 'raided', ref: 'user' },
  followers: { icon: 'person_add', key: 'followers' },
  peak10: { icon: 'monitoring', key: 'peak10' },
  referral: { icon: 'redeem', key: 'referral', ref: 'user' },
  invited: { icon: 'how_to_reg', key: 'invited', ref: 'user' },
  pwa: { icon: 'install_mobile', key: 'pwa' },
  party: { icon: 'celebration', key: 'party' },
  quest: { icon: 'checklist', key: 'quest' },
  // Points sent to or from another account (checker POST /points/transfer):
  // the ref is the other account, or the post a points tip was for. Channel
  // memberships move points this way too (hangouts lib/membershipPay.ts): the
  // payer's row has 'member:<channel>', 'post:<author>/<permlink>' or
  // 'playlist:<id>', the creator's row the payer's name, and a collect of
  // members' renewals 'collect:<offerId>' (see membershipRef).
  transfer: { icon: 'send', iconIn: 'south_west', key: 'transfer', ref: 'transfer' },
  // Points a held shop order paid out (a stream challenge to its host, a
  // requested video to its creator); the ref is the shop's 'shop:<item>:...'.
  payout: { icon: 'payments', key: 'payout' },
  // 3SP moved on Magi outside 3Speak (checker services/points/outside.js): a
  // swap on a Magi DEX pool (ref 'dex'), a wallet transfer (ref: the other
  // account) or another contract (ref: its id).
  magi: { icon: 'swap_horiz', key: 'magi', ref: 'magi' },
};

const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/;
const POST_RE = /^([a-z][a-z0-9.-]{2,15})\/([^\s/]+)$/;

/** Who a movement names: a remix's ref is the source post (author/permlink). */
/**
 * A membership movement's ref: { type: 'member', channel } | { type: 'post',
 * author, permlink } | { type: 'playlist', id } | { type: 'collect' }, or null.
 */
export function membershipRef(item) {
  if (item?.kind !== 'transfer') return null;
  const ref = String(item?.ref || '');
  let m = /^member:([a-z][a-z0-9.-]{2,15})$/.exec(ref);
  if (m) return { type: 'member', channel: m[1] };
  m = /^post:([a-z][a-z0-9.-]{2,15})\/([^\s/]+)$/.exec(ref);
  if (m) return { type: 'post', author: m[1], permlink: m[2] };
  m = /^playlist:([\w-]{1,64})$/.exec(ref);
  if (m) return { type: 'playlist', id: m[1] };
  if (/^collect:\d+$/.test(ref)) return { type: 'collect' };
  return null;
}

export function pointsRefUser(item) {
  const mem = membershipRef(item);
  if (mem) return mem.channel || mem.author || '';
  const ref = item?.ref || '';
  const kind = POINTS_KIND[item?.kind]?.ref;
  return kind === 'post' || kind === 'transfer' ? ref.split('/')[0] : ref;
}

const FIRST_TYPES = ['video', 'short', 'story', 'podcast', 'stream'];
const isCount = (v) => /^\d{1,7}$/.test(String(v ?? ''));

/**
 * The history label of a movement ({ kind, ref, delta }), for the kinds whose
 * label needs the ref too (a streak's days, a quest's title, who sent points).
 * The wallet's Activity list (PointsHistory) and the bell's points section
 * (nav/PointsNotifications) both read it.
 */
export function pointsKindLabel(t, i18n, it, ttlDays) {
  const k = POINTS_KIND[it.kind] || POINTS_KIND.watch;
  const base = `wallet.points.history.${k.key}`;
  const ref = String(it.ref ?? '');
  switch (it.kind) {
    case 'streak': return isCount(ref) ? t(base, { n: formatNumber(Number(ref)) }) : t('wallet.points.history.streakAny');
    case 'anniv': return isCount(ref) ? t(base, { n: formatNumber(Number(ref)) }) : t('wallet.points.history.annivAny');
    case 'followers': return isCount(ref) ? t(base, { n: formatNumber(Number(ref)) }) : t('wallet.points.history.followersAny');
    case 'first': return t(FIRST_TYPES.includes(ref) ? `wallet.points.history.firstOf.${ref}` : 'wallet.points.history.firstOf.any');
    case 'quest': return t(base, { title: questTitle(t, i18n, { id: ref }) });
    // Sent (a points tip when the ref is the post) or received.
    case 'transfer': {
      const user = pointsRefUser(it);
      // Channel memberships paid with points, and members' renewals collected.
      const mem = membershipRef(it);
      if (mem?.type === 'member') return t('wallet.points.history.memberJoined', { user });
      if (mem?.type === 'post') return t('wallet.points.history.postUnlocked', { user });
      if (mem?.type === 'playlist') return t('wallet.points.history.playlistBought');
      if (mem?.type === 'collect') return t('wallet.points.history.membersCollected');
      if (it.delta > 0) return t('wallet.points.history.received', { user });
      return t(ref.includes('/') ? 'wallet.points.history.tipSent' : 'wallet.points.history.sent', { user });
    }
    // Bought or sold on a Magi DEX pool, or moved with a Magi wallet.
    case 'magi': {
      const up = Number(it.delta) > 0;
      if (ref === 'dex') return t(up ? 'wallet.points.history.magiBought' : 'wallet.points.history.magiDexOut');
      if (ACCOUNT_RE.test(ref)) return t(up ? 'wallet.points.history.magiFrom' : 'wallet.points.history.magiTo', { user: ref });
      return t(up ? 'wallet.points.history.magiIn' : 'wallet.points.history.magiOut');
    }
    default: break;
  }
  return t(base, { user: pointsRefUser(it), days: ttlDays });
}

/**
 * Where a movement's ref leads, or null: { type: 'post', author, permlink },
 * { type: 'user', user }, { type: 'playlist', id } or { type: 'community', id }.
 * Only for the kinds whose ref is one (POINTS_KIND[kind].ref), and only when it
 * looks like one, so an id-shaped ref of another kind never becomes a link.
 */
export function pointsRefLink(item) {
  const ref = String(item?.ref || '');
  switch (POINTS_KIND[item?.kind]?.ref) {
    case 'post': {
      const m = POST_RE.exec(ref);
      return m ? { type: 'post', author: m[1], permlink: m[2] } : null;
    }
    case 'user': return ACCOUNT_RE.test(ref) ? { type: 'user', user: ref } : null;
    case 'transfer': {
      const mem = membershipRef(item);
      if (mem?.type === 'member') return { type: 'user', user: mem.channel };
      if (mem?.type === 'post') return { type: 'post', author: mem.author, permlink: mem.permlink };
      if (mem?.type === 'playlist') return { type: 'playlist', id: mem.id };
      if (mem) return null;
      const m = POST_RE.exec(ref);
      if (m) return { type: 'post', author: m[1], permlink: m[2] };
      return ACCOUNT_RE.test(ref) ? { type: 'user', user: ref } : null;
    }
    case 'magi': return ref !== 'dex' && ACCOUNT_RE.test(ref) ? { type: 'user', user: ref } : null;
    case 'playlist': return /^[\w-]{1,64}$/.test(ref) ? { type: 'playlist', id: ref } : null;
    case 'community': return /^hive-\d{1,9}$/.test(ref) ? { type: 'community', id: ref } : null;
    default: return null;
  }
}

/**
 * The video a promotion spend (or its refund) was for: hangouts logs those with
 * the ref 'promote:<author>/<permlink>'. null for every other movement.
 */
export function pointsPromoteRef(item) {
  const m = /^promote:([^/]+)\/(.+)$/.exec(item?.ref || '');
  return m ? { author: m[1], permlink: m[2] } : null;
}

/** One page of `user`'s movements, newest first: { items, next }. */
export async function fetchPointsHistory(user, before) {
  const api = pointsApiBase();
  const q = new URLSearchParams({ limit: String(POINTS_PAGE), ...(before ? { before: String(before) } : {}) });
  const r = await fetch(`${api}/users/${encodeURIComponent(user)}/points/history?${q}`);
  if (!r.ok) throw new Error(`history ${r.status}`);
  return r.json();
}

/**
 * A balance in two parts: `ready` can be spent now, `waiting` was earned lately
 * and still has to be confirmed. Null when all of it is ready, or the points
 * server says nothing about it. What is on chain can be behind the balance (a
 * spend that is still confirming), so `ready` is never more than either allows.
 */
export function splitPoints(info) {
  const waiting = Number(info?.token?.unminted) || 0;
  if (!(waiting > 0) || typeof info.token.onChain !== 'number') return null;
  return { ready: Math.max(0, Math.min(info.token.onChain, info.balance - waiting)), waiting };
}

/** Coming back to the tab reads the balance again, not more often than this. */
export const REFOCUS_MIN_MS = 30_000;

/**
 * `user`'s balance, expiry and earning rates as `{ info, loading }`: `info` is
 * null while loading and when the live server has no points routes (then
 * nothing about points shows); `loading` is true only until the first read for
 * this user finishes, so a page can hold the tile's place with a skeleton.
 */
export function usePointsInfoStatus(user) {
  const [info, setInfo] = useState(null);
  const [doneFor, setDoneFor] = useState(null); // the user whose first read finished
  // Read again after a transfer or a promotion (notifyPointsChanged), and when
  // the tab is looked at again (3SP bought on a Magi DEX in another tab), at
  // most every REFOCUS_MIN_MS.
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const bump = () => setRev((n) => n + 1);
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < REFOCUS_MIN_MS) return;
      last = Date.now();
      bump();
    };
    window.addEventListener(POINTS_CHANGED, bump);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.removeEventListener(POINTS_CHANGED, bump);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);
  useEffect(() => {
    const api = pointsApiBase();
    if (!rev) setInfo(null);
    if (!api || !user) return undefined;
    let gone = false;
    (async () => {
      try {
        const r = await fetch(`${api}/users/${encodeURIComponent(user)}/points`);
        if (!r.ok) return;
        const body = await r.json();
        if (!gone && typeof body?.balance === 'number') setInfo(body);
      } catch { /* no points on this server */ } finally {
        if (!gone) setDoneFor(user);
      }
    })();
    return () => { gone = true; };
  }, [user, rev]);
  return { info, loading: !!user && !!pointsApiBase() && !info && doneFor !== user };
}

/**
 * `user`'s balance, expiry and earning rates, or null while loading and when
 * the live server has no points routes (then nothing about points shows).
 */
export function usePointsInfo(user) {
  return usePointsInfoStatus(user).info;
}

/**
 * GET `path` on the live server as JSON, or null: no live server, a server
 * without the route (an older one) or any failure. Points extras show nothing
 * then, never an error.
 */
async function fetchPointsJson(path, signal) {
  const api = pointsApiBase();
  if (!api) return null;
  try {
    const r = await fetch(`${api}${path}`, signal ? { signal } : undefined);
    if (!r.ok) return null;
    const body = await r.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

/**
 * The body of GET `path` (null while loading, without it and for no path),
 * passed through `select` when it arrives. A body read for an older path never
 * shows for the new one.
 */
const asIs = (b) => b;

// `select` must be stable (a module-level function). `loading` is true until the
// first read of `path` has finished, whatever it found, so a card can hold its
// place meanwhile and still go away when there turns out to be nothing.
function usePointsJsonStatus(path, select = asIs, attempt = 0) {
  const [state, setState] = useState({ path: null, data: null });
  useEffect(() => {
    if (!path) return undefined;
    let gone = false;
    fetchPointsJson(path).then((body) => {
      // A failed retry keeps what an earlier read found.
      if (!gone) setState((cur) => (body || cur.path !== path ? { path, data: body ? select(body) : null } : cur));
    });
    return () => { gone = true; };
  }, [path, select, attempt]);
  const read = !!path && state.path === path;
  return { data: read ? state.data : null, loading: !!path && !read };
}

function usePointsJson(path, select = asIs, attempt = 0) {
  return usePointsJsonStatus(path, select, attempt).data;
}

/**
 * What every award is worth (checker GET /points/awards/config), for the earn
 * explainer on the points card; null without it. `enabled` false skips it.
 */
export function usePointsAwardsConfig(enabled = true) {
  return usePointsJson(enabled ? '/points/awards/config' : null);
}

/**
 * The points shop's catalog (checker GET /points/shop): `{ items: { <item>:
 * { enabled, price?, min?, ... } }, stickers, cosmetics, supporterMin }`, or
 * null without it (an older server). `enabled` false skips it.
 */
export function usePointsShop(enabled = true, attempt = 0) {
  // `attempt`: bump it to read the catalog again (the shop button does when
  // the first read failed, so the button never depends on it).
  return usePointsJson(enabled ? '/points/shop' : null, asIs, attempt);
}

/** `{ active, until }` from a /points/events body while double points run, else null. */
export function readPointsDouble(body, now = Date.now()) {
  const d = body?.double;
  if (!d || d.active !== true) return null;
  const until = d.until ? new Date(d.until) : null;
  const validUntil = until && !Number.isNaN(until.getTime()) ? until : null;
  if (validUntil && validUntil.getTime() <= now) return null;
  return { active: true, until: validUntil };
}

/**
 * The double points window (checker GET /points/events): { active, until? }
 * while every earning pays twice, else null (also without the route).
 */
export function usePointsDouble(enabled = true) {
  return usePointsJson(enabled ? '/points/events' : null, readPointsDouble);
}

/** The quests of a /points/quests body, cleaned up, or null without them. */
export function readPointsQuests(body) {
  if (!body || !Array.isArray(body.quests)) return null;
  const quests = body.quests
    .filter((q) => q && typeof q.id === 'string' && Number(q.target) > 0)
    .map((q) => ({
      id: q.id,
      kind: q.kind,
      target: Number(q.target),
      progress: Math.max(0, Number(q.progress) || 0),
      done: q.done === true,
      points: Number(q.points) || 0,
      titleKey: typeof q.title_key === 'string' ? q.title_key : '',
    }));
  return { week: body.week ?? null, quests };
}

/**
 * `user`'s weekly quests (checker GET /points/quests?user=): `{ data, loading }`,
 * `data` = { week, quests: [{ id, kind, target, progress, done, points, titleKey }] },
 * or null while loading, for nobody and without the route. `loading` is true
 * until the first answer (or failure) is in.
 */
export function usePointsQuestsStatus(user) {
  return usePointsJsonStatus(user ? `/points/quests?user=${encodeURIComponent(user)}` : null, readPointsQuests);
}

/** `{ per24h, maxDays }` from a /points/promote/quote body when promoting with points is on, else null. */
export function readPromoteQuote(body) {
  const per24h = Number(body?.per24h);
  return body?.enabled && per24h > 0 ? { per24h, maxDays: Number(body.maxDays) || 7 } : null;
}

/** What promoting a video costs in points (checker GET /points/promote/quote), or null. */
export function usePointsPromoteQuote(enabled = true) {
  return usePointsJson(enabled ? '/points/promote/quote' : null, readPromoteQuote);
}
