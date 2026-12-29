/**
 * Idea shorts saved in a playlist.
 *
 * Ideas are not Hive posts, so they cannot be playlist items: every reader of
 * the items looks each one up on Hive and drops what it does not find (this
 * page, the watch page's playlist bar, the checker's playlist RSS, other apps).
 * They live in the playlist's own json_metadata instead, as
 * `ideas: ['idea-…', …]`, oldest first, on chain like the outside shows
 * (lib/playlistFeeds.js). The playlists indexer keeps json_metadata as it is.
 */
import axios from 'axios';
import { IDEA_ID_RE } from './ideaShorts';
import { parseJsonMeta } from './playlistType';
import { PLAYLISTS_READ_URL } from '../utils/config';

// The writing side loads when something is saved: the cards that only count
// ideas (Cards/PlaylistCard) should not pull in the wallet and podcast code.
const playlistOps = () => import('../utils/playlistOperations');
const jsonLimit = async () => (await import('./playlistFeeds')).MAX_PLAYLIST_JSON;

// About 30 bytes each in the op: 100 leave room for tags and outside shows.
export const MAX_PLAYLIST_IDEAS = 100;

/** The ideas a playlist's json_metadata names: valid ids, once each, oldest first. */
export function playlistIdeasOf(jsonMeta) {
  const list = Array.isArray(jsonMeta?.ideas) ? jsonMeta.ideas : [];
  const out = [];
  for (const id of list) {
    if (typeof id !== 'string' || !IDEA_ID_RE.test(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= MAX_PLAYLIST_IDEAS) break;
  }
  return out;
}

/** json_metadata with its ideas replaced (the key dropped when there are none). */
export function withPlaylistIdeas(jsonMeta, ids) {
  const out = { ...(jsonMeta || {}) };
  const clean = playlistIdeasOf({ ideas: ids });
  if (clean.length) out.ideas = clean;
  else delete out.ideas;
  return out;
}

/** The ideas of a playlist as the indexer serves it. */
export const ideasOfPlaylist = (playlist) => playlistIdeasOf(parseJsonMeta(playlist?.json_metadata));

/** Is the idea in this playlist? */
export const playlistHasIdea = (playlist, ideaId) => !!ideaId && ideasOfPlaylist(playlist).includes(ideaId);

// What this tab last wrote per playlist. The indexer takes a few seconds to see
// a write, so a second save in that time builds on the first, not on the
// indexer's older copy (which would quietly drop it).
const RECENT_MS = 60 * 1000;
const recentWrites = new Map();

/** Forget the writes kept above (tests). */
export function resetRecentIdeaWrites() {
  recentWrites.clear();
}

async function currentMeta(playlistId) {
  const recent = recentWrites.get(playlistId);
  if (recent && Date.now() - recent.at < RECENT_MS) return recent.meta;
  const { data } = await axios.get(`${PLAYLISTS_READ_URL}/playlists/${encodeURIComponent(playlistId)}`);
  return parseJsonMeta(data?.json_metadata);
}

function failure(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

async function writeIdeas(playlistId, change) {
  const meta = await currentMeta(playlistId);
  const before = playlistIdeasOf(meta);
  const ids = change(before);
  if (ids === before) return false;
  if (ids.length > MAX_PLAYLIST_IDEAS) throw failure('full');
  const next = withPlaylistIdeas(meta, ids);
  const json = JSON.stringify(next);
  if (new TextEncoder().encode(json).length > await jsonLimit()) throw failure('full');
  const { updatePlaylist } = await playlistOps();
  await updatePlaylist(playlistId, { json_metadata: json });
  recentWrites.set(playlistId, { meta: next, at: Date.now() });
  return true;
}

/**
 * Saves the idea into the playlist: read fresh, merged, the whole json_metadata
 * written back. False when it was there already. Throws an Error with
 * `code: 'full'` when the playlist has no room left.
 */
export function saveIdeaToPlaylist(playlistId, ideaId) {
  if (!IDEA_ID_RE.test(String(ideaId || ''))) return Promise.reject(failure('invalid'));
  return writeIdeas(playlistId, (ids) => (ids.includes(ideaId) ? ids : [...ids, ideaId]));
}

/** Takes the idea out of the playlist. False when it was not in it. */
export function removeIdeaFromPlaylist(playlistId, ideaId) {
  return writeIdeas(playlistId, (ids) => (ids.includes(ideaId) ? ids.filter((x) => x !== ideaId) : ids));
}

/**
 * A new video playlist that starts with this idea in it (the Save sheet's
 * Watch Later and "New playlist" when an idea is saved).
 */
export async function createPlaylistWithIdea(name, access, playlistId, ideaId, tags = []) {
  if (!IDEA_ID_RE.test(String(ideaId || ''))) throw failure('invalid');
  const ideas = { ideas: [ideaId] };
  const { createPlaylist } = await playlistOps();
  await createPlaylist(name, access, playlistId, tags, 'video', ideas);
  // As a save: the indexer has not seen the playlist yet.
  const tf = { type: 'video', ...ideas };
  recentWrites.set(playlistId, { meta: { ...(tags.length ? { tags } : {}), ...tf }, at: Date.now() });
}
