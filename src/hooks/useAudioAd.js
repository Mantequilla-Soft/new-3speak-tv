import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../lib/store';
import { rememberAdSeenFor } from '../lib/adBreak';
import { requestAudioAd, reportAudioAdHeard } from '../lib/audioAd';
import { pageAway, onPageAwayChange, canHandOffAudioAway } from '../utils/pageAway';

/**
 * Spoken ticker spots in the global audio player (lib/audioAd.js).
 *
 * When the track reaches the booked position (0% = before it starts) the track is
 * paused, the spot plays on its own element, and the track resumes where it was.
 *
 * The track's opening is HELD (paused at the start) while the checker's answer is
 * still out, at most HOLD_MAX_MS, so a pre-roll really comes first instead of cutting
 * in after a moment of the track. A later spot, or no spot, releases it at once. A
 * pre-roll that only arrives after the hold rewinds the track to the start.
 *
 * While the spot runs, the player's own controls drive the spot: any play on the
 * track's element (button, headphones, lock screen, pop-out window) is turned into
 * play/pause of the spot instead. Listening time does not count the spot, since the
 * track's element is paused for it.
 *
 * Fails open everywhere: a spot that cannot play (blocked, broken, stalled) is
 * dropped and the track goes on. One spot per track per play.
 */
const STALL_MS = 8000;
// The longest the track's opening waits for the checker's answer. Fails open after.
const HOLD_MAX_MS = 2500;
// A pre-roll that starts later than this into the track does not rewind it.
const REWIND_WITHIN_S = 3;

// Screen locked or app in the background (utils/pageAway.js): nothing may
// interrupt the track there. A pause loses the lock screen's player (it shows
// nothing playing), and a page that goes quiet in the background can be put to
// sleep before the next sound starts. So:
// - a track that starts while the listener is away (the next one in the queue
//   with the screen locked) asks for no spot at all;
// - its opening is never held, and going away during a hold lets it go on at once
//   (not after the hold's timer, which a hidden page runs late);
// - a spot that comes due then is passed over for this track (the next asks again).
// A spot that already plays when the listener locks the screen plays on to its
// end, and the track goes on after it (owner 2026-12-08: it used to be cut off).
// The page stays awake while the spot sounds, and the track starts again inside
// the spot's last moments. Not on an iPhone or iPad (canHandOffAudioAway): a
// paused track there can't start again without a tap, so the spot ends at once
// (not reported as heard) and the track goes on.
const hidden = pageAway;
// With the screen locked, the track takes over this close to the spot's end: a
// hidden page can hold the `ended` event back until the screen comes on (the
// queue's hand-over in GlobalAudioPlayer has the same rule), while a tick of the
// playing spot proves the page is awake.
const AWAY_END_EARLY_S = 0.6;

// Outside episodes carry spots too. One whose link names a 3Speak post
// (lib/podcasts.js threeSpeakPost, the same check that gives it votes and comments)
// is that creator's audio: the checker turns the post into their track, so the spot
// pays them like on the track itself. Any other episode has no creator behind it:
// it is asked for by episode, and the creator's share goes to the platform.
const itemOf = (track) => {
  if (!track || track.live) return null;
  if (track.external) {
    if (track.owner && track.post_permlink) return `${track.owner}/post:${track.post_permlink}`;
    return track._id && !track.private ? `episode:${track._id}` : null;
  }
  return track.owner && track.permlink ? `${track.owner}/${track.permlink}` : null;
};

// What the checker is asked with, for the item above.
const requestOf = (track) => {
  if (!track.external) return { owner: track.owner, permlink: track.permlink };
  if (track.owner && track.post_permlink) return { owner: track.owner, postPermlink: track.post_permlink };
  return { episodeId: String(track._id) };
};

