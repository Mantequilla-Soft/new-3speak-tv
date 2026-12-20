import axios from 'axios';
import { useEffect, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CHECKER_URL } from '../utils/config';
import { sessionVouch } from './podcastProgress';

/**
 * Share & earn (share bounties) on the checker, routes/shareBounties.js there.
 *
 *   GET  /share-bounties?limit=100                 the active pools, biggest first
 *   GET  /share-bounties/video/:author/:permlink   one video's pool, the memo to fund it
 *   GET  /share-bounties/sharer/:name              what a sharer earned and is earning
 *   POST /share-bounties/claim { author, permlink } after a funding transfer
 *   GET  /share-bounties/prefs/:account            the creator's setting { acceptOthers }
 *   POST /share-bounties/prefs                     change it (session vouch)
 *   POST /share-bounties/end   { permlink }        the creator ends a pool others funded
 *   POST /share-bounties/fund-points               points into a pool (points server, lib/pointsSpend)
 *
 * Pools take HBD, HIVE and 3Speak Points (owner 2026-12-20). A checker that can
 * says so in its terms (`currencies`), and every bounty then carries `pots`, one
 * per currency it holds; an older checker has neither and means HBD only (the
 * flat `funded`, `estRemaining`, `myEstimate` are always the HBD pot).
 *
 * Anyone can fund a pool on any video (owner, 2026-12-01). Every bounty carries
 * `funders`: [{ name, amount, hive?, points? }], biggest first; funders earn nothing from it. The
 * video answer says `acceptsOthers`: false when the creator refuses pools from
 * others, or nobody may earn from the video at all.
 *
 * The list is kept here for LIST_TTL_MS and shared by every caller: the
 * /share-earn page, the watch page's Share button and the badge on every video
 * card all read the same copy, so a grid of cards costs no request of its own.
 */

const BASE = `${CHECKER_URL}/share-bounties`;
const enc = encodeURIComponent;
export const LIST_TTL_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 12000;

export async function fetchShareBounties(limit = 100) {
  const { data } = await axios.get(BASE, { params: { limit }, timeout: TIMEOUT_MS });
  return data;
}

export async function fetchVideoBounty(author, permlink) {
  const { data } = await axios.get(`${BASE}/video/${enc(author)}/${enc(permlink)}`, { timeout: TIMEOUT_MS });
  return data;
}

export async function fetchSharerEarnings(name) {
  const { data } = await axios.get(`${BASE}/sharer/${enc(name)}`, { timeout: TIMEOUT_MS });
  return data;
}

export async function claimShareBounty(author, permlink) {
  const { data } = await axios.post(`${BASE}/claim`, { author, permlink }, { timeout: TIMEOUT_MS });
  return data;
}

/** A POST the checker trusts on the session vouch (the signed-in account itself). */
async function vouched(path, user, body = {}) {
  const v = await sessionVouch(user);
  if (!v) throw new Error('not signed in');
  const { data } = await axios.post(`${BASE}${path}`, { ...body, user, signature: v.signature, timestamp: v.timestamp }, { timeout: TIMEOUT_MS });
  return data;
}

export async function fetchShareEarnPrefs(account) {
  const { data } = await axios.get(`${BASE}/prefs/${enc(account)}`, { timeout: TIMEOUT_MS });
  return data;
}

/** The creator's "let others fund Share & earn on my videos". */
export const saveShareEarnPrefs = (user, acceptOthers) => vouched('/prefs', user, { acceptOthers: !!acceptOthers });

/** The creator ends the pool on their own video (one someone else put money into). */
export const endSharePool = (user, permlink) => vouched('/end', user, { permlink });

/* ---------- The shared list ---------- */

const keyOf = (author, permlink) => `${String(author || '').toLowerCase().replace(/^@/, '')}/${permlink}`;
const EMPTY = { loaded: false, loading: false, error: false, at: 0, bounties: [], index: new Map(), meta: null };
let state = EMPTY;
let inFlight = null;
const listeners = new Set();

