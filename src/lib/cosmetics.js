/**
 * How the points shop's cosmetics look (hangouts GET /points/shop `cosmetics`
 * says what exists and what each costs; GET /users/:account/cosmetics what an
 * account owns and wears). The live room's chat (the hangouts SDK) draws the
 * same colours and badges.
 */

export const COSMETIC_LOOK = {
  'color-gold': { color: '#f5b400' },
  'color-cyan': { color: '#13c4d6' },
  'color-pink': { color: '#ff5fa2' },
  'color-green': { color: '#2fbf68' },
  'color-violet': { color: '#9b7bff' },
  'badge-flame': { emoji: '🔥' },
  'badge-star': { emoji: '⭐' },
  'badge-diamond': { emoji: '💎' },
  'badge-crown': { emoji: '👑' },
  'frame-gold': { frame: 'gold' },
  'frame-neon': { frame: 'neon' },
  'frame-rainbow': { frame: 'rainbow' },
  'theme-midnight': { theme: 'midnight' },
  'theme-sunset': { theme: 'sunset' },
  'theme-forest': { theme: 'forest' },
};

export const COSMETIC_KINDS = ['color', 'badge', 'frame', 'theme'];

/** The look of what `view.equipped` wears: { color?, emoji?, frame?, theme? }. */
export function wornLook(view) {
  const out = {};
  for (const id of Object.values(view?.equipped || {})) Object.assign(out, COSMETIC_LOOK[id] || {});
  return out;
}

// ── what an account wears (hangouts GET /users/:account/cosmetics) ─────────

const cache = new Map();
const TTL_MS = 60_000;

/** `account`'s cosmetics view, cached a minute: { owned, equipped, stickers }, or null. */
export function fetchCosmetics(account, base) {
  const key = String(account || '').toLowerCase();
  if (!/^[a-z][a-z0-9.-]{2,15}$/.test(key) || !base) return Promise.resolve(null);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p;
  const p = fetch(`${base}/users/${encodeURIComponent(key)}/cosmetics`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  cache.set(key, { at: Date.now(), p });
  return p;
}

/** Forget an account's cached view (after wearing something else). */
export function forgetCosmetics(account) { cache.delete(String(account || '').toLowerCase()); }