export default function useAudioAd(audioRef, track, elementKey) {
  const key = itemOf(track);
  const [spot, setSpot] = useState(null);
  // 'idle' | 'playing' | 'paused'
  const [phase, setPhase] = useState('idle');
  // The spot played to its end: its link stays offered for the rest of the track.
  const [heard, setHeard] = useState(false);
  const s = useRef({ key: null, spot: null, done: false, active: false, el: null, resumeAt: 0, lastProgressAt: 0, pending: false, held: false });

  // A new track: ask, and get the sound ready (fetching it records nothing).
  useEffect(() => {
    const cur = { key, spot: null, done: false, active: false, el: null, resumeAt: 0, lastProgressAt: 0, pending: !!key, held: false };
    s.current = cur;
    setSpot(null);
    setPhase('idle');
    setHeard(false);
    if (!key) return undefined;
    // Started while the listener is away: no spot for this track (see the top).
    if (hidden()) { cur.pending = false; cur.done = true; return undefined; }
    const ref = requestOf(track);

    // Hold the opening while the answer is out (see the top).
    const main = audioRef.current;
    const hold = () => {
      if (!cur.pending || !main || main.currentTime >= REWIND_WITHIN_S || hidden()) return;
      cur.held = true;
      main.pause();
    };
    // The element as it is now: the player may have swapped it (Web Audio) during
    // the hold, and the old one is retired.
    const resumeHeld = () => {
      const m = audioRef.current;
      if (cur.held && !cur.active && !cur.done && m) { cur.held = false; m.play().catch(() => {}); }
    };
    let timer = null;
    const release = () => {
      if (!cur.pending) return;
      cur.pending = false;
      clearTimeout(timer);
      if (main) { main.removeEventListener('play', hold); main.removeEventListener('playing', hold); }
    };
    if (main) {
      main.addEventListener('play', hold);
      main.addEventListener('playing', hold);
      if (!main.paused) hold();
    }
    timer = setTimeout(() => { release(); resumeHeld(); }, HOLD_MAX_MS);
    // Away during the hold: the track goes on now, and the answer finds the
    // spot passed over (due).
    const stopAway = onPageAwayChange(() => {
      if (cur.pending && hidden()) { release(); resumeHeld(); }
    });

    requestAudioAd({ ...ref, viewer: useAppStore.getState().user || null }).then((a) => {
      if (s.current !== cur) return;
      release();
      // No spot: the held track goes on. A spot: the binding below decides.
      if (!a) { resumeHeld(); return; }
      const el = new Audio();
      el.preload = 'auto';
      el.src = a.audioUrl;
      cur.el = el;
      cur.spot = a;
      setSpot(a);
    });
    return () => {
      stopAway();
      release();
      cur.stopBack?.();
      cur.done = true;
      cur.active = false;
      if (cur.el) { try { cur.el.pause(); cur.el.removeAttribute('src'); cur.el.load(); } catch { /* gone */ } }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Bound to the track's element (and again after the player swaps it).
  useEffect(() => {
    const main = audioRef.current;
    const cur = s.current;
    const ad = cur.el;
    if (!main || !spot || !ad || cur.done) return undefined;
    const setPlaying = (v) => useAppStore.getState().audioSetIsPlaying(v);

    const finish = (heard) => {
      if (!cur.active) return;
      // Resume unless the listener had paused the spot. A spot only ever begins on a
      // playing track, so one that never got going (refused, broken) resumes it.
      const wasPlaying = heard || !cur.started || !ad.paused;
      cur.active = false;
      cur.done = true;
      try { ad.pause(); } catch { /* gone */ }
      setPhase('idle');
      if (heard) { setHeard(true); reportAudioAdHeard(spot.shownUrl); }
      if (main.currentTime > cur.resumeAt && main.currentTime - cur.resumeAt < REWIND_WITHIN_S) main.currentTime = cur.resumeAt;
      if (wasPlaying) {
        main.play().catch((err) => {
          if (err?.name === 'AbortError') return; // a new load or a pause came first
          // Refused (the phone didn't let it start in the background): the lock
          // screen shows Play, and the track goes on once the listener is back.
          setPlaying(false);
          if (!hidden()) return;
          cur.stopBack?.();
          cur.stopBack = onPageAwayChange(() => {
            if (hidden()) return;
            cur.stopBack?.();
            cur.stopBack = null;
            if (s.current === cur && main.paused && audioRef.current === main) main.play().catch(() => {});
          });
        });
      }
    };

    const begin = (at) => {
      cur.active = true;
      cur.started = false;
      cur.resumeAt = at;
      cur.lastProgressAt = Date.now();
      main.pause();
      ad.volume = main.volume;
      ad.muted = main.muted;
      try { ad.currentTime = 0; } catch { /* not loaded yet */ }
      ad.play().then(() => {
        // Remembered once it is actually playing, for its own (short) cap window.
        if (spot.adKey) rememberAdSeenFor(spot.capMinutes, spot.adKey);
      }).catch(() => finish(false));
    };

    const due = () => {
      if (cur.active || cur.done) return null;
      const pct = spot.positionPercent;
      let at = 0;
      if (pct > 0) {
        const d = useAppStore.getState().audioDuration || main.duration;
        if (!(Number.isFinite(d) && d > 0)) return null;
        at = (pct / 100) * d;
        if (main.currentTime < at) return null;
      }
      // Due with the screen locked: passed over (see `hidden` at the top).
      if (hidden()) { cur.done = true; return null; }
      return at;
    };

    const onMainPlay = () => {
      // During the spot a play on the track means play/pause of the spot.
      if (cur.active) {
        main.pause();
        if (ad.paused) ad.play().catch(() => finish(false)); else ad.pause();
        return;
      }
      const at = due();
      if (at != null) begin(at);
    };
    const onMainTime = () => {
      if (cur.active) { if (!main.paused) main.pause(); return; }
      if (main.paused) return;
      const at = due();
      if (at != null) begin(at);
    };
    const onMainVolume = () => { ad.volume = main.volume; ad.muted = main.muted; };

    const onAdPlay = () => { if (cur.active) { cur.started = true; setPhase('playing'); setPlaying(true); } };
    const onAdPause = () => { if (cur.active && !ad.ended) { setPhase('paused'); setPlaying(false); } };
    const onAdTime = () => {
      cur.lastProgressAt = Date.now();
      // Screen locked: the track takes over in the spot's last moments (see the top).
      if (cur.active && !ad.paused && hidden() && Number.isFinite(ad.duration) && ad.duration > 0
        && ad.duration - ad.currentTime <= AWAY_END_EARLY_S) finish(true);
    };
    const onAdEnded = () => finish(true);
    const onAdError = () => finish(false);

    // Away while the spot plays: it plays on, except where the track couldn't start
    // again afterwards (see the top).
    const stopAway = onPageAwayChange(() => { if (cur.active && hidden() && !canHandOffAudioAway()) finish(false); });

    // A spot that stops making progress while it should be playing is dropped.
    const watchdog = setInterval(() => {
      if (cur.active && !ad.paused && Date.now() - cur.lastProgressAt > STALL_MS) finish(false);
    }, 1000);

    main.addEventListener('play', onMainPlay);
    main.addEventListener('timeupdate', onMainTime);
    main.addEventListener('volumechange', onMainVolume);
    ad.addEventListener('play', onAdPlay);
    ad.addEventListener('pause', onAdPause);
    ad.addEventListener('timeupdate', onAdTime);
    ad.addEventListener('ended', onAdEnded);
    ad.addEventListener('error', onAdError);
    // The track may already be playing when the answer comes in, or be held for it:
    // a spot that is due now starts, otherwise a held track goes on.
    if ((!main.paused || cur.held) && !cur.active) {
      const at = due();
      if (at != null) { cur.held = false; begin(at); }
      else if (cur.held) { cur.held = false; main.play().catch(() => {}); }
    }
    return () => {
      stopAway();
      clearInterval(watchdog);
      main.removeEventListener('play', onMainPlay);
      main.removeEventListener('timeupdate', onMainTime);
      main.removeEventListener('volumechange', onMainVolume);
      ad.removeEventListener('play', onAdPlay);
      ad.removeEventListener('pause', onAdPause);
      ad.removeEventListener('timeupdate', onAdTime);
      ad.removeEventListener('ended', onAdEnded);
      ad.removeEventListener('error', onAdError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot, elementKey]);

  /** Play/pause of the spot, for the player's own button. False when no spot runs. */
  const toggle = useCallback(() => {
    const cur = s.current;
    if (!cur.active || !cur.el) return false;
    if (cur.el.paused) cur.el.play().catch(() => {}); else cur.el.pause();
    return true;
  }, []);

  /**
   * 'play' or 'pause' of the spot, for the lock screen and headphones (their
   * Pause used to pause the already paused track, and the spot played on), and
   * for whatever else stops the player (another video starting, the sleep
   * timer). A pause also lets go of a held opening, so the track doesn't start
   * by itself once the answer is in. False when no spot runs.
   */
  const control = useCallback((action) => {
    const cur = s.current;
    if (action === 'pause') cur.held = false;
    if (!cur.active || !cur.el) return false;
    if (action === 'pause') cur.el.pause();
    else if (cur.el.paused) cur.el.play().catch(() => {});
    return true;
  }, []);

  return {
    active: phase !== 'idle',
    playing: phase === 'playing',
    spot: phase !== 'idle' ? spot : null,
    // After the spot: what the "Find out more" card shows, until the track changes.
    heardSpot: heard && phase === 'idle' ? spot : null,
    toggle,
    control,
  };
}

export const _test = { itemOf };
