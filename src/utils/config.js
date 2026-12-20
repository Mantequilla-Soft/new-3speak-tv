import { getLanguage } from '../i18n';

const API_URL_FROM_WEST = import.meta.env.VITE_API_URL_FROM_WEST;
const VIDEO_CDN_DOMAIN = import.meta.env.VITE_APP_VIDEO_CDN_DOMAIN;
const UPLOAD_TOKEN = import.meta.env.VITE_UPLOAD_TOKEN;
const UPLOAD_URL = import.meta.env.VITE_UPLOAD_URL;
// Ordered player backends (primary first). VITE_PLAYER_URLS is a comma-separated list
// used for automatic fallback (see utils/playerUrl.js); a single VITE_PLAYER_URL still
// works. PLAYER_URL is the provisional primary — prefer getPlayerUrl() at use-time so
// callers pick up the health-resolved backend. Without either, play.3speak.tv (like
// CHECKER_URL's default): an empty one made a build without .env (CI) ask its own
// origin, and a post written around a 3Speak embed then opened as a text post.
const PLAYER_URLS = (import.meta.env.VITE_PLAYER_URLS || import.meta.env.VITE_PLAYER_URL || 'https://play.3speak.tv')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const PLAYER_URL = PLAYER_URLS[0] || '';

// Public player origin baked into the embed snippets the share menu hands out.
// Deliberately NOT getPlayerUrl(): that can resolve to a preview/fallback box,
// and that URL would then live on someone else's website forever. Only override
// this if the canonical player moves off play.3speak.tv.
const EMBED_PLAYER_BASE = (import.meta.env.VITE_EMBED_PLAYER_BASE || 'https://play.3speak.tv')
  .trim()
  .replace(/\/+$/, '');

// Public audio player (audio.3speak.tv, the snapieaudio repo) for the audio and
// playlist embed snippets. Same rule as EMBED_PLAYER_BASE: the snippet lives on
// someone else's site for good. Preview points it at the dev copy
// (dev-audio.okinoko.io) to try player branches before they are deployed.
const AUDIO_EMBED_BASE = (import.meta.env.VITE_AUDIO_EMBED_BASE || 'https://audio.3speak.tv')
  .trim()
  .replace(/\/+$/, '');

