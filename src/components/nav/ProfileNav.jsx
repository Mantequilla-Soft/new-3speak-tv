import { lazy, useEffect, useRef, useState } from 'react'
import "./ProfileNav.scss"
import useWarmupProgress, { warmupFigures } from '../../hooks/useWarmupProgress';
import { useAppStore } from '../../lib/store';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { useGetMyQuery } from '../../hooks/getUserDetails';
import { useChat } from '../../context/ChatContext';
import { useServerUnread } from '../../hooks/useServerUnread';
import useLayoutMediaQuery from '../../hooks/useLayoutMediaQuery';
import { getVotePower } from '../../utils/hiveUtils';
import { getHiveUrl, ensureHealthyNode } from '../../utils/hiveNode';
import { adsEnabledFor, automationsEnabledFor, narrationEnabledFor, isTestUser, ENABLE_SUBS } from '../../utils/config';
import MountWhenOpened from '../common/LazyMount';
import { useAvatarUrl } from '../../utils/avatarCache';
import { useCosmeticLook } from '../../hooks/useCosmetics';
import '../Shop/cosmetics.scss';
import { fetchBackfillSummary } from '../../lib/incubation';
import { fetchMyInviteLinks } from '../../lib/referralLinks';
import LeaderboardBadges from '../LeaderboardBadges/LeaderboardBadges';
import { usePwaInstall } from '../../utils/pwaInstall';
import { toastIn } from '../../utils/toast';
import { isTranslatorName } from '../../lib/translatorApi';
import hiveMark from '../../assets/image/hive-mark.png';
import { usePointsInfoStatus } from '../Wallet/channelPoints';
import { useHelperScore } from '../../lib/helperScore';
import MeterInfo, { InfoButton } from './MeterInfo';
import { formatNumber } from '../../i18n';
import { useShareEarnOpen } from '../../lib/shareBountyApi';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { proPlansPath } from '../../lib/uploadQuota';

// Opened from the menu's Settings row: not part of the first download.
const SettingsModal = lazy(() => import('../SettingsModal/SettingsModal'));

// Headed "Install", the same as the bottom bar's install hint.
const installToast = toastIn('Install');

// The folder last opened stays open next time (owner 2026-11-22: design 6,
// "Folders"). Storage can be missing or blocked; the menu then starts on
// Creator tools.
const FOLDER_KEY = '3speak_menu_folder';
function readFolder() {
  try { return localStorage.getItem(FOLDER_KEY) || 'creator'; } catch { return 'creator'; }
}

// "Get 3Speak Pro" under the meters (owner 2026-12-20), until its x hides it on
// this device. Storage blocked: it shows, and the x hides it for this visit.
const PRO_CTA_KEY = '3speak_pro_cta_hidden';
function readProCtaHidden() {
  try { return localStorage.getItem(PRO_CTA_KEY) === '1'; } catch { return false; }
}

// Unread chat messages, on the phone-only Chat row (the top bar has the
// button from tablets up). Mounted only once chat is connected.
function ChatUnread() {
  const { unreadCount } = useServerUnread();
  if (!unreadCount) return null;
  return <span className="profilenav-count num">{unreadCount > 9 ? '9+' : unreadCount}</span>;
}




