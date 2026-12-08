import { useMemo } from 'react';
import { HangoutsProvider, ProPlans } from '@snapie/hangouts-react';
import { PRO_PERK_GROUPS } from '@snapie/hangouts-react/dist/lib/proBenefits.js';
// REQUIRED. The SDK ships its styles as a separate stylesheet, so every entry
// point that renders SDK markup has to import it — the wallet is the only route
// that mounts an SDK component without OpenPods/WatchStream also being loaded,
// so without this the Pro panel renders completely unstyled.
import '@snapie/hangouts-react/src/styles/hangouts.css';
import { useNavigate } from 'react-router-dom';
import { toastIn } from '../../utils/toast';
import { useAppStore } from '../../lib/store';
import { useHangout } from '../../context/HangoutContext';
import aioha, { broadcastWithAioha, getOperationUser } from '../../hive-api/aioha';
import { defaultEndpoint } from '../../utils/hangoutsEndpoints';
import { useAskBotStatus } from '../../lib/askBot';

// Every toast from this module is headed "Wallet"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Wallet');

// Premium status + the free trial live on the hangouts API. That is a DIFFERENT
// deployment from the rooms API for us right now (prod hangout-api has no
// /premium routes yet), so it is pointed separately. Once prod hangout-api
// ships them this can be dropped and it will fall back to apiBaseUrl.
const PREMIUM_API = (import.meta.env.VITE_HANGOUTS_PREMIUM_API_URL || '').replace(/\/$/, '');

// The SDK's perk tabs, plus what is Pro on 3Speak that the SDK cannot know:
// live captions (components/openpods/studioCaptions.js, Pro since 2026-11-17),
// the feed ranking boost (checker utils/premiumBoost.js, PREMIUM_BOOST on prod),
// 1080p YouTube imports (server/youtube-import.cjs MAX_HEIGHT_PREMIUM), no
// daily publish limit (lib/publishQuota.js, owner 2026-11-25: free publishes
// 1 video + 3 Shorts a day) nor daily audio upload limit (lib/uploadQuota.js:
// free is 2 audio uploads a day, up to 20 minutes, owner 2026-11-23) and the
// landscape video editor (the Shorts and audio editors stay free), and 50
// questions a day to the Speaky AI chat bot instead of 10 (checker
// routes/askBot.js ASK_BOT_DAILY_PRO, owner 2026-12-06).
// English like the rest of the SDK panel.
const EXTRA_PERKS = {
  general: [{
    icon: '📈',
    title: 'Ranked higher',
    body: 'Your videos rank higher in Discover, Trending, related videos, Shorts and Following.',
  }],
  uploads: [{
    icon: '▶️',
    title: 'YouTube imports in 1080p',
    body: 'Free imports stop at 480p.',
  }, {
    icon: '♾️',
    title: 'Publish as often as you like',
    body: 'Publish as many videos and Shorts as you like each day, and upload as much audio. Free accounts publish 1 video and 3 Shorts a day and upload 2 audio a day.',
  }, {
    icon: '🎙️',
    title: 'Audio longer than 20 minutes',
    body: 'Upload long episodes and mixes. Free audio uploads stop at 20 minutes.',
  }, {
    // utils/editorFormat.js landscapeEditorAllowed (owner's call 2026-11-20)
    icon: '🎬',
    title: 'Landscape video editor',
    body: 'Edit 16:9, 4:3 and square videos in the editor. The Shorts and audio editors stay free.',
  }],
  streaming: [{
    icon: '💬',
    title: 'Live captions',
    body: 'Your words as captions while you are live, written by Whisper, and kept as subtitles on the replay.',
  }],
};
const PERK_GROUPS = PRO_PERK_GROUPS.map((g) => (EXTRA_PERKS[g.id] ? { ...g, perks: [...g.perks, ...EXTRA_PERKS[g.id]] } : g));
// Listed only while the checker has the bot on, so the panel never offers a
// bot this site does not have.
const ASK_BOT_PERK = {
  icon: '🤖',
  title: '50 questions a day to Speaky AI',
  body: 'Ask Speaky AI, the chat bot, about 3Speak, Hive and Magi up to 50 times a day. Free accounts get 10.',
};
const PERK_GROUPS_WITH_BOT = PERK_GROUPS.map((g) => (g.id === 'general' ? { ...g, perks: [...g.perks, ASK_BOT_PERK] } : g));

/**
 * The 3Speak Pro section of the wallet, now rendered by the SDK.
 *
 * Replaces the old local `ThreeSpeakPro` component so there is ONE Pro surface:
 * the same component the stream upsell opens, so perks, pricing and the trial
 * can no longer disagree between the wallet and the studio.
 */
export default function ProPlansPanel() {
  const { user, getEffectiveTheme } = useAppStore();
  const askBotOn = Boolean(useAskBotStatus().data?.enabled);
  const { sessionToken, retryLogin } = useHangout();
  const navigate = useNavigate();
  const endpoint = defaultEndpoint();

  /* 🚨 ONE `pro` object per user, not a new one every render.
   *
   * The SDK rebuilds its Pro config when `broadcastOps` or `getUsername` change
   * identity, and a new config means a new contract client, which re-runs the
   * offer fetch and puts the plans back to their loading boxes. Written inline,
   * both were new on every render, and this component renders on ANY app store
   * change: so the plans flashed back to loading about a second after they had
   * loaded (owner's screen recording 2026-12-06). */
  const pro = useMemo(() => ({
    // Route signing through 3Speak's own wrapper rather than raw aioha:
    // it handles the ButrAuth / HiveSigner proxy paths that a bare
    // signAndBroadcastTx would miss.
    broadcastOps: (ops, keyType) => broadcastWithAioha(ops, keyType),
    // ButrAuth sessions have NO aioha user, so aioha.getCurrentUser()
    // returns null and hand-built ops would go out with a null auth.
    getUsername: () => getOperationUser() || user,
  }), [user]);

  return (
    <HangoutsProvider
      apiBaseUrl={endpoint.api}
      livekitServerUrl={endpoint.lk}
      premiumApiBaseUrl={PREMIUM_API || undefined}
      sessionToken={sessionToken || undefined}
      username={user || undefined}
      aioha={aioha}
      theme={getEffectiveTheme()}
      /* The wallet page has no hangouts session — HangoutContext signs in
         lazily (on /openpods or when a room is opened) to avoid a wallet
         prompt on every page load. The SDK calls this only when the user
         actually clicks "Try Pro free", so the prompt stays user-initiated. */
      onRequestAuth={() => retryLogin(user)}
      pro={pro}
    >
      <ProPlans
        benefitGroups={askBotOn ? PERK_GROUPS_WITH_BOT : PERK_GROUPS}
        onSelectUser={(u) => navigate(`/@${u}`)}
        onNotify={(kind, message) => (kind === 'success' ? toast.success(message) : toast.error(message))}
      />
    </HangoutsProvider>
  );
}
