import { useCallback, useRef, useState } from 'react';
import { fractionAt, shouldLiveSeek } from '../lib/timelineScrub';

// A finger has to move this far before a press on a timeline counts as a drag.
export const SCRUB_SLOP_PX = 10;

// When a touch on a timeline last turned out to be a swipe up or down (see
// `yield` below), for the swipe gestures around it: scrubYieldedSince(start).
let lastYieldAt = 0;
export const scrubYieldedSince = (t) => lastYieldAt >= t;

/**
 * Press and drag on a timeline to scrub (mouse, touch and pen, one path of
 * pointer events). The pointer is captured, so the drag keeps going outside the
 * bar; the page does not scroll (the bar has `touch-action: none`) and the
 * press is stopped from reaching the swipe gestures around it.
 *
 *   const scrub = useTimelineScrub({ duration, onSeek, local })
 *   <div {...scrub.handlers}> ... {scrub.dragging && <Tip time={scrub.time} />}
 *
 * `onSeek(seconds)` runs on release (and, for a `local` file, throttled while
 * dragging). `fractionRef` holds the live fraction for a canvas drawn per frame.
 * Cancelled (another gesture took the pointer): nothing is seeked.
 *
 * A finger (or pen) first has to show where it is going (owner 2026-12-08: a
 * swipe up on the phone's mini bar, begun on its timeline, moved the track to
 * wherever the finger let go). Sideways: it scrubs. Up or down: it was a swipe,
 * the timeline lets go, nothing is seeked, and the swipe handlers can tell by
 * scrubYieldedSince(). A tap without a move still seeks to where it landed. A
 * mouse scrubs from the press, as before.
 */
export default function useTimelineScrub({ duration, onSeek, local = false, disabled = false }) {
  const [drag, setDrag] = useState(null); // fraction while dragging, else null
  const fractionRef = useRef(null);
  const lastSeekRef = useRef(0);
  // A finger down that hasn't shown its direction yet: { x, y, id }.
  const pendingRef = useRef(null);
  const d = duration > 0 ? duration : 0;

  const move = useCallback((e) => {
    const f = fractionAt(e.clientX, e.currentTarget.getBoundingClientRect());
    fractionRef.current = f;
    setDrag(f);
    return f;
  }, []);

  const release = (e) => {
    try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* already released */ }
  };

  const onPointerDown = useCallback((e) => {
    if (disabled || !d || (e.button != null && e.button !== 0)) return;
    // The bar's own swipes (open, close, skip) and the page must not see it.
    e.stopPropagation();
    if (e.pointerType !== 'mouse') e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      pendingRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      return;
    }
    move(e);
  }, [disabled, d, move]);

  const onPointerMove = useCallback((e) => {
    const p = pendingRef.current;
    if (p) {
      if (p.id !== e.pointerId) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SCRUB_SLOP_PX) return;
      pendingRef.current = null;
      if (Math.abs(dy) > Math.abs(dx)) {
        // Up or down: a swipe, not a scrub.
        lastYieldAt = Date.now();
        release(e);
        return;
      }
      // Sideways: the drag starts here.
    } else if (fractionRef.current == null) return;
    e.stopPropagation();
    const f = move(e);
    const now = Date.now();
    if (shouldLiveSeek({ local, now, lastAt: lastSeekRef.current })) {
      lastSeekRef.current = now;
      onSeek?.(f * d);
    }
  }, [move, local, onSeek, d]);

  const end = useCallback((e, commit) => {
    const p = pendingRef.current;
    if (p && p.id === e.pointerId) {
      // A tap: it seeks to where it landed.
      pendingRef.current = null;
      e.stopPropagation();
      release(e);
      if (commit && d) onSeek?.(fractionAt(e.clientX, e.currentTarget.getBoundingClientRect()) * d);
      return;
    }
    if (fractionRef.current == null) return;
    e.stopPropagation();
    const f = commit ? fractionAt(e.clientX, e.currentTarget.getBoundingClientRect()) : null;
    fractionRef.current = null;
    setDrag(null);
    release(e);
    if (commit && d) onSeek?.(f * d);
  }, [onSeek, d]);

  const onPointerUp = useCallback((e) => end(e, true), [end]);
  const onPointerCancel = useCallback((e) => end(e, false), [end]);
  // The click that follows a drag must not reach the bar (it would open the player).
  const onClick = useCallback((e) => e.stopPropagation(), []);

  return {
    dragging: drag != null,
    fraction: drag,
    time: drag != null ? drag * d : null,
    fractionRef,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onClick },
  };
}
