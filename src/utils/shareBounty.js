/**
 * Share & earn (share bounties): the sharer a personal link brought in.
 *
 * A creator funds a pool on one of their videos; for a week, signed-in Hive users
 * copy a personal link to it (`/watch?v=author/permlink&s=<sharer>`, Shorts:
 * `/shorts?v=…&s=…`). Whoever opens that link and really watches counts as a view
 * for the sharer. Everything that decides what counts is on the server (the player
 * service measures the watch, the checker splits the pool); this side only keeps
 * the sharer's name and hands it to the watch session.
 *
 * PER VIDEO, PER TAB. The name is kept in sessionStorage under the video the link
 * pointed at, and only that one: a share link for one video says nothing about the
 * next video someone wanders on to, and a link opened yesterday in another tab
 * says nothing about today. That is deliberately unlike ?ref= (utils/referral.js),
 * which is first-touch across the whole site.
 *
 * The key is the URL's author/permlink (the HIVE permlink on /watch). The watch
 * session itself runs on the embed ASSET permlink, so the hooks look the share up
 * with the URL values they were given, not with the resolved asset.
 */

import { getPlayerUrl } from './playerUrl';

const PREFIX = 'threespeak_share:';

// Hive's account-name shape, loosely (the same courtesy check as utils/referral.js):
// it keeps junk out of storage. The server validates the name properly.
const NAME_RE = /^[a-z0-9][a-z0-9.-]{1,15}$/;

/** A sharer name as stored and sent: lower case, no @, or null when it is not one. */
export function normaliseSharer(raw) {
  const v = String(raw || '').trim().toLowerCase().replace(/^@/, '');
  return NAME_RE.test(v) ? v : null;
}

const cleanAuthor = (a) => String(a || '').trim().toLowerCase().replace(/^@/, '');
const keyOf = (author, permlink) => `${PREFIX}${cleanAuthor(author)}/${String(permlink || '').trim()}`;
const usable = (author, permlink) => !!(cleanAuthor(author) && cleanAuthor(author) !== 'unknown' && String(permlink || '').trim());

/**
 * Remember who shared this video with this tab. A later link to the SAME video
 * replaces it: the link just opened is the one that brought the viewer back.
 * @returns {string|null} the sharer now kept for the video, if any.
 */
export function captureShare(author, permlink, rawSharer) {
  if (!usable(author, permlink)) return null;
  const name = normaliseSharer(rawSharer);
  if (!name) return shareFor(author, permlink);
  try {
    sessionStorage.setItem(keyOf(author, permlink), name);
  } catch {
    // Private mode or storage blocked: the view simply is not attributed.
  }
  return name;
}

/**
 * Read `v=author/permlink` and `s=` off a query string (a short's page, or a
 * watch page that has no author/permlink of its own yet) and remember the pair.
 */
export function captureShareFromSearch(search = typeof window !== 'undefined' ? window.location.search : '') {
  try {
    const params = new URLSearchParams(search);
    const [author, permlink] = String(params.get('v') || '').split('/');
    return captureShare(author, permlink, params.get('s'));
  } catch {
    return null;
  }
}

/** The sharer kept for this video in this tab, or null. */
export function shareFor(author, permlink) {
  if (!usable(author, permlink)) return null;
  try {
    return normaliseSharer(sessionStorage.getItem(keyOf(author, permlink)));
  } catch {
    return null;
  }
}

/** The first sharer kept under any of the permlinks a video goes by (a short has two). */
export function shareForAny(author, permlinks) {
  for (const p of [].concat(permlinks || [])) {
    const s = shareFor(author, p);
    if (s) return s;
  }
  return null;
}

/**
 * Whether sharing this video can earn the viewer anything: it has a running pool
 * and the viewer is neither its creator nor one of its funders (the checker pays
 * neither as a sharer). Signed out counts as yes: signing in gets the personal
 * link. The watch page's share tile says "Share & earn" only then.
 */
export function earnsFromSharing(bounty, viewer, author) {
  if (!bounty) return false;
  const me = normaliseSharer(viewer);
  if (!me) return true;
  if (me === cleanAuthor(author)) return false;
  const funders = Array.isArray(bounty.funders) && bounty.funders.length
    ? bounty.funders.map((f) => cleanAuthor(typeof f === 'string' ? f : f && f.name))
    : [cleanAuthor(bounty.funder)];
  return !funders.includes(me);
}

