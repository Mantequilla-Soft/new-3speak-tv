/**
 * Which videos the Home "Continue watching" strip was hidden on, per account
 * (ContinueWatching.jsx), by their progress key. The strip leaves those out and
 * comes back once a video not in this list is left unfinished.
 */
export const HIDDEN_KEY = (user) => `3speak_cw_strip_hidden:${user}`;

export function readHiddenContinue(user) {
  if (!user) return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY(user)) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

export function writeHiddenContinue(user, keys) {
  try { localStorage.setItem(HIDDEN_KEY(user), JSON.stringify(keys)); } catch { /* no storage: hidden for this visit */ }
}
