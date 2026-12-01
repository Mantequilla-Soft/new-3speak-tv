/**
 * How the points shop's cosmetics look (checker GET /points/shop `cosmetics`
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
  'badge-rocket': { emoji: '🚀' },
  'badge-alien': { emoji: '👽' },
  'badge-robot': { emoji: '🤖' },
  'badge-unicorn': { emoji: '🦄' },
  'badge-ghost': { emoji: '👻' },
  'badge-dragon': { emoji: '🐉' },
  'badge-lightning': { emoji: '⚡' },
  'badge-mic': { emoji: '🎙️' },
  'badge-clapper': { emoji: '🎬' },
  'badge-headphones': { emoji: '🎧' },
  'badge-pizza': { emoji: '🍕' },
  'badge-octopus': { emoji: '🐙' },
  'badge-cat': { emoji: '🐱' },
  'badge-dog': { emoji: '🐶' },
  'badge-fox': { emoji: '🦊' },
  'badge-panda': { emoji: '🐼' },
  'badge-penguin': { emoji: '🐧' },
  'badge-frog': { emoji: '🐸' },
  'badge-owl': { emoji: '🦉' },
  'badge-sloth': { emoji: '🦥' },
  'badge-koala': { emoji: '🐨' },
  'badge-hamster': { emoji: '🐹' },
  'badge-burger': { emoji: '🍔' },
  'badge-fries': { emoji: '🍟' },
  'badge-hotdog': { emoji: '🌭' },
  'badge-taco': { emoji: '🌮' },
  'badge-donut': { emoji: '🍩' },
  'badge-popcorn': { emoji: '🍿' },
  // Frames: cosmetics.scss .avatar-frame.is-<frame>.
  'frame-gold': { frame: 'gold' },
  'frame-silver': { frame: 'silver' },
  'frame-ruby': { frame: 'ruby' },
  'frame-emerald': { frame: 'emerald' },
  'frame-neon': { frame: 'neon' },
  'frame-neonpink': { frame: 'neonpink' },
  'frame-rainbow': { frame: 'rainbow' },
  'frame-fire': { frame: 'fire' },
  'frame-ice': { frame: 'ice' },
  'frame-dashed': { frame: 'dashed' },
  'frame-dotted': { frame: 'dotted' },
  'frame-threespeak': { frame: 'threespeak' },
  // Animated frames (cosmetics.scss), a dearer kind of frame worn in the same slot.
  'frame-anim-pulse': { frame: 'anim-pulse', animated: true },
  'frame-anim-sonar': { frame: 'anim-sonar', animated: true },
  'frame-anim-glow': { frame: 'anim-glow', animated: true },
  'frame-anim-heartbeat': { frame: 'anim-heartbeat', animated: true },
  'frame-anim-disco': { frame: 'anim-disco', animated: true },
  'frame-anim-flicker': { frame: 'anim-flicker', animated: true },
  'frame-anim-beat': { frame: 'anim-beat', animated: true },
  // These take over the picture for a moment (cosmetics.scss ::after bursts).
  'frame-anim-flames': { frame: 'anim-flames', animated: true },
  'frame-anim-glitch': { frame: 'anim-glitch', animated: true },
  'frame-anim-scanlines': { frame: 'anim-scanlines', animated: true },
  'frame-anim-static': { frame: 'anim-static', animated: true },
  'frame-anim-tvoff': { frame: 'anim-tvoff', animated: true },
};

// Profile themes were dropped (owner 2026-12-01): the profile has its banner.
export const COSMETIC_KINDS = ['color', 'badge', 'frame'];

/** The look of what `view.equipped` wears: { color?, emoji?, frame? }. */
export function wornLook(view) {
  const out = {};
  for (const id of Object.values(view?.equipped || {})) Object.assign(out, COSMETIC_LOOK[id] || {});
  return out;
}

// ── what an account wears (checker GET /users/:account/cosmetics) ─────────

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

// ── everyone's worn look (checker GET /points/cosmetics/worn) ─────────────
//
// One read for the whole site, like the Pro roster: the badge on every avatar
// comes from it (components/PremiumBadge), never a request per account.

let roster = null; // { at, p }: p resolves { <user>: { color?, badge?, frame? } }
const ROSTER_TTL_MS = 60_000;

/** Everyone's worn look, read once a minute at most; {} when the server has none. */
export function fetchWornRoster(base) {
  if (!base) return Promise.resolve({});
  if (roster && Date.now() - roster.at < ROSTER_TTL_MS) return roster.p;
  const p = fetch(`${base}/points/cosmetics/worn`)
    .then((r) => (r.ok ? r.json() : null))
    .then((b) => (b && b.worn && typeof b.worn === 'object' ? b.worn : {}))
    .catch(() => ({}));
  roster = { at: Date.now(), p };
  return p;
}

/** Fired with { detail: account } when an account wears something else. */
export const COSMETICS_CHANGED = 'cosmetics:changed';

/**
 * `account` changed what it wears: drop the cached view and tell every avatar
 * on the page (profile header, top bar, profile menu) to read it again, so a
 * Wear in the shop shows at once instead of after the cache's minute.
 */
export function notifyCosmeticsChanged(account) {
  forgetCosmetics(account);
  roster = null;
  try { window.dispatchEvent(new CustomEvent(COSMETICS_CHANGED, { detail: String(account || '').toLowerCase() })); } catch { /* no window */ }
}
