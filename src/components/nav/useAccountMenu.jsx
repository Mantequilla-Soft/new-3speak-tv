import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useWarmupProgress, { warmupFigures } from '../../hooks/useWarmupProgress';
import { useAppStore } from '../../lib/store';
import { Icon } from '../v2/Icon';
import { useChat } from '../../context/ChatContext';
import { useServerUnread } from '../../hooks/useServerUnread';
import useLayoutMediaQuery from '../../hooks/useLayoutMediaQuery';
import { getVotePower } from '../../utils/hiveUtils';
import { getHiveUrl, ensureHealthyNode } from '../../utils/hiveNode';
import { adsEnabledFor, automationsEnabledFor, narrationEnabledFor, isTestUser, ENABLE_SUBS } from '../../utils/config';
import { fetchBackfillSummary } from '../../lib/incubation';
import { fetchMyInviteLinks } from '../../lib/referralLinks';
import { usePwaInstall } from '../../utils/pwaInstall';
import { toastIn } from '../../utils/toast';
import { isTranslatorName } from '../../lib/translatorApi';
import { usePointsInfoStatus } from '../Wallet/channelPoints';
import { useHelperScore } from '../../lib/helperScore';
import { useShareEarnOpen } from '../../lib/shareBountyApi';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';

// Headed "Install", the same as the bottom bar's install hint.
const installToast = toastIn('Install');

// Unread chat messages, on the phone-only Chat row (the top bar has the
// button from tablets up). Mounted only once chat is connected.
export function ChatUnread() {
  const { unreadCount } = useServerUnread();
  if (!unreadCount) return null;
  return <span className="profilenav-count num">{unreadCount > 9 ? '9+' : unreadCount}</span>;
}

/**
 * What the account menu holds for the signed-in account: its figures and the
 * entries of each group, with the gates that decide who sees which. Shared by
 * the account menu (ProfileNav) and the simple layout's menu (SimpleMenu), so an
 * entry added here shows in both.
 *
 * @param {boolean}  active   the menu is open (what is only read then)
 * @param {function} onclose  closes the menu
 * @param {boolean}  all      also the entries the desktop bar shows itself (Groups, Live, Chat)
 */
