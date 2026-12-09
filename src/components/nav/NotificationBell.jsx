import { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import useHoverPeek from '../../hooks/useHoverPeek';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import AvatarBadge from '../HiveAvatar/AvatarBadge';
import { notifTypeIcon } from './notifTypeIcon';
import { toastIn } from '../../utils/toast';
import { useAppStore } from '../../lib/store';
import {
  pushSupported, getPushState, enablePush, disablePush, syncPushSubscription,
} from '../../utils/webPush';
import { useHiveNotifications } from '../../hooks/useHiveNotifications';
import {
  getNotificationRoute,
  getNotificationActor,
  getNotificationTypeLabel,
  formatNotifTime,
  formatNotificationMsg,
  getNotificationPostKey,
} from '../../utils/notificationHelpers';
import {
  use3SpeakDetection,
  resolveRootPost,
  ensure3SpeakStatus,
} from '../../utils/threeSpeakDetection';
import { groupNotifications, mergeByTime, timelineRows } from '../../utils/notificationGrouping';
import { useWhaleDetection } from '../../utils/whaleDetection';
import threeSpeakLogo from '../../assets/image/3S_mark.svg';
import { useStoryNotifications, markStoriesSeen } from '../../lib/stories';
import StoryNotifications from './StoryNotifications';
import PodcastNotifications from './PodcastNotifications';
import { usePodcastNotifications, markPodcastNotificationsSeen } from '../../lib/podcasts';
import PointsNotifications from './PointsNotifications';
import OfferNotifications from './OfferNotifications';
import { useOffers } from '../../lib/offers';
import PointsRow from './PointsRow';
import PodcastRow from './PodcastRow';
import CheckerRow from './CheckerRow';
import { usePointsNotifications } from '../../lib/pointsNotifications';
import { newestBySection, useMarkNotifySeen, useSeenWhileOpen } from '../../lib/notifySeen';
import './NotificationBell.scss';

// Every toast from this module is headed "Notifications"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Notifications');

const PREVIEW_LIMIT = 20;
// The hover popup hangs this far under the bell, and keeps this far off the
// window's right edge (the same as the chat peek, Chat/ChatOverlay.jsx).
const PEEK_GAP = 6;
const PEEK_EDGE = 8;

// The sheet's tabs (26a). Hive has no "upload" notification: Uploads are the 24h
// stories of people you follow, Pods the new episodes of podcasts you follow.
const TABS = ['all', 'mentions', 'follows', 'uploads', 'pods', 'points'];
const TAB_TYPES = {
  mentions: new Set(['reply', 'reply_comment', 'mention']),
  follows: new Set(['follow']),
};

// "@jza voted on your post ($0.12)" → the name in bold, then the rest (26a).
// Whether the row's text opens with the actor's name (then their mark goes
// after the name; otherwise it sits on the avatar's corner).
function namesActor(actor, msg) {
  return !!actor && String(msg || '').toLowerCase().startsWith(`@${actor}`.toLowerCase());
}
function ActorMsg({ actor, msg }) {
  const text = String(msg || '');
  if (namesActor(actor, text)) {
    return <><b>{actor}</b><PremiumBadge username={actor} size={11} />{text.slice(actor.length + 1)}</>;
  }
  return text;
}
const MAX_STACKED_AVATARS = 4;

function NotificationBell() {
  const { t } = useTranslation();
  const { user, authenticated } = useAppStore();
  // A mouse resting on the bell peeks at the list in a small popup hung under it
  // (like chat and the profile menu); only a click opens the side sheet. Both
  // fade in and out (hooks/useHoverPeek.js, `.notif-dropdown--leaving`).
  const { open, shown, leaving, close, toggle, hoverProps } = useHoverPeek();
  // Popup or sheet: decided while shown, kept while it fades out, so a closing
  // sheet does not turn into a popup on its way out (a peek that was clicked
  // is still a "peek" to the hook).
  const popupRef = useRef(true);
  if (shown) popupRef.current = !open;
  const asPopup = popupRef.current;

  // Browser push, opted into from here — this dropdown IS the notifications UI,
  // so it's where someone looks for "also tell me when I'm not on the site".
  const [push, setPush] = useState({ supported: false, permission: 'default', subscribed: false });
  const [pushBusy, setPushBusy] = useState(false);
  // On mount, not just when the dropdown opens. getPushState() registers the
  // service worker if the page hasn't got a live one, and the bell is on every
  // page — so a tab left over from a build whose worker failed to evaluate
  // heals itself on the next page load instead of staying permanently unable to
  // subscribe. Registering a worker needs no permission and prompts nothing.
  useEffect(() => {
    if (!pushSupported()) return;
    getPushState().then((st) => {
      setPush(st);
      // Server rows get pruned when a push service reports an endpoint gone, so
      // a browser can hold a live subscription the server has forgotten. Re-assert
      // it here rather than leaving the toggle stuck on "On" with nothing arriving.
      if (st.subscribed && user) syncPushSubscription(user);
    }).catch(() => {});
  }, [user]);

  // ...and again whenever the dropdown opens, so the switch reflects a change
  // made in Settings (or another tab) without a reload.
  useEffect(() => {
    if (!shown || !pushSupported()) return;
    getPushState().then(setPush).catch(() => {});
  }, [shown]);

  const togglePush = async () => {
    setPushBusy(true);
    try {
      if (push.subscribed) {
        await disablePush(user);
        toast.success(t('nav.notifications.pushOff'));
      } else {
        await enablePush(user);
        toast.success(t('nav.notifications.pushOn'));
      }
      setPush(await getPushState());
    } catch (err) {
      toast.error(err.message || t('nav.notifications.pushFailed'));
    } finally {
      setPushBusy(false);
    }
  };
  const [hoveredId, setHoveredId] = useState(null);
  const [tab, setTab] = useState('all');
  const ref = useRef(null);
  // The sheet is portalled to <body> (the bar's backdrop blur would otherwise
  // be the containing block of its position: fixed), so it is outside `ref`.
  const sheetRef = useRef(null);
  const navigate = useNavigate();

  // The popup hangs under the bell, measured when a peek starts.
  const [anchor, setAnchor] = useState(null);
  useLayoutEffect(() => {
    if (!shown || open) return;
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setAnchor({ top: r.bottom + PEEK_GAP, right: Math.max(PEEK_EDGE, window.innerWidth - r.right) });
  }, [shown, open]);

  const {
    notifications,
    loading,
    unreadCount,
    isUnread,
    markAllAsRead,
    markingAsRead,
  } = useHiveNotifications(authenticated ? user : null, { limit: 60 });

  // 24h stories from followed accounts, injected above the Hive list. An unseen
  // one turns on the bell's cyan dot.
  const { stories, unseenCount: unseenStories } = useStoryNotifications(authenticated ? user : null);
  // New episodes of outside podcasts the user follows ("External" on /audio); an
  // unseen one turns on the same cyan dot.
  const { episodes: podcastEpisodes, unseenCount: unseenPodcasts } = usePodcastNotifications(authenticated ? user : null);
  // Channel points earned (the points server); an unseen one lights the dot too.
  const { items: pointItems, unseenCount: unseenPoints } = usePointsNotifications(authenticated ? user : null);
  // What was seen of stories, the checker's feed, episodes and points is kept
  // on the checker (lib/notifySeen.js), so another device shows it seen too.
  // Opening the bell with a click (not a hover peek) sends the newest of each
  // in one go; the rows keep their highlight until it closes.
  const newest = newestBySection({ stories, episodes: podcastEpisodes, points: pointItems });
  useSeenWhileOpen(authenticated ? user : null, open, newest);
  const { markAll: markSectionsSeen } = useMarkNotifySeen(authenticated ? user : null);
  // "Mark all read" clears every dot: Hive (on chain), plus stories, podcast
  // episodes and points (the checker's cursors). Before, it left the cyan dot on.
  // What 3Speak offered as toasts on this visit (lib/offers.js): one not shown
  // in the bell yet lights the dot too. They count as seen once the bell has
  // been open and closes again, so the rows keep their wash while it is open.
  const unseenOffers = useOffers((s) => s.offers.filter((o) => !s.seen.has(o.id)).length);
  const markOffersSeen = useOffers((s) => s.markSeen);
  const offerCount = useOffers((s) => s.offers.length);
  useEffect(() => (shown ? () => markOffersSeen() : undefined), [shown, markOffersSeen]);
  const anythingUnread = unreadCount > 0 || unseenStories > 0 || unseenPodcasts > 0 || unseenPoints > 0 || unseenOffers > 0;
  const markEverythingRead = () => {
    markStoriesSeen(stories);
    if (user) markPodcastNotificationsSeen(user);
    markSectionsSeen(newest);
    if (unreadCount > 0) markAllAsRead();
  };

  // Grouping
  const grouped = useMemo(() => groupNotifications(notifications), [notifications]);
  // Under All everything that is not on Hive (the checker's "went live" and
  // invites, new podcast episodes, points earned) sits among the Hive rows by
  // its time: one list, newest first, PREVIEW_LIMIT rows in all. Only the live
  // story tiles stay on top. Pods and 3SP list theirs as a section of their
  // own, Uploads the stories with the checker's rows; Mentions and Follows
  // only Hive rows.
  const preview = useMemo(() => {
    if (tab === 'uploads' || tab === 'pods' || tab === 'points') return [];
    const types = TAB_TYPES[tab];
    const rows = types
      ? grouped.filter((g) => types.has(g.notifType))
      : mergeByTime(grouped, timelineRows({
        checker: stories.filter((s) => s._checker),
        episodes: podcastEpisodes,
        points: pointItems,
      }));
    return rows.slice(0, PREVIEW_LIMIT);
  }, [grouped, tab, stories, podcastEpisodes, pointItems]);
  const showStories = tab === 'all' || tab === 'uploads';
  const showPods = tab === 'pods';
  const showPoints = tab === 'points';

  // 3Speak detection
  const postKeys = notifications.map(getNotificationPostKey).filter(Boolean);
  const is3SpeakMap = use3SpeakDetection(postKeys);

  const [rootIs3Speak, setRootIs3Speak] = useState({});
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const key of postKeys) {
        if (rootIs3Speak[key] !== undefined) continue;
        try {
          const rootKey = await resolveRootPost(key);
          const isSpeak = await ensure3SpeakStatus(rootKey);
          if (cancelled) return;
          setRootIs3Speak((prev) =>
            prev[key] === isSpeak ? prev : { ...prev, [key]: isSpeak }
          );
        } catch { /* ignore */ }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postKeys.join('|')]);

  // Whale detection for all actors
  const allActors = useMemo(() => {
    const set = new Set();
    for (const n of notifications) {
      const a = getNotificationActor(n);
      if (a) set.add(a);
    }
    return [...set];
  }, [notifications]);
  const whaleMap = useWhaleDetection(allActors);

  // Close on outside click
  useEffect(() => {
    if (!shown) return;
    const handler = (e) => {
      if (ref.current?.contains(e.target) || sheetRef.current?.contains(e.target)) return;
      close();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [shown, close]);

  // Close on Escape
  useEffect(() => {
    if (!shown) return;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, close]);


  const handleRowClick = async (notif) => {
    const route = getNotificationRoute(notif);
    close();
    if (!route) return;
    // Navigate to the actual post/comment — PostView handles
    // 3Speak redirect and parent navigation buttons
    navigate(route);
  };

  const handleGroupClick = (group) => {
    // Navigate to the first item's post
    handleRowClick(group.items[0]);
  };

  if (!authenticated || !user) return null;

  const getIs3Speak = (notif) => {
    const pk = getNotificationPostKey(notif);
    return pk ? (is3SpeakMap.get(pk) === true || rootIs3Speak[pk] === true) : false;
  };

  const getWhaleTier = (actor) => {
    if (!actor) return null;
    return whaleMap.get(actor)?.tier || null;
  };

  const pushOn = !!push.subscribed;
  const pushBlocked = push.permission === 'denied';

  return (
    <div className="notif-bell-wrapper" ref={ref} {...hoverProps}>
      <button
        type="button"
        className="notif-bell-btn"
        onClick={toggle}
        aria-expanded={shown}
        aria-label={unseenStories
          ? t('nav.notifications.stories.ariaUnseen', { count: unseenStories })
          : unreadCount + unseenPodcasts + unseenPoints ? t('nav.notifications.ariaUnread', { count: unreadCount + unseenPodcasts + unseenPoints }) : t('common.nav.notifications')}
        title={t('common.nav.notifications')}
      >
        <Icon name="notifications" size={24} fill={shown} />
        {/* One cyan dot (20a) for anything new: Hive activity, stories, episodes, points */}
        {anythingUnread && (
          <span className="notif-bell-dot" aria-hidden="true" />
        )}
      </button>

      {(shown || leaving) && createPortal(
        <>
        {/* Phones: the sheet dims the page; a tap there closes it. */}
        {open && <div className="notif-scrim" onClick={close} aria-hidden="true" />}
        <div
          ref={sheetRef}
          className={`notif-dropdown${asPopup ? ' notif-dropdown--popup' : ''}${leaving ? ' notif-dropdown--leaving' : ''}`}
          style={asPopup && anchor ? { top: anchor.top, right: anchor.right } : undefined}
          role="menu"
          aria-label={t('common.nav.notifications')}
          {...hoverProps}
        >
          <div className="notif-dropdown-grab" aria-hidden="true" />
          {/* 26a: a cyan bar, the title 20/700, then 40px buttons */}
          <div className="notif-dropdown-header">
            <span className="notif-dropdown-bar" aria-hidden="true" />
            <span className="notif-dropdown-title">{t('common.nav.notifications')}</span>
            {pushSupported() && authenticated && (
              <button
                type="button"
                className={`notif-push-toggle${pushOn ? ' on' : ''}`}
                onClick={togglePush}
                disabled={pushBusy || pushBlocked || push.worker === false}
                title={pushBlocked
                  ? t('nav.notifications.pushBlocked')
                  : push.worker === false
                    ? t('nav.notifications.pushNoWorker')
                    : pushOn
                      ? t('nav.notifications.pushStop')
                      : t('nav.notifications.pushStart')}
              >
                <Icon name={pushOn ? 'notifications_active' : 'notifications_off'} size={16} fill={pushOn} />
                <span>{pushOn ? t('nav.notifications.on') : t('nav.notifications.notifyMe')}</span>
              </button>
            )}
            {/* Same action as on /notifications, so clearing the dots doesn't need
                a trip to the full page. */}
            {anythingUnread && (
              <button
                type="button"
                className="notif-header-btn"
                onClick={markEverythingRead}
                disabled={markingAsRead}
                aria-label={markingAsRead ? t('notifications.marking') : t('notifications.markAllRead')}
                title={t('notifications.markAllTitle')}
              >
                <Icon name="done_all" size={20} />
              </button>
            )}
            <Link
              to="/notifications"
              className="notif-header-btn notif-dropdown-seeall"
              onClick={close}
              aria-label={t('common.actions.seeAll')}
              title={t('common.actions.seeAll')}
            >
              <Icon name="open_in_full" size={20} />
            </Link>
          </div>

          <div className="notif-tabs" role="tablist" aria-label={t('common.nav.notifications')}>
            {TABS.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k}
                className={`notif-tab${tab === k ? ' is-on' : ''}`} onClick={() => setTab(k)}>
                {t(`nav.notifications.tabs.${k}`)}
              </button>
            ))}
          </div>

          {pushSupported() && authenticated && pushBlocked && (
            <div className="notif-push-note is-blocked">
              <Icon name="notifications_off" size={16} />
              <span>{t('nav.notifications.pushBlocked')}</span>
            </div>
          )}
          {pushSupported() && authenticated && pushOn && (
            <div className="notif-push-note">{t('nav.notifications.pushOn')}</div>
          )}

          {/* Fixed height (NotificationBell.scss): loading, empty and full all
              keep the panel the same size; the list scrolls inside. */}
          <div className="notif-dropdown-body">
          {/* While the first page loads: rows of the same size (avatar and two
              lines) that utils/ditherSkeleton.js animates. */}
          {loading && notifications.length === 0 && (
            <ul className="notif-list notif-list-skel" aria-busy="true" aria-label={t('common.status.loading')}>
              {[0, 1, 2, 3, 4].map((i) => (
                <li key={i} className="notif-row" aria-hidden="true">
                  <span className="notif-skel__avatar" />
                  <span className="notif-skel__lines">
                    <span className="v2-skeleton is-line" />
                    <span className="v2-skeleton is-line notif-skel__short" />
                  </span>
                </li>
              ))}
            </ul>
          )}

          {tab === 'all' && <OfferNotifications onOpen={close} />}
          {showStories && <StoryNotifications stories={stories} onOpen={close} withChecker={tab === 'uploads'} />}
          {/* A peek is not "seen": only a dropdown opened with a click marks them (useSeenWhileOpen above). */}
          {showPods && <PodcastNotifications episodes={podcastEpisodes} onOpen={close} />}
          {showPoints && <PointsNotifications items={pointItems} onOpen={close} />}

          {!loading && preview.length === 0 && !(tab === 'all' && offerCount) && !(showStories && stories.length) && !(showPods && podcastEpisodes.length) && !(showPoints && pointItems.length) && (
            <div className="notif-dropdown-empty">
              <Icon name="notifications_none" size={28} />
              <span>{t('nav.notifications.empty')}</span>
            </div>
          )}

          {preview.length > 0 && (
            <ul className="notif-list" role="none">
              {preview.map((group) => {
                if (group.type === 'points') {
                  return <PointsRow key={group.id} item={group.item} variant="bell" onOpen={close} />;
                }
                if (group.type === 'podcast') {
                  return <PodcastRow key={group.id} episode={group.item} variant="bell" onOpen={close} />;
                }
                if (group.type === 'checker') {
                  return <CheckerRow key={group.id} item={group.item} user={user} variant="bell" onOpen={close} />;
                }
                if (group.type === 'group') {
                  return (
                    <GroupRow
                      key={group.id}
                      group={group}
                      isUnread={isUnread}
                      is3Speak={getIs3Speak(group.items[0])}
                      getWhaleTier={getWhaleTier}
                      onClick={() => handleGroupClick(group)}
                      hovered={hoveredId === group.id}
                      onHover={() => setHoveredId(group.id)}
                      onLeave={() => setHoveredId(null)}
                    />
                  );
                }
                const n = group.notification;
                const actor = getNotificationActor(n);
                const tier = getWhaleTier(actor);
                const unread = isUnread(n);
                const is3Speak = getIs3Speak(n);
                const kind = notifTypeIcon(n.type);
                return (
                  <li
                    key={group.id}
                    className={`notif-row${unread ? ' notif-row-unread' : ''}${tier ? ` notif-${tier}` : ''}`}
                    {...menuItem(() => handleRowClick(n))}
                  >
                    <div className="notif-avatar-wrap">
                      {actor && (
                        <NotifAvatar actor={actor} />
                      )}
                      {actor && !namesActor(actor, formatNotificationMsg(n.msg)) && <AvatarBadge username={actor} size={11} />}
                      <span className={`notif-kind is-${kind.tone}`} aria-hidden="true"><Icon name={kind.icon} size={13} fill /></span>
                    </div>
                    <div className="notif-body">
                      <div className="notif-msg">
                        {formatNotificationMsg(n.msg) ? <ActorMsg actor={actor} msg={formatNotificationMsg(n.msg)} /> : getNotificationTypeLabel(n.type)}
                      </div>
                      <div className="notif-meta">
                        <span className="notif-time">{formatNotifTime(n.date)}</span>
                        {tier && <span className={`notif-meta-tier notif-tier-${tier}`}>{tier === 'whale' ? '🐋' : '🐬'}</span>}
                      </div>
                    </div>
                    {is3Speak && (
                      <img className="notif-3speak-icon" src={threeSpeakLogo} alt="3Speak" title={t('nav.notifications.threeSpeakVideo')} />
                    )}
                    {unread && <span className="notif-unread-dot" aria-hidden="true" />}
                    {/* No hover tooltip on single rows: it repeated `n.msg`, which is
                        already the row's own text above. The GROUPED row keeps its
                        tooltip because that one does add something: the collapsed
                        row says "2 Follows" without naming who. */}
                  </li>
                );
              })}
            </ul>
          )}
          </div>
        </div>
        </>,
        document.body,
      )}
    </div>
  );
}