const FEED_URL = import.meta.env.VITE_FEED_URL || 'https://legacy.3speak.tv';
const CHECKER_URL = import.meta.env.VITE_CHECKER_URL || 'https://checker.3speak.tv';
// Every checker instance this app may use (checker.3speak.tv, checker-us.3speak.tv,
// ...), comma-separated. The app races them on load and sends each checker call to
// the fastest one for this viewer: utils/checkerHost.js. CHECKER_URL is always a
// candidate (and the fallback), so leaving this empty keeps one instance.
const CHECKER_URLS = (import.meta.env.VITE_CHECKER_URLS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
// Shorts spots. OFF until someone has watched one on a real phone: the shorts feed
// drives a SINGLE persistent <video> (iOS allows no more), so handing that player an
// ad manifest and taking it back is a change to the playback state machine that
// cannot be verified on this box — it has no H.264 decoder in any browser.
const SHORTS_ADS_ENABLED = String(import.meta.env.VITE_SHORTS_ADS || '').toLowerCase() === 'true';

// ▶️ Video import (/import and its entry buttons): OFF unless
// VITE_VIDEO_IMPORT=true (owner's call 2026-10-06; on for develop/preview).
const VIDEO_IMPORT_ENABLED = import.meta.env.VITE_VIDEO_IMPORT === 'true';
// ⏸️ Every upload paused, for when the image or audio servers are down
// (lib/uploadsPaused.js): VITE_UPLOADS_PAUSED=true, lifted with a rebuild.
const UPLOADS_PAUSED = import.meta.env.VITE_UPLOADS_PAUSED === 'true';
// Which platforms can be LINKED on a profile: one switch each,
// VITE_SOCIAL_LINK_<NAME>=true|false. Default: YouTube + SoundCloud only. Existing
// links of a switched-off platform still show (and can be removed).
const flag = (v, dflt) => (v === 'true' ? true : v === 'false' ? false : dflt);
const SOCIAL_LINK_ENABLED = {
  youtube: flag(import.meta.env.VITE_SOCIAL_LINK_YOUTUBE, true),
  soundcloud: flag(import.meta.env.VITE_SOCIAL_LINK_SOUNDCLOUD, true),
  tiktok: flag(import.meta.env.VITE_SOCIAL_LINK_TIKTOK, false),
  instagram: flag(import.meta.env.VITE_SOCIAL_LINK_INSTAGRAM, false),
  rumble: flag(import.meta.env.VITE_SOCIAL_LINK_RUMBLE, false),
  bitchute: flag(import.meta.env.VITE_SOCIAL_LINK_BITCHUTE, false),
  // A podcast RSS feed: what the podcast import (and its automatic import) works from.
  rss: flag(import.meta.env.VITE_SOCIAL_LINK_RSS, true),
};
const TAG_FEED_URL = CHECKER_URL;
const PLAYLISTS_API_URL = import.meta.env.VITE_PLAYLISTS_API_URL || 'https://3speak-playlists.okinoko.io/api';
// Playlist READS go through the 3speak server proxy (/api/pl/*), which holds the
// secret token server-side and forwards to the playlists API — the token is never
// shipped to the browser. Falls back to the direct API when unset (e.g. local dev
// with no proxy). Watch-history and reshares stay on PLAYLISTS_API_URL (ungated).
const PLAYLISTS_READ_URL = import.meta.env.VITE_PLAYLISTS_READ_URL || PLAYLISTS_API_URL;

// All derived from CHECKER_URL
const VIEWS_URL = CHECKER_URL;
const MY_VIDEOS_URL = CHECKER_URL;
const TRENDING_SORTED_URL = `${CHECKER_URL}/feeds/trendingSorted`;
const FOLLOW_FEED_URL = `${CHECKER_URL}/feed`;
// Hive badge accounts: directory, one badge's profile, its recipients, and the
// feed of videos by those recipients. See routes/badges.js in the checker.
const BADGES_URL = `${CHECKER_URL}/badges`;
// Discovery feed: interest + retention driven, ignores votes/views entirely.
const DISCOVER_FEED_URL = `${CHECKER_URL}/feeds/discover`;
// Dedicated interests feed. It has its OWN topic-stratified pool — the old
// `/feeds/discover?interestsOnly=1` filtered the discover pool, which is a uniform
// sample of the catalogue, so a single-topic filter starved it (science: 1 page).
const INTERESTS_FEED_URL = `${CHECKER_URL}/feeds/interests`;
// "Follow these" creator suggestions — interest-matched creators ranked by recent
// engagement (views+comments+reshares). Backs the rail on the discover/interests tabs.
const SUGGESTED_CREATORS_URL = `${CHECKER_URL}/feeds/suggested-creators`;
// Creators you follow who posted something in the last week that you haven't
// watched yet. Returns creators + unwatched shorts/videos counts, not videos.
const NEW_FROM_FOLLOWING_URL = `${CHECKER_URL}/feeds/new-from-following`;
const NEW_CONTENT_URL = `${CHECKER_URL}/feeds/new`;
const FIRST_UPLOADS_URL = `${CHECKER_URL}/feeds/firstUploads`;
// Max length of a Short, in seconds. Every encoder node supports 2 minutes; keep
// this as the single source of truth for the upload gate, the react-video
// classifier and the user-facing hints so they can never drift apart.
const SHORTS_MAX_DURATION_SEC = parseInt(import.meta.env.VITE_SHORTS_MAX_DURATION_SEC, 10) || 120;
// 3Speak Pro creators may post longer Shorts (owner 2026-12-20: 3 minutes), set
// with VITE_SHORTS_PRO_MAX_DURATION_SEC, never below the free cap. OFF by default
// (Pro = the free cap): the encoder trims every Short to 120 s (3speakencoder
// VideoProcessor.ts, `-t 120` for short jobs) and the Shorts editor stops at
// 120 s too (limits.js MAX_SHORT_SECONDS), so set it to 180 only once both take
// longer Pro Shorts. Until then the perk is hidden everywhere (SHORTS_PRO_LONGER).
const SHORTS_PRO_MAX_DURATION_SEC = Math.max(
  SHORTS_MAX_DURATION_SEC,
  parseInt(import.meta.env.VITE_SHORTS_PRO_MAX_DURATION_SEC, 10) || SHORTS_MAX_DURATION_SEC,
);
/** Pro Shorts may be longer than free ones: show the perk (table row, FAQ, upload hint). */
const SHORTS_PRO_LONGER = SHORTS_PRO_MAX_DURATION_SEC > SHORTS_MAX_DURATION_SEC;

/**
 * The longest Short this uploader may post, in seconds: the Pro cap only for
 * `isPro === true` (a Pro status still loading is not Pro).
 */
const shortsMaxDurationSec = (isPro = false) => (isPro === true ? SHORTS_PRO_MAX_DURATION_SEC : SHORTS_MAX_DURATION_SEC);

/** "2 minutes" / "90 seconds" (the free cap, or Pro's for `isPro === true`), for hint + error copy. */
// Localised via Intl unit formatting (current interface language).
const shortsMaxDurationLabel = (isPro = false) => {
  const sec = shortsMaxDurationSec(isPro);
  return sec % 60 === 0
    ? new Intl.NumberFormat(getLanguage(), { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(sec / 60)
    : new Intl.NumberFormat(getLanguage(), { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(sec);
};

const SHORTS_STORIES_URL = `${CHECKER_URL}/shorts/stories`;
// 24h stories (checker routes/stories.js): the row on the home page, the follower
// notifications and the call that marks a just-published post as a story.
const STORIES_URL = `${CHECKER_URL}/stories`;
const SHORTS_API_URL = `${CHECKER_URL}/shortssorted`;
const USER_SHORTS_API_URL = `${CHECKER_URL}/shorts`;

// Editor URLs — comma-separated list; a random reachable one is selected at runtime
const EDITOR_URLS = (import.meta.env.VITE_EDITOR_URLS || import.meta.env.VITE_EDITOR_URL || 'https://editor.3speak.tv')
  .split(',')
  .map(u => u.trim())
  .filter(Boolean);

// The video editor's sticker library (emojis, badges, shapes, 3Speak + Hive
// branding), also offered in the upload's thumbnail editor. Served by the prod
// editor's frontend at /stickers/ with Access-Control-Allow-Origin: *, which
// the thumbnail canvas needs to export. editor.3speak.tv does not serve it.
const STICKER_LIBRARY_URL = import.meta.env.VITE_STICKER_LIBRARY_URL
  || 'https://3speak-editor.okinoko.io/stickers/library.json';

/**
 * Pick a random reachable editor URL from the configured list.
 * Shuffles the list, then HEAD-requests each until one responds non-404.
 * Returns the first working URL, or null if none are reachable.
 */
async function getEditorUrl() {
  const shuffled = [...EDITOR_URLS].sort(() => Math.random() - 0.5);
  for (const url of shuffled) {
    try {
      const res = await fetch(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' });
      // mode: 'no-cors' returns opaque response (status 0) which is fine —
      // it means the server responded. A network error would throw instead.
      return url;
    } catch {
      // Network error — server unreachable, try next
    }
  }
  return null;
}

// Feature flags
const FEATURE_EDITOR = import.meta.env.VITE_FEATURE_EDITOR === 'true';
const COMPACT_SIDEBAR = import.meta.env.VITE_COMPACT_SIDEBAR === 'true';

// 3Speak Embed upload (for video reactions)
// Defaults point at embed2, NOT the legacy embed.3speak.tv: that box runs an
// older build and is the one instance still missing the hive-link rebind guard,
// so it must not be what an unset env var falls back to.
const EMBED_UPLOAD_URL = import.meta.env.VITE_EMBED_UPLOAD_URL || 'https://embed2.3speak.tv/uploads';
const EMBED_API_URL = import.meta.env.VITE_EMBED_API_URL || 'https://embed2.3speak.tv';
const EMBED_API_KEY = import.meta.env.VITE_EMBED_API_KEY || '';

// Pool of embed-upload server BASE hosts (no trailing /uploads), e.g.
// "https://embed2.3speak.tv,https://embed3.3speak.tv". The uploader picks the
// fastest one that is not full per upload (see utils/embedEndpoints.js). Leave unset
// to use the single EMBED_API_URL host. Each host must share the same MongoDB +
// EMBED_API_KEY so any can serve the post-upload /video/* writes.
const parseHosts = (v) => (v ? v.split(/[\s,]+/) : [])
  .map((h) => h.trim().replace(/\/+$/, '').replace(/\/uploads$/, ''))
  .filter(Boolean);
const EMBED_UPLOAD_HOSTS = parseHosts(import.meta.env.VITE_EMBED_UPLOAD_URLS);
// Slow / last-resort upload hosts (e.g. the legacy embed.3speak.tv). These are
// used ONLY when no primary EMBED_UPLOAD_HOSTS host is reachable, so the fast
// servers (embed2 / embed-okinoko) stay the prominent choice. See
// utils/embedEndpoints.js.
const EMBED_UPLOAD_FALLBACK_HOSTS = parseHosts(import.meta.env.VITE_EMBED_UPLOAD_FALLBACK_URLS);
const EMBED_DEBUG = import.meta.env.VITE_EMBED_DEBUG === 'true';
const THREESPEAK_AUDIO_API_URL = import.meta.env.VITE_3SPEAK_AUDIO_API_URL || 'https://audio.3speak.tv';
const THREESPEAK_API_KEY = import.meta.env.VITE_3SPEAK_API_KEY || '';
// Account that receives 100% beneficiaries when an audio post is published in
// "pay-per-listen" mode. Temporary value until the per-listen payout program
// ships — override with VITE_PPL_BENEFICIARY.
const PPL_BENEFICIARY = import.meta.env.VITE_PPL_BENEFICIARY || 'tibfox';
// Optional shared key to obfuscate audio listen heartbeats. Must equal the
// checker's LISTEN_BEAT_KEY. Empty → plaintext beats (still server-measured).
const LISTEN_BEAT_KEY = import.meta.env.VITE_LISTEN_BEAT_KEY || '';

// 3Speak Image Upload Service (thumbnail uploads)
const IMAGE_UPLOAD_URL = import.meta.env.VITE_IMAGE_UPLOAD_URL || 'https://images.3speak.tv';
const IMAGE_UPLOAD_KEY = import.meta.env.VITE_IMAGE_UPLOAD_KEY || '';

// Translation API (LibreTranslate)
const TRANSLATE_API_URL = import.meta.env.VITE_TRANSLATE_API_URL || 'https://3speak-translator.okinoko.io';

// Social verifier (mantequilla-social-verifier) — md5-hash ownership proof for web2 socials
// Social-link verifier was merged into the checker — it now serves /verify
// at the checker host. (Env still overrides for local/testnet.)
const SOCIAL_VERIFIER_URL = (import.meta.env.VITE_SOCIAL_VERIFIER_URL || 'https://checker.3speak.tv').replace(/\/$/, '');

// Watch history threshold - number of days to show unwatched indicator
const WATCH_HISTORY_THRESHOLD_DAYS = parseInt(import.meta.env.VITE_WATCH_HISTORY_THRESHOLD_DAYS || '14', 10);

// Optional manual override for the Resource Credit cost we require before letting
// a user start an upload (in raw RC units). Leave unset to estimate it live from
// the chain's rc_api params — see src/utils/rcCheck.js. Set a number to pin it.
const POST_RC_COST = import.meta.env.VITE_POST_RC_COST
  ? Number(import.meta.env.VITE_POST_RC_COST)
  : null;

// Hive RPC candidate pool — primary first, then fallbacks. Both env vars are
// optional; leave them unset to use these defaults. VITE_HIVE_API_FALLBACKS is
// comma- or whitespace-separated.
const DEFAULT_HIVE_PRIMARY = 'https://api.hive.blog';
const DEFAULT_HIVE_FALLBACKS = [
  'https://api.deathwing.me',
  'https://api.openhive.network',
  'https://techcoderx.com',
];
const parseList = (s) => (s || '')
  .split(/[\s,]+/)
  .map((x) => x.trim())
  .filter(Boolean);

// The known nodes Settings offers to pick from.
const HIVE_KNOWN_NODES = (() => {
  const primary = import.meta.env.VITE_HIVE_API_URL || DEFAULT_HIVE_PRIMARY;
  const fallbacks = import.meta.env.VITE_HIVE_API_FALLBACKS
    ? parseList(import.meta.env.VITE_HIVE_API_FALLBACKS)
    : DEFAULT_HIVE_FALLBACKS;
  return [...new Set([primary, ...fallbacks])];
})();

// A node picked in Settings (a known one or the viewer's own) instead of the
// automatic choice: it goes first everywhere, the known nodes stay behind it
// as failover (utils/hiveNode.js). Read once at load; Settings reloads the
// page after a change.
export const HIVE_NODE_CHOICE_KEY = 'hive-rpc-node-manual';
const HIVE_NODE_CHOICE = (() => {
  try {
    const v = (typeof localStorage !== 'undefined' && localStorage.getItem(HIVE_NODE_CHOICE_KEY)) || '';
    return /^https:\/\/[^\s]+$/.test(v) ? v.replace(/\/+$/, '') : null;
  } catch { return null; }
})();

const HIVE_API_NODES = HIVE_NODE_CHOICE
  ? [...new Set([HIVE_NODE_CHOICE, ...HIVE_KNOWN_NODES])]
  : HIVE_KNOWN_NODES;
// Raw JSON-RPC callers that do not go through utils/hiveNode use this one.
const HIVE_API_URL = HIVE_NODE_CHOICE || import.meta.env.VITE_HIVE_API_URL || 'https://api.hive.blog';

/**
 * Append nsfw=true to a URL when NSFW content is enabled.
 * @param {string} url - The URL to modify
 * @param {boolean} showNsfw - Whether NSFW content should be shown
 */
function appendNsfw(url, showNsfw) {
  if (!showNsfw) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}nsfw=true`;
}

// Bearer key for the checker's protected PUT /video/thumbnail (Pancreas
// API). Empty → the immediate-Mongo-update is skipped (Hive→Mongo sync
// still reconciles it). Must equal the checker's API_SECRET_KEY.
const CHECKER_API_KEY = import.meta.env.VITE_CHECKER_API_KEY || '';

// Feature flags for MetaMask Snap login and 3Speak Pro subscriptions
const ENABLE_METAMASK_SNAP = import.meta.env.VITE_ENABLE_METAMASK_SNAP === 'true';
// Default-on: only disabled when explicitly set to "false". A hidden soft-launch
// "unlock" (5 taps on the RPC node line in the profile menu) writes
// butrauth_unlocked=true to localStorage to force it on even when the env flag
// is off, so testers can reveal the Butter Auth login + signup before launch.
const ENABLE_BUTRAUTH = import.meta.env.VITE_ENABLE_BUTRAUTH !== 'false'
  || (typeof localStorage !== 'undefined' && localStorage.getItem('butrauth_unlocked') === 'true');
// Where Butter Auth lives, for the few calls the BROWSER has to make to it
// directly rather than through our own /api. There is exactly one today:
// "can this device sign up at all", whose answer depends on the caller's IP --
// proxying it through our server would ask about the server's address instead
// of the user's, and always get "yes".
const BUTRAUTH_URL = (import.meta.env.VITE_BUTRAUTH_URL || 'https://butrauth.com').replace(/\/+$/, '');
// Whether a NEW warm-up may pick the advertiser track. Closed at the public signup
// launch (owner 2026-10-06: viewers and creators only for now); people already on
// the advertiser track keep it. The server enforces the same rule
// (server/warmup.cjs, WARMUP_ADVERTISER_SIGNUP), this only hides the option.
const ADVERTISER_SIGNUP = import.meta.env.VITE_ENABLE_ADVERTISER_SIGNUP === 'true';
const ENABLE_SUBS = import.meta.env.VITE_ENABLE_SUBS === 'true';
// Pay-per-listen reward controls in the audio uploader. Enabled by
// default; set VITE_ENABLE_PPL=false to hide the earn-mode chooser and
// never attach the PPL beneficiary op.
const ENABLE_PPL = import.meta.env.VITE_ENABLE_PPL !== 'false';

// The standalone livestream studio as an OpenPods mode. Enabled by default;
// set VITE_OPENPODS_STANDALONE=false to hide the Room/Standalone tiles in the
// create dialog entirely, leaving OpenPods as conference rooms only.
const OPENPODS_STANDALONE = import.meta.env.VITE_OPENPODS_STANDALONE !== 'false';

// Gates the OpenPods live-streaming options in the create/share menu (the whole
// "Live" category). OFF by default — set VITE_ENABLE_OPENPODS=true to show it.
const ENABLE_OPENPODS = import.meta.env.VITE_ENABLE_OPENPODS === 'true';
// These accounts can always see/test preview-gated features (OpenPods, the
// camera-record teleprompter) regardless of the env flags, so the team can keep
// testing on prod while the features stay hidden for everyone else.
const ALWAYS_ON_TEST_USERS = ['badadib', 'meno', 'tibfox', 'coolmole'];
const isTestUser = (user) => !!user && ALWAYS_ON_TEST_USERS.includes(String(user).toLowerCase());
const openpodsEnabledFor = (user) => ENABLE_OPENPODS || isTestUser(user);

// Posting a story (the "Story" entry in the share menu) is open to every Hive
// account. Warm-up uploaders have no `user` (only an incubation handle) and stay
// out: the checker reads the story post back from Hive before starting its 24h.
// STORIES_ALLOWED_OWNERS on the checker (empty = everyone) still enforces it.
const storiesEnabledFor = (user) => !!user;

// The "New here" rail: creators who have no Hive account yet, surfaced in the
// home feed. OFF by default while the warm-up is still being tested -- the whole
// point of a warm-up is that this content has not been through the same gates as
// ranked content, so putting it in front of everyone is a decision to take once,
// deliberately, and not a side effect of shipping the feature.
//
// Set VITE_ENABLE_WARMUP_RAIL=true to show it to everyone, or list accounts in
// VITE_WARMUP_BETA_USERS to widen the test without a code change. The team
// accounts above always see it.
//
// UI-only, like the ad flags: the rail's DATA comes from the checker's public
// incubation feed, which is readable by anyone. Hiding the rail hides the
// placement, not the content.
const ENABLE_WARMUP_RAIL = import.meta.env.VITE_ENABLE_WARMUP_RAIL === 'true';
const WARMUP_BETA_USERS = new Set(
  (import.meta.env.VITE_WARMUP_BETA_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
);
const warmupRailEnabledFor = (user) => ENABLE_WARMUP_RAIL
  || isTestUser(user)
  || (!!user && WARMUP_BETA_USERS.has(String(user).toLowerCase()));

// 🤖 Automations (/automations): a Pro creator's own workflows, "when I publish
// a video, post a snap and a Short". A closed beta: the team accounts above plus
// VITE_AUTOMATIONS_BETA_USERS see it, nobody else even gets the menu entry. The
// server (server/automations.cjs) has its own list and also checks Pro, so this
// only decides who sees the page.
const AUTOMATIONS_BETA_USERS = new Set(
  (import.meta.env.VITE_AUTOMATIONS_BETA_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
);
const automationsEnabledFor = (user) => isTestUser(user)
  || (!!user && AUTOMATIONS_BETA_USERS.has(String(user).toLowerCase()));

// Blog to podcast (/narrate): a written post read out by a synthetic voice. The
// server (server/narration.cjs, NARRATION_USERS) has its own list, so this only
// decides who sees the page: the team, plus VITE_NARRATION_USERS, or everyone
// with VITE_ENABLE_NARRATION=true.
const ENABLE_NARRATION = import.meta.env.VITE_ENABLE_NARRATION === 'true';
const NARRATION_USERS = new Set(
  (import.meta.env.VITE_NARRATION_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
);
const narrationEnabledFor = (user) => !!user && (ENABLE_NARRATION || isTestUser(user)
  || NARRATION_USERS.has(String(user).toLowerCase()));

// Advertising (the /advertise page and the creator's ad opt-out in Settings).
// OFF by default — set VITE_ENABLE_ADS=true to open it to everyone. Until then the
// team accounts above see it, plus anyone listed in VITE_ADS_BETA_USERS so testers
// can be added without a code change.
//
// This flag only decides what the UI SHOWS. It is not a security boundary: anyone
// can read a Vite bundle or set a localStorage key. The gate that actually holds is
// ADS_STAGE / ADS_BETA_USERS on the checker, which refuses to record an application
// or an ad setting for an account outside the beta — and can enforce it because both
// of those requests carry a Hive signature.
const ENABLE_ADS = import.meta.env.VITE_ENABLE_ADS === 'true';
const ADS_BETA_USERS = new Set(
  (import.meta.env.VITE_ADS_BETA_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
);
// The narrow half of the gate: accounts this build believes are IN the closed
// test, without the blanket VITE_ENABLE_ADS flag. Used where showing the feature
// to someone the checker will refuse is worse than hiding it from a tester — the
// onboarding prompts, which pitch a thing you then can't do. It is only the
// fallback for when the checker's own /advertise/access answer can't be reached.
const adsBetaUserFor = (user) => isTestUser(user)
  || (!!user && ADS_BETA_USERS.has(String(user).toLowerCase()));

// Whether the ad UI exists in this build at all. A necessary condition everywhere,
// but on its own NOT proof the account may use it — VITE_ENABLE_ADS opens the
// surface to every visitor while the checker still refuses their writes.
const adsEnabledFor = (user) => ENABLE_ADS || adsBetaUserFor(user);

// Self-promotion (Promote -> "Run it as an ad"): a creator buying a spot for their
// OWN video. Beta testers only (the ads beta list above), even though the rest of
// the ad UI is open to everyone: while it is tested it sells at a testing price that
// sticks to each advertiser at first booking. Set VITE_ENABLE_SELFPROMO=true to open
// it, together with the checker's AD_SELFPROMO_RATE_HBD / AD_SELFPROMO_ALLOWED_OWNERS.
const ENABLE_SELFPROMO = import.meta.env.VITE_ENABLE_SELFPROMO === 'true';
const selfPromoEnabledFor = (user) => adsEnabledFor(user) && (ENABLE_SELFPROMO || adsBetaUserFor(user));

// Formats the checker marks `beta` (the ticker was one until it went public on
// 2026-10-01) are shown on /advertise to ads beta testers only. A public format is not
// marked, so this changes nothing for it. The real gate is the checker's (for the
// ticker, AD_TICKER_BETA_ONLY). VITE_ENABLE_TICKER=true shows beta formats to everyone.
const ENABLE_TICKER = import.meta.env.VITE_ENABLE_TICKER === 'true';
const tickerEnabledFor = (user) => ENABLE_TICKER || adsBetaUserFor(user);

// THIRD-PARTY advertising. Distinct from ENABLE_ADS above, and the distinction
// matters: ENABLE_ADS gates OUR OWN ad system (the /advertise page, house campaigns
// paid in HIVE/HBD, server-side stitched by the checker). This flag gates loading
// SOMEONE ELSE'S JavaScript into the page, which is a different question legally and
// a different question for trust.
//
// Consequences of turning this on, all of which are handled automatically:
//   • The cookie banner stops claiming we run no advertising, because we would.
//   • An `advertising` consent category appears, defaulted to off.
//   • consent.js bumps its stored VERSION, so every existing visitor is asked again
//     rather than being silently opted into a category they never saw.
//
// Nothing third-party may load unless this is true AND the visitor has consented.
// The enforcement point is canLoadAdScripts() in lib/thirdPartyAds.js, not here:
// a flag is a UI decision, and this one must fail closed at the loader.
const ENABLE_THIRDPARTY_ADS = import.meta.env.VITE_ENABLE_THIRDPARTY_ADS === 'true';

// Hosts whose live streams / rooms are left out of the feeds, the /live page
// and the swipe between streams. Their own profile still shows them, to
// everyone (owner 2026-11-19), and direct links work. Same spirit as the
// checker's LEADERBOARD_EXCLUDED_USERS. Comma-separated override.
const FEED_EXCLUDED_HOSTS = new Set(
  (import.meta.env.VITE_FEED_EXCLUDED_HOSTS ?? 'badadib,ashenadib')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);

// Mobile-only in-browser camera recorder with a voice-driven teleprompter
// (prototype). When on, the video upload step shows a "Record" button on phones
// that opens a front-camera recording page. Off unless explicitly "true".
const ENABLE_CAMERA_RECORD = import.meta.env.VITE_ENABLE_CAMERA_RECORD === 'true';
// Always-on for the test accounts (see ALWAYS_ON_TEST_USERS) so they can keep
// testing the teleprompter regardless of VITE_ENABLE_CAMERA_RECORD.
const cameraRecordEnabledFor = (user) => ENABLE_CAMERA_RECORD || isTestUser(user);

// Ad Wizard (the editor's second entry mode, ?mode=ads): build an ad from motion-graphics scenes without code.
// Beta only for now: the team accounts above plus VITE_AD_WIZARD_BETA_USERS (comma list, add testers without a
// code change), or everyone once VITE_ENABLE_AD_WIZARD is "true". Gates both /ad-wizard and the "make it in the
// Ad Wizard" button next to the creative upload on /advertise.
const ENABLE_AD_WIZARD = import.meta.env.VITE_ENABLE_AD_WIZARD === 'true';
const AD_WIZARD_BETA_USERS = new Set(
  (import.meta.env.VITE_AD_WIZARD_BETA_USERS || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
);
const adWizardEnabledFor = (user) => ENABLE_AD_WIZARD || isTestUser(user)
  || (!!user && AD_WIZARD_BETA_USERS.has(String(user).toLowerCase()));

// Self-hosted streaming speech-to-text WebSocket for the teleprompter. Empty =
// use the browser Web Speech API only (which can't share the mic with the audio
// recording). When set, recording taps the SINGLE recording audio track and
// streams it here, so voice-scroll works DURING recording. See the STT plan.
const STT_WS_URL = import.meta.env.VITE_STT_WS_URL || '';
// Who gets the speech-to-text server outside the camera teleprompter (transcripts,
// voice-following in the audio upload's and the editor's teleprompters): everyone,
// wherever a server is set. The server runs its sessions in parallel (since
// 2026-11-10). `user` stays in the signature for a per-user gate later.
// eslint-disable-next-line no-unused-vars
const sttEnabledFor = (user) => !!STT_WS_URL;

// Dictation in the upload's description (components/studio/DictateButton.jsx): the
// team, or everyone signed in with VITE_ENABLE_DICTATION=true. Needs the speech
// server above, with Whisper. This only decides who sees the button; the server
// asks for a proven login and limits each account (/api/stt-token?scope=dictate).
const ENABLE_DICTATION = import.meta.env.VITE_ENABLE_DICTATION === 'true';
const dictationEnabledFor = (user) => !!user && sttEnabledFor(user) && (ENABLE_DICTATION || isTestUser(user));

export {
  isTestUser,
  appendNsfw,
  API_URL_FROM_WEST,
  VIDEO_CDN_DOMAIN,
  HIVE_API_URL,
  HIVE_API_NODES,
  HIVE_KNOWN_NODES,
  HIVE_NODE_CHOICE,
  UPLOAD_TOKEN,
  UPLOAD_URL,
  TAG_FEED_URL,
  FEED_URL,
  VIEWS_URL,
  MY_VIDEOS_URL,
  CHECKER_URL,
  CHECKER_URLS,
  SHORTS_ADS_ENABLED,
  PLAYER_URL,
  PLAYER_URLS,
  EMBED_PLAYER_BASE,
  AUDIO_EMBED_BASE,
  PLAYLISTS_API_URL,
  PLAYLISTS_READ_URL,
  WATCH_HISTORY_THRESHOLD_DAYS,
  POST_RC_COST,
  EMBED_UPLOAD_URL,
  EMBED_API_URL,
  EMBED_UPLOAD_HOSTS,
  EMBED_UPLOAD_FALLBACK_HOSTS,
  EMBED_API_KEY,
  TRANSLATE_API_URL,
  TRENDING_SORTED_URL,
  FOLLOW_FEED_URL,
  BADGES_URL,
  DISCOVER_FEED_URL,
  INTERESTS_FEED_URL,
  SUGGESTED_CREATORS_URL,
  NEW_FROM_FOLLOWING_URL,
  NEW_CONTENT_URL,
  FIRST_UPLOADS_URL,
  SHORTS_MAX_DURATION_SEC,
  SHORTS_PRO_MAX_DURATION_SEC,
  SHORTS_PRO_LONGER,
  shortsMaxDurationSec,
  shortsMaxDurationLabel,
  SHORTS_STORIES_URL,
  STORIES_URL,
  SHORTS_API_URL,
  USER_SHORTS_API_URL,
  EDITOR_URLS,
  getEditorUrl,
  STICKER_LIBRARY_URL,
  FEATURE_EDITOR,
  COMPACT_SIDEBAR,
  EMBED_DEBUG,
  IMAGE_UPLOAD_URL,
  IMAGE_UPLOAD_KEY,
  CHECKER_API_KEY,
  PPL_BENEFICIARY,
  LISTEN_BEAT_KEY,
  ENABLE_METAMASK_SNAP,
  ENABLE_BUTRAUTH,
  BUTRAUTH_URL,
  ADVERTISER_SIGNUP,
  ENABLE_SUBS,
  OPENPODS_STANDALONE,
  ENABLE_OPENPODS,
  openpodsEnabledFor,
  storiesEnabledFor,
  ENABLE_ADS,
  adsEnabledFor,
  selfPromoEnabledFor,
  tickerEnabledFor,
  adsBetaUserFor,
  automationsEnabledFor,
  narrationEnabledFor,
  warmupRailEnabledFor,
  ENABLE_THIRDPARTY_ADS,
  FEED_EXCLUDED_HOSTS,
  ENABLE_CAMERA_RECORD,
  cameraRecordEnabledFor,
  adWizardEnabledFor,
  STT_WS_URL,
  sttEnabledFor,
  dictationEnabledFor,
  ENABLE_PPL,
  THREESPEAK_AUDIO_API_URL,
  THREESPEAK_API_KEY,
  SOCIAL_VERIFIER_URL,
  VIDEO_IMPORT_ENABLED,
  UPLOADS_PAUSED,
  SOCIAL_LINK_ENABLED,
};
