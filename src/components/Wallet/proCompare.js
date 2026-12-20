// Free vs Pro, row by row (owner 2026-12-20: "a table that compares free vs
// pro"), for components/Wallet/ProCompareTable.jsx in the wallet's Pro panel.
//
// Only what is actually enforced, and where:
//  - General: no ads, the 11% fee waived and 15 translation languages (SDK
//    lib/proBenefits.js); the feed ranking boost (checker utils/premiumBoost.js);
//    50 Speaky AI questions a day instead of 10 (checker routes/askBot.js
//    ASK_BOT_DAILY_PRO, owner 2026-12-06), listed only while the bot is on.
//  - Uploads: 1 video + 3 Shorts published a day (lib/publishQuota.js, owner
//    2026-11-25) and 2 audio uploads a day of at most 20 minutes (lib/uploadQuota.js,
//    owner 2026-11-23), all lifted for Pro; 1080p encoding and the fastest
//    encoders first (SDK); 480p vs 1080p YouTube imports
//    (server/youtube-import.cjs); the landscape video editor
//    (utils/editorFormat.js landscapeEditorAllowed, owner 2026-11-20).
//  - Live streaming: the caps come from the SDK's streamLimits, so a changed cap
//    changes the table too; the rest is gated in the SDK and on the server
//    (see SDK lib/proBenefits.js STREAM_PERKS); live captions
//    (components/openpods/studioCaptions.js, Pro since 2026-11-17).
//
// A cell is `true` (included), `false` (not included), a number, or
// `{ v: key, ...params }`: the text `wallet.proCompare.values.<key>`.
import { FREE_STREAM_CAP_MS, PRO_STREAM_CAP_MS } from '@snapie/hangouts-react/dist/lib/streamLimits.js';
import { DEFAULT_AUDIO_MAX_SECONDS } from '../../lib/uploadQuota';

// "30 min" under an hour, "4 hours" from a whole hour up.
export const durationCell = (ms) => {
  const min = Math.round(ms / 60000);
  return min >= 60 && min % 60 === 0 ? { v: 'hours', count: min / 60 } : { v: 'minutes', n: min };
};

const FREE_PUBLISH_PER_DAY = { videos: 1, shorts: 3 };
const FREE_AUDIO_PER_DAY = 2;
const UNLIMITED = { v: 'unlimited' };

export const PRO_COMPARE_GROUPS = [
  {
    id: 'general',
    icon: 'workspace_premium',
    rows: [
      { id: 'noAds', free: false, pro: true },
      { id: 'fee', free: { v: 'percent', n: 11 }, pro: { v: 'percent', n: 0 } },
      { id: 'translations', free: 5, pro: 15 },
      { id: 'ranking', free: { v: 'normal' }, pro: { v: 'higher' } },
      { id: 'askBot', free: 10, pro: 50, askBot: true },
    ],
  },
  {
    id: 'uploads',
    icon: 'cloud_upload',
    rows: [
      { id: 'videos', free: FREE_PUBLISH_PER_DAY.videos, pro: UNLIMITED },
      { id: 'shorts', free: FREE_PUBLISH_PER_DAY.shorts, pro: UNLIMITED },
      { id: 'audio', free: FREE_AUDIO_PER_DAY, pro: UNLIMITED },
      { id: 'audioLength', free: durationCell(DEFAULT_AUDIO_MAX_SECONDS * 1000), pro: { v: 'noLimit' } },
      { id: 'encoding', free: { v: 'standard' }, pro: { v: 'res', p: 1080 } },
      { id: 'encoderQueue', free: { v: 'normal' }, pro: { v: 'fastestFirst' } },
      { id: 'ytImport', free: { v: 'res', p: 480 }, pro: { v: 'res', p: 1080 } },
      { id: 'landscapeEditor', free: false, pro: true },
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
];

/** The groups for this site: the Speaky AI row only while the bot is on. */
export function proCompareGroups({ askBot = false } = {}) {
  return PRO_COMPARE_GROUPS.map((g) => ({ ...g, rows: g.rows.filter((r) => askBot || !r.askBot) }));
}
