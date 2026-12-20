// Free vs Pro, row by row (owner 2026-12-20: "a table that compares free vs
// pro"), for components/Wallet/ProCompareTable.jsx in the wallet's Pro panel.
//
// Only what is actually enforced, and where:
//  - General: no ads, the 11% fee waived and 15 translation languages (SDK
//    lib/proBenefits.js); the feed ranking boost (checker utils/premiumBoost.js);
//    Up next on your own videos lists your other videos first (checker, the
//    related/up-next feed, owner 2026-12-20); embeds of your videos without the
//    3Speak logo (the embed player, owner 2026-12-20); views and retention as
//    CSV (CreatorStats/ProCsvButton.jsx, built in the browser from the loaded
//    stats; the earnings and content exports stay free); 50 Speaky AI questions
//    a day instead of 10 (checker routes/askBot.js ASK_BOT_DAILY_PRO, owner
//    2026-12-06), listed only while the bot is on; a Pro day to gift once a
//    month (checker POST /points/pro/gift, Wallet/ProGiftCard.jsx).
//  - Uploads: 1 video + 3 Shorts published a day (lib/publishQuota.js, owner
//    2026-11-25) and 2 audio uploads a day of at most 20 minutes (lib/uploadQuota.js,
//    owner 2026-11-23), all lifted for Pro; Shorts of 2 minutes, 3 for Pro
//    (utils/config.js shortsMaxDurationSec: the upload studio, the camera
//    recorder and the import page; the encoder trims Shorts too); 1080p
//    encoding and the fastest encoders first (SDK); 480p vs 1080p YouTube
//    imports (server/youtube-import.cjs); the landscape video editor
//    (utils/editorFormat.js landscapeEditorAllowed, owner 2026-11-20); editor
//    drafts, 1 kept 7 days or 3 kept 30 days (the editor's backend
//    routes/projects.js TIERS); Blog to podcast, 15 minutes a day or an hour, 4
//    voices or all, the song library and your own music for Pro
//    (server/narration.cjs FREE_MINUTES / PRO_MINUTES, narration-render.cjs
//    FREE_VOICES and resolveMusic), listed only where /narrate is open
//    (utils/config.js narrationEnabledFor).
//  - Live streaming: the caps come from the SDK's streamLimits, so a changed cap
//    changes the table too; the rest is gated in the SDK and on the server
//    (see SDK lib/proBenefits.js STREAM_PERKS); live captions
//    (components/openpods/studioCaptions.js, Pro since 2026-11-17).
//  - Points (checker, owner 2026-12-20): +25% on every award; one free 24-hour
//    promotion a week (GET /points/promote/free, POST /points/promote with
//    `free`, Promote/PromoteModal.jsx); 20% off badges and frames in the shop
//    (the catalog's `proPrice`, the checker charges it, Shop/StylePanel.jsx).
//
// A cell is `true` (included), `false` (not included), a number, or
// `{ v: key, ...params }`: the text `wallet.proCompare.values.<key>`.
import { FREE_STREAM_CAP_MS, PRO_STREAM_CAP_MS } from '@snapie/hangouts-react/dist/lib/streamLimits.js';
import { DEFAULT_AUDIO_MAX_SECONDS } from '../../lib/uploadQuota';
import { SHORTS_MAX_DURATION_SEC, SHORTS_PRO_MAX_DURATION_SEC, SHORTS_PRO_LONGER } from '../../utils/config';

// "30 min" under an hour, "4 hours" from a whole hour up.
export const durationCell = (ms) => {
  const min = Math.round(ms / 60000);
  return min >= 60 && min % 60 === 0 ? { v: 'hours', count: min / 60 } : { v: 'minutes', n: min };
};

const FREE_PUBLISH_PER_DAY = { videos: 1, shorts: 3 };
const FREE_AUDIO_PER_DAY = 2;
const UNLIMITED = { v: 'unlimited' };
// The editor's draft tiers (3speak-editor backend routes/projects.js TIERS).
const EDITOR_DRAFTS = { free: { n: 1, days: 7 }, pro: { n: 3, days: 30 } };
// Blog to podcast (server/narration.cjs, narration-render.cjs FREE_VOICES).
const NARRATE = { freeMinutes: 15, proMinutes: 60, freeVoices: 4 };
// Points perks on the checker (owner 2026-12-20).
const POINTS_BONUS_PCT = 25;
const SHOP_DISCOUNT_PCT = 20;

