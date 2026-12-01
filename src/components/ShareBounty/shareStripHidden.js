/**
 * Which Share & earn pools the Home card was hidden on, per account
 * (ShareEarnStrip.jsx). The card comes back once a pool not in this list appears.
 */
export const HIDDEN_KEY = (user) => `3speak_share_strip_hidden:${user}`;

export function readHiddenPools(user) {
  if (!user) return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY(user)) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

export function writeHiddenPools(user, ids) {
  try { localStorage.setItem(HIDDEN_KEY(user), JSON.stringify(ids)); } catch { /* no storage: hidden for this visit */ }
}
