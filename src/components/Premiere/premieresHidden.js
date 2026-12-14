/**
 * Which premieres the Home strip was hidden on (UpcomingPremieres.jsx), per
 * browser: the strip is for everyone, signed in or not. It leaves those out and
 * comes back once a premiere not in this list is announced.
 */
export const HIDDEN_KEY = '3speak_premieres_strip_hidden';

export const premiereId = (p) => `${p.owner}/${p.permlink}`;

export function readHiddenPremieres() {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

export function writeHiddenPremieres(ids) {
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(ids)); } catch { /* no storage: hidden for this visit */ }
}
