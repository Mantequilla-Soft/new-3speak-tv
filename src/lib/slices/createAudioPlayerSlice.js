/**
 * Global audio-player state.
 *
 * Lets any page (Audio page, profile audio tab, playlist view, ...)
 * trigger playback in the single <GlobalAudioPlayer /> mounted at the app root.
 *
 * Track shape (matches `embed-audio` documents from the checker):
 *   { _id, owner, permlink, title, audio_cid, thumbnail_url, duration,
 *     plays, createdAt, post_permlink?, subtitle_languages? }
 */

import { t } from '../../i18n';
import { isBlacklistedItem } from '../../utils/hiveBlacklist';
import { toastIn } from '../../utils/toast';

// localStorage, so the player comes back after the browser was closed: the
// same track, paused, at the spot the listener left it (audioRestoredAt).
const LS_NOW_KEY = 'audio-now-playing';
const LS_QUEUE_KEY = 'audio-queue';
const LS_POS_KEY = 'audio-now-position';
// What was playing when the listener closed the player, and where: { track, t }.
// Closing hides the player; it comes back with this (audioLast).
const LS_LAST_KEY = 'audio-last';

function readLast() {
  try {
    const last = JSON.parse(localStorage.getItem(LS_LAST_KEY) || 'null');
    return last?.track?._id ? { track: last.track, t: Number.isFinite(last.t) ? last.t : 0 } : null;
  } catch {
    return null;
  }
}

function readKey(key) {
  // Older builds kept these in sessionStorage; pick them up once.
  return localStorage.getItem(key) ?? sessionStorage.getItem(key);
}

// The queue is the play order and always holds the playing track (owner
// 2026-11-12): with nothing else queued it is just that track, and when the
// queue runs empty the player goes away (GlobalAudioPlayer). A track that is not
// in the queue yet goes in right after the playing one, else at the end.
export function queueWith(queue, track, current) {
  if (!track?._id || queue.some((i) => i._id === track._id)) return queue;
  const next = [...queue];
  const at = current ? next.findIndex((i) => i._id === current._id) : -1;
  if (at >= 0) next.splice(at + 1, 0, track); else next.push(track);
  return next;
}

function loadInitial() {
  try {
    const now = readKey(LS_NOW_KEY);
    const q = readKey(LS_QUEUE_KEY);
    // Saved before an account went on @hiveio's blacklist: not restored.
    const parsed = now ? JSON.parse(now) : null;
    const track = parsed && !isBlacklistedItem(parsed) ? parsed : null;
    const pos = track ? JSON.parse(localStorage.getItem(LS_POS_KEY) || 'null') : null;
    const at = pos?.id === track?._id && Number.isFinite(pos?.t) ? pos.t : 0;
    const saved = (q ? JSON.parse(q) : []).filter((i) => !isBlacklistedItem(i));
    // A queue saved by an older build may not hold the playing track: it leads.
    const queue = track && !saved.some((i) => i._id === track._id) ? [track, ...saved] : saved;
    if (queue !== saved) persistQueue(queue);
    return {
      audioCurrent: track,
      audioQueue: queue,
      audioRestoredAt: track ? at : null,
    };
  } catch {
    return { audioCurrent: null, audioQueue: [], audioRestoredAt: null };
  }
}

function persistNow(track) {
  try {
    sessionStorage.removeItem(LS_NOW_KEY);
    localStorage.removeItem(LS_POS_KEY);
    if (track) localStorage.setItem(LS_NOW_KEY, JSON.stringify(track));
    else localStorage.removeItem(LS_NOW_KEY);
  } catch { /* storage unavailable */ }
}
function persistQueue(queue) {
  try {
    sessionStorage.removeItem(LS_QUEUE_KEY);
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(queue));
  } catch { /* storage unavailable */ }
}
// Where the listener is in the current track. Written by the player while it
// plays and when the page goes away.
export function persistAudioPosition(id, t) {
  try {
    if (id && Number.isFinite(t)) localStorage.setItem(LS_POS_KEY, JSON.stringify({ id, t: Math.floor(t) }));
  } catch { /* storage unavailable */ }
}

// A playlist's tracks oldest first, the order they go into the queue. Tracks
// without a date keep their playlist order, after the dated ones.
export function oldestFirst(tracks) {
  const at = (tr) => {
    const ms = new Date(tr?.createdAt || tr?.created_at || NaN).getTime();
    return Number.isNaN(ms) ? Infinity : ms;
  };
  return (tracks || [])
    .map((tr, i) => ({ tr, i, ms: at(tr) }))
    .sort((a, b) => (a.ms - b.ms) || (a.i - b.i))
    .map((x) => x.tr);
}

