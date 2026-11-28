/**
 * Channel memberships: the client side of every call.
 *
 * - The checker (3speakchecks routes/memberships.js) is the source of truth:
 *   a channel's settings, its members wall, who is a member, the looks
 *   (colour, badge, months) drawn next to member names, paid playlists.
 * - The Okinoko subs contract holds the money: a creator's offer per asset
 *   (create_offer), a member's payment (pay_offer, the same flow as 3Speak Pro).
 * - Paying with 3Speak Points goes through the points server (hangouts
 *   POST /points/memberships/join), which signs the token approve + pay_offer.
 *
 * Settings and paid playlists are saved with a signed PUT: the creator's posting
 * key signs `3speak-memberships|settings|<channel>|<sha256 of body>|<ts>`,
 * either through @threespeak (preview API /api/memberships/sign, the same
 * delegated signing as hiding a tip) or the creator's own wallet.
 */
import { CHECKER_URL } from '../utils/config';
import {
  callSubsContract,
  buildTransferIntent,
  pollTxStatus,
  getVscBalance,
  depositAndCallContract,
  IS_VSC_TESTNET,
} from '../utils/vscContract';
import { spendPoints, walletSigner } from './pointsSpend';
import { pointsApiBase, notifyPointsChanged } from '../utils/pointsApi';
import {
  broadcastWithAioha,
  signMessageWithAioha,
  getCurrentProvider,
  isManteAuthLogin,
  establishWalletSession,
  KeyTypes,
  Providers,
} from '../hive-api/aioha';
import { t } from '../i18n';

const THREESPEAK_API = import.meta.env.VITE_THREESPEAK_API || '/api';

// ─── What a membership can be ───────────────────────────────────────────────

/** Billing intervals a creator can price (the subs contract also knows `daily`). */
export const MEMBER_INTERVALS = ['monthly', 'quarterly', 'semi_annual', 'yearly'];
/** Assets a membership can be paid in, as the UI names them. */
export const MEMBER_ASSETS = ['hbd', 'hive', '3sp'];
/** The perks a creator switches on (spec: channel-membership-settings.perks). */
export const PERK_KEYS = ['chatOnly', 'earlyAccess', 'polls', 'stories', 'emotes', 'newMemberAlert', 'wall'];
export const DEFAULT_MEMBER_COLOR = '#13c4d6';
export const BADGE_NAME_MAX = 24;
export const SHOP_DISCOUNT_MAX = 50;

const MAINNET_TOKEN = 'vsc1BjSH1ed6mATyc9gCeJSuHW9PERd2x1Bv7p';
const TESTNET_TOKEN = 'vsc1BkxcG5ykA9eyWaf8ayhf7tqbQEJ2BREw5m';

/** The 3SP token contract id (public), read at call time so tests can stub the env. */
export function pointsTokenContract() {
  return import.meta.env.VITE_POINTS_TOKEN_CONTRACT || (IS_VSC_TESTNET ? TESTNET_TOKEN : MAINNET_TOKEN);
}

/** The subs contract's asset string for a UI asset: 'hbd', 'hive' or 'token:<id>'. */
export function contractAsset(asset) {
  return asset === '3sp' ? `token:${pointsTokenContract()}` : asset;
}

/** The UI asset ('hbd' | 'hive' | '3sp') for a contract asset string, or null. */
export function uiAsset(asset) {
  const a = String(asset || '').toLowerCase();
  if (a === 'hbd' || a === 'hive') return a;
  if (a === '3sp' || a.startsWith('token:')) return '3sp';
  return null;
}

/** The ticker people read: HBD, HIVE, 3SP. */
export const assetLabel = (asset) => (uiAsset(asset) === '3sp' ? '3SP' : String(uiAsset(asset) || asset || '').toUpperCase());