function set(next) {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
}

const isActive = (b) => !!b && (b.status ? b.status === 'active' : true) && (!b.endsAt || new Date(b.endsAt).getTime() > Date.now());

/**
 * Load the list unless the copy here is fresh. A failed load is remembered for
 * the same time as a good one, so a checker without the route is not asked again
 * by every card that mounts.
 */
export function loadShareBounties({ force = false } = {}) {
  if (inFlight) return inFlight;
  if (!force && state.at && Date.now() - state.at < LIST_TTL_MS) return Promise.resolve(state);
  set({ loading: true });
  inFlight = fetchShareBounties()
    .then((data) => {
      const list = Array.isArray(data?.bounties) ? data.bounties.filter(isActive) : [];
      const index = new Map(list.map((b) => [keyOf(b.author, b.permlink), b]));
      const meta = data ? { enabled: data.enabled === true, account: data.account, minHbd: data.minHbd, days: data.days, feePct: data.feePct, currencies: data.currencies || null } : null;
      set({ loaded: true, loading: false, error: false, at: Date.now(), bounties: list, index, meta });
      return state;
    })
    .catch(() => {
      set({ loaded: true, loading: false, error: true, at: Date.now() });
      return state;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

/** The active pool on a video from the shared list (no request), or null. */
export function bountyFor(author, permlink) {
  if (!author || !permlink) return null;
  const b = state.index.get(keyOf(author, permlink));
  return isActive(b) ? b : null;
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const snapshot = () => state;

/**
 * The shared list: `{ loaded, loading, error, bounties, meta, refresh }`.
 * Loads it on first use and again once it is older than LIST_TTL_MS.
 */
export function useShareBounties(enabled = true) {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => { if (enabled) loadShareBounties(); }, [enabled]);
  return { ...s, refresh: () => loadShareBounties({ force: true }) };
}

/** The active pool on one video, from the shared list, or null. */
export function useShareBounty(author, permlink, enabled = true) {
  const s = useShareBounties(enabled && !!author && !!permlink);
  if (!enabled) return null;
  const b = s.index.get(keyOf(author, permlink));
  return isActive(b) ? b : null;
}

/**
 * Whether Share & earn is switched on at the checker (its SHARE_BOUNTIES_ENABLED).
 * False until the list has loaded and said so: funding while it is off would send
 * HBD nothing picks up, so every way in to funding waits for this.
 */
export function useShareEarnOpen() {
  const s = useShareBounties();
  return !!(s.loaded && !s.error && s.meta && s.meta.enabled === true);
}

/** For tests: forget the shared list. */
export function _resetShareBounties() {
  state = EMPTY;
  inFlight = null;
  listeners.forEach((fn) => fn());
}

/* ---------- One video, one sharer ---------- */

export const videoBountyKey = (author, permlink) => ['share-bounty', 'video', author, permlink];
export const sharerEarningsKey = (name) => ['share-bounty', 'sharer', name];

export function useVideoBounty(author, permlink, enabled = true) {
  return useQuery({
    queryKey: videoBountyKey(author, permlink),
    queryFn: () => fetchVideoBounty(author, permlink),
    enabled: !!(enabled && author && permlink),
    staleTime: 30 * 1000,
    retry: false,
  });
}

export function useSharerEarnings(name, enabled = true) {
  return useQuery({
    queryKey: sharerEarningsKey(name),
    queryFn: () => fetchSharerEarnings(name),
    enabled: !!(enabled && name),
    staleTime: 60 * 1000,
    retry: false,
  });
}

/* ---------- Small helpers for the screens ---------- */

const clean = (n) => String(n || '').trim().toLowerCase().replace(/^@/, '');

/** The names of everyone who funded a pool, biggest first (older answers: the opener only). */
export function funderNames(bounty) {
  if (!bounty) return [];
  const list = Array.isArray(bounty.funders) ? bounty.funders : [];
  const names = list.map((f) => clean(typeof f === 'string' ? f : f && f.name)).filter(Boolean);
  if (names.length) return [...new Set(names)];
  return bounty.funder ? [clean(bounty.funder)] : [];
}

/** Did this account put money into the pool? */
export function fundedBy(bounty, name) {
  const me = clean(name);
  return !!me && funderNames(bounty).includes(me);
}

/**
 * "Funded by @a, @b +3" as data: the first `show` names and how many more.
 * `{ names: ['@a', '@b'], more: 3 }`, or null when nobody is known.
 */
export function fundersSummary(bounty, show = 2) {
  const names = funderNames(bounty);
  if (!names.length) return null;
  return { names: names.slice(0, show).map((n) => `@${n}`), more: Math.max(0, names.length - show) };
}

/** Whole days left until `endsAt`, at least 0 (a pool ending in 3 hours has 1 day left). */
export function daysLeft(endsAt, now = Date.now()) {
  const ms = new Date(endsAt).getTime() - now;
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.ceil(ms / (24 * 60 * 60 * 1000));
}

/* ---------- Currencies: HBD, HIVE and points ---------- */

/** Every currency a pool can hold, in the order the screens list them. */
export const SHARE_CURRENCIES = ['HBD', 'HIVE', 'POINTS'];

const positive = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/**
 * A pool's pots, in SHARE_CURRENCIES order: `[{ symbol, funded, estRemaining,
 * perView?, myEstimate? }]`, only the ones that hold something. A bounty from an
 * older checker (no `pots`) is one HBD pot from its flat fields.
 */
export function poolPots(bounty) {
  if (!bounty) return [];
  const pots = bounty.pots && typeof bounty.pots === 'object' ? bounty.pots : null;
  if (pots) {
    const list = SHARE_CURRENCIES.filter((s) => pots[s] && Number(pots[s].funded) > 0).map((s) => ({ symbol: s, ...pots[s] }));
    if (list.length) return list;
  }
  return [{ symbol: 'HBD', funded: bounty.funded, estRemaining: bounty.estRemaining, myEstimate: bounty.myEstimate }];
}

/**
 * The currencies the checker takes for funding, from its terms (the video
 * answer or the list): `[{ symbol, minOpen, perView }]`. HIVE only while the
 * checker knows its price, points only while it can take them. An older checker
 * (no `currencies`) takes HBD only, from `minHbd` (default 1).
 */
export function fundingCurrencies(terms) {
  const minHbd = positive(terms?.minHbd) ?? 1;
  const c = terms?.currencies;
  if (!c || typeof c !== 'object') return [{ symbol: 'HBD', minOpen: minHbd, perView: null }];
  const out = [{ symbol: 'HBD', minOpen: positive(c.HBD?.minOpen) ?? minHbd, perView: positive(c.HBD?.perView) }];
  if (positive(c.HIVE?.minOpen) && positive(c.HIVE?.perView)) {
    out.push({ symbol: 'HIVE', minOpen: positive(c.HIVE.minOpen), perView: positive(c.HIVE.perView) });
  }
  if (c.POINTS?.enabled === true && positive(c.POINTS?.minOpen)) {
    out.push({ symbol: 'POINTS', minOpen: Math.ceil(positive(c.POINTS.minOpen)), perView: positive(c.POINTS.perView) });
  }
  return out;
}

const POINTS_SPEND_PATH = '/share-bounties/fund-points';

/**
 * Put `amount` points into the pool on author/permlink, through the points
 * server like Promote with points: the session vouch, a wallet signature when
 * the server asks for one (428), a pending burn followed until done (202).
 * Resolves spendPointsAs's outcome ({ ok, body } or { ok: false, code, message }).
 */
export async function fundPoolWithPoints({ user, author, permlink, amount, sign }) {
  const { spendPointsAs } = await import('./pointsSpend');
  return spendPointsAs({ user, path: POINTS_SPEND_PATH, body: { author, permlink, amount: Math.floor(Number(amount)) }, sign });
}