/**
 * Whether the watch page offers Share & earn funding (the More menu entry): Share &
 * earn is switched on, the viewer is signed in with a Hive wallet, and the video
 * is a published on-chain post (not live, not scheduled). The creator always may;
 * anyone else only when the checker says the video takes pools from others
 * (`othersMayFund`, the video answer's acceptsOthers).
 */
export function canFundShare({ open, onChain, isOwner, othersMayFund, isLive, scheduled, offChain }) {
  if (!open || !onChain || isLive || scheduled || offChain) return false;
  return !!isOwner || !!othersMayFund;
}

/**
 * Label and tooltip keys (shareEarn namespace) for the More menu funding entry.
 * With no pool yet it is "Share & earn". While a pool runs, the share tile already
 * reads "Share & earn" for viewers who can earn, so the entry says "Add to the
 * pool" instead: one name per action, never the same label twice on the page.
 */
export function fundShareLabels(bounty) {
  return bounty
    ? { label: 'watch.addToPool', title: 'fund.addTitle' }
    : { label: 'watch.shareAndEarn', title: 'fund.actionTitle' };
}

/**
 * The personal link for a video. `kind`: 'short' for the Shorts player, anything
 * else for the watch page. Without a sharer it is the plain link.
 */
export function shareLink(kind, author, permlink, sharer, origin = typeof window !== 'undefined' ? window.location.origin : 'https://3speak.tv') {
  const path = kind === 'short' ? '/shorts' : '/watch';
  const name = normaliseSharer(sharer);
  return `${origin}${path}?v=${cleanAuthor(author)}/${permlink}${name ? `&s=${name}` : ''}`;
}

/**
 * The share fields of a watch-session start body (POST /api/watch/start):
 *   share             the sharer whose link brought this viewer to the video
 *   shareViewerToken  proof of who the viewer is: a viewer who is the sharer is not counted, and a signed-in viewer counts once a day on any device
 *   shareTicket       the player's one-use ticket for this view (fetchShareTicket), when `getTicket` gives one
 *
 * Nothing at all when no share is kept for the video, or when the viewer is the
 * sharer (your own views of your own link earn nothing). The token is asked for
 * ONLY for a signed-in viewer with a share to back, so nothing identifying is
 * fetched otherwise. It is separate from `viewer` / `viewerToken`, which stay tied
 * to the rewards opt-in.
 *
 * @param {object}   args
 * @param {string}   args.author     URL author
 * @param {string|string[]} args.permlinks URL permlink(s) the share may be kept under
 * @param {string}   [args.viewer]   the signed-in Hive name, if any
 * @param {function} [args.getToken] () => Promise<string|null>, the watch token
 * @param {function} [args.getTicket] (share) => Promise<string|null>, the share ticket
 */
export async function shareStartFields({ author, permlinks, viewer, getToken, getTicket }) {
  const share = shareForAny(author, permlinks);
  if (!share) return {};
  const me = normaliseSharer(viewer);
  if (me && me === share) return {};
  const ask = (fn, ...args) => (typeof fn === 'function' ? Promise.resolve().then(() => fn(...args)).catch(() => null) : null);
  const [token, ticket] = await Promise.all([me ? ask(getToken) : null, ask(getTicket, share)]);
  return {
    share,
    ...(token ? { shareViewerToken: token } : {}),
    ...(ticket ? { shareTicket: ticket } : {}),
  };
}

/**
 * A one-use ticket for a share view of the asset `owner`/`permlink` (the player's
 * GET /api/share/ticket), or null (none issued, too many asked, offline). Fetched
 * by this browser, never by our server: the player binds it to the viewer's
 * address, and checks it when the watch session starts.
 */
export async function fetchShareTicket(owner, permlink, share) {
  if (!owner || !permlink || !share) return null;
  try {
    const q = new URLSearchParams({ v: `${owner}/${permlink}`, s: share });
    const res = await fetch(`${getPlayerUrl()}/api/share/ticket?${q}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return typeof data?.ticket === 'string' && data.ticket ? data.ticket : null;
  } catch {
    return null;
  }
}
