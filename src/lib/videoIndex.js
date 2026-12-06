// The video index on the translator service (translate.3speak.tv): every
// analysed video with its AI summary, topics, format, chapters, people and
// places. Searchable in any language, tolerant of typos.
//
//   GET {TRANSLATE_API_URL}/subtitles/search?q=&topic=&lang=&format=&genre=
//        &author=&country=&kids_safe=1&has_chapters=1&exclude_sensitive=1
//        &since=&until=&sort=relevance|newest|oldest&limit=1-50&offset=0-1000
//        &facets=1
//     -> { query, total, limit, offset, hits[], facets? }
//   GET {TRANSLATE_API_URL}/subtitles/{author}/{permlink}/meta
//     -> { summary_en, title_translations, meta_cid, analysis }
//
// No key, CORS open, 120 calls a minute per IP, answers cached 60 s. Called
// from the browser only, so every viewer has a quota of their own. `total`
// stops counting at 2000 and `offset` at 1000, so paging ends there.
//
// Hits carry no thumbnail: components/VideoIndex/IndexFeed.jsx fetches the checker's record for each
// one (thumbnail, duration, short or not, NSFW), as the rest of the app does.
import { useQuery } from '@tanstack/react-query';
import { CHECKER_URL, TRANSLATE_API_URL } from '../utils/config';
import { useAppStore } from './store';
import { isBlacklisted } from '../utils/hiveBlacklist';
import { watchPath } from '../utils/urls';

const BASE = String(TRANSLATE_API_URL || '').replace(/\/+$/, '');

export const PAGE_SIZE = 20;
export const MAX_OFFSET = 1000;

/** The topic values the index assigns (its taxonomy), with a glyph each. */
export const INDEX_TOPICS = [
  { slug: 'gaming', icon: 'sports_esports' },
  { slug: 'music', icon: 'music_note' },
  { slug: 'vlog', icon: 'videocam' },
  { slug: 'lifestyle', icon: 'self_improvement' },
  { slug: 'nature', icon: 'forest' },
  { slug: 'spirituality', icon: 'spa' },
  { slug: 'education', icon: 'school' },
  { slug: 'travel', icon: 'flight' },
  { slug: 'technology', icon: 'memory' },
  { slug: 'art', icon: 'palette' },
  { slug: 'film-tv', icon: 'movie' },
  { slug: 'food', icon: 'restaurant' },
  { slug: 'sports', icon: 'sports_soccer' },
  { slug: 'cryptocurrency', icon: 'currency_bitcoin' },
  { slug: 'comedy', icon: 'mood' },
  { slug: 'news', icon: 'newspaper' },
  { slug: 'story-time', icon: 'auto_stories' },
  { slug: 'pets', icon: 'pets' },
  { slug: 'politics', icon: 'how_to_vote' },
  { slug: 'health', icon: 'favorite' },
  { slug: 'diy-crafts', icon: 'handyman' },
  { slug: 'fitness', icon: 'fitness_center' },
  { slug: 'science', icon: 'science' },
  { slug: 'commercial', icon: 'storefront' },
  { slug: 'business', icon: 'business_center' },
  { slug: 'finance', icon: 'payments' },
  { slug: 'programming', icon: 'code' },
  { slug: 'photography', icon: 'photo_camera' },
  { slug: 'gardening', icon: 'yard' },
];
export const INDEX_TOPIC_SLUGS = new Set(INDEX_TOPICS.map((x) => x.slug));

/**
 * The format values the index knows. One string split rather than an array of
 * quoted words: scripts/icons/scan.mjs counts every quoted icon name as a used
 * icon, and the animation format shares its name with one, which would put an
 * unused glyph in the font.
 */
export const INDEX_FORMATS = (
  'tutorial gameplay interview talking-head vlog music-performance music-video '
  + 'documentary presentation screencast animation compilation livestream-rec short'
).split(' ');

/** The params every call carries: the viewer's safe-search settings. */
export function safetyParams(state = useAppStore.getState()) {
  const p = {};
  if (state.searchKidsSafe) p.kids_safe = '1';
  else if (state.searchHideSensitive) p.exclude_sensitive = '1';
  return p;
}