export const PRO_COMPARE_GROUPS = [
  {
    id: 'general',
    icon: 'workspace_premium',
    rows: [
      { id: 'noAds', free: false, pro: true },
      { id: 'fee', free: { v: 'percent', n: 11 }, pro: { v: 'percent', n: 0 } },
      { id: 'translations', free: 5, pro: 15 },
      { id: 'ranking', free: { v: 'normal' }, pro: { v: 'higher' } },
      { id: 'upNextOwn', free: false, pro: true },
      { id: 'embedNoLogo', free: false, pro: true },
      { id: 'statsCsv', free: false, pro: true },
      { id: 'askBot', free: 10, pro: 50, askBot: true },
      { id: 'giftDay', free: false, pro: { v: 'perMonth', n: 1 } },
    ],
  },
  {
    id: 'uploads',
    icon: 'cloud_upload',
    rows: [
      { id: 'videos', free: FREE_PUBLISH_PER_DAY.videos, pro: UNLIMITED },
      { id: 'shorts', free: FREE_PUBLISH_PER_DAY.shorts, pro: UNLIMITED },
      // Only while Pro Shorts are longer (utils/config.js: off until the encoder takes them).
      ...(SHORTS_PRO_LONGER ? [{ id: 'shortLength', free: durationCell(SHORTS_MAX_DURATION_SEC * 1000), pro: durationCell(SHORTS_PRO_MAX_DURATION_SEC * 1000) }] : []),
      { id: 'audio', free: FREE_AUDIO_PER_DAY, pro: UNLIMITED },
      { id: 'audioLength', free: durationCell(DEFAULT_AUDIO_MAX_SECONDS * 1000), pro: { v: 'noLimit' } },
      { id: 'encoding', free: { v: 'standard' }, pro: { v: 'res', p: 1080 } },
      { id: 'encoderQueue', free: { v: 'normal' }, pro: { v: 'fastestFirst' } },
      { id: 'ytImport', free: { v: 'res', p: 480 }, pro: { v: 'res', p: 1080 } },
      { id: 'landscapeEditor', free: false, pro: true },
      { id: 'editorDrafts', free: EDITOR_DRAFTS.free.n, pro: EDITOR_DRAFTS.pro.n },
      { id: 'draftDays', free: { v: 'days', count: EDITOR_DRAFTS.free.days }, pro: { v: 'days', count: EDITOR_DRAFTS.pro.days } },
      { id: 'narrateTime', free: durationCell(NARRATE.freeMinutes * 60000), pro: durationCell(NARRATE.proMinutes * 60000), narrate: true },
      { id: 'narrateVoices', free: NARRATE.freeVoices, pro: { v: 'all' }, narrate: true },
      { id: 'narrateMusic', free: false, pro: true, narrate: true },
    ],
  },
  {
    id: 'live',
    icon: 'sensors',
    rows: [
      { id: 'streamLength', free: durationCell(FREE_STREAM_CAP_MS), pro: durationCell(PRO_STREAM_CAP_MS) },
      { id: 'replayLength', free: durationCell(FREE_STREAM_CAP_MS), pro: { v: 'wholeStream' } },
      { id: 'download', free: false, pro: true },
      { id: 'viewerClips', free: false, pro: true },
      { id: 'restream', free: false, pro: true },
      { id: 'obs', free: false, pro: true },
      { id: 'quality', free: { v: 'medium' }, pro: { v: 'high' } },
      { id: 'noWatermark', free: false, pro: true },
      { id: 'captions', free: false, pro: true },
    ],
  },
  {
    id: 'points',
    icon: 'toll',
    rows: [
      { id: 'pointsBonus', free: false, pro: { v: 'plusPercent', n: POINTS_BONUS_PCT } },
      { id: 'freePromo', free: false, pro: { v: 'perWeek', n: 1 } },
      { id: 'shopDiscount', free: false, pro: { v: 'percentOff', n: SHOP_DISCOUNT_PCT } },
    ],
  },
];

/**
 * The groups for this viewer: the Speaky AI row only while the bot is on, the
 * Blog to podcast rows only where /narrate is open to them.
 */
export function proCompareGroups({ askBot = false, narrate = false } = {}) {
  return PRO_COMPARE_GROUPS.map((g) => ({
    ...g,
    rows: g.rows.filter((r) => (askBot || !r.askBot) && (narrate || !r.narrate)),
  }));
}