// `pinned` false = a hover peek (useHoverPeek in App.jsx): the page stays usable
// around it and leaving it closes it. `leaving` = fading out.
function ProfileNav({ isVisible, pinned = true, leaving = false, hoverProps, onhold, onclose, openLoginModal }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate()
  const { user } = useAppStore();
  // The 3Speak Points balance beside the meters, read from the first time the
  // menu opens and kept after, so the next open shows it at once. While the
  // first read runs its place is held, so the helper score never moves over.
  const [pointsSeenFor, setPointsSeenFor] = useState(null);
  if (isVisible && user && pointsSeenFor !== user) setPointsSeenFor(user);
  const { info: pointsInfo, loading: pointsLoading } = usePointsInfoStatus(user && (isVisible || pointsSeenFor === user) ? user : null);
  const pointsShown = !!pointsInfo || pointsLoading;
  // The helper score (owner 2026-12-19): how much higher this account's own videos
  // rank because it helps other creators (comments count when written on 3Speak).
  const helper = useHelperScore(isVisible ? user : null);
  // Pro or not, for "Get 3Speak Pro": shown only once the answer is "not Pro",
  // so a Pro account never sees it flash while the lookup runs.
  const premium = usePremiumStatus(isVisible && ENABLE_SUBS ? user : null);
  const [proCtaHidden, setProCtaHidden] = useState(readProCtaHidden);
  const hideProCta = () => {
    setProCtaHidden(true);
    try { localStorage.setItem(PRO_CTA_KEY, '1'); } catch { /* hidden for this visit only */ }
  };
  // Which figure's (i) popup is open: 'vp' | 'rc' | 'points' | 'helper' | null.
  const [info, setInfo] = useState(null);
  // A popup never outlives the menu (a back button, a route change): reset on hide.
  const [shownBefore, setShownBefore] = useState(isVisible);
  if (shownBefore !== isVisible) {
    setShownBefore(isVisible);
    if (!isVisible) setInfo(null);
  }
  const infoOpen = useRef(false);
  useEffect(() => { infoOpen.current = !!info; }, [info]);
  // Opening one pins a hover peek, so the menu stays behind the popup.
  const openInfo = (kind) => { onhold?.(); setInfo(kind); };
  const effectiveTheme = useAppStore((s) => s.getEffectiveTheme?.() || s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const chat = useChat();
  const my = useGetMyQuery();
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
  // What to SHOW. Someone incubating has no Hive account, so `user` is null and
  // the panel rendered a blank name over a broken cover.
  const displayName = user || incubationHandle;
  // Serves a freshly uploaded picture instead of the cached hive proxy copy.
  const myAvatar = useAvatarUrl(user, null);
  // The points shop frame and badge the account wears, as on its profile.
  const myLook = useCosmeticLook(user);
  const [votingPower, setVotingPower] = useState(0);
  const [rc, setRc] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { canInstallPrompt, isIOS, showInstall, promptInstall } = usePwaInstall();
  // Where the bottom bar shows (below 1025px) the top bar has no section tabs,
  // and on phones (below 768px) no chat button, so the menu carries those.
  const hasBottomBar = useLayoutMediaQuery('(max-width: 1024px)');
  const isPhone = useLayoutMediaQuery('(max-width: 767px)');
  // One folder open at a time, or none.
  const [folder, setFolder] = useState(readFolder);
  const toggleFolder = (id) => {
    const next = folder === id ? 'none' : id;
    setFolder(next);
    try { localStorage.setItem(FOLDER_KEY, next); } catch { /* not kept, that is all */ }
  };
  // Currently chosen Hive RPC node (auto-picked by the session probe).
  const [rpcNode, setRpcNode] = useState(getHiveUrl());
  useEffect(() => {
    let cancelled = false;
    ensureHealthyNode().then((u) => { if (!cancelled) setRpcNode(u || getHiveUrl()); });
    return () => { cancelled = true; };
  }, []);

  const handlewallletNavigation = () => {
    navigate(`/wallet/${user}`)
  }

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
  }, []);

  // Leaving the page closes the menu. On phones the bottom bar stays usable
  // while it is open, so a tap on Feeds or Shorts would otherwise navigate
  // underneath a menu that stays up.
  const openPath = useRef(null);
  useEffect(() => {
    if (!isVisible) { openPath.current = null; return; }
    if (openPath.current === null) { openPath.current = location.pathname; return; }
    if (openPath.current !== location.pathname) onclose();
  }, [isVisible, location.pathname, onclose]);

  // A dropdown closes on Escape, the same as every other menu people know.
  useEffect(() => {
    if (!isVisible) return undefined;
    // With an (i) popup open, Escape closes only the popup (it handles that itself).
    const onKey = (e) => { if (e.key === 'Escape' && !infoOpen.current) onclose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isVisible, onclose]);

  const rpcHost = rpcNode.replace(/^https?:\/\//, '').replace(/\/$/, '');
  // The name people chose on their Hive profile, over the handle.
  const fullName = (user && my?.profile?.username === user && my.profile.name) || displayName;
  const initial = String(displayName || '').slice(0, 1).toUpperCase();
  const dark = effectiveTheme === 'dark';

  // One row of the menu: a Material Symbols icon and its label.
  const row = (icon, label, extra) => (<><Icon name={icon} size={18} className="pn-icon" /><span className="pn-label">{label}</span>{extra}</>);
  // One tile of the control centre (07d): icon 24 in its tone over a 12/500 label.
  const tile = (icon, label, tone) => (<><Icon name={icon} size={24} className={`pn-tile-icon${tone ? ` is-${tone}` : ''}`} /><span className="pn-label">{label}</span></>);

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
  const listOf = (items) => items.map((it) => it.label).join(', ');
  const folders = [
    creatorItems.length > 0 && { id: 'creator', icon: 'construction', tone: 'accent', title: t('nav.profile.folders.creator'), items: creatorItems, summary: listOf(creatorItems) },
    { id: 'community', icon: 'diversity_3', tone: 'cyan', title: t('nav.profile.folders.community'), items: communityItems, summary: listOf(communityItems) },
    { id: 'help', icon: 'help', tone: 'plain', title: t('nav.profile.folders.help'), items: helpItems, summary: `${listOf(helpItems)}, Discord, X, Telegram`, after: helpAfter },
  ].filter(Boolean);

  return (
    // The account menu as a control centre (designs 07d, 42b, then 6 "Folders"
    // 2026-11-22): who you are with the theme and a Switch, your voting power
    // and resource credits, your six places as tiles, then three folders
    // (Creator tools, Community, Help and 3Speak) and the Hive credit along the
    // bottom. Desktop: a card hanging from the avatar.
    // Phones and tablets: the same card as a sheet above the bottom bar.
    <div className={`profilenav-container${isVisible ? ' visible' : ''}${pinned ? '' : ' peek'}${leaving ? ' leaving' : ''}`} onClick={onclose}>
      <div className="profile-wrap" role="menu" aria-label={t('nav.profile.accountMenu')} onClick={(e) => e.stopPropagation()} {...hoverProps}>
        <div className="pn-grab" aria-hidden="true" />
        <div className="pn-header">
          <Link to="/profile" className="pn-avatar-link" onClick={onclose} aria-label={t('nav.profile.myChannelAria')}>
            <span className={`pn-avatar-face${myLook.frame ? ` avatar-frame is-${myLook.frame}` : ''}`}>
              {myAvatar ? <img className="pn-avatar" src={myAvatar} alt="" /> : <span className="pn-avatar is-initial" aria-hidden="true">{initial}</span>}
            </span>
          </Link>
          <div className="pn-identity">
            <span className="pn-name">{fullName}{myLook.emoji ? <span className="pn-cosmetic-badge" aria-hidden="true">{myLook.emoji}</span> : null}</span>
            <span className="pn-handle">@{displayName}</span>
          </div>
          {/* For every login: wallet users get aioha's switcher (with their
              Butter Auth accounts added), Butter Auth users the login modal's
              own list (wallet accounts + other Butter Auth accounts). */}
          {/* The theme as a moon button by Switch (owner 2026-11-22, design 6). */}
          <button
            type="button"
            className="pn-theme-btn"
            role="switch"
            aria-checked={dark}
            aria-label={t('nav.profile.darkTheme')}
            title={dark ? t('nav.theme.switchToLight') : t('nav.theme.switchToDark')}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            <Icon name={dark ? 'dark_mode' : 'light_mode'} size={20} />
          </button>
          <button type="button" className="pn-switch" role="menuitem" aria-label={t('nav.profile.changeAccount')} title={t('nav.profile.changeAccount')} onClick={() => { onclose(); openLoginModal(); }}>
            {t('nav.profile.switch')}
          </button>
        </div>

        <div className="pn-scroll">
          {/* The same automatic badges the profile header shows (3Speak Pro plus
              leaderboard standings). The component renders nothing for an account
              holding none, and the wrapper then collapses. A badge is a link to its
              board, so following one closes the menu. */}
          {user && (
            <div className="pn-badges" onClick={(e) => { if (e.target.closest('a')) onclose(); }}>
              <LeaderboardBadges username={user} />
            </div>
          )}

          {/* A warm-up account: their path to a Hive account in the meters'
              place (owner 2026-11-12), the same numbers as the ring. */}
          {isIncubating && warmup && !warmup.needsTrack && (
            <Link to="/profile" className="pn-warmup" onClick={onclose} title={t('incubation.progress.title')}>
              <div className="pn-meter-head">
                <span className="pn-meter-label">{t('incubation.progress.title')}</span>
                <strong className="num">{warmupNums.pct}%</strong>
              </div>
              <div className="pn-meter-track"><div className="pn-meter-fill" style={{ width: `${Math.min(100, warmupNums.fraction * 100)}%` }} /></div>
              <span className="pn-warmup-foot">
                <span className="num">{t('incubation.progress.doneCount', { done: warmupNums.done, total: warmupNums.total })}</span>
                <span className="pn-warmup-link">{t('common.actions.seeAll')}</span>
              </span>
            </Link>
          )}
          {isIncubating && warmup?.needsTrack && (
            <Link to="/profile" className="pn-warmup is-choose" onClick={onclose}>
              <span className="pn-meter-label">{t('incubation.progress.needsTrack')}</span>
              <span className="pn-warmup-link">{t('incubation.progress.choosePath')}</span>
            </Link>
          )}

          {!isIncubating && (
            // Two rows of two (owner 2026-12-19): voting power and resource credits,
            // then points and the helper score.
            <div className={`pn-meters${pointsShown ? ' has-points' : ''}${helper ? ' has-helper' : ''}`}>
              <div className="pn-meter" title={t('nav.profile.vpTooltip')}>
                <div className="pn-meter-head">
                  <span className="pn-meter-label">{t('nav.profile.votingPower')}</span>
                  <InfoButton label={t('nav.profile.info.open', { name: t('nav.profile.votingPower') })} onClick={() => openInfo('vp')} />
                  <strong className="num">{votingPower}%</strong>
                </div>
                <div className="pn-meter-track"><div className="pn-meter-fill" style={{ width: `${Math.min(100, Number(votingPower) || 0)}%` }} /></div>
              </div>
              <div className="pn-meter is-rc" title={t('nav.profile.rcTooltip')}>
                <div className="pn-meter-head">
                  <span className="pn-meter-label">{t('nav.profile.resourceCredits')}</span>
                  <InfoButton label={t('nav.profile.info.open', { name: t('nav.profile.resourceCredits') })} onClick={() => openInfo('rc')} />
                  <strong className="num">{rc}%</strong>
                </div>
                <div className="pn-meter-track"><div className="pn-meter-fill" style={{ width: `${Math.min(100, Number(rc) || 0)}%` }} /></div>
              </div>
              {pointsShown && (
                <div className="pn-meter is-points" aria-busy={pointsInfo ? undefined : true}>
                  {/* One row like the bars' heads, the balance short (1.8K) linking to the wallet. */}
                  <div className="pn-meter-head">
                    <span className="pn-meter-label">{t('nav.profile.points')}</span>
                    <InfoButton label={t('nav.profile.info.open', { name: t('nav.profile.points') })} onClick={() => openInfo('points')} />
                    {pointsInfo ? (
                      <Link to="/wallet" className="pn-points-link" title={`${t('nav.profile.pointsTooltip')} (${formatNumber(pointsInfo.balance)})`} onClick={onclose}>
                        <strong className="num">{formatNumber(pointsInfo.balance, { compact: true })}</strong>
                      </Link>
                    ) : <span className="pn-points-skel" aria-hidden="true" />}
                  </div>
                </div>
              )}
              {helper && (
                <div className="pn-meter is-helper" title={t('nav.profile.helperTooltip')}>
                  <div className="pn-meter-head">
                    <span className="pn-meter-label">{t('nav.profile.helper')}</span>
                    <InfoButton label={t('nav.profile.info.open', { name: t('nav.profile.helper') })} onClick={() => openInfo('helper')} />
                    <strong className="num">+{formatNumber(helper.percent)}%</strong>
                  </div>
                  <div className="pn-meter-track"><div className="pn-meter-fill" style={{ width: `${Math.min(100, (helper.percent / helper.maxPercent) * 100)}%` }} /></div>
                </div>
              )}
              <MeterInfo
                kind={info}
                value={{
                  vp: `${votingPower}%`,
                  rc: `${rc}%`,
                  points: pointsInfo ? formatNumber(pointsInfo.balance) : null,
                  helper: helper ? `+${formatNumber(helper.percent)}%` : null,
                }[info]}
                helper={helper}
                onClose={() => setInfo(null)}
                onLeave={onclose}
              />
            </div>
          )}

          {/* Get 3Speak Pro (owner 2026-12-20): to the plans and the Free vs Pro
              table in the wallet. Its x hides it on this device. */}
          {!isIncubating && ENABLE_SUBS && premium?.premium === false && !proCtaHidden && (
            <div className="pn-pro">
              <Link to={proPlansPath(user)} className="pn-pro-link" role="menuitem" onClick={onclose}>
                <Icon name="rocket_launch" size={20} fill className="pn-pro-icon" />
                <span className="pn-pro-text">
                  <span className="pn-pro-title">{t('nav.profile.getPro.title')}</span>
                  <span className="pn-pro-sub">{t('nav.profile.getPro.sub')}</span>
                </span>
              </Link>
              <button type="button" className="pn-pro-hide" aria-label={t('nav.profile.getPro.hide')} title={t('nav.profile.getPro.hide')} onClick={hideProCta}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}

          {/* Your places, as tiles (07d): Channel, Studio, Wallet / Playlists,
              History, Settings (owner 2026-11-21: Settings in place of Badges). */}
          <div className="pn-tiles">
            <Link to="/profile" className="pn-tile" role="menuitem" aria-label={t('nav.profile.myChannel')} onClick={onclose}>
              {tile('person', t('nav.profile.tiles.channel'))}
            </Link>
            <Link to="/draft" className="pn-tile" role="menuitem" onClick={onclose}>
              {tile('video_library', t('studio.drafts.title'), 'accent')}
            </Link>
            {!isIncubating && (
              <button type="button" className="pn-tile" role="menuitem" onClick={() => { handlewallletNavigation(); onclose() }}>
                {tile('account_balance_wallet', t('common.nav.wallet'))}
              </button>
            )}
            <Link to="/profile?tab=playlists" className="pn-tile" role="menuitem" onClick={onclose}>
              {tile('playlist_play', t('nav.playlists.label'), 'cyan')}
            </Link>
            {user && (
              <Link to={`/watched/${user}`} className="pn-tile" role="menuitem" aria-label={t('nav.playlists.watchHistory')} onClick={onclose}>
                {tile('history', t('nav.profile.tiles.history'))}
              </Link>
            )}
            <button type="button" className="pn-tile" role="menuitem" onClick={() => { setSettingsOpen(true); onclose(); }}>
              {tile('settings', t('common.nav.settings'), 'accent')}
            </button>
          </div>

          {/* Everything else in three folders that open in place, one at a
              time (owner 2026-11-22, design 6). A closed folder names what is
              inside it. A folder with nothing in it for this account is left out. */}
          {folders.map((f) => (
            <div key={f.id} className={`pn-folder${folder === f.id ? ' is-open' : ''}`}>
              <button
                type="button"
                className="pn-folder-head"
                aria-expanded={folder === f.id}
                aria-controls={`pn-folder-${f.id}`}
                onClick={() => toggleFolder(f.id)}
              >
                <Icon name={f.icon} size={20} className={`pn-folder-icon is-${f.tone}`} />
                <span className="pn-folder-title">{f.title}</span>
                {folder !== f.id && <span className="pn-folder-sum">{f.summary}</span>}
                <Icon name={folder === f.id ? 'expand_less' : 'expand_more'} size={20} className="pn-folder-chev" />
              </button>
              {folder === f.id && (
                <div className="pn-folder-body" id={`pn-folder-${f.id}`}>
                  <div className="pn-folder-items">
                    {f.items.map((it) => (it.to ? (
                      <Link key={it.key} to={it.to} className="pn-item" role="menuitem" onClick={onclose}>
                        {row(it.icon, it.label, it.extra)}
                      </Link>
                    ) : (
                      <button key={it.key} type="button" className="pn-item" role="menuitem" onClick={it.onClick}>
                        {row(it.icon, it.label, it.extra)}
                      </button>
                    )))}
                  </div>
                  {f.after}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Along the bottom: only the Hive credit. About, FAQ, 3Speak's channels
            and the node line are in the Help folder (owner 2026-11-22). No Log
            out (owner 2026-11-12): Switch at the top covers changing account. */}
        <div className="pn-footer">
          {/* A plain, followed link to hive.io, as the Hive ecosystem asked
              (issue #563): no nofollow / ugc / sponsored. The credit stays in
              English in every language, like the site footer (owner 2026-11-16). */}
          <a href="https://hive.io" className="pn-powered" target="_blank" rel="noopener">
            <img src={hiveMark} alt="" width={16} height={14} />
            Powered by Hive
          </a>
        </div>
      </div>

      {/* Portals to <body>, so it shows even though this container hides once the
          menu row that opened it closes the menu. */}
      <MountWhenOpened when={settingsOpen} name="settings"><SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} /></MountWhenOpened>
    </div>
  )
}

export default ProfileNav
