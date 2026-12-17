import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../lib/store';

// Calm music under the yearly recap. On by default; the listener's choice is
// kept in this browser. It fades in when the recap opens (or at the first tap,
// click or key if the browser doesn't allow sound before one), steps aside
// while the site's own audio player plays, and rests while the tab is hidden.

// CC BY 3.0: the credit is shown with the music button (see Recap.jsx).
export const RECAP_MUSIC = {
  src: '/audio/recap-music.mp3',
  title: 'How I Used To See The Stars',
  artist: 'Lee Rosevere',
  license: 'CC BY 3.0',
  sourceUrl: 'https://archive.org/details/MusicForPodcasts04',
};

const PREF_KEY = '3speak-recap-music';
const VOLUME = 0.3; // under everything: a backdrop, not a soundtrack
const FADE_IN_MS = 2500;
const FADE_OUT_MS = 700;

function readPref() {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return true;
  }
}

function writePref(on) {
  try {
    localStorage.setItem(PREF_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice lasts this visit only.
  }
}

// The music button carries this class: a press on it is the button's own
// business, not the first tap that unlocks sound (that would start the music
// and the click then stop it again).
export const RECAP_MUSIC_BUTTON = 'recap-music-btn';

export default function useRecapMusic() {
  const [on, setOn] = useState(readPref);
  // What is really heard (on, but held back by the browser or the site's
  // player, is not playing): the button shows this.
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);
  const fadeRef = useRef(0);
  const otherPlaying = useAppStore((s) => s.audioIsPlaying);
  const requestToggle = useAppStore((s) => s.audioRequestPlayPauseToggle);

  // One element for the page's life, released when the recap closes.
  useEffect(() => {
    const audio = new Audio();
    audio.src = RECAP_MUSIC.src;
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audioRef.current = audio;
    const onPlaying = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    return () => {
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      cancelAnimationFrame(fadeRef.current);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audioRef.current = null;
    };
  }, []);

  const fadeTo = useCallback((target, ms, then) => {
    const audio = audioRef.current;
    if (!audio) return;
    cancelAnimationFrame(fadeRef.current);
    const from = audio.volume;
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      audio.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k < 1) fadeRef.current = requestAnimationFrame(step);
      else then?.();
    };
    fadeRef.current = requestAnimationFrame(step);
  }, []);

  const start = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return Promise.resolve(false);
    return audio.play().then(() => {
      fadeTo(VOLUME, FADE_IN_MS);
      return true;
    }, () => false);
  }, [fadeTo]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || audio.paused) return;
    fadeTo(0, FADE_OUT_MS, () => audio.pause());
  }, [fadeTo]);

  // Play whenever it should: on, nothing else playing, tab in view.
  useEffect(() => {
    if (!on || otherPlaying) {
      stop();
      return undefined;
    }
    let armed = false;
    const disarm = () => {
      if (!armed) return;
      armed = false;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    function unlock(e) {
      if (e.target?.closest?.(`.${RECAP_MUSIC_BUTTON}`)) return;
      disarm();
      if (document.visibilityState === 'visible') start();
    }
    const arm = () => {
      armed = true;
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };
    if (document.visibilityState === 'visible') {
      start().then((ok) => { if (!ok) arm(); });
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      disarm();
    };
  }, [on, otherPlaying, start, stop]);

  // The button: playing = off; silent (off, or held back) = play now. A
  // press is a user gesture, so the browser lets it start.
  const toggle = useCallback(() => {
    if (playing) {
      writePref(false);
      setOn(false);
      return;
    }
    writePref(true);
    // Asked for: the site's player makes room (one sound at a time).
    if (otherPlaying) requestToggle?.();
    setOn(true);
    start();
  }, [playing, otherPlaying, requestToggle, start]);

  return { playing, toggle };
}