/** A price as the contract wants it: 3 decimals for HIVE/HBD, whole units for 3SP. */
export function contractPrice(asset, price) {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (uiAsset(asset) === '3sp') return Number.isInteger(n) ? String(n) : null;
  return n >= 0.001 ? n.toFixed(3) : null;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/;
const cleanAccount = (a) => String(a || '').trim().toLowerCase().replace(/^@/, '');
const isAccount = (a) => ACCOUNT_RE.test(a);

/** Settings with every field present, for the studio form. */
export function normalizeSettings(raw, channel) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const perks = {};
  for (const k of PERK_KEYS) perks[k] = s.perks?.[k] === true;
  const offers = Array.isArray(s.offers) ? s.offers
    .map((o) => ({
      offerId: Number(o?.offerId) || null,
      asset: uiAsset(o?.asset),
      intervals: (Array.isArray(o?.intervals) ? o.intervals : [])
        .filter((i) => MEMBER_INTERVALS.includes(i?.interval) && Number(i?.price) > 0)
        .map((i) => ({ interval: i.interval, price: Number(i.price) })),
    }))
    .filter((o) => o.asset && o.intervals.length) : [];
  return {
    channel: cleanAccount(s.channel || channel),
    enabled: s.enabled === true,
    offers,
    color: HEX_COLOR_RE.test(s.color || '') ? s.color.toLowerCase() : DEFAULT_MEMBER_COLOR,
    badgeName: typeof s.badgeName === 'string' ? s.badgeName.slice(0, BADGE_NAME_MAX) : '',
    paidPlaylists: Array.isArray(s.paidPlaylists) ? s.paidPlaylists.filter((p) => p?.playlistId && p.offerId) : [],
    perks,
    shopDiscountPct: Math.max(0, Math.min(SHOP_DISCOUNT_MAX, Math.round(Number(s.shopDiscountPct) || 0))),
  };
}

/**
 * Problems with settings before saving, as i18n keys (empty = fine). Prices are
 * checked per offer: at least one priced interval when memberships are on.
 */
export function validateSettings(s) {
  const errors = [];
  if (!HEX_COLOR_RE.test(s?.color || '')) errors.push('memberships.studio.errors.color');
  if (String(s?.badgeName || '').length > BADGE_NAME_MAX || /[|<>]/.test(s?.badgeName || '')) errors.push('memberships.studio.errors.badgeName');
  const d = Number(s?.shopDiscountPct);
  if (!Number.isInteger(d) || d < 0 || d > SHOP_DISCOUNT_MAX) errors.push('memberships.studio.errors.discount');
  if (s?.enabled && !(s.offers || []).some((o) => o.offerId && o.intervals?.length)) errors.push('memberships.studio.errors.noOffer');
  return errors;
}

/** The settings body the checker stores (spec section 2), nothing else. */
export function settingsBody(s) {
  return {
    enabled: !!s.enabled,
    offers: (s.offers || [])
      .filter((o) => o.offerId && o.intervals?.length)
      .map((o) => ({
        offerId: Number(o.offerId),
        asset: contractAsset(o.asset),
        intervals: o.intervals.map((i) => ({ interval: i.interval, price: Number(i.price) })),
      })),
    color: String(s.color).toLowerCase(),
    // The checker wants 1 to 24 characters; its own default is "Member" (stored
    // data stays English, the badge is translated where it is drawn).
    badgeName: String(s.badgeName || '').trim() || 'Member',
    perks: Object.fromEntries(PERK_KEYS.map((k) => [k, !!s.perks?.[k]])),
    shopDiscountPct: Number(s.shopDiscountPct) || 0,
  };
}

// ─── Reads (checker, public, cached a minute) ───────────────────────────────

const TTL_MS = 60_000;
const readCache = new Map();

async function getJson(url, { cache = true } = {}) {
  const hit = cache ? readCache.get(url) : null;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p;
  const p = fetch(url)
    .then(async (r) => {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`checker ${r.status}`);
      return r.json();
    });
  if (cache) {
    readCache.set(url, { at: Date.now(), p });
    p.catch(() => readCache.delete(url));
  }
  return p;
}

/** Forget cached reads (after saving settings, joining, buying). */
export function forgetMemberships() {
  readCache.clear();
  looksCache.clear();
}

