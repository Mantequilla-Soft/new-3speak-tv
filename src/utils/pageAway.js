// Is the listener away from the page: the screen locked, another app or tab in
// front? Then nothing may interrupt or swap the playing audio (an ad spot, a
// held opening, a new <audio> element), because a phone only lets background
// audio go on in the element that is already playing, and a pause there can
// lose the lock screen's player for good.
//
// Hidden is the main sign. On a touch device a document without the focus
// counts too: a phone can report the page visible for a moment after the screen
// went off (or while the notification shade or another app is in front), but
// the window has lost the focus by then. A desktop window in the background
// (visible, not focused) is not away: audio there carries on as usual.
export function pageAway() {
  if (typeof document === 'undefined') return false;
  if (document.visibilityState === 'hidden') return true;
  try {
    const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)')?.matches;
    return touch && typeof document.hasFocus === 'function' && !document.hasFocus();
  } catch {
    return false;
  }
}

// Calls `fn` whenever the listener may have gone away (or come back).
export function onPageAwayChange(fn) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {};
  document.addEventListener('visibilitychange', fn);
  window.addEventListener('blur', fn);
  window.addEventListener('focus', fn);
  return () => {
    document.removeEventListener('visibilitychange', fn);
    window.removeEventListener('blur', fn);
    window.removeEventListener('focus', fn);
  };
}

// Can a page hand the sound from one <audio> element to another while the
// listener is away, and back? Android (Chrome, the installed app) can: the page
// stays awake while something plays, and play() works without a tap. An iPhone
// or iPad can't: a paused element there stays paused until the listener taps,
// so with the screen locked nothing may stop the track.
export function canHandOffAudioAway(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = nav.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua)) return false;
  // iPadOS asks for desktop pages as a Mac; a Mac with a touch screen is one.
  if (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1) return false;
  return true;
}