/** Same, as a hook, so a change re-runs the queries that use it. */
export function useSafetyParams() {
  const kids = useAppStore((s) => s.searchKidsSafe);
  const sensitive = useAppStore((s) => s.searchHideSensitive);
  return safetyParams({ searchKidsSafe: kids, searchHideSensitive: sensitive });
}

const FILTER_KEYS = ['q', 'topic', 'lang', 'format', 'genre', 'author', 'country', 'since', 'until', 'sort', 'has_chapters', 'kids_safe', 'exclude_sensitive'];

/** Only the params the index knows, without empty ones. */
export function cleanParams(params = {}) {
  const out = {};
  for (const k of FILTER_KEYS) {
    const v = params[k];
    if (v == null || v === '' || v === false) continue;
    out[k] = v === true ? '1' : String(v);
  }
  return out;
}

/** One page of hits. Throws on a 400 (with the server's message) or a failed call. */
export async function searchIndex(params = {}, { limit = PAGE_SIZE, offset = 0, facets = false, signal } = {}) {
  const qs = new URLSearchParams({
    ...cleanParams(params),
    limit: String(Math.max(1, Math.min(50, limit))),
    offset: String(Math.max(0, Math.min(MAX_OFFSET, offset))),
  });
  if (facets) qs.set('facets', '1');
  const res = await fetch(`${BASE}/subtitles/search?${qs}`, { signal });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || `search ${res.status}`);
  const hits = (Array.isArray(data?.hits) ? data.hits : []).filter((h) => h && h.author && h.permlink && !isBlacklisted(h.author));
  return { ...data, hits };
}

/** The analysis of one video, or null (not analysed yet: a 404). */
export async function fetchIndexMeta(author, permlink) {
  const res = await fetch(`${BASE}/subtitles/${encodeURIComponent(author)}/${encodeURIComponent(permlink)}/meta`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`meta ${res.status}`);
  return res.json();
}

/**
 * The /meta answer for a video, shared by every part of the watch page (title,
 * summary, chapters, related videos, search tags) through one query.
 */