/** A channel's membership settings, or null when it offers none. */
export async function fetchMembershipSettings(channel) {
  const c = cleanAccount(channel);
  if (!isAccount(c)) return null;
  const d = await getJson(`${CHECKER_URL}/memberships/${encodeURIComponent(c)}`).catch(() => null);
  const s = d?.settings || d;
  return s && typeof s === 'object' ? normalizeSettings(s, c) : null;
}

/** True when a channel takes members right now: on, with a priced offer. */
export const offersMemberships = (s) => !!s?.enabled && (s.offers || []).some((o) => o.offerId && o.intervals?.length);

/** The members wall: [{ member, since, months }] (empty when the channel hides it). */
export async function fetchMembersWall(channel, limit = 60) {
  const c = cleanAccount(channel);
  if (!isAccount(c)) return [];
  const d = await getJson(`${CHECKER_URL}/memberships/${encodeURIComponent(c)}/members?limit=${Math.max(1, Math.min(200, limit))}`).catch(() => null);
  const list = Array.isArray(d) ? d : d?.members;
  return Array.isArray(list) ? list.filter((m) => isAccount(cleanAccount(m?.member))) : [];
}

/** Is `user` a member of `channel`: { member, since, months, paidUntil, color, badgeName }. */
export async function checkMembership(channel, user, { fresh = false } = {}) {
  const c = cleanAccount(channel);
  const u = cleanAccount(user);
  if (!isAccount(c) || !isAccount(u)) return { member: false };
  const d = await getJson(`${CHECKER_URL}/memberships/check?channel=${encodeURIComponent(c)}&user=${encodeURIComponent(u)}`, { cache: !fresh }).catch(() => null);
  return d && typeof d === 'object' ? { ...d, member: d.member === true } : { member: false };
}

/** The channels `user` is a member of: [{ channel, since, months, ... }]. */
export async function fetchMembershipsBy(user) {
  const u = cleanAccount(user);
  if (!isAccount(u)) return [];
  const d = await getJson(`${CHECKER_URL}/memberships/by/${encodeURIComponent(u)}`).catch(() => null);
  const list = Array.isArray(d) ? d : d?.memberships || d?.channels;
  return Array.isArray(list) ? list : [];
}

/** A channel's paid playlists for sale: [{ playlistId, offerId, asset, price }] (from its settings). */
export async function fetchPaidPlaylists(channel) {
  const s = await fetchMembershipSettings(channel);
  return s?.paidPlaylists || [];
}

/** May `user` watch: { allowed, via: 'member' | 'playlist' | null }. */
export async function fetchEntitled({ user, channel, video, playlist }) {
  const u = cleanAccount(user);
  if (!isAccount(u)) return { allowed: false, via: null };
  const q = new URLSearchParams({ user: u });
  if (channel) q.set('channel', cleanAccount(channel));
  if (video) q.set('video', video);
  if (playlist) q.set('playlist', playlist);
  const d = await getJson(`${CHECKER_URL}/memberships/entitled?${q}`, { cache: false }).catch(() => null);
  return { allowed: d?.allowed === true, via: d?.via || null };
}

// ─── Looks: colour + badge next to member names, batched ────────────────────
// One request per thread (max 100 names each), whatever order the names come
// in; names already looked up within a minute are not asked again, and two
// callers asking at once share the request.

const LOOKS_MAX = 100;
const looksCache = new Map(); // `${channel}|${user}` -> { at, look|null }
const looksInflight = new Map(); // channel -> Map(user -> promise)

/**
 * Member looks for `users` in `channel`: { [user]: { color, badgeName, months } },
 * members only (non-members are left out).
 */