export default function useAccountMenu({ active, onclose, all = false }) {
  const { t } = useTranslation();
  const { user } = useAppStore();
  // The 3Speak Points balance beside the meters, read from the first time the
  // menu opens and kept after, so the next open shows it at once. While the
  // first read runs its place is held, so the helper score never moves over.
  const [pointsSeenFor, setPointsSeenFor] = useState(null);
  if (active && user && pointsSeenFor !== user) setPointsSeenFor(user);
  const { info: pointsInfo, loading: pointsLoading } = usePointsInfoStatus(user && (active || pointsSeenFor === user) ? user : null);
  const pointsShown = !!pointsInfo || pointsLoading;
  // The helper score (owner 2026-12-19): how much higher this account's own videos
  // rank because it helps other creators (comments count when written on 3Speak).
  const helper = useHelperScore(active ? user : null);
  // Pro or not, for "Get 3Speak Pro": shown only once the answer is "not Pro",
  // so a Pro account never sees it flash while the lookup runs.
  const premium = usePremiumStatus(active && ENABLE_SUBS ? user : null);
  const chat = useChat();
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  // No Hive account: voting power, resource credits, a wallet, analytics and
  // the advertiser console are all things that read or spend an account that
  // does not exist yet. Showing them was offering a menu of dead ends.
  const isIncubating = !user && !!incubationHandle;
  // Listed once the checker has Share & earn switched on.
  const shareEarnOpen = useShareEarnOpen();
  const warmup = useWarmupProgress(isIncubating);
  const warmupNums = warmupFigures(warmup);

  // How many off-chain posts are still waiting to be published to Hive.
  //
  // Only a GRADUATED user has any: the backlog is the things they made before
  // the account existed. 0 for everyone else, and the entry is hidden rather
  // than shown empty -- a menu item leading to "nothing to publish" is a dead
  // end, which is the same reason the wallet and analytics rows are hidden
  // during the warm-up.
  const [backlogPending, setBacklogPending] = useState(0);
  useEffect(() => {
    if (!user) { setBacklogPending(0); return undefined; }
    let alive = true;
    fetchBackfillSummary()
      .then((sum) => { if (alive) setBacklogPending(Number(sum?.pending) || 0); })
      // 401 (not a butrauth identity) and 409 (never incubated) are the ORDINARY
      // answers for most users, not errors. Either way: no entry.
      .catch(() => { if (alive) setBacklogPending(0); });
    return () => { alive = false; };
  }, [user]);
  // Does 3Speak have this account down as a referrer? Then Earn is listed even
  // while Share & earn is off: its invite links are there (#invites). Not for
  // everybody else, the same reasoning as the backlog entry above. Any failure
  // (signed out, Butter Auth unreachable) just means no reason to list it.
  const [inviteLinkCount, setInviteLinkCount] = useState(0);
  // Translators (TRANSLATORS on the server) get a Translate entry in this menu.
  const [isTranslator, setIsTranslator] = useState(false);
  useEffect(() => {
    if (!user) { setIsTranslator(false); return undefined; }
    let alive = true;
    isTranslatorName(user).then((ok) => { if (alive) setIsTranslator(ok); });
    return () => { alive = false; };
  }, [user]);
  useEffect(() => {
    if (!user) { setInviteLinkCount(0); return undefined; }
    let alive = true;
    fetchMyInviteLinks()
      .then((d) => { if (alive) setInviteLinkCount((d?.links || []).length); })
      .catch(() => { if (alive) setInviteLinkCount(0); });
    return () => { alive = false; };
  }, [user]);
  const [votingPower, setVotingPower] = useState(0);
  const [rc, setRc] = useState(0);
  const { canInstallPrompt, isIOS, showInstall, promptInstall } = usePwaInstall();
  // Where the bottom bar shows (below 1025px) the top bar has no section tabs,
  // and on phones (below 768px) no chat button, so the menu carries those.
  const hasBottomBar = useLayoutMediaQuery('(max-width: 1024px)') || all;
  const isPhone = useLayoutMediaQuery('(max-width: 767px)') || all;
  // Currently chosen Hive RPC node (auto-picked by the session probe).
  const [rpcNode, setRpcNode] = useState(getHiveUrl());
  useEffect(() => {
    let cancelled = false;
    ensureHealthyNode().then((u) => { if (!cancelled) setRpcNode(u || getHiveUrl()); });
    return () => { cancelled = true; };
  }, []);

  const fetchVotePower = async (user) => {
    try {
      const result = await getVotePower(user);
      if (result) {
        const { vp, rcPercent } = result;
        setRc(rcPercent.toFixed(2));
        setVotingPower((vp / 100).toFixed(2));
      }
    } catch (err) {
      console.error('Error fetching account:', err);
    }
  }
  useEffect(() => {
    if (!user) return;
    fetchVotePower(user);
  }, [user]);

  const rpcHost = rpcNode.replace(/^https?:\/\//, '').replace(/\/$/, '');
  // The three folders and what is in each, for this account on this screen.
  const creatorItems = [
    backlogPending > 0 && { key: 'backlog', to: '/publish-backlog', icon: 'inventory_2', label: t('nav.profile.publishBacklog'), extra: <span className="profilenav-count num">{backlogPending}</span> },
    !isIncubating && { key: 'stats', to: '/profile?tab=stats', icon: 'monitoring', label: t('nav.profile.analytics') },
    !isIncubating && { key: 'inbox', to: '/profile?tab=comments', icon: 'forum', label: t('creator.inbox.menu') },
    // Your votes on 3Speak and what they earned: off the profile's tab bar, so here.
    !isIncubating && { key: 'curation', to: '/profile?tab=curation', icon: 'thumb_up', label: t('curation.page.title') },
    // Channel memberships: the same test accounts as members-only uploads for now.
    !isIncubating && isTestUser(user) && { key: 'memberships', to: '/memberships', icon: 'stars', label: t('memberships.menuEntry') },
    // Import content: a primary tile of the Create menu now (UploadLinks.jsx).
    // Closed betas: the same gates as their pages, so no link ends in a 404.
    !isIncubating && automationsEnabledFor(user) && { key: 'automations', to: '/automations', icon: 'account_tree', label: t('automations.menuEntry') },
    !isIncubating && narrationEnabledFor(user) && { key: 'narrate', to: '/narrate', icon: 'record_voice_over', label: t('narrate.menuEntry') },
    !isIncubating && adsEnabledFor(user) && { key: 'advertise', to: '/advertise', icon: 'campaign', label: t('nav.advertise') },
    isTranslator && { key: 'translate', to: '/translate', icon: 'translate', label: t('translator.title') },
  ].filter(Boolean);
  const communityItems = [
    hasBottomBar && { key: 'groups', to: '/groups', icon: 'groups', label: t('nav.bottom.groups') },
    hasBottomBar && { key: 'live', to: '/live', icon: 'sensors', label: t('nav.tabs.live') },
    isPhone && !(chat.warmup && !chat.ready) && { key: 'chat', to: '/chat', icon: 'chat_bubble', label: t('chat.button.label'), extra: chat.ready ? <ChatUnread /> : null },
    !isIncubating && { key: 'moments', to: '/moments', icon: 'bookmarks', label: t('moments.title') },
    { key: 'rankings', to: '/leaderboard', icon: 'leaderboard', label: t('app.routes.rankings') },
    // Also the way back to the challenge once its Home strip is hidden
    { key: 'challenge', to: '/challenge', icon: 'emoji_events', label: t('challenges.menuEntry') },
    // Earn: Share & earn, the referral link and, for referrers, invite links.
    // Listed while Share & earn is on, or when the account has invite links.
    !isIncubating && (shareEarnOpen || inviteLinkCount > 0) && { key: 'earn', to: '/share-earn', icon: 'payments', label: t('shareEarn.earn.menuEntry') },
    // Witness votes: an active-key op, so not for accounts that are not on Hive yet.
    !isIncubating && { key: 'witnesses', to: '/witnesses', icon: 'how_to_vote', label: t('witnesses.menuEntry') },
  ].filter(Boolean);
  const helpItems = [
    { key: 'about', to: '/about', icon: 'info', label: t('nav.aboutLink') },
    { key: 'faq', to: '/faq', icon: 'help', label: t('nav.faqLink') },
    // Only where the app can actually be installed. iOS has no install
    // prompt, so it gets the Share-sheet instructions.
    hasBottomBar && showInstall && {
      key: 'install', icon: 'install_mobile', label: t('nav.installApp'),
      onClick: () => {
        onclose();
        if (canInstallPrompt) promptInstall();
        else if (isIOS) installToast(t('nav.profile.iosInstallToast'), { icon: <Icon name="ios_share" size={18} /> });
      },
    },
  ].filter(Boolean);
  const helpAfter = (
    <div className="pn-socials">
      {/* Brand names, not words to translate; the aria labels say where they go. */}
      <div className="support-wrap">
        <a href="https://discord.com/invite/NSFS2VGj83" className="social-link" target="_blank" rel="noopener noreferrer" aria-label={t('nav.profile.onDiscord')}>
          Discord
        </a>
        <a href="https://x.com/3speaktv?utm_source=3speak.tv " className="social-link" target="_blank" rel="noopener noreferrer" aria-label={t('nav.profile.onX')}>
          X
        </a>
        <a href="https://t.me/threespeak?utm_source=3speak.tv" className="social-link" target="_blank" rel="noopener noreferrer" aria-label={t('nav.profile.onTelegram')}>
          Telegram
        </a>
      </div>
      <div className="rpc-node-line" title={rpcNode}>
        <span className="rpc-node-dot" aria-hidden="true" />
        <span className="rpc-node-host">{rpcHost}</span>
      </div>
    </div>
  );

  return {
    chat, pointsInfo, pointsShown, helper, premium, isIncubating, warmup, warmupNums, votingPower, rc,
    creatorItems, communityItems, helpItems, helpAfter,
  };
}
