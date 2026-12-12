/**
 * The vouch a private podcast feed's URLs carry (`vu=..&vts=..&vsig=..`): our
 * API's word for who this session is, with its own action word ('feed',
 * `3speak-podcasts|feed-vouch|<user>|session|<ms>`). A URL can end up in a log
 * or a download, so the vouch in it only lets the checker read that listener's
 * private feeds; points and progress take the session vouch, never this one.
 *
 * Reused for most of a day, one request at a time per user, and a failure is
 * not asked again for 5 minutes. Null when the session can't be proven.
 */
import { fetchSessionVouch } from './sessionVouch';

const REUSE_MS = 20 * 3600 * 1000;
const RETRY_MS = 5 * 60 * 1000;

let cached = null;    // { user, signature, timestamp }
let failed = null;    // { user, at }
let inFlight = null;  // { user, promise }

export async function feedVouch(user) {
  if (!user) return null;
  if (cached && cached.user === user && Date.now() - cached.timestamp < REUSE_MS) return cached;
  if (failed && failed.user === user && Date.now() - failed.at < RETRY_MS) return null;
  if (inFlight?.user === user) return inFlight.promise;
  const promise = fetchSessionVouch('feed', user, { named: true }).then((v) => {
    if (v) { cached = v; failed = null; } else failed = { user, at: Date.now() };
    inFlight = null;
    return v;
  });
  inFlight = { user, promise };
  return promise;
}

/** Whose session the last good feed vouch was for, or null. */
export const lastFeedVouchUser = () => cached?.user || null;

/** `vu=..&vts=..&vsig=..` for `user`, or '' when there is no vouch to give. */
export async function feedVouchQuery(user) {
  const v = await feedVouch(user);
  return v ? String(new URLSearchParams({ vu: user, vts: String(v.timestamp), vsig: v.signature })) : '';
}

/** Tests only. */
export function resetFeedVouch() {
  cached = null; failed = null; inFlight = null;
}
