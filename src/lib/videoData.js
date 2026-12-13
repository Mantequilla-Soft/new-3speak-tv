// Replacements for the retired union GraphQL API (union.us-02.infra.3speak.tv).
// Video metadata now comes from Hive (post + account), suggestions from the
// checker REST API, and the HLS source from play.3speak.tv — the same sources
// the rest of the app and the player SDK already use. Shapes mirror what the
// old `socialPost` / `profile` / feed queries returned so callers are unchanged.
import { getHiveClient, getHiveUrl, demoteNode } from '../utils/hiveNode';
import { getPlayerUrl } from '../utils/playerUrl';
import { useAppStore } from './store';

// Extra feed params: interests (checker weights the feed toward them), currentuser
// (needed for BOTH the always-on dismissals and hide-watched), and the
// hide-watched preference itself.
function feedParams() {
  let p = '';
  try {
    const st = useAppStore.getState();
    const list = st.interests;
    if (Array.isArray(list) && list.length) p += `&interests=${encodeURIComponent(list.join(','))}`;
    if (st.user) {
      p += `&currentuser=${encodeURIComponent(st.user)}`;
      p += `&hidewatched=${st.hideWatched ? '1' : '0'}`;
    }
  } catch (_) { /* ignore */ }
  return p;
}

const hiveClient = getHiveClient();
const CHECKER_URL = import.meta.env.VITE_CHECKER_URL || 'https://checker.3speak.tv';
// Read the player backend at USE-time (getPlayerUrl) so it reflects the health-picked
// fallback, not the primary captured at module load.

function parseMeta(jm) {
  if (!jm) return {};
  if (typeof jm === 'object') return jm;
  try { return JSON.parse(jm); } catch { return {}; }
}

// Hive profile — replaces GET_PROFILE / USER_DETAILS.
// Hive community ids are `hive-` + digits; anything else in `category` is a tag.
const HIVE_COMMUNITY_RE = /^hive-\d+$/;

export async function fetchHiveProfile(username) {
  if (!username) return null;
  let account = null;
  try {
    const accounts = await hiveClient.call('condenser_api', 'get_accounts', [[username]]);
    account = accounts?.[0] || null;
  } catch (_) { /* fall through to a minimal profile */ }

  const meta = parseMeta(account?.posting_json_metadata);
  const legacy = parseMeta(account?.json_metadata);
  const p = meta.profile || legacy.profile || {};
  return {
    id: username,
    did: username,
    username,
    name: p.name || username,
    about: p.about || '',
    images: {
      avatar: p.profile_image || `/img/u/${username}/avatar/small`,
      cover: p.cover_image || '',
    },
  };
}

// HLS play source — replaces GET_VIDEO.spkvideo. play.3speak.tv resolves the
// manifest from author/permlink (embed assets first, then legacy videos), the
// same path the player SDK's load()/fetchSource() takes.
export async function fetchPlaySource(author, permlink) {
  if (!author || author === 'unknown' || !permlink) return null;
  const tryPath = async (path) => {
    try {
      const r = await fetch(`${getPlayerUrl()}${path}?v=${author}/${permlink}`);
      if (!r.ok) return null;
      const j = await r.json();
      if (!j || j.success === false || !j.videoUrl) return null;
      return j;
    } catch (_) { return null; }
  };
  const data = (await tryPath('/api/embed')) || (await tryPath('/api/watch'));
  if (!data) return null;
  return {
    play_url: data.videoUrl,
    thumbnail_url: data.thumbnail || data.thumbnailUrl || null,
    duration: data.duration || 0,
    // A finished OpenPods stream gets its recording published as a VOD under
    // the SAME owner/permlink. The Hive post keeps `video.live: true` forever,
    // so the watch page needs this to know the stream is over and a real
    // video is ready. `isPlaceholder` is the encoder's "still processing" card.
    status: data.status || null,
    published: data.status === 'published' && data.isPlaceholder !== true,
    // The player is serving a notice clip (processing, deleted or failed), not the video.
    placeholder: data.isPlaceholder === true,
    // An admin banned the video: the player plays the deleted notice, and the watch
    // page shows "not available" instead.
    banned: data.banned === true,
  };
}

// Video post details — replaces GET_VIDEO_DETAILS. Built straight from the Hive
// post (the player loads its own source via author/permlink, so the spkvideo
// here is only a hint for the editor/clip feature). Same shape the old
// `socialPost` HivePost returned.
// Thumbnail + playable source, read out of a post's video metadata. Shared by
// the Hive path and the off-chain fallback below so the watch page cannot
// resolve the same fields differently depending on where the post lives.
function videoSourcesFrom(meta) {
  const info = meta?.video?.info || {};
  let thumbnail_url = null;
  if (info.sourceMap) {
    const t = info.sourceMap.find((s) => s.type === 'thumbnail');
    if (t) thumbnail_url = t.url;
  }
  if (!thumbnail_url && meta?.image?.[0]) thumbnail_url = meta.image[0];

  let play_url = info.video_v2 || info.file || null;
  if (!play_url && info.sourceMap) {
    const v = info.sourceMap.find((s) => s.type === 'video');
    if (v) play_url = v.url;
  }
  return { thumbnail_url, play_url, duration: info.duration || 0 };
}