export function useIndexMeta(author, permlink) {
  return useQuery({
    queryKey: ['video-index-meta', author, permlink],
    queryFn: () => fetchIndexMeta(author, permlink),
    enabled: !!author && !!permlink,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
}

/**
 * The checker's record of one video: thumbnail, duration, short, NSFW, and the
 * Hive post's permlink. The index leaves `hive_permlink` empty for about a
 * quarter of its hits (uploads whose post has a permlink of its own), and the
 * watch page cannot open a video by its upload id.
 */
export async function fetchCardDetails(author, permlink) {
  const res = await fetch(`${CHECKER_URL}/videodetails/${encodeURIComponent(author)}/${encodeURIComponent(permlink)}`);
  if (!res.ok) return null;
  const d = await res.json().catch(() => null);
  if (!d || d.error) return null;
  return {
    thumbnail: d.thumbnail || d.thumbnail_url || null,
    duration: Number(d.duration) || 0,
    short: d.short === true,
    nsfw: d.isNsfwContent === true,
    hidden: d.status === 'deleted' || d.unavailable === true,
    hivePermlink: typeof d.hive_permlink === 'string' && d.hive_permlink ? d.hive_permlink : null,
  };
}

export const cardQueryKey = (hit) => ['video-index-card', hit?.author, hit?.permlink];

/**
 * A video-index hit plus the checker's record of it, in the shape the feeds'
 * cards (Card3) read. A short is not marked `_short`: that turns Card3 into the
 * profile page's mixed grid (tall, content-wide cards), and results should
 * look like the main feeds.
 */
export function hitToFeedVideo(hit, details) {
  const created = Number(hit.created_ts) > 0 ? new Date(Number(hit.created_ts) * 1000).toISOString() : undefined;
  return {
    author: hit.author,
    owner: hit.author,
    permlink: hit.hive_permlink || details.hivePermlink || hit.permlink,
    title: hit.display_title || hit.title || hit.permlink,
    thumbnail: details.thumbnail,
    duration: details.duration,
    created,
  };
}

/**
 * Where a hit opens: the Shorts player for a short, else the watch page of its
 * Hive post (the hit's hive_permlink, else the one in the checker's record,
 * else the permlink itself, which is the post's for older uploads).
 */
export function hitPath(hit, details) {
  if (details?.short) return `/shorts?v=${hit.author}/${hit.permlink}`;
  return watchPath(hit.author, hit.hive_permlink || details?.hivePermlink || hit.permlink);
}

/** hitPath for a hit whose checker record may not be loaded yet (the search dropdown). */
export async function resolveHitPath(hit, queryClient) {
  if (hit.hive_permlink) return hitPath(hit, null);
  const details = queryClient
    ? await queryClient.fetchQuery({ queryKey: cardQueryKey(hit), queryFn: () => fetchCardDetails(hit.author, hit.permlink), staleTime: 60 * 60 * 1000 }).catch(() => null)
    : await fetchCardDetails(hit.author, hit.permlink).catch(() => null);
  return hitPath(hit, details);
}

/** A hit's summary in the viewer's language when it was spoken in it. */
export function hitSummary(hit, uiLang) {
  if (base(uiLang) === base(hit.language) && hit.summary_short_orig) return hit.summary_short_orig;
  return hit.summary_short_en || hit.summary_short_orig || '';
}

const base = (lang) => String(lang || '').toLowerCase().split('-')[0];
export const sameLanguage = (a, b) => !!a && !!b && base(a) === base(b);

/**
 * A raw title that says nothing: a file name ("VID_2024.mp4"), a camera or
 * phone default, or an id. The index's suggested title reads better there.
 */
export function looksLikeFileName(title) {
  const s = String(title || '').trim();
  if (!s) return true;
  if (/\.(mp4|mov|m4v|mkv|webm|avi|wmv|flv|3gp|mpe?g)$/i.test(s)) return true;
  if (/^(vid|img|pxl|mvi|dsc|dji|gopr|gp|mov|video|screen[ _-]?recording|rec|record)[\s_-]*\d/i.test(s)) return true;
  if (/^\d{6,}([_-]\d+)*$/.test(s)) return true;
  if (/^[0-9a-f-]{16,}$/i.test(s)) return true;
  // One token mixing letters and digits, no spaces: an id more than a title.
  if (!/\s/.test(s) && s.length >= 8 && /\d/.test(s) && /[a-z]/i.test(s) && /^[\w.-]+$/.test(s)) return true;
  return false;
}

/** The analysis' title when the raw one is a file name or id, else null. */
export function betterTitle(rawTitle, analysis) {
  const suggested = analysis?.suggested_title?.en;
  if (!suggested || !looksLikeFileName(rawTitle)) return null;
  return String(suggested).trim() || null;
}

/** The summary to show: the spoken language's when the viewer reads it, else English. */
export function pickSummary(analysis, uiLang, { short = false } = {}) {
  // The fields sit on the analysis itself (an older shape grouped them).
  const s = { ...(analysis?.summaries || {}), ...(analysis || {}) };
  const own = sameLanguage(analysis?.language, uiLang);
  if (short) return (own && s.summary_short_original) || s.summary_short_en || s.summary_short_original || '';
  return (own && s.summary_original) || s.summary_en || s.summary_original || '';
}

/** The analysis' chapters as [{ start, title }], titles in the viewer's language when it is the spoken one. */
export function indexChapters(analysis, uiLang) {
  const own = sameLanguage(analysis?.language, uiLang);
  const list = Array.isArray(analysis?.chapters) ? analysis.chapters : [];
  return list
    .map((c) => ({
      start: Math.max(0, Math.floor(Number(c?.start_sec) || 0)),
      title: String((own && c?.title_original) || c?.title_en || c?.title_original || '').trim(),
    }))
    .filter((c) => c.title);
}

/** Language / country names in the viewer's language, the code when the browser has none. */
export function displayName(code, type, uiLang) {
  if (!code) return '';
  try {
    return new Intl.DisplayNames([uiLang || 'en'], { type }).of(type === 'region' ? String(code).toUpperCase() : code) || code;
  } catch {
    return String(code).toUpperCase();
  }
}
