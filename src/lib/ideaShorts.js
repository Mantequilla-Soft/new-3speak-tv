/**
 * Ideas: short videos of practical ideas (how to, try this, a better way), made
 * from Wikipedia articles, written by AI and checked against the article. They
 * come from the checker (routes/ideaShorts.js), not from Hive: no author, no
 * votes, no comments, no payout.
 *
 * Two places show them on /shorts: a few are mixed into the feed (every Nth slot,
 * like the warm-up shorts), and the Ideas tab lists only the ones this viewer has
 * not seen yet.
 *
 * "Seen" is kept on this device always, and on the checker too when the viewer is
 * signed in and left watch history on, so the tab skips them on every device.
 */
import { CHECKER_URL } from '../utils/config';
import { sessionVouch } from './podcastProgress';

const API = `${CHECKER_URL}/idea-shorts`;
const SEEN_KEY = '3speak-ideas-seen';
const SEEN_MAX = 500;
// One idea after every this many shorts in the regular feed.
export const IDEA_EVERY = 6;
export const IDEA_ID_RE = /^idea-[a-z0-9-]{3,90}$/;
// The subtitle generator keeps an idea's captions like any video's, under this
// author with the idea's id as the permlink (Mongo `subtitles`).
export const IDEA_SUBTITLE_AUTHOR = 'idea-shorts';
const CAPTIONS_OFF_KEY = '3speak-ideas-captions-off';

/**
 * Captions on ideas come on by themselves, unless the viewer turned them off on
 * one: that choice holds for the next ideas too, on this device.
 */
export function ideaCaptionsOff() {
  try { return localStorage.getItem(CAPTIONS_OFF_KEY) === '1'; } catch { return false; }
}

export function setIdeaCaptionsOff(off) {
  try {
    if (off) localStorage.setItem(CAPTIONS_OFF_KEY, '1');
    else localStorage.removeItem(CAPTIONS_OFF_KEY);
  } catch { /* private mode */ }
}

/**
 * The link to one idea in the shorts player. Always the main site, never preview,
 * like the "Watch on 3Speak" line under every post: it goes into Hive posts.
 */
export const ideaLink = (id) => `https://3speak.tv/shorts?idea=${encodeURIComponent(id)}`;

/**
 * What the shorts feed keeps in the page's history entry while it shows an idea
 * it mixed into the regular feed (its address is ?idea=<id> then too), so that a
 * reload there stays on that feed instead of opening the Ideas tab.
 */
export const IDEA_IN_FEED_STATE = Object.freeze({ ideaInFeed: 1 });

/**
 * Whether /shorts opened on a shared idea (?idea=<id>) should switch to the Ideas
 * tab, so scrolling on from it brings more ideas, not the regular feed (owner
 * 2026-12-29; /ideas?idea=<id> does the same). Not on one creator's shorts or in
 * Stories, and not for the address the regular feed wrote for a mixed-in idea.
 */
export function ideaLinkOpensIdeasTab({ search = '', historyState = null, feedUser = null, storiesMode = false } = {}) {
  if (feedUser || storiesMode) return false;
  if (historyState && historyState.ideaInFeed) return false;
  return IDEA_ID_RE.test(String(new URLSearchParams(search).get('idea') || ''));
}

/** "Share your take": the uploader, as a Short, answering this idea. */
export const shareTakeUrl = (id) => `/embed-studio?from=shorts&idea=${encodeURIComponent(id)}`;

/**
 * The line a take's post ends with: which idea it answers, linked. The title is
 * the checker's, flattened so it cannot break the markdown link around it.
 */
export function ideaTakeMarkdown({ id, title } = {}) {
  if (!IDEA_ID_RE.test(String(id || ''))) return '';
  const name = String(title || '').replace(/[[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return name
    ? `💡 My take on the 3Speak idea [${name}](${ideaLink(id)})`
    : `💡 My take on this 3Speak idea: ${ideaLink(id)}`;
}

/** One live idea by id (a shared link), in the feed shape; null if there is none. */
export async function fetchIdea(id) {
  if (!IDEA_ID_RE.test(String(id || ''))) return null;
  const res = await fetch(`${API}/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  const data = await res.json();
  return data?.idea ? formatIdeaShort(data.idea) : null;
}

/** Ids seen on this device, newest last. */
export function seenIdeaIds() {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function rememberSeen(id) {
  try {
    const list = seenIdeaIds().filter((x) => x !== id);
    list.push(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-SEEN_MAX)));
  } catch { /* private mode: the tab just repeats on this device */ }
}

/**
 * The viewer watched this idea. Its sync option (signed in, watch history on) also tells
 * the checker; that call is best effort and never throws.
 */
export async function markIdeaSeen(user, id, { sync = false } = {}) {
  if (!id) return;
  rememberSeen(id);
  if (!sync || !user) return;
  try {
    const v = await sessionVouch(user);
    if (!v) return;
    await fetch(`${API}/seen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user, id, signature: v.signature, timestamp: v.timestamp }),
      keepalive: true,
    });
  } catch { /* the device list already has it */ }
}

/**
 * Whether ideas are mixed into a Shorts feed at all: never on one creator's
 * shorts or in Stories, and not when the viewer switched "Hide ideas in the
 * Shorts feed" on (Settings, Feed; owner 2026-12-29). The Ideas tab and a shared
 * ?idea= link are not affected by that switch.
 */
