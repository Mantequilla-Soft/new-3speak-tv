import { useAppStore } from './store';

/**
 * The reminder strips at the top of Home (page/HomeGrouped .home-strips, and
 * Live now above them), each with its own switch in Settings, on the Feed tab
 * (owner 2026-12-29). "Hide" on a strip still only hides what it shows now;
 * a switch turned off keeps that strip away for good, on every page it shows.
 *
 * The recap strip ("Your year on 3Speak is ready") has no switch: it only shows
 * in the recap season (owner: not for the recap). The Ideas strip
 * (components/IdeasStrip) has none either, only its Hide (owner 2026-12-29).
 *
 * `signedIn`: the strip only ever shows to a signed-in account, so Settings
 * only lists its switch then.
 */
export const HOME_REMINDERS = [
  { key: 'following', signedIn: true },
  { key: 'live', signedIn: true },
  { key: 'continue', signedIn: true },
  { key: 'shareEarn', signedIn: true },
  // What the content plan (/plan) has for today, for accounts that use it.
  { key: 'plan', signedIn: true },
  { key: 'challenge', signedIn: false },
  { key: 'premieres', signedIn: false },
];

/** Whether the reminder strip `key` is switched on (the default). */
export function useReminderOn(key) {
  return useAppStore((s) => !(s.remindersOff && s.remindersOff[key]));
}