/**
 * A post that only exists on 3Speak, because its author has no Hive account.
 *
 * Reached only when Hive has nothing, so it costs a request exactly once per
 * genuinely-missing post — and without it every card in the "Just getting
 * started" section would be a dead link.
 *
 * Zeroed stats and a null community are the honest values, not placeholders:
 * an off-chain post has no votes, no payout and no Hive category.
 */
async function fetchIncubationVideoDetails(author, permlink) {
  let data;
  try {
    const { fetchIncubationPost } = await import('./incubation');
    data = await fetchIncubationPost(author, permlink);
  } catch {
    return null;
  }
  if (!data?.post) return null;

  const meta = data.post.jsonMetadata || {};
  const { thumbnail_url, play_url, duration } = videoSourcesFrom(meta);

  return {
    live: false,
    roomName: null,
    title: data.post.title || '',
    body: data.post.body || '',
    json_metadata: JSON.stringify(meta),
    author: {
      id: data.author?.handle || author,
      username: data.author?.handle || author,
      profile: {
        name: data.author?.handle || author,
        images: { avatar: '/pwa-192x192.png' },
      },
    },
    stats: { num_comments: 0, num_votes: 0, total_hive_reward: 0 },
    community: null,
    created_at: data.post.created,
    tags: meta.tags || [],
    parent_permlink: data.post.parentPermlink || '',
    spkvideo: (play_url || thumbnail_url) ? { play_url, thumbnail_url, duration } : null,
    // Lets the watch page hide voting, payout and anything else that assumes a
    // post exists on chain.
    _incubation: true,
  };
}

// A node having a bad moment answers with a JSON-RPC error of its own (HTTP 500,
// code -32600 "Received an invalid response from the endpoint": api.deathwing.me
// on 2026-11-05). dhive raises that as an RPCError, just like a missing post, but
// it says nothing about the post. Taken for "not found", it showed visitors
// "Video not found" for videos that exist, whenever the session's node hiccuped.
const NODE_FAILURE_TEXT = [
  'invalid response from the endpoint', 'internal error', 'bad gateway',
  'service unavailable', 'gateway timeout', 'too many requests', 'timeout', 'upstream',
];
const NODE_FAILURE_CODES = new Set([-32600, -32603]);

function rpcErrorText(err) {
  const info = err?.jse_info || {};
  return [
    err?.message,
    err?.jse_shortmsg,
    info.message,
    info?.extension?.assertion_expression,
  ].filter(Boolean).join(' ').toLowerCase();
}

export function isHiveNodeFailure(err) {
  const msg = rpcErrorText(err);
  if (msg.includes('does not exist')) return false;
  return NODE_FAILURE_CODES.has(err?.jse_info?.code) || NODE_FAILURE_TEXT.some((t) => msg.includes(t));
}

// get_content on the session's node; a node failure moves the session to the next
// node and asks again. Every node failing is thrown on, so the page offers Retry
// instead of claiming the video is gone.
const NODE_ATTEMPTS = 3;
async function getContent(author, permlink) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await hiveClient.call('condenser_api', 'get_content', [author, permlink]);
    } catch (err) {
      if (!isHiveNodeFailure(err) || attempt >= NODE_ATTEMPTS) throw err;
      const failed = getHiveUrl();
      if (demoteNode(failed) === failed) throw err; // nowhere else to go
    }
  }
}