export async function fetchMemberLooks(channel, users) {
  const c = cleanAccount(channel);
  if (!isAccount(c)) return {};
  const names = [...new Set((users || []).map(cleanAccount).filter(isAccount))];
  const out = {};
  const now = Date.now();
  const missing = [];
  const waits = [];
  const inflight = looksInflight.get(c) || new Map();
  looksInflight.set(c, inflight);
  for (const u of names) {
    const hit = looksCache.get(`${c}|${u}`);
    if (hit && now - hit.at < TTL_MS) { if (hit.look) out[u] = hit.look; continue; }
    if (inflight.has(u)) { waits.push(inflight.get(u).then((look) => { if (look) out[u] = look; })); continue; }
    missing.push(u);
  }
  for (let i = 0; i < missing.length; i += LOOKS_MAX) {
    const chunk = missing.slice(i, i + LOOKS_MAX);
    const req = fetch(`${CHECKER_URL}/memberships/looks?channel=${encodeURIComponent(c)}&users=${chunk.map(encodeURIComponent).join(',')}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    for (const u of chunk) {
      const p = req.then((d) => {
        const raw = d?.users?.[u];
        const look = raw && typeof raw === 'object' ? {
          color: HEX_COLOR_RE.test(raw.color || '') ? raw.color : DEFAULT_MEMBER_COLOR,
          badgeName: typeof raw.badgeName === 'string' ? raw.badgeName.slice(0, BADGE_NAME_MAX) : '',
          months: Math.max(0, Math.floor(Number(raw.months) || 0)),
        } : null;
        // A failed request is not "not a member": leave it out of the cache.
        if (d) looksCache.set(`${c}|${u}`, { at: Date.now(), look });
        inflight.delete(u);
        return look;
      });
      inflight.set(u, p);
      waits.push(p.then((look) => { if (look) out[u] = look; }));
    }
  }
  await Promise.all(waits);
  return out;
}

/**
 * The name colour to draw for someone inside a channel: the channel's member
 * colour wins over a colour bought in the points shop (owner decision).
 */
export function pickNameColor(memberLook, cosmeticLook) {
  return memberLook?.color || cosmeticLook?.color || null;
}

// ─── Signed writes (checker PUTs) ───────────────────────────────────────────

/** sha256 of a string, hex. */
export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * JSON with every object's keys sorted and undefined keys dropped: what the
 * checker hashes. Keep in lockstep with canonicalJson() in
 * 3speakchecks/utils/memberships.js and server/index.cjs.
 */
export function canonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** The message the creator signs: `3speak-memberships|<kind>|<channel>|<hash>|<ts>`. */
export function membershipMessage({ kind, channel, hash, timestamp }) {
  return ['3speak-memberships', kind, channel, hash, String(timestamp)].join('|');
}

const SIGN_CAPABLE_PROVIDERS = new Set([Providers.Keychain, Providers.HiveAuth, Providers.PeakVault, Providers.Ledger]);
const canSignLocally = () => !isManteAuthLogin() && SIGN_CAPABLE_PROVIDERS.has(getCurrentProvider());

async function signViaThreespeak({ channel, kind, body }) {
  const provider = getCurrentProvider();
  const isWallet = !!provider && provider !== Providers.HiveSigner && !isManteAuthLogin();
  const doPost = async () => {
    const headers = { 'Content-Type': 'application/json' };
    if (provider === Providers.HiveSigner) {
      let token = null;
      try { token = localStorage.getItem('hivesignerToken'); } catch { /* no storage */ }
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const r = await fetch(`${THREESPEAK_API}/memberships/sign`, {
      method: 'POST', headers, credentials: 'include',
      body: JSON.stringify({ kind, body, username: channel }),
    });
    return { r, d: await r.json().catch(() => ({})) };
  };
  let { r, d } = await doPost();
  if (isWallet && r.status === 401 && d?.reason === 'not_signed_in_as' && await establishWalletSession(channel)) {
    ({ r, d } = await doPost());
  }
  if (!r.ok || !d.signature) throw new Error(d.error || t('memberships.errors.signFailed'));
  if (String(d.username || channel).toLowerCase() !== channel) throw new Error(t('memberships.errors.signFailed'));
  return { signature: d.signature, timestamp: d.timestamp };
}

async function signLocally({ channel, kind, body }) {
  const timestamp = Date.now();
  const hash = await sha256Hex(canonicalJson(body));
  const res = await signMessageWithAioha(
    membershipMessage({ kind, channel, hash, timestamp }),
    KeyTypes.Posting,
    t('memberships.studio.walletPrompt'),
  );
  if (!res?.success || !res.result) throw new Error(t('memberships.errors.signFailed'));
  return { signature: res.result, timestamp };
}

async function signedPut(url, kind, body, channel) {
  let signed;
  try {
    signed = await signViaThreespeak({ channel, kind, body });
  } catch (err) {
    if (!canSignLocally()) throw err;
    signed = await signLocally({ channel, kind, body });
  }
  const r = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [kind]: body, signature: signed.signature, timestamp: signed.timestamp }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d?.success === false) {
    if (r.status === 403 && (d?.code === 'pro_required' || d?.error === 'pro_required' || d?.reason === 'pro_required')) {
      throw Object.assign(new Error(t('memberships.studio.proOnly')), { code: 'pro_required' });
    }
    if (r.status === 404 && (!d?.error || /not enabled/i.test(d.error))) throw Object.assign(new Error(t('memberships.errors.unavailable')), { code: 'unavailable' });
    throw new Error(d?.error || t('memberships.errors.saveFailed'));
  }
  forgetMemberships();
  return d;
}

/** Save a channel's membership settings (the creator only). Resolves the checker's answer. */
export function saveMembershipSettings(channel, settings) {
  const c = cleanAccount(channel);
  if (!isAccount(c)) return Promise.reject(new Error(t('memberships.errors.saveFailed')));
  return signedPut(`${CHECKER_URL}/memberships/${encodeURIComponent(c)}/settings`, 'settings', settingsBody(settings), c);
}

/**
 * Sell a playlist ({ offerId, asset, price }) or stop selling it
 * ({ ..., enabled: false }; buyers keep it).
 */
export function savePaidPlaylist(channel, playlistId, playlist) {
  const c = cleanAccount(channel);
  const id = String(playlistId || '');
  if (!isAccount(c) || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return Promise.reject(new Error(t('memberships.errors.saveFailed')));
  const body = {
    playlistId: id,
    offerId: Number(playlist.offerId),
    asset: contractAsset(uiAsset(playlist.asset)),
    price: Number(playlist.price),
    enabled: playlist.enabled !== false,
  };
  return signedPut(`${CHECKER_URL}/memberships/${encodeURIComponent(c)}/playlists/${encodeURIComponent(id)}`, 'playlist', body, c);
}

// ─── The subs contract: offers and payments ─────────────────────────────────

/**
 * The create_offer payload: `name|subscription|monthly=5.000,yearly=50.000|hbd|description`
 * (or `name|one_time|5.000|hbd|description`). Throws on a price the contract would refuse.
 */
export function buildOfferPayload({ name, asset, intervals, oneTimePrice, description }) {
  const clean = (s, max) => String(s || '').replace(/[|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const n = clean(name, 100);
  const d = clean(description, 500);
  if (!n || !d) throw new Error(t('memberships.errors.offerText'));
  const a = contractAsset(uiAsset(asset));
  if (!uiAsset(asset)) throw new Error(t('memberships.errors.price'));
  if (oneTimePrice != null) {
    const p = contractPrice(asset, oneTimePrice);
    if (!p) throw new Error(t('memberships.errors.price'));
    return `${n}|one_time|${p}|${a}|${d}`;
  }
  const pricing = (intervals || []).map((i) => {
    const p = contractPrice(asset, i.price);
    if (!p || !MEMBER_INTERVALS.includes(i.interval)) throw new Error(t('memberships.errors.price'));
    return `${i.interval}=${p}`;
  });
  if (!pricing.length) throw new Error(t('memberships.errors.price'));
  return `${n}|subscription|${pricing.join(',')}|${a}|${d}`;
}

/** The offer id in create_offer's answer ("offer created with ID: 7"), or null. */
export function parseOfferId(ret) {
  const m = /ID:\s*(\d+)/i.exec(String(ret || ''));
  return m ? Number(m[1]) : null;
}

async function runContract(action, payload, intents, onProgress) {
  const res = await callSubsContract(action, payload, intents, KeyTypes.Active);
  const out = await pollTxStatus(res.result, 120000, onProgress);
  if (out.status !== 'success') throw new Error(out.result || t('memberships.errors.contract'));
  return out.result;
}

/** Create a subs offer as the signed-in creator. Resolves its id. */
export async function createOffer(args, { onProgress } = {}) {
  const ret = await runContract('create_offer', buildOfferPayload(args), [], onProgress);
  const id = parseOfferId(ret);
  if (!id) throw new Error(t('memberships.errors.contract'));
  return id;
}

/** Close an offer for new members (existing members keep theirs until it runs out). */
export async function closeOffer(offerId, { onProgress } = {}) {
  await runContract('close_offer', String(Number(offerId)), [], onProgress);
}

/**
 * Pay an offer in HIVE or HBD, the 3Speak Pro way: what the Magi balance does
 * not cover is deposited from Hive in the same transaction, so one signature.
 * `interval` null = a one-time offer (a paid playlist).
 */
export async function payOfferNative({ user, offerId, interval, price, asset, onProgress }) {
  const a = uiAsset(asset);
  if (a !== 'hive' && a !== 'hbd') throw new Error(t('memberships.errors.price'));
  const amount = Number(price);
  if (!(amount > 0)) throw new Error(t('memberships.errors.price'));
  const bal = await getVscBalance(user).catch(() => ({ hive: 0, hbd: 0 }));
  const gap = amount - (bal[a] || 0);
  const deposit = gap > 0 ? Math.ceil(gap * 1000) / 1000 : 0;
  const intent = buildTransferIntent(amount.toFixed(3), a);
  const payload = interval ? `${Number(offerId)}|${interval}` : `${Number(offerId)}`;
  const res = deposit > 0
    ? await depositAndCallContract(deposit.toFixed(3), a, user, 'pay_offer', payload, [intent])
    : await callSubsContract('pay_offer', payload, [intent], KeyTypes.Active);
  const out = await pollTxStatus(res.result, 120000, onProgress);
  if (out.status !== 'success') throw new Error(out.result || t('memberships.errors.contract'));
  forgetMemberships();
  return out;
}

// ─── Paying with 3Speak Points (points server) ──────────────────────────────

async function pointsCall({ login, user, path, body, sign, onPending }) {
  const token = (await login(user, { interactive: false })) || (await login(user, { interactive: true }));
  if (!token) return { ok: false, code: 'session' };
  const api = pointsApiBase();
  const out = await spendPoints({
    apiBaseUrl: api,
    url: `${api}${path}`,
    body,
    headers: () => ({ Authorization: `Bearer ${token}` }),
    sign: walletSigner(sign || ((ops) => broadcastWithAioha(ops, 'posting'))),
    onPending,
  });
  if (out.ok) { notifyPointsChanged(); forgetMemberships(); }
  return out;
}

/** Join a channel with 3SP. Resolves { ok, body } or { ok: false, code, message } (code 'token_required' = not live yet). */
export function joinWithPoints({ login, user, channel, offerId, interval, sign, onPending }) {
  return pointsCall({ login, user, path: '/points/memberships/join', body: { channel: cleanAccount(channel), offerId: Number(offerId), interval }, sign, onPending });
}

/** Buy a paid playlist of `channel` with 3SP (members only). Same answers as joinWithPoints. */
export function buyPlaylistWithPoints({ login, user, channel, playlistId, sign, onPending }) {
  return pointsCall({ login, user, path: '/points/playlists/buy', body: { channel: cleanAccount(channel), playlistId: String(playlistId) }, sign, onPending });
}

/** The message for a failed join or buy, or null when the user just closed the wallet. */
export function payFailText(out) {
  if (out?.code === 'sign' && /cancel|reject|denied/i.test(out.message || '')) return null;
  if (out?.code === 'token_required') return t('memberships.join.tokenRequired');
  if (out?.code === 'session') return t('memberships.join.pointsSession');
  if (out?.code === 'off') return t('memberships.errors.unavailable');
  if (out?.code === 'members_only') return t('memberships.playlist.membersOnlyBuy');
  if (out?.code === 'insufficient') return t('memberships.join.notEnoughPoints');
  if (out?.code === 'busy') return t('memberships.join.busy');
  if (out?.code === 'timeout') return t('memberships.join.pending');
  if (/cancel|reject|denied/i.test(out?.message || '')) return null;
  return out?.message || t('memberships.errors.joinFailed');
}

// ─── Early access on members-only uploads ───────────────────────────────────

const YEAR_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * True for an early-access date the upload server takes: in the future, at
 * most a year ahead (embedvideos answers 422 otherwise).
 */
export function validPublicAt(value, now = Date.now()) {
  const at = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(at) && at > now && at <= now + YEAR_MS;
}

/**
 * The `public_at` field for the upload token and finalize bodies: only on a
 * members-only upload with a valid date, else nothing.
 */
export function earlyAccessBody(gated, publicAt, now = Date.now()) {
  return gated && validPublicAt(publicAt, now) ? { public_at: new Date(publicAt).toISOString() } : {};
}

/** The early-access date the gate holds for a creator's own video: { publicAt, registered }. */
export async function fetchGatedPublicAt(permlink) {
  const r = await fetch(`${THREESPEAK_API}/gated/${encodeURIComponent(permlink)}/allowlist`, { credentials: 'include' });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || t('memberships.errors.saveFailed'));
  return { publicAt: d.publicAt || null, registered: d.registered !== false };
}

/** Change it (ISO, or null = members only for good). 409 while the video still encodes. */
export async function saveGatedPublicAt(permlink, publicAt) {
  const r = await fetch(`${THREESPEAK_API}/gated/${encodeURIComponent(permlink)}/public-at`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ publicAt }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || t('memberships.errors.saveFailed'));
  return d.publicAt ?? publicAt;
}

/** A `datetime-local` value ("2026-12-01T18:00") for an ISO date, in local time. */
export function toLocalInput(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ─── One-time unlock of a single members-only post (spec section 6) ─────────

/** Whether a post can be unlocked once: { oneTime, offerId, asset, price } (oneTime false when not). */
export async function fetchPaidPost(author, permlink) {
  const a = cleanAccount(author);
  if (!isAccount(a) || !permlink) return { oneTime: false };
  const d = await getJson(`${CHECKER_URL}/memberships/posts/${encodeURIComponent(a)}/${encodeURIComponent(permlink)}`).catch(() => null);
  if (d?.oneTime !== true || !d.offerId) return { oneTime: false };
  return { oneTime: true, offerId: Number(d.offerId), asset: uiAsset(d.asset), price: Number(d.price) };
}

/**
 * Sell one post ({ offerId, asset, price }) or stop selling it
 * (enabled: false; buyers keep it). The creator signs it like the settings.
 */
export function savePaidPost(channel, permlink, post) {
  const c = cleanAccount(channel);
  const p = String(permlink || '');
  if (!isAccount(c) || !/^[a-z0-9-]{1,255}$/.test(p)) return Promise.reject(new Error(t('memberships.errors.saveFailed')));
  const body = {
    permlink: p,
    offerId: Number(post.offerId),
    asset: contractAsset(uiAsset(post.asset)),
    price: Number(post.price),
    enabled: post.enabled !== false,
  };
  return signedPut(`${CHECKER_URL}/memberships/${encodeURIComponent(c)}/posts/${encodeURIComponent(p)}`, 'post', body, c);
}

/** Unlock a post with 3SP. Same answers as joinWithPoints. */
export function buyPostWithPoints({ login, user, author, permlink, sign, onPending }) {
  return pointsCall({ login, user, path: '/points/posts/buy', body: { author: cleanAccount(author), permlink: String(permlink) }, sign, onPending });
}

/**
 * Create a one-time offer for something the creator sells (a playlist, a post)
 * and save it to the checker with `save(offerId)`. Resolves the offer id.
 */
export async function createOneTimeSale({ name, description, asset, price, save, onProgress }) {
  const offerId = await createOffer({ name, description, asset, oneTimePrice: price }, { onProgress });
  await save(offerId);
  return offerId;
}
