import { lazy, useEffect, useRef, useState } from 'react'
import "./ProfileNav.scss"
import { useAppStore } from '../../lib/store';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { useGetMyQuery } from '../../hooks/getUserDetails';
import { ENABLE_SUBS } from '../../utils/config';
import MountWhenOpened from '../common/LazyMount';
import { useAvatarUrl } from '../../utils/avatarCache';
import { useCosmeticLook } from '../../hooks/useCosmetics';
import '../Shop/cosmetics.scss';
import LeaderboardBadges from '../LeaderboardBadges/LeaderboardBadges';
import hiveMark from '../../assets/image/hive-mark.png';
import MeterInfo, { InfoButton } from './MeterInfo';
import useAccountMenu from './useAccountMenu';
import LayoutRow from '../Simple/LayoutRow';
import { formatNumber } from '../../i18n';
import { proPlansPath } from '../../lib/uploadQuota';

// Opened from the menu's Settings row: not part of the first download.
const SettingsModal = lazy(() => import('../SettingsModal/SettingsModal'));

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

// `pinned` false = a hover peek (useHoverPeek in App.jsx): the page stays usable
// around it and leaving it closes it. `leaving` = fading out.
function ProfileNav({ isVisible, pinned = true, leaving = false, hoverProps, onhold, onclose, openLoginModal }) {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate()
  const { user } = useAppStore();
  const [proCtaHidden, setProCtaHidden] = useState(readProCtaHidden);
  const hideProCta = () => {
    setProCtaHidden(true);
    try { localStorage.setItem(PRO_CTA_KEY, '1'); } catch { /* hidden for this visit only */ }
  };
  // What the menu holds for this account, shared with the simple layout's menu.
  const {
    pointsInfo, pointsShown, helper, premium, isIncubating, warmup, warmupNums,
    votingPower, rc, creatorItems, communityItems, helpItems, helpAfter,
  } = useAccountMenu({ active: isVisible, onclose });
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
  const my = useGetMyQuery();
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const effectiveTheme = useAppStore((s) => s.getEffectiveTheme?.() || s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  // What to SHOW. Someone incubating has no Hive account, so `user` is null and
  // the panel rendered a blank name over a broken cover.
  const displayName = user || incubationHandle;
  // Serves a freshly uploaded picture instead of the cached hive proxy copy.
  const myAvatar = useAvatarUrl(user, null);
  // The points shop frame and badge the account wears, as on its profile.
  const myLook = useCosmeticLook(user);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // One folder open at a time, or none.
  const [folder, setFolder] = useState(readFolder);
  const toggleFolder = (id) => {
    const next = folder === id ? 'none' : id;
    setFolder(next);
    try { localStorage.setItem(FOLDER_KEY, next); } catch { /* not kept, that is all */ }
  };
  const handlewallletNavigation = () => {
    navigate(`/wallet/${user}`)
  }

  // Leaving the page closes the menu. On phones the bottom bar stays usable
  // while it is open, so a tap on Feeds or Shorts would otherwise navigate
  // underneath a menu that stays up.
  const openPath = useRef(null);
  useEffect(() => {
    if (!isVisible) { openPath.current = null; return; }
    if (openPath.current === null) { openPath.current = location.pathname; return; }
    if (openPath.current !== location.pathname) onclose();
  }, [isVisible, location.pathname, onclose]);

  // Opened with a press (not a hover peek): the keyboard and screen readers go
  // into it, and back to the button that opened it when it closes.
  const panelRef = useRef(null);
  const opened = isVisible && pinned;
  useEffect(() => {
    const panel = panelRef.current;
    if (!opened || !panel) return undefined;
    const opener = document.activeElement;
    if (!panel.contains(opener)) panel.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      if ((!now || now === document.body || panel.contains(now)) && opener?.isConnected && !panel.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [opened]);

  // A dropdown closes on Escape, the same as every other menu people know.
  useEffect(() => {
    if (!isVisible) return undefined;
    // With an (i) popup open, Escape closes only the popup (it handles that itself).
    const onKey = (e) => { if (e.key === 'Escape' && !infoOpen.current) onclose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isVisible, onclose]);

  // The name people chose on their Hive profile, over the handle.
  const fullName = (user && my?.profile?.username === user && my.profile.name) || displayName;
  const initial = String(displayName || '').slice(0, 1).toUpperCase();
  const dark = effectiveTheme === 'dark';

  // One row of the menu: a Material Symbols icon and its label.
  const row = (icon, label, extra) => (<><Icon name={icon} size={18} className="pn-icon" /><span className="pn-label">{label}</span>{extra}</>);
  // One tile of the control centre (07d): icon 24 in its tone over a 12/500 label.
  const tile = (icon, label, tone) => (<><Icon name={icon} size={24} className={`pn-tile-icon${tone ? ` is-${tone}` : ''}`} /><span className="pn-label">{label}</span></>);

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
      <div className="profile-wrap" ref={panelRef} role="dialog" tabIndex={-1} aria-label={t('nav.profile.accountMenu')} onClick={(e) => e.stopPropagation()} {...hoverProps}>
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
          <button type="button" className="pn-switch" aria-label={t('nav.profile.changeAccount')} title={t('nav.profile.changeAccount')} onClick={() => { onclose(); openLoginModal(); }}>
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
              <Link to={proPlansPath(user)} className="pn-pro-link" onClick={onclose}>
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
            <Link to="/profile" className="pn-tile" aria-label={t('nav.profile.myChannel')} onClick={onclose}>
              {tile('person', t('nav.profile.tiles.channel'))}
            </Link>
            <Link to="/draft" className="pn-tile" onClick={onclose}>
              {tile('video_library', t('studio.drafts.title'), 'accent')}
            </Link>
            {!isIncubating && (
              <button type="button" className="pn-tile" onClick={() => { handlewallletNavigation(); onclose() }}>
                {tile('account_balance_wallet', t('common.nav.wallet'))}
              </button>
            )}
            <Link to="/profile?tab=playlists" className="pn-tile" onClick={onclose}>
              {tile('playlist_play', t('nav.playlists.label'), 'cyan')}
            </Link>
            {user && (
              <Link to={`/watched/${user}`} className="pn-tile" aria-label={t('nav.playlists.watchHistory')} onClick={onclose}>
                {tile('history', t('nav.profile.tiles.history'))}
              </Link>
            )}
            <button type="button" className="pn-tile" onClick={() => { setSettingsOpen(true); onclose(); }}>
              {tile('settings', t('common.nav.settings'), 'accent')}
            </button>
          </div>

          {/* Full or Simple layout (lib/simpleLayout.js): here and in Settings only. */}
          <LayoutRow className="pn-folder-head pn-layout-row" onOpen={onclose} />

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
                      <Link key={it.key} to={it.to} className="pn-item" onClick={onclose}>
                        {row(it.icon, it.label, it.extra)}
                      </Link>
                    ) : (
                      <button key={it.key} type="button" className="pn-item" onClick={it.onClick}>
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