/** Renders a collapsed group row (votes or follows). */
/**
 * A notification's actor avatar, with a visible fallback.
 *
 * The hive avatar proxy doesn't always answer — on some networks and mobile
 * browsers (tracking protection, DNS filtering) the request just fails. The old
 * handler set `visibility: hidden`, which left a blank 32px hole in the row and
 * made the tier badge look like it was floating on its own. Falling back to the
 * account's initial keeps the row's shape and still says who it was.
 */
function NotifAvatar({ actor, className = 'notif-avatar', style }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className={`${className} notif-avatar-fallback`} style={style} aria-label={actor}>
        {String(actor || '?').charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className={className}
      style={style}
      src={`/img/u/${actor}/avatar/small`}
      alt={actor}
      onError={() => setFailed(true)}
    />
  );
}

// A row of the list as a menu item: focusable, opened with Enter or Space as
// well as a click.
const menuItem = (open) => ({
  role: 'menuitem',
  tabIndex: 0,
  onClick: open,
  onKeyDown: (e) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    open();
  },
});

function GroupRow({ group, isUnread, is3Speak, getWhaleTier, onClick, hovered, onHover, onLeave }) {
  const { t } = useTranslation();
  const { actors = [], items, notifType, date } = group;
  const hasUnread = items.some((n) => isUnread(n));
  const topActors = actors.slice(0, MAX_STACKED_AVATARS);
  const remaining = actors.length - MAX_STACKED_AVATARS;

  // Check if any actor in the group is a whale/orca
  const topTier = actors.reduce((best, a) => {
    const tier = getWhaleTier(a);
    if (tier === 'whale') return 'whale';
    if (tier === 'orca' && best !== 'whale') return 'orca';
    return best;
  }, null);

  // Whole sentences per actor count (one / two / "and N others"), so word order
  // stays the translator's call.
  const actorVars = { a: actors[0], b: actors[1], count: actors.length - 1 };
  const pick = (one, two, many) => (actors.length <= 1 ? one : actors.length === 2 ? two : many);
  let label;
  if (notifType === 'vote') {
    label = t(pick('nav.notifications.group.voteOne', 'nav.notifications.group.voteTwo', 'nav.notifications.group.voteMany'), actorVars);
    if (group.totalValue > 0) label = t('nav.notifications.group.withValue', { label, value: group.totalValue.toFixed(2) });
  } else if (notifType === 'follow') {
    label = t(pick('nav.notifications.group.followOne', 'nav.notifications.group.followTwo', 'nav.notifications.group.followMany'), actorVars);
  } else {
    label = t('nav.notifications.group.other', { count: items.length, type: notifType });
  }

  return (
    <li
      className={`notif-row notif-row-group${hasUnread ? ' notif-row-unread' : ''}${topTier ? ` notif-${topTier}` : ''}`}
      {...menuItem(onClick)}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
    >
      <div className="notif-avatar-stack">
        <span className={`notif-kind is-${notifTypeIcon(notifType).tone}`} aria-hidden="true"><Icon name={notifTypeIcon(notifType).icon} size={13} fill /></span>
        {topActors.map((actor, i) => (
          <span
            key={actor}
            className="avatar-badge-host"
            style={{ zIndex: MAX_STACKED_AVATARS - i, marginLeft: i === 0 ? 0 : -10 }}
          >
            <NotifAvatar actor={actor} className="notif-stacked-avatar" />
            <AvatarBadge username={actor} size={9} />
          </span>
        ))}
        {remaining > 0 && <span className="notif-avatar-more">+{remaining}</span>}
      </div>
      <div className="notif-body">
        <div className="notif-msg">{label}</div>
        {/* 42b: who is in the group, in cyan, without needing a hover */}
        {(topTier || remaining > 0) && (
          <div className="notif-group-who">
            {[
              topTier && (topTier === 'whale' ? t('nav.notifications.group.includesWhale') : t('nav.notifications.group.includesOrca')),
              remaining > 0 && t('nav.notifications.group.andMore', { count: remaining }),
            ].filter(Boolean).join(' · ')}
          </div>
        )}
        <div className="notif-meta">
          <span className="notif-time">{formatNotifTime(date)}</span>
        </div>
      </div>
      {is3Speak && (
        <img className="notif-3speak-icon" src={threeSpeakLogo} alt="3Speak" title={t('nav.notifications.threeSpeakVideo')} />
      )}
      {hasUnread && <span className="notif-unread-dot" aria-hidden="true" />}

      {hovered && (
        <div className="notif-tooltip notif-tooltip-group">
          <div className="notif-tooltip-msg">{label}</div>
          {topTier && (
            <span className="notif-tooltip-tier">
              {topTier === 'whale' ? t('nav.notifications.group.includesWhale') : t('nav.notifications.group.includesOrca')}
            </span>
          )}
          <div className="notif-tooltip-actors">
            {actors.slice(0, 8).map((a) => {
              const tier = getWhaleTier(a);
              return <span key={a} className={tier ? `notif-tooltip-actor-${tier}` : ''}>@{a}{tier ? (tier === 'whale' ? ' 🐋' : ' 🐬') : ''}</span>;
            })}
            {actors.length > 8 && <span>{t('nav.notifications.group.andMore', { count: actors.length - 8 })}</span>}
          </div>
        </div>
      )}
    </li>
  );
}

export default NotificationBell;
