import { defaultEndpoint } from './hangoutsEndpoints';

/**
 * Where 3Speak Points live: the hangouts server (live.3speak.tv), unless
 * VITE_POINTS_API_URL names another one. Preview sets it to its own points
 * server (preview.3speak.tv/points-api) to show points features before they
 * launch on the live one; that server needs its own session
 * (HangoutContext pointsLogin), streams stay on the hangouts server.
 */
const OWN = (import.meta.env.VITE_POINTS_API_URL || '').replace(/\/+$/, '');

/** True when points have their own server (and their own session). */
export const POINTS_API_SEPARATE = !!OWN;

const trim = (u) => (u || '').replace(/\/+$/, '');

/** The points server's base URL, without a trailing slash ('' when none).
 *  Read at call time, so tests can stub the env. */
export function pointsApiBase() {
  return trim(import.meta.env.VITE_POINTS_API_URL) || defaultEndpoint().api || trim(import.meta.env.VITE_HANGOUTS_API_URL);
}

/** Tell every points view that a balance changed (a transfer, a promotion). */
export const POINTS_CHANGED = 'points:changed';
export function notifyPointsChanged() {
  try { window.dispatchEvent(new Event(POINTS_CHANGED)); } catch { /* no window */ }
}
