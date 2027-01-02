import { lazy, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { useSimpleUi } from '../../lib/simpleLayout';
import { openSettings, settingsPath } from '../../lib/settingsLinks';
import { proPlansPath } from '../../lib/uploadQuota';
import { useReviewModal } from '../../lib/reviewStore';
import { useMyPlaylists } from '../../hooks/useMyPlaylists';
import { formatNumber } from '../../i18n';
import useAccountMenu from '../nav/useAccountMenu';
import MountWhenOpened from '../common/LazyMount';
import { OPEN_ASK_BOT_EVENT, useAskBotStatus } from '../../lib/askBot';
import { Dialog, Icon } from '../v2/ui';
import LayoutRow from './LayoutRow';
import '../nav/ProfileNav.scss';
import './Simple.scss';

const MeterInfo = lazy(() => import('../nav/MeterInfo'));

/**
 * The simple layout's two menus: Content (what there is to watch, and what you
 * kept) and Menu (the account, money, creator tools, settings and help).
 * Together they hold every place the full layout reaches from its tabs, bells,
 * avatar menu and floating buttons, as plain lists. The account's
 * own entries come from useAccountMenu, shared with the account menu.
 */
export default function SimpleMenu({ openLoginModal }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const open = useSimpleUi((s) => s.menuOpen);
  const kind = useSimpleUi((s) => s.menuKind);
  const close = useSimpleUi((s) => s.closeMenu);
  const user = useAppStore((s) => s.user);
  const authenticated = useAppStore((s) => s.authenticated);
  const dark = useAppStore((s) => (s.getEffectiveTheme?.() || s.theme) === 'dark');
  const setTheme = useAppStore((s) => s.setTheme);
  const openReview = useReviewModal((s) => s.openReview);
  const { data: askBot } = useAskBotStatus();
  const unread = useSimpleUi((s) => s.unread);
  const account = useAccountMenu({ active: open, onclose: close, all: true });
  const { data: playlists = [] } = useMyPlaylists({ enabled: !!user && open });
  const watchLater = playlists.find((p) => p.name === 'Watch Later');
  const [figures, setFigures] = useState(false);
  const [info, setInfo] = useState(null);

  // Going anywhere closes it (a link in it, the back button).
  const at = `${location.pathname}${location.search}`;
  const openedAt = useRef(at);
  useEffect(() => {
    if (open && openedAt.current !== at) close();
    openedAt.current = at;
  }, [at, open, close]);

  const member = authenticated;
  const chain = !!user;
  const from = (items, ...keys) => keys.map((k) => items.find((i) => i.key === k)).filter(Boolean);
  const { creatorItems, communityItems, helpItems } = account;

  // Each menu is a row of columns, each column one or two titled groups.
  const contentColumns = [
    [{
      id: 'watch',
      title: t('simple.menu.watch'),
      items: [
        { key: 'home', to: '/', icon: 'home', label: t('common.nav.home') },
        { key: 'shorts', to: '/shorts', icon: 'smart_display', label: t('common.nav.shorts') },
        { key: 'stories', to: '/?show=stories', icon: 'history_toggle_off', label: t('simple.menu.stories') },
        ...from(communityItems, 'live'),
        { key: 'audio', to: '/audio', icon: 'headphones', label: t('nav.bottom.audio') },
      ],
    }],
    [{
      id: 'discover',
      title: t('app.routes.discover'),
      items: [
        { key: 'explore', to: '/explore', icon: 'explore', label: t('feeds.videoIndex.explore.title') },
        { key: 'spotlight', to: '/?show=spotlight', icon: 'star', label: t('cards.badges.spotlight') },
        { key: 'surf', to: '/surf', icon: 'live_tv', label: t('feeds.home.zapping') },
        { key: 'ideas', to: '/ideas', icon: 'lightbulb', label: t('shorts.feed.ideas') },
      ],
    }],
    [{
      id: 'community',
      title: t('nav.profile.folders.community'),
      items: [
        ...from(communityItems, 'groups'),
        { key: 'activity', to: '/?show=activity', icon: 'forum', label: t('simple.menu.activity') },
        ...from(communityItems, 'challenge', 'rankings', 'witnesses'),
      ],
    }],
    member && [{
      id: 'mine',
      title: t('simple.menu.mine'),
      items: [
        { key: 'updates', to: '/?show=updates', icon: 'fiber_new', label: t('simple.menu.updates') },
        { key: 'playlists', to: '/profile?tab=playlists', icon: 'playlist_play', label: t('nav.playlists.label') },
        watchLater && { key: 'later', to: `/playlist/${watchLater.id}`, icon: 'watch_later', label: t('nav.playlists.watchLater') },
        chain && { key: 'history', to: `/watched/${user}`, icon: 'history', label: t('nav.playlists.watchHistory') },
        ...from(communityItems, 'moments'),
        { key: 'downloads', to: '/downloads', icon: 'download', label: t('downloads.title') },
      ],
    }],
  ];

  const accountGroup = {
    id: 'account',
    title: t('simple.menu.account'),
    items: member ? [
      chain && { key: 'notifications', to: '/notifications', icon: 'notifications', label: t('common.nav.notifications'), extra: unread > 0 ? <span className="simple-menu__value">{t('simple.menu.unread', { count: unread })}</span> : null },
      ...from(communityItems, 'chat'),
      { key: 'channel', to: '/profile', icon: 'person', label: t('nav.profile.myChannel') },
      { key: 'switch', icon: 'switch_account', label: t('nav.profile.changeAccount'), onClick: () => { close(); openLoginModal(); } },
    ] : [
      { key: 'login', icon: 'login', label: t('common.actions.login'), onClick: () => { close(); openLoginModal('login'); } },
    ],
  };
  const menuColumns = [
    [
      accountGroup,
      chain && {
        id: 'money',
        title: t('settings.tabs.money'),
        items: [
          { key: 'wallet', to: `/wallet/${user}`, icon: 'account_balance_wallet', label: t('common.nav.wallet') },
          ...from(communityItems, 'earn'),
          account.premium?.premium === false && { key: 'pro', to: proPlansPath(user), icon: 'rocket_launch', label: t('nav.profile.getPro.title') },
        ],
      },
    ],
    member && [{
      id: 'creator',
      title: t('nav.profile.folders.creator'),
      items: [
        { key: 'studio', to: '/draft', icon: 'video_library', label: t('studio.drafts.title') },
        ...creatorItems,
        { key: 'scripts', to: '/scripts', icon: 'edit_note', label: t('scripts.title') },
        { key: 'plan', to: '/plan', icon: 'calendar_month', label: t('plan.title') },
      ],
    }],
    [{
      id: 'help',
      title: t('simple.menu.help'),
      items: [
        { key: 'layout', node: <LayoutRow key="layout" className="simple-menu__item" onOpen={close} /> },
        { key: 'theme', icon: dark ? 'dark_mode' : 'light_mode', label: t('nav.profile.darkTheme'), pressed: dark, onClick: () => setTheme(dark ? 'light' : 'dark'), extra: <span className="simple-menu__value">{t(dark ? 'simple.on' : 'simple.off')}</span> },
        { key: 'settings', icon: 'settings', label: t('common.nav.settings'), onClick: () => { close(); if (!openSettings()) navigate(settingsPath()); } },
        ...helpItems,
        { key: 'review', icon: 'rate_review', label: t('comments.review.fab'), onClick: () => { close(); openReview({ area: 'global', username: user || null, permlink: null }); } },
        askBot?.enabled && chain && { key: 'askbot', icon: 'forum', label: t('askBot.open'), onClick: () => { close(); window.dispatchEvent(new CustomEvent(OPEN_ASK_BOT_EVENT)); } },
      ],
    }],
  ];
  const isContent = kind === 'content';
  const columns = (isContent ? contentColumns : menuColumns).filter(Boolean).map((c) => c.filter(Boolean));

  const meters = chain ? [
    { kind: 'vp', label: t('nav.profile.votingPower'), value: `${account.votingPower}%` },
    { kind: 'rc', label: t('nav.profile.resourceCredits'), value: `${account.rc}%` },
    account.pointsInfo && { kind: 'points', label: t('nav.profile.points'), value: formatNumber(account.pointsInfo.balance) },
    account.helper && { kind: 'helper', label: t('nav.profile.helper'), value: `+${formatNumber(account.helper.percent)}%` },
  ].filter(Boolean) : [];

  const item = (it) => {
    if (it.node) return it.node;
    const inner = <><Icon name={it.icon} size={24} /><span>{it.label}</span>{it.extra}</>;
    return it.to
      ? <Link key={it.key} to={it.to} className="simple-menu__item" aria-current={it.to === at ? 'page' : undefined} onClick={close}>{inner}</Link>
      : <button key={it.key} type="button" className="simple-menu__item" aria-pressed={it.pressed} onClick={it.onClick}>{inner}</button>;
  };

  return (
    <>
      <Dialog open={open} onClose={close} title={t(isContent ? 'simple.menu.content' : 'simple.menu.title')} width={columns.length * 280 + 40} closeLabel={t('common.actions.close')} className="simple-menu">
        <div className="simple-menu__columns" style={{ '--cols': columns.length }}>
          {columns.map((col) => (
          <div key={col[0].id} className="simple-menu__column">
          {col.map((g) => (
            <section key={g.id} aria-labelledby={`simple-menu-${g.id}`}>
              <h3 id={`simple-menu-${g.id}`}>{g.title}</h3>
              {g.items.filter(Boolean).map(item)}
              {g.id === 'money' && meters.length > 0 && (
                <>
                  <button type="button" className="simple-menu__item" aria-expanded={figures} onClick={() => setFigures((v) => !v)}>
                    <Icon name="monitoring" size={24} /><span>{t('simple.menu.figures')}</span>
                    <Icon name={figures ? 'expand_less' : 'expand_more'} size={24} className="simple-menu__value" />
                  </button>
                  {figures && meters.map((f) => (
                    <button key={f.kind} type="button" className="simple-menu__item is-sub" onClick={() => setInfo(f.kind)} title={t('nav.profile.info.open', { name: f.label })}>
                      <span>{f.label}</span><span className="simple-menu__value num">{f.value}</span>
                    </button>
                  ))}
                </>
              )}
            </section>
          ))}
          </div>
          ))}
        </div>
        {!isContent && <div className="simple-menu__foot">
          {account.helpAfter}
          <a href="https://hive.io" className="simple-menu__hive" target="_blank" rel="noopener">Powered by Hive</a>
        </div>}
      </Dialog>
      <MountWhenOpened when={!!info} name="meter-info">
        <MeterInfo kind={info} value={meters.find((f) => f.kind === info)?.value} helper={account.helper} onClose={() => setInfo(null)} onLeave={close} />
      </MountWhenOpened>
    </>
  );
}