export function mixIdeasInFeed({ feedUser = null, storiesMode = false, hideIdeasInFeed = false } = {}) {
  return !feedUser && !storiesMode && !hideIdeasInFeed;
}

/** A few live ideas to mix into the regular feed, interest matches first, not seen here yet. */
export async function fetchIdeasToMix({ interests = [], limit = 8 } = {}) {
  const q = new URLSearchParams({ limit: String(Math.min(30, limit + 12)) });
  if (interests.length) q.set('interests', interests.slice(0, 20).join(','));
  const res = await fetch(`${API}?${q}`);
  if (!res.ok) throw new Error(`ideas: ${res.status}`);
  const seen = new Set(seenIdeaIds());
  const data = await res.json();
  return (data.ideas || []).filter((it) => !seen.has(it.id)).slice(0, limit).map(formatIdeaShort);
}

// The topics idea shorts are made for (the generator's list): the topic chip on
// an idea short offers these to narrow the Ideas tab.
export const IDEA_TOPICS = [
  'technology', 'education', 'science', 'programming', 'finance', 'business',
  'music', 'gaming', 'lifestyle', 'art', 'diy-crafts', 'photography',
  'nature', 'travel', 'food', 'pets', 'gardening', 'sports', 'health', 'fitness',
];

/**
 * The topic the Ideas tab shows: the one picked ('all', 'mine' or a topic), else
 * the viewer's interests when they picked some (owner 2026-12-28), else all.
 */
export function activeIdeasTopic(picked, myInterests = []) {
  if (picked) return picked;
  return Array.isArray(myInterests) && myInterests.length ? 'mine' : 'all';
}

/**
 * The interests the Ideas tab asks for: one topic, or the viewer's own
 * interests ('mine', and for 'all' just to rank by).
 */
export function ideaTopicInterests(topic, myInterests = []) {
  if (topic && topic !== 'mine' && topic !== 'all') return [topic];
  return Array.isArray(myInterests) ? myInterests : [];
}

/**
 * The Ideas tab: ideas this viewer has not seen. `exclude` = ids the page already
 * holds. With the sync option, the checker also leaves out what the account saw elsewhere.
 * The checker puts ideas sharing one of `interests` first; with `only`, the rest
 * is dropped, so a page that had any of them already held the last match.
 */
export async function fetchUnseenIdeas(user, { exclude = [], interests = [], limit = 20, sync = false, only = false } = {}) {
  const body = { exclude: [...new Set([...seenIdeaIds(), ...exclude])].slice(-500), interests, limit };
  if (sync && user) {
    const v = await sessionVouch(user).catch(() => null);
    if (v) Object.assign(body, { user, signature: v.signature, timestamp: v.timestamp });
  }
  const res = await fetch(`${API}/unseen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ideas: ${res.status}`);
  const data = await res.json();
  const all = (data.ideas || []).map(formatIdeaShort);
  if (!only) return { ideas: all, more: data.more === true };
  const want = new Set(interests);
  const ideas = all.filter((it) => it.interests.some((i) => want.has(i)));
  return { ideas, more: ideas.length === all.length && data.more === true };
}

/**
 * An idea in the shape the shorts feed uses. `author` and `permlink` are empty on
 * purpose: everything that acts on a Hive post (votes, comments, follow, tips,
 * remix, report) keys on them and must find nothing here. `_idea` is what the page
 * checks, `_enriched: true` keeps the Hive lookup from running at all.
 */
export function formatIdeaShort(it) {
  return {
    id: `idea:${it.id}`,
    ideaId: it.id,
    // Where its captions are (useSubtitles), since author and permlink stay empty.
    subtitleRef: { author: IDEA_SUBTITLE_AUTHOR, permlink: it.id },
    author: '',
    permlink: '',
    hivePermlink: null,
    embedUrl: null,
    manifestUrl: it.manifestUrl,
    thumbnailUrl: it.thumbnailUrl || it.posterUrl || null,
    posterUrl: it.posterUrl || null,
    user: { username: '', avatar: null, isSubscribed: false, followersCount: null, reputation: null },
    caption: it.title || '',
    heading: '',
    title: it.title || '',
    kicker: it.kicker || '',
    interests: it.interests || [],
    source: it.source || null,
    license: it.license || '',
    credit: it.credit || [],
    tags: [],
    audio: '',
    sound: null,
    albumArt: null,
    stats: { likes: 0, dislikes: 0, comments: 0, shares: 0, remixes: 0, views: 0, payout: null },
    isLiked: false,
    isDisliked: false,
    comments: [],
    commentsLoaded: true,
    timeAgo: '',
    createdAt: it.publishedAt || null,
    _enriched: true,
    _idea: true,
  };
}

/**
 * Ideas dropped in after every `every`th short. Like the warm-up shorts: not in a
 * run, and the same feed on every swipe through it. Leftovers are not appended:
 * the feed is the product, ideas are the seasoning.
 */
export function mixIdeas(main, ideas, every = IDEA_EVERY) {
  if (!ideas.length) return { list: main, used: 0 };
  const out = [];
  let used = 0;
  for (let i = 0; i < main.length; i += 1) {
    out.push(main[i]);
    if ((i + 1) % every === 0 && used < ideas.length) { out.push(ideas[used]); used += 1; }
  }
  return { list: out, used };
}