export const createAudioPlayerSlice = (set, get) => {
  const init = loadInitial();
  return {
    audioCurrent: init.audioCurrent,
    audioQueue: init.audioQueue,
    audioAutoplayList: init.audioCurrent ? [init.audioCurrent] : [],
    audioLast: readLast(),
    audioIsPlaying: false,
    // Set when the page opened with a track from the last visit: the player
    // loads it paused and seeks here instead of starting it. null otherwise.
    audioRestoredAt: init.audioRestoredAt,
    audioCurrentTime: init.audioRestoredAt || 0,
    audioDuration: Number(init.audioCurrent?.duration) || 0,
    audioExpanded: false,
    audioShowQueue: false,
    // Bumps every time we (re)issue a play command for the same track,
    // so the GlobalAudioPlayer knows to re-seek/replay even if audioCurrent ref didn't change.
    audioPlayNonce: 0,
    // Cross-component imperative requests — pages outside the player call these,
    // GlobalAudioPlayer subscribes to the nonce and applies the action to its <audio> ref.
    audioToggleNonce: 0,
    audioSeekNonce: 0,
    audioPendingSeek: 0,
    // A start point and an optional end for the track just started with
    // audioPlayAt (a shared timestamp, a soundbite, a clip). The player seeks to
    // audioStartAt once the track loads and pauses at audioClipEnd. null = none.
    audioStartAt: null,
    audioClipEnd: null,
    // The Player tab of a phone's audio page (page/Audio.jsx): the element the
    // player draws its controls into instead of the bar, and how to open that tab.
    audioDock: null,
    audioDockOpener: null,

    audioPlay: (track, contextItems) => {
      if (!track) return;
      persistNow(track);
      const { audioQueue, audioCurrent } = get();
      const queue = queueWith(audioQueue, track, audioCurrent);
      if (queue !== audioQueue) persistQueue(queue);
      set((s) => ({
        audioCurrent: track,
        audioQueue: queue,
        audioAutoplayList: Array.isArray(contextItems) ? contextItems : [track],
        audioRestoredAt: null,
        audioStartAt: null,
        audioClipEnd: null,
        audioCurrentTime: 0,
        // Source of truth for the timeline: the duration stored in the
        // embed-audio doc (Mongo). Don't probe the <audio> element.
        audioDuration: Number(track.duration) || 0,
        audioPlayNonce: s.audioPlayNonce + 1,
      }));
    },
    audioStop: () => {
      const { audioCurrent, audioCurrentTime } = get();
      if (audioCurrent && !audioCurrent.live) {
        // The spot the player last saved for this track, else where it is now.
        let t = audioCurrentTime;
        try {
          const pos = JSON.parse(localStorage.getItem(LS_POS_KEY) || 'null');
          if (pos?.id === audioCurrent._id && Number.isFinite(pos.t)) t = pos.t;
        } catch { /* storage unavailable */ }
        const last = { track: audioCurrent, t: Math.max(0, Math.floor(Number(t) || 0)) };
        try { localStorage.setItem(LS_LAST_KEY, JSON.stringify(last)); } catch { /* storage unavailable */ }
        set({ audioLast: last });
      }
      persistNow(null);
      // Closing takes the track out of the queue too; what is left stays as
      // the "Up next" bar.
      const rest = audioCurrent ? get().audioQueue.filter((i) => i._id !== audioCurrent._id) : get().audioQueue;
      if (rest.length !== get().audioQueue.length) persistQueue(rest);
      set({
        audioCurrent: null,
        audioQueue: rest,
        audioIsPlaying: false,
        audioRestoredAt: null,
        audioCurrentTime: 0,
        audioDuration: 0,
        audioAutoplayList: [],
        audioExpanded: false,
      });
    },
    // Load `track` paused at `at` seconds (0: where the listener last was, for an
    // outside episode), the way a reload brings the player back. The listener
    // presses play.
    audioLoadPaused: (track, at = 0, list) => {
      if (!track) return;
      persistNow(track);
      const { audioQueue, audioCurrent } = get();
      const queue = queueWith(audioQueue, track, audioCurrent);
      if (queue !== audioQueue) persistQueue(queue);
      set((s) => ({
        audioCurrent: track,
        audioQueue: queue,
        audioAutoplayList: Array.isArray(list) ? list : [track],
        audioRestoredAt: at || 0,
        audioStartAt: null,
        audioClipEnd: null,
        audioCurrentTime: at || 0,
        audioDuration: Number(track.duration) || 0,
        audioPlayNonce: s.audioPlayNonce + 1,
      }));
    },
    // Back to what was playing when the player was closed: loaded paused at that
    // spot, or playing from there with `play`.
    audioResumeLast: (play = false) => {
      const last = get().audioLast;
      if (!last) return;
      if (play) get().audioPlayAt(last.track, last.t || 0);
      else get().audioLoadPaused(last.track, last.t || 0);
    },
    // Play/pause of what is loaded (the Home feed's audio rows). The same as
    // audioRequestToggle: it used to bump audioPlayNonce and flip the flag, which
    // reloaded nothing and paused nothing (the track played on while every icon
    // and the lock screen said paused).
    audioRequestPlayPauseToggle: () => set((s) => ({ audioToggleNonce: s.audioToggleNonce + 1 })),
    audioSetIsPlaying: (v) => set({ audioIsPlaying: !!v }),
    audioClearRestored: () => set({ audioRestoredAt: null }),
    audioSetCurrentTime: (t) => set({ audioCurrentTime: t }),
    audioSetDuration: (d) => set({ audioDuration: d }),
    audioSetExpanded: (v) => set((s) => ({ audioExpanded: typeof v === 'function' ? v(s.audioExpanded) : v })),
    audioSetShowQueue: (v) => set((s) => ({ audioShowQueue: typeof v === 'function' ? v(s.audioShowQueue) : v })),
    audioSetAutoplayList: (list) => set({ audioAutoplayList: Array.isArray(list) ? list : [] }),

    audioAddToQueue: (item) => {
      const cur = get().audioQueue;
      if (cur.some((i) => i._id === item._id)) return;
      const next = [...cur, item];
      persistQueue(next);
      set({ audioQueue: next });
    },
    // A tap or click on a cover (a track, an episode, a playlist) while
    // something else plays: `tracks` go to the end of the queue, each once, and
    // what plays keeps playing. With the queue empty, the playing item goes in
    // first, so the queue reads in play order and Previous can go back to it.
    // Returns false when nothing plays (or the cover is the playing item), and
    // the caller starts it the usual way.
    audioQueueIfPlaying: (tracks) => {
      const { audioCurrent, audioIsPlaying, audioQueue } = get();
      if (!audioCurrent || !audioIsPlaying) return false;
      const list = (Array.isArray(tracks) ? tracks : [tracks]).filter((tr) => tr?._id && tr._id !== audioCurrent._id);
      if (!list.length) return false;
      const queue = audioQueue.length ? [...audioQueue] : [audioCurrent];
      const before = queue.length;
      list.forEach((tr) => { if (!queue.some((i) => i._id === tr._id)) queue.push(tr); });
      if (queue.length > before) {
        persistQueue(queue);
        set({ audioQueue: queue });
        toastIn('Audio').success(t('audio.post.addedToQueue'));
      }
      return true;
    },
    // Play `track` now WITHOUT losing what was playing: that one goes into the
    // queue if it isn't there yet, `track` lands right after it and starts. The
    // player then carries on through the queue, and Previous goes back to the
    // interrupted item. Used by the outside podcasts (components/Podcasts).
    audioPlayQueued: (track) => {
      if (!track) return;
      const { audioCurrent, audioQueue } = get();
      const queue = audioQueue.filter((i) => i._id !== track._id);
      if (audioCurrent && audioCurrent._id !== track._id && !queue.some((i) => i._id === audioCurrent._id)) {
        queue.push(audioCurrent);
      }
      const at = audioCurrent ? queue.findIndex((i) => i._id === audioCurrent._id) : -1;
      if (at >= 0) queue.splice(at + 1, 0, track); else queue.push(track);
      persistQueue(queue);
      set({ audioQueue: queue });
      get().audioPlay(track, queue);
    },
    // Play `track` from `start` seconds, and pause at `end` when given. Outside
    // podcast episodes go through audioPlayQueued, so what was playing is kept.
    audioPlayAt: (track, start, end) => {
      if (!track) return;
      if (track.external) get().audioPlayQueued(track); else get().audioPlay(track);
      const from = Number.isFinite(Number(start)) && Number(start) > 0 ? Number(start) : null;
      const to = Number.isFinite(Number(end)) && Number(end) > (from || 0) ? Number(end) : null;
      set({ audioStartAt: from, audioClipEnd: to, audioCurrentTime: from || 0 });
    },
    audioClearClip: () => set({ audioClipEnd: null }),
    audioSetDock: (el) => set({ audioDock: el || null }),
    audioSetDockOpener: (fn) => set({ audioDockOpener: typeof fn === 'function' ? fn : null }),
    audioRemoveFromQueue: (id) => {
      const next = get().audioQueue.filter((i) => i._id !== id);
      persistQueue(next);
      set({ audioQueue: next });
    },
    audioClearQueue: () => {
      persistQueue([]);
      set({ audioQueue: [] });
    },
    audioMoveInQueue: (from, to) => {
      const n = [...get().audioQueue];
      const [m] = n.splice(from, 1);
      n.splice(to, 0, m);
      persistQueue(n);
      set({ audioQueue: n });
    },
    audioRequestToggle: () => set((s) => ({ audioToggleNonce: s.audioToggleNonce + 1 })),
    audioRequestSeek: (t) => set((s) => ({ audioPendingSeek: t, audioSeekNonce: s.audioSeekNonce + 1 })),
  };
};