export async function fetchVideoDetails(author, permlink) {
  if (!author || author === 'unknown' || !permlink) return null;
  let post;
  try {
    post = await getContent(author, permlink);
  } catch (err) {
    // Newer Hive nodes throw a JSON-RPC assertion error ("Post a/p does not
    // exist", code -32602) for a missing post instead of returning an empty
    // object. That's "not found" (→ null), NOT a network problem — only genuine
    // transport failures should bubble up and show the "Network error" screen.
    // dhive does NOT put the useful text in `err.message`: for a missing post
    // that reads " category=hivemind", which matched none of these patterns, so
    // every not-found fell through to `throw` and the watch page reported a
    // network error. The assertion lives in jse_info.extension instead, so the
    // whole error surface is searched rather than one field of it. A node
    // failure that outlasted every retry is not "missing" either.
    const msg = rpcErrorText(err);
    const isMissing = !isHiveNodeFailure(err) && (msg.includes('does not exist')
      || msg.includes('-32602')
      || msg.includes('assert')
      || err?.name === 'RPCError');
    if (isMissing) {
      return await fetchIncubationVideoDetails(author, permlink);
    }
    throw err;
  }
  if (!post || !post.author) return await fetchIncubationVideoDetails(author, permlink);

  const meta = parseMeta(post.json_metadata);
  const videoInfo = meta.video?.info || {};

  const { thumbnail_url, play_url } = videoSourcesFrom(meta);

  const payout =
    parseFloat(post.total_payout_value) +
    parseFloat(post.curator_payout_value) +
    parseFloat(post.pending_payout_value || '0');

  let spkvideo = null;
  if (play_url) spkvideo = { play_url, thumbnail_url, duration: videoInfo.duration || 0 };
  else if (thumbnail_url) spkvideo = { play_url: null, thumbnail_url, duration: videoInfo.duration || 0 };

  // Live OpenPods session announced via a full post (see openpodAnnounce):
  // `video.live` marks it, and the room name doubles as the permlink. The
  // watch page renders the live player in place of the VOD one, but keeps all
  // the real-post features (details, voting, commenting).
  const live = !!meta.video?.live;
  const roomName = live ? (meta.openpodRoom || videoInfo.permlink || permlink) : null;

  return {
    live,
    roomName,
    title: post.title,
    body: post.body,
    // Carried through raw so the watch page can read flags this mapper does not
    // model — supporters-only being the one that matters, since a gated post
    // whose flag is dropped here silently plays the encrypted IPFS manifest
    // instead of asking the gate, and stalls forever on a key it cannot fetch.
    json_metadata: post.json_metadata,
    author: {
      id: post.author,
      username: post.author,
      profile: {
        name: post.author,
        images: { avatar: `/img/u/${post.author}/avatar/small` },
      },
    },
    stats: {
      num_comments: post.children || 0,
      num_votes: post.active_votes?.length || 0,
      total_hive_reward: payout,
    },
    // A Hive post's `category` is the community it was published into — but ONLY
    // when it actually went to one. Posted straight to a personal blog, Hive
    // sets `category` to the FIRST TAG instead, so trusting it blindly labelled
    // an ordinary upload as a community and drew a badge (with the avatar of
    // whichever account happens to share that tag's name) for a community that
    // doesn't exist. Community ids are always `hive-<digits>`.
    community: HIVE_COMMUNITY_RE.test(post.category || '')
      ? { _id: post.category, title: post.category }
      : null,
    created_at: post.created,
    tags: meta.tags || [],
    // '' for a post at the top level; a reply (a reaction opened on /watch) names its parent.
    parent_author: post.parent_author || '',
    parent_permlink: post.parent_permlink,
    spkvideo,
  };
}

// Suggestion feeds — replace TRENDING_FEED / GET_AUTHOR_VIDEOS / GET_RELATED.
// Checker feed items already carry spkvideo/stats/images and are the shape Card3
// (and filterValidVideos) consume, so no remapping is needed.
// `nsfw`: the viewer shows NSFW (the checker leaves it out unless asked).
export async function fetchTrendingFeed(limit = 20, { nsfw = false } = {}) {
  try {
    const r = await fetch(`${CHECKER_URL}/feeds/trendingSorted?limit=${limit}${nsfw ? '&nsfw=true' : ''}${feedParams()}`);
    const j = await r.json();
    return j?.videos || [];
  } catch (_) { return []; }
}

// Sidebar recommendations for a watch page: biased toward the current video's
// topic, the user's interests, and the same creator (see /feeds/related).
//
// Returns `currentTopic` alongside the videos — the winning topic the checker
// resolved for THIS video. The recommended-shorts rail reuses it to ask for shorts
// about the same thing, so that costs no extra round trip.
const EMPTY_RELATED = { videos: [], currentTopic: null };

export async function fetchRelatedFeed(author, permlink, limit = 24, { nsfw = false } = {}) {
  if (!author || !permlink || author === 'unknown') return EMPTY_RELATED;
  try {
    const r = await fetch(
      `${CHECKER_URL}/feeds/related/${encodeURIComponent(author)}/${encodeURIComponent(permlink)}?limit=${limit}${nsfw ? '&nsfw=true' : ''}${feedParams()}`
    );
    const j = await r.json();
    return { videos: j?.videos || [], currentTopic: j?.currentTopic || null };
  } catch (_) { return EMPTY_RELATED; }
}

// One page of the discover feed: what "More videos" on a watch page keeps loading
// once the related videos run out (/feeds/related stops at 40 and has no pages).
// A fixed seed keeps the order stable from page to page.
export async function fetchDiscoverPage(page = 1, { limit = 24, seed, nsfw = false } = {}) {
  try {
    const r = await fetch(
      `${CHECKER_URL}/feeds/discover?page=${page}&limit=${limit}${seed ? `&seed=${seed}` : ''}${nsfw ? '&nsfw=true' : ''}${feedParams()}`
    );
    const j = await r.json();
    return j?.videos || [];
  } catch { return []; }
}

export async function fetchAuthorVideos(author, limit = 10) {
  if (!author || author === 'unknown') return [];
  try {
    const r = await fetch(
      `${CHECKER_URL}/api/my-videos?username=${encodeURIComponent(author)}&limit=${limit}&offset=0&status=published&sort=newest`,
    );
    const j = await r.json();
    // Shape: { success, data: { total, videos: [...] } }
    return j?.data?.videos || j?.videos || [];
  } catch (_) { return []; }
}
