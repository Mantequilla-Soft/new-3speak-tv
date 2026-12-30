import { useState, useMemo, useEffect } from 'react';
import SimpleFold from '../components/Simple/SimpleFold';
import { getHiveUrl } from '../utils/hiveNode';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { HIVE_API_URL } from '../utils/config';
import { useAppStore } from '../lib/store';
import {
  useHiveNotifications,
  NOTIF_CATEGORIES,
} from '../hooks/useHiveNotifications';
import {
  getNotificationRoute,
  getNotificationActor,
  getNotificationTypeLabel,
  formatNotifTime,
  formatNotificationMsg,
  getNotificationPostKey,
} from '../utils/notificationHelpers';
import {
  use3SpeakDetection,
  resolveRootPost,
  ensure3SpeakStatus,
} from '../utils/threeSpeakDetection';
import { groupNotifications, mergeByTime, notifTimeMs, timelineRows } from '../utils/notificationGrouping';
import { useWhaleDetection } from '../utils/whaleDetection';
import threeSpeakLogo from '../assets/image/3S_mark.svg';
import HiveAvatar from '../components/HiveAvatar/HiveAvatar';
import StoryNotifications from '../components/nav/StoryNotifications';
import { useStoryNotifications, markStoriesSeen } from '../lib/stories';
import { usePodcastNotifications, markPodcastNotificationsSeen } from '../lib/podcasts';
import PointsNotifications from '../components/nav/PointsNotifications';
import PointsRow from '../components/nav/PointsRow';
import PodcastRow from '../components/nav/PodcastRow';
import CheckerRow from '../components/nav/CheckerRow';
import { usePointsNotifications } from '../lib/pointsNotifications';
import { newestBySection, useMarkNotifySeen, useSeenWhileOpen } from '../lib/notifySeen';
import './Notifications.scss';
import { useTranslation } from 'react-i18next';
import { Icon } from '../components/v2/Icon';
import { notifTypeIcon } from '../components/nav/notifTypeIcon';

const MAX_STACKED_AVATARS = 5;

// ──────────────────────────────────────────────────
// Time-based digest sections
// ──────────────────────────────────────────────────
function getTimeBucket(dateStr) {
  if (!dateStr) return 'older';
  // Hive's times carry no zone; the points rows' are ISO with one.
  const date = new Date(notifTimeMs(dateStr));
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);
  const weekStart = new Date(todayStart);
  weekStart.setDate(weekStart.getDate() - 7);
  const monthStart = new Date(todayStart);
  monthStart.setMonth(monthStart.getMonth() - 1);

  if (date >= todayStart) return 'today';
  if (date >= yesterdayStart) return 'yesterday';
  if (date >= weekStart) return 'this_week';
  if (date >= monthStart) return 'this_month';
  return 'older';
}

// Translation keys for the time-bucket headings.
const BUCKET_LABELS = {
  today: 'notifications.buckets.today',
  yesterday: 'notifications.buckets.yesterday',
  this_week: 'notifications.buckets.thisWeek',
  this_month: 'notifications.buckets.thisMonth',
  older: 'notifications.buckets.older',
};
const BUCKET_ORDER = ['today', 'yesterday', 'this_week', 'this_month', 'older'];

function bucketize(groups) {
  const buckets = {};
  for (const b of BUCKET_ORDER) buckets[b] = [];
  for (const g of groups) {
    const bucket = getTimeBucket(g.date);
    buckets[bucket].push(g);
  }
  return buckets;
}

