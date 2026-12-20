/**
 * Double tap to skip, the way phone video apps do it (and like the embed player
 * on play.3speak.tv, snapievideoplayer #83).
 *
 * A double tap on the left part of the picture goes back STEP seconds, on the
 * right part forward. Further single taps on the same side while the skip is
 * still showing keep adding STEP each (20, 30 ...). The middle is left alone:
 * a tap there does what a tap always did.
 *
 * Pure: the caller hands in each finished tap (where, when, how wide the
 * picture is) and gets back what it was. No timers, no DOM.
 */

export const DOUBLE_TAP_STEP_S = 10;
/** Longest gap between the two taps of a double tap. */
export const DOUBLE_TAP_MS = 300;
/** How long after the last skip a single tap on the same side still counts. */
export const STREAK_MS = 700;
/** Share of the width on each side that counts as "back" or "forward". */
export const SIDE_SHARE = 0.35;

/** 'back', 'forward' or null (the middle) for a tap at clientX over a box. */
export function tapSide(clientX, left, width, share = SIDE_SHARE) {
  if (!(width > 0)) return null;
  const at = (clientX - left) / width;
  if (at < share) return 'back';
  if (at > 1 - share) return 'forward';
  return null;
}

/**
 * -> { tap(clientX, left, width, now), reset() }
 * tap() answers
 *   { kind: 'tap' }                               an ordinary tap
 *   { kind: 'seek', side, total, first: true }    the second tap of a double tap:
 *                                                 the first one already did an
 *                                                 ordinary tap's work (undo it)
 *   { kind: 'seek', side, total, first: false }   one more tap in a running skip
 * `total` is the seconds skipped so far in this run (a multiple of the step).
 */
export function createDoubleTapSeek({ step = DOUBLE_TAP_STEP_S, doubleMs = DOUBLE_TAP_MS, streakMs = STREAK_MS, share = SIDE_SHARE } = {}) {
  let last = null; // { side, at } of the last ordinary tap on a side
  let run = null; // { side, total, until } of the running skip

  return {
    tap(clientX, left, width, now = Date.now()) {
      const side = tapSide(clientX, left, width, share);
      if (side && run && run.side === side && now <= run.until) {
        run.total += step;
        run.until = now + streakMs;
        return { kind: 'seek', side, total: run.total, first: false };
      }
      run = null;
      if (side && last && last.side === side && now - last.at <= doubleMs) {
        last = null;
        run = { side, total: step, until: now + streakMs };
        return { kind: 'seek', side, total: step, first: true };
      }
      last = side ? { side, at: now } : null;
      return { kind: 'tap' };
    },
    reset() {
      last = null;
      run = null;
    },
  };
}