// ──────────────────────────────────────────────────
function Notifications() {
  const { t } = useTranslation();
  const { user, authenticated } = useAppStore();
  const navigate = useNavigate();
  // The filter last picked ("unread only" is the usual one to keep). A category that
  // no longer exists falls back to all.
  const [filter, setFilterState] = useState(() => {
    try {
      const saved = localStorage.getItem('3speak-notif-filter');
      return saved && (saved === 'all' || saved === 'unread' || saved === 'points' || NOTIF_CATEGORIES[saved]) ? saved : 'all';
    } catch { return 'all'; }
  });
  const setFilter = (key) => {
    setFilterState(key);
    try { localStorage.setItem('3speak-notif-filter', key); } catch { /* storage off */ }
  };

  const {
    notifications,
    loading,
    loadingMore,
    hasMore,
    error,
    refetch,
    loadMore,
    unreadCount,
    markAllAsRead,
    markingAsRead,
    isUnread,
  } = useHiveNotifications(authenticated ? user : null, { limit: 50 });
  const { stories, unseenCount: unseenStories } = useStoryNotifications(authenticated ? user : null);
  const { episodes: podcastEpisodes, unseenCount: unseenPodcasts } = usePodcastNotifications(authenticated ? user : null);
  const { items: pointItems, unseenCount: unseenPoints } = usePointsNotifications(authenticated ? user : null);
  // Seen on this page = seen (the checker's cursors, lib/notifySeen.js): sent
  // while it is open, shown seen once it is left, like the bell.
  const newest = newestBySection({ stories, episodes: podcastEpisodes, points: pointItems });
  useSeenWhileOpen(authenticated ? user : null, true, newest);
  const { markAll: markSectionsSeen } = useMarkNotifySeen(authenticated ? user : null);
  // "Mark all read" clears Hive (on chain) plus stories, podcast episodes and
  // points (the checker's cursors), same as the bell.
  const anythingUnread = unreadCount > 0 || unseenStories > 0 || unseenPodcasts > 0 || unseenPoints > 0;
  const markEverythingRead = () => {
    markStoriesSeen(stories);
    if (user) markPodcastNotificationsSeen(user);
    markSectionsSeen(newest);
    if (unreadCount > 0) markAllAsRead();
  };

  // Monthly state declared early so mergedNotifications can reference it
  const [monthNotifs, setMonthNotifs] = useState([]);
  const [monthLoading, setMonthLoading] = useState(false);

  // Don't auto-mark-all-as-read — let the user do it via the button,
  // so the "Unread" filter tab actually works.

  // Merge paginated notifications with the monthly fetch — deduplicate by id,
  // sort by date descending. This gives the list all the data we already have.
  const mergedNotifications = useMemo(() => {
    const seen = new Set();
    const all = [];
    for (const n of [...notifications, ...monthNotifs]) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      all.push(n);
    }
    all.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return all;
  }, [notifications, monthNotifs]);

  // 3Speak detection
  const postKeys = mergedNotifications.map(getNotificationPostKey).filter(Boolean);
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

  // Whale detection
  const allActors = useMemo(() => {
    const set = new Set();
    for (const n of mergedNotifications) {
      const a = getNotificationActor(n);
      if (a) set.add(a);
    }
    return [...set];
  }, [mergedNotifications]);
  const whaleMap = useWhaleDetection(allActors);

  // Filtering
  const filtered = useMemo(() => {
    let base = mergedNotifications;
    if (filter === 'unread') {
      return base.filter((n) => isUnread(n));
    }
    // 3SP: only the points list below, no Hive notifications.
    if (filter === 'points') return [];
    if (filter !== 'all') {
      const allowed = NOTIF_CATEGORIES[filter]?.types;
      if (allowed) base = base.filter((n) => allowed.includes(n.type));
    }
    return base;
  }, [mergedNotifications, filter, isUnread]);

  // Grouping + time bucketing. Under All (and Unread, the unseen ones) what is
  // not on Hive (the checker's "went live" and invites, new podcast episodes,
  // points earned) goes into the same time sections as the Hive rows, by its
  // time; only the live story tiles stay on top. The 3SP chip lists the points
  // on their own above; the category chips show only their Hive rows.
  const grouped = useMemo(() => {
    const hiveRows = groupNotifications(filtered);
    if (filter !== 'all' && filter !== 'unread') return hiveRows;
    const keep = filter === 'unread' ? (x) => !x.seen : () => true;
    return mergeByTime(hiveRows, timelineRows({
      checker: stories.filter((s) => s._checker && keep(s)),
      episodes: podcastEpisodes.filter(keep),
      points: pointItems.filter(keep),
    }));
  }, [filtered, filter, stories, podcastEpisodes, pointItems]);
  const bucketed = useMemo(() => bucketize(grouped), [grouped]);

  // ─── Summary stats helper ───────────────────
  const computeSummary = (items) => {
    const votes = items.filter((n) => n.type === 'vote');
    const replies = items.filter((n) => n.type === 'reply' || n.type === 'reply_comment');
    const mentions = items.filter((n) => n.type === 'mention');
    const follows = items.filter((n) => n.type === 'follow');
    const reblogs = items.filter((n) => n.type === 'reblog');
    const transfers = items.filter((n) => n.type === 'transfer');

    let totalEarnings = 0;
    for (const v of votes) {
      const m = v.msg?.match(/\(\$([0-9]+(?:\.[0-9]+)?)\)/);
      if (m) totalEarnings += parseFloat(m[1]);
    }
    totalEarnings = Math.round(totalEarnings * 1000) / 1000;

    const uniqueVoters = new Set();
    for (const v of votes) {
      const a = getNotificationActor(v);
      if (a) uniqueVoters.add(a);
    }

    return {
      total: items.length,
      votes: votes.length,
      uniqueVoters: uniqueVoters.size,
      totalEarnings,
      replies: replies.length,
      mentions: mentions.length,
      follows: follows.length,
      reblogs: reblogs.length,
      transfers: transfers.length,
    };
  };

  const [summaryTab, setSummaryTab] = useState('week');

  const todaySummary = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return computeSummary(notifications.filter((n) => {
      const d = new Date(n.date + (n.date.endsWith('Z') ? '' : 'Z'));
      return d >= todayStart;
    }));
  }, [notifications]);

  const weeklySummary = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 7);
    return computeSummary(notifications.filter((n) => {
      const d = new Date(n.date + (n.date.endsWith('Z') ? '' : 'Z'));
      return d >= cutoff;
    }));
  }, [notifications]);

  // ─── Monthly summary (paginated fetch until 30 days covered) ──────
  useEffect(() => {
    if (!authenticated || !user) return;
    let cancelled = false;
    setMonthLoading(true);
    setMonthNotifs([]);

    const BATCH = 100;
    const monthAgo = new Date();
    monthAgo.setMonth(monthAgo.getMonth() - 1);

    (async () => {
      const all = [];
      let lastId = null;

      // eslint-disable-next-line no-constant-condition
      while (true) {
        if (cancelled) return;
        try {
          const params = { account: user, limit: BATCH };
          if (lastId != null) params.last_id = lastId;

          const res = await axios.post(getHiveUrl(), {
            jsonrpc: '2.0',
            method: 'bridge.account_notifications',
            params,
            id: 1,
          });
          const batch = Array.isArray(res.data?.result) ? res.data.result : [];
          if (batch.length === 0) break;

          for (const n of batch) {
            const d = new Date(n.date + (n.date.endsWith('Z') ? '' : 'Z'));
            if (d >= monthAgo) {
              all.push(n);
            }
          }

          // Stream partial results so the UI updates progressively
          if (!cancelled) setMonthNotifs([...all]);

          // Check if the oldest notification in this batch is older than our cutoff
          const oldestDate = new Date(batch[batch.length - 1].date + (batch[batch.length - 1].date.endsWith('Z') ? '' : 'Z'));
          if (oldestDate < monthAgo) break;

          // If we got fewer than BATCH, there are no more
          if (batch.length < BATCH) break;

          lastId = batch[batch.length - 1].id;
        } catch {
          break; // silently stop on error — non-critical feature
        }
      }

      if (!cancelled) {
        setMonthNotifs([...all]);
        setMonthLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [authenticated, user]);

  const monthlySummary = useMemo(() => computeSummary(monthNotifs), [monthNotifs]);

  const getIs3Speak = (notif) => {
    const pk = getNotificationPostKey(notif);
    return pk ? (is3SpeakMap.get(pk) === true || rootIs3Speak[pk] === true) : false;
  };
  const getWhaleTier = (actor) => whaleMap.get(actor)?.tier || null;

  const handleClick = (notif) => {
    const route = getNotificationRoute(notif);
    if (!route) return;
    navigate(route);
  };

  if (!authenticated || !user) {
    return (
      <div className="notifications-page">
        <div className="notifications-empty v2-empty">
          <Icon name="notifications" size={28} />
          <p>{t('notifications.loginRequired')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="notifications-page">
      {/* Design 41d: title with the "N new" pill, then the actions on the right. */}
      <header className="notifications-header">
        <h1 className="notifications-title">
          {t('common.nav.notifications')}
          {unreadCount > 0 && <span className="v2-pill is-accent notifications-unread-chip">{t('notifications.unreadChip', { count: unreadCount })}</span>}
        </h1>
        <div className="notifications-header-actions">
          {anythingUnread && (
            <button
              type="button"
              className="v2-btn v2-btn--ghost h36 notifications-mark-all"
              onClick={markEverythingRead}
              disabled={markingAsRead}
              title={t('notifications.markAllTitle')}
            >
              <Icon name={markingAsRead ? 'progress_activity' : 'done_all'} size={18} className={markingAsRead ? 'v2-spin' : undefined} />
              <span className="v2-btn__label">{markingAsRead ? t('notifications.marking') : t('notifications.markAllRead')}</span>
            </button>
          )}
          <button
            type="button"
            className="v2-btn v2-btn--secondary h36 notifications-refresh"
            onClick={() => refetch()}
            disabled={loading}
          >
            <Icon name="refresh" size={18} className={loading ? 'v2-spin' : undefined} />
            <span className="v2-btn__label">{loading ? t('notifications.refreshing') : t('common.actions.refresh')}</span>
          </button>
        </div>
      </header>

      {/* Categories as filter chips (41d); the one picked is text-filled. */}
      <div className="notifications-filters v2-chips" role="tablist" aria-label={t('common.nav.notifications')}>
        {Object.entries(NOTIF_CATEGORIES).map(([key, cat]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={`v2-chip notifications-filter-btn${filter === key ? ' is-on active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {t(cat.labelKey)}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'points'}
          className={`v2-chip notifications-filter-btn${filter === 'points' ? ' is-on active' : ''}`}
          onClick={() => setFilter('points')}
        >
          {t('nav.notifications.tabs.points')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'unread'}
          className={`v2-chip notifications-filter-btn notifications-filter-unread${filter === 'unread' ? ' is-on active' : ''}`}
          onClick={() => setFilter('unread')}
        >
          <span className="notifications-filter-dot" aria-hidden="true" />
          {t('notifications.unread')}
          {unreadCount > 0 && <span className="v2-chip__n notifications-filter-count num">{unreadCount}</span>}
        </button>
      </div>

      {/* ─── 24h stories from followed accounts (injected, not on chain): the
          live tiles stay on top; the checker's rows and new podcast episodes
          are rows of the time sections below ─────── */}
      {filter !== 'points' && <StoryNotifications stories={stories} variant="page" withChecker={false} />}

      {/* ─── Channel points earned (the points server, not on chain), on their
          own under the 3SP chip; under All they are rows of the list below ── */}
      {filter === 'points' && <PointsNotifications items={pointItems} variant="page" />}

      {/* ─── Activity Summary (tabbed) ─────── */}
      {authenticated && user && filter !== 'points' && (
        <SimpleFold label={t('notifications.summary.title')} icon="insights">
        <div className="notif-summary-section">
          <div className="notif-summary-header">
            <h2 className="notif-summary-title"><Icon name="insights" size={18} /> {t('notifications.summary.title')}</h2>
            {/* A segmented track; plain buttons, as each one swaps the period. */}
            <div className="v2-seg notif-summary-tabs">
              {[['today', t('notifications.summary.today')], ['week', t('notifications.summary.week')], ['month', t('notifications.summary.month')]].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={summaryTab === key}
                  className={`v2-seg__opt h28 notif-summary-tab${summaryTab === key ? ' is-on active' : ''}`}
                  onClick={() => setSummaryTab(key)}
                >
                  {label}
                  {key === 'month' && monthLoading && <Icon name="progress_activity" size={14} className="v2-spin notif-summary-tab-spin" />}
                </button>
              ))}
            </div>
          </div>
          <div className="notif-summary-body">

          {summaryTab === 'today' && (
            todaySummary.total > 0
              ? <SummaryCards summary={todaySummary} onFilter={setFilter} />
              : <div className="notif-summary-empty">{t('notifications.summary.emptyToday')}</div>
          )}

          {summaryTab === 'week' && (
            weeklySummary.total > 0
              ? <SummaryCards summary={weeklySummary} onFilter={setFilter} />
              : <div className="notif-summary-empty">{t('notifications.summary.emptyWeek')}</div>
          )}

          {summaryTab === 'month' && (
            monthLoading && monthlySummary.total === 0 ? (
              <div className="notif-summary-loading">
                <div className="notif-summary-skeleton" />
                <div className="notif-summary-skeleton" />
                <div className="notif-summary-skeleton" />
              </div>
            ) : monthlySummary.total > 0 ? (
              <>
                <SummaryCards summary={monthlySummary} onFilter={setFilter} />
                {monthLoading && <div className="notif-summary-loading-hint">{t('notifications.summary.stillLoading')}</div>}
              </>
            ) : (
              <div className="notif-summary-empty">{t('notifications.summary.emptyMonth')}</div>
            )
          )}
          </div>
        </div>
        </SimpleFold>
      )}

      {error && (
        <div className="notifications-error v2-banner is-warn" role="alert">
          <Icon name="error" size={18} className="v2-banner__icon" />
          <div className="v2-banner__body">{t('notifications.loadError')}</div>
          <button type="button" className="v2-btn v2-btn--secondary h32" onClick={() => refetch()}>{t('common.actions.retry')}</button>
        </div>
      )}

      {!error && loading && grouped.length === 0 && (
        <div className="notifications-loading" aria-busy="true">
          <span className="notifications-sr">{t('common.status.loading')}</span>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="notifications-skeleton-row" aria-hidden="true">
              <span className="v2-skeleton notifications-skeleton-avatar" />
              <span className="notifications-skeleton-lines">
                <span className="v2-skeleton is-line" />
                <span className="v2-skeleton is-line is-short" />
              </span>
            </div>
          ))}
        </div>
      )}

      {!error && !loading && grouped.length === 0 && !(filter === 'points' && pointItems.length > 0) && (
        <div className="notifications-empty v2-empty">
          <Icon name="notifications_none" size={28} />
          <p>
          {filter === 'all'
            ? t('notifications.empty.all')
            : filter === 'unread'
              ? t('notifications.empty.unread')
              : t(`notifications.empty.${filter}`)}
          </p>
        </div>
      )}

      {grouped.length > 0 && (
        <>
          {BUCKET_ORDER.map((bucket) => {
            const items = bucketed[bucket];
            if (!items || items.length === 0) return null;
            return (
              <section key={bucket} className="notifications-section">
                <h2 className="notifications-section-title">{t(BUCKET_LABELS[bucket])}</h2>
                <ul className="notifications-list">
                  {items.map((group) => {
                    if (group.type === 'points') {
                      return <PointsRow key={group.id} item={group.item} variant="page" />;
                    }
                    if (group.type === 'podcast') {
                      return <PodcastRow key={group.id} episode={group.item} variant="page" />;
                    }
                    if (group.type === 'checker') {
                      return <CheckerRow key={group.id} item={group.item} user={user} variant="page" />;
                    }
                    if (group.type === 'group') {
                      return (
                        <GroupRow

                          key={group.id}
                          group={group}
                          isUnread={isUnread}
                          is3Speak={getIs3Speak(group.items[0])}
                          getWhaleTier={getWhaleTier}
                          onOpen={handleClick}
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
                        className={`notifications-row${unread ? ' unread' : ''}${tier ? ` notif-page-${tier}` : ''}`}
                        onClick={() => handleClick(n)}
                      >
                        <div className="notifications-avatar-wrap">
                          {actor && (
                            <HiveAvatar
                              username={actor}
                              size="small"
                              imgClassName="notifications-avatar"
                              alt={actor}
                              onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                              badgeSize={10}
                            />
                          )}
                          <span className={`notif-kind is-${kind.tone}`} aria-hidden="true"><Icon name={kind.icon} size={13} fill /></span>
                        </div>
                        <div className="notifications-body">
                          <div className="notifications-msg">
                            {formatNotificationMsg(n.msg) || getNotificationTypeLabel(n.type)}
                          </div>
                          <div className="notifications-meta">
                            <span className="notifications-type">{getNotificationTypeLabel(n.type)}</span>
                            <span className="notifications-dot">·</span>
                            <span className="notifications-time">{formatNotifTime(n.date)}</span>
                            {tier && <span className={`notifications-meta-tier tier-${tier}`}>{tier === 'whale' ? '🐋' : '🐬'}</span>}
                          </div>
                        </div>
                        {is3Speak && (
                          <img className="notifications-3speak-icon" src={threeSpeakLogo} alt="3Speak" title={t('notifications.threeSpeakVideo')} />
                        )}
                        {unread && <span className="notifications-unread-dot" aria-hidden="true" />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {hasMore && (
            <div className="notifications-load-more-wrap">
              <button
                type="button"
                className="v2-btn v2-btn--secondary h40 notifications-load-more"
                onClick={() => {
                  const oldestId = mergedNotifications[mergedNotifications.length - 1]?.id;
                  loadMore(oldestId);
                }}
                disabled={loadingMore}
              >
                {loadingMore ? t('common.status.loading') : t('common.actions.loadMore')}
              </button>
            </div>
          )}
          {!hasMore && mergedNotifications.length > 0 && (
            <div className="notifications-end">{t('notifications.end')}</div>
          )}
        </>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────
// Group row component (votes / follows)
// ──────────────────────────────────────────────────
// ──────────────────────────────────────────────────
// Summary cards (reused for week + month)
// ──────────────────────────────────────────────────
function SummaryCards({ summary, onFilter }) {
  const { t } = useTranslation();
  const cards = [
    summary.votes > 0 && {
      key: 'votes',
      icon: 'thumb_up',
      value: summary.votes,
      label: t('notifications.cards.votes'),
      sub: summary.totalEarnings > 0 ? `$${summary.totalEarnings.toFixed(2)}` : null,
      detail: t('notifications.cards.voters', { count: summary.uniqueVoters }),
      filter: 'votes',
      color: 'votes',
    },
    summary.replies > 0 && {
      key: 'replies',
      icon: 'chat_bubble',
      value: summary.replies,
      label: t('notifications.cards.replies'),
      filter: 'replies',
      color: 'replies',
    },
    summary.follows > 0 && {
      key: 'follows',
      icon: 'person_add',
      value: summary.follows,
      label: t('notifications.cards.newFollowers'),
      filter: 'follows',
      color: 'follows',
    },
    summary.mentions > 0 && {
      key: 'mentions',
      icon: 'alternate_email',
      value: summary.mentions,
      label: t('notifications.cards.mentions'),
      filter: 'mentions',
      color: 'mentions',
    },
    summary.reblogs > 0 && {
      key: 'reblogs',
      icon: 'repeat',
      value: summary.reblogs,
      label: t('notifications.cards.reblogs'),
      filter: 'reblogs',
      color: 'reblogs',
    },
    summary.transfers > 0 && {
      key: 'transfers',
      icon: 'swap_horiz',
      value: summary.transfers,
      label: t('notifications.cards.transfers'),
      filter: 'transfers',
      color: 'transfers',
    },
  ].filter(Boolean);

  if (cards.length === 0) return null;

  return (
    <div className="notif-summary-cards">
      {cards.map((c) => (
        <button
          type="button"
          key={c.key}
          className={`btn-reset notif-summary-card notif-summary-${c.color}`}
          onClick={() => onFilter(c.filter)}
        >
          <Icon name={c.icon} size={18} className="notif-summary-card-icon" />
          <span className="notif-summary-card-value num">{c.value}</span>
          <span className="notif-summary-card-label">{c.label}</span>
          {c.sub && <span className="notif-summary-card-sub money">{c.sub}</span>}
          {c.detail && <span className="notif-summary-card-detail">{c.detail}</span>}
        </button>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────
// Group row component (votes / follows)
// ──────────────────────────────────────────────────
function GroupRow({ group, isUnread, is3Speak, getWhaleTier, onOpen }) {
  const { t } = useTranslation();
  const { actors = [], items, notifType, date } = group;
  const hasUnread = items.some((n) => isUnread(n));
  const topActors = actors.slice(0, MAX_STACKED_AVATARS);
  const remaining = actors.length - MAX_STACKED_AVATARS;
  const [expanded, setExpanded] = useState(false);

  const topTier = actors.reduce((best, a) => {
    const tier = getWhaleTier(a);
    if (tier === 'whale') return 'whale';
    if (tier === 'orca' && best !== 'whale') return 'orca';
    return best;
  }, null);

  // Whole sentences per actor count: one actor, two actors, or "X and N others".
  const actorSentence = (prefix) => {
    if (actors.length <= 1) return t(`notifications.group.${prefix}One`, { user: actors[0] || '' });
    if (actors.length === 2) return t(`notifications.group.${prefix}Two`, { user: actors[0], user2: actors[1] });
    return t(`notifications.group.${prefix}Many`, { user: actors[0], count: actors.length - 1 });
  };
  let label;
  if (notifType === 'vote') {
    label = actorSentence('vote');
    if (group.totalValue > 0) label += ` ($${group.totalValue.toFixed(2)})`;
  } else if (notifType === 'follow') {
    label = actorSentence('follow');
  } else {
    label = t('notifications.group.generic', { count: items.length, type: notifType });
  }

  return (
    <>
      <li
        className={`notifications-row notifications-row-group${hasUnread ? ' unread' : ''}${topTier ? ` notif-page-${topTier}` : ''}`}
        onClick={(e) => {
          if (items.length > 1) {
            e.stopPropagation();
            setExpanded(!expanded);
          } else {
            onOpen(items[0]);
          }
        }}
      >
        <div className="notifications-avatar-stack">
          <span className={`notif-kind is-${notifTypeIcon(notifType).tone}`} aria-hidden="true"><Icon name={notifTypeIcon(notifType).icon} size={13} fill /></span>
          {topActors.map((actor, i) => (
            <HiveAvatar
              key={actor}
              username={actor}
              size="small"
              imgClassName="notifications-stacked-avatar"
              style={{ zIndex: MAX_STACKED_AVATARS - i, marginLeft: i === 0 ? 0 : -10 }}
              alt={actor}
              onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
              badgeSize={9}
            />
          ))}
          {remaining > 0 && <span className="notifications-avatar-more">+{remaining}</span>}
        </div>
        <div className="notifications-body">
          <div className="notifications-msg">{label}</div>
          <div className="notifications-meta">
            <span className="notifications-type">{t('notifications.group.typeCount', { count: items.length, type: notifType })}</span>
            <span className="notifications-dot">·</span>
            <span className="notifications-time">{formatNotifTime(date)}</span>
            {topTier && <span className="notifications-meta-tier">{topTier === 'whale' ? '🐋' : '🐬'}</span>}
            {items.length > 1 && (
              <span className="notifications-expand-hint">
                {/* A Material chevron instead of the ▸/▾ glyph the string starts with */}
                <Icon name={expanded ? 'expand_less' : 'expand_more'} size={16} />
                <span>{(expanded ? t('notifications.group.collapse') : t('notifications.group.expand')).replace(/^[▸▾►▼]\s*/, '')}</span>
              </span>
            )}
          </div>
        </div>
        {is3Speak && (
          <img className="notifications-3speak-icon" src={threeSpeakLogo} alt="3Speak" title={t('notifications.threeSpeakVideo')} />
        )}
        {hasUnread && <span className="notifications-unread-dot" aria-hidden="true" />}
      </li>

      {expanded && items.map((n) => {
        const actor = getNotificationActor(n);
        const tier = getWhaleTier(actor);
        return (
          <li
            key={n.id}
            className={`notifications-row notifications-row-nested${tier ? ` notif-page-${tier}` : ''}`}
            onClick={() => onOpen(n)}
          >
            <div className="notifications-avatar-wrap">
              {actor && (
                <HiveAvatar
                  username={actor}
                  size="small"
                  imgClassName="notifications-avatar"
                  alt={actor}
                  onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                  badgeSize={10}
                />
              )}
            </div>
            <div className="notifications-body">
              <div className="notifications-msg">{formatNotificationMsg(n.msg)}</div>
              <div className="notifications-meta">
                <span className="notifications-time">{formatNotifTime(n.date)}</span>
                {tier && <span className={`notifications-meta-tier tier-${tier}`}>{tier === 'whale' ? '🐋' : '🐬'}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </>
  );
}

export default Notifications;
