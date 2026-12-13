import { lazy, useEffect, useState } from 'react';
import axios from 'axios';
import "./DraftStudio.scss";
import FilterBar from '../Draft/FilterBar';
import VideoCard from '../Draft/VideoCard';
import DraftCard from '../Draft/DraftCard';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../../lib/store';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchDrafts } from '../../utils/scheduledPosts';
import { MY_VIDEOS_URL } from '../../utils/config';
import { ownDataHeaders } from '../../utils/ownDataHeaders';
import { useTranslation } from 'react-i18next';
import { fetchCreatorOverview } from '../../lib/creatorStats';
import { Button, EmptyState } from '../v2/ui';
import MountWhenOpened from '../common/LazyMount';
import mark from '../../assets/image/3S_mark.svg';

// The editors open as popups over the studio (2026-12): the watch page's
// full Edit video dialog and the scheduled post editor. They replaced the
// /editvideo and /edit-scheduled pages, which now redirect here.
const EditVideoModal = lazy(() => import('../playVideo/EditVideoModal'));
const EditScheduledModal = lazy(() => import('../modal/EditScheduledModal'));

// The tabs a link can open with ?show= (the upload windows link here).
const SHOW_TABS = ['unsent', 'scheduled', 'published', 'publish_manual'];
const showTabOf = (search) => {
  const show = new URLSearchParams(search).get('show');
  return SHOW_TABS.includes(show) ? show : null;
};

// How many of the studio's rows each filter tab holds (the my-videos API's own
// count, read with limit=1). Scheduled posts also come from the checker list.
// The owner's own view, so it goes with their session vouch (ownDataHeaders).
async function fetchStatusCounts(user) {
  const headers = await ownDataHeaders(user);
  const one = (status) => axios.get(`${MY_VIDEOS_URL}/api/my-videos`, {
    params: { username: user, limit: 1, offset: 0, status, include_unlisted: 1 },
    headers,
  }).then((r) => Number(r.data?.data?.total) || 0);
  const [all, uploaded, published, scheduled, failed] = await Promise.all(
    ['all', 'uploaded', 'published', 'scheduled', 'publish_manual'].map(one),
  );
  return { all: Math.max(0, all - uploaded), published, scheduled, publish_manual: failed };
}

const CHECKER_BASE =
  import.meta.env.VITE_SCHEDULED_POSTS_API_URL || 'https://prod-checker.okinoko.io';

// Map a scheduled-posts doc (from the checker) into the shape VideoCard expects.
// VideoCard already has built-in handling for status='scheduled' + publish_data.
function normalizeScheduledDoc(doc, untitledLabel) {
  return {
    _id: `scheduled:${doc.id}`,         // unique React key, distinct from my-videos _ids
    id: doc.id,
    permlink: doc.permlink,
    owner: doc.owner,
    title: doc.title || untitledLabel,
    description: doc.description || '',
    thumbnail: doc.thumbnail || null,
    status: 'scheduled',
    publish_data: doc.scheduledOn,       // VideoCard reads this for "Publishes …"
    created_at: doc.createdAt,
    _scheduled: true,                    // local marker so handleEdit can branch
  };
}

const DraftStudio = () => {
  const { t } = useTranslation();
  const { user } = useAppStore();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  // ?show=unsent (the drafts) or ?show=scheduled opens that tab, also when the
  // studio is already open (a new navigation, even to the same address, has a new key).
  const location = useLocation();
  const [filter, setFilter] = useState(() => showTabOf(location.search) || 'all');
  const [linkKey, setLinkKey] = useState(location.key);
  if (linkKey !== location.key) {
    setLinkKey(location.key);
    const show = showTabOf(location.search);
    if (show) setFilter(show);
  }
  const queryClient = useQueryClient();

  const pageSize = 20;

  /* ===============================
       VIDEO FEED (INFINITE SCROLL)
    =============================== */
  const fetchVideos = async ({ pageParam = 0, queryKey }) => {
    const [, user, filter] = queryKey;

    const status =
      filter === 'all'
        ? 'all'
        : filter === 'failed'
        ? 'publish_manual'
        : filter;

    try {
      const res = await axios.get(`${MY_VIDEOS_URL}/api/my-videos`, {
        params: {
          username: user,
          limit: pageSize,
          offset: pageParam * pageSize,
          status,
          sort: 'newest',
          include_unlisted: 1, // owner's manage view: include unlisted so they can be edited/re-listed
        },
        // The owner's own view: the checker shows it only with their session vouch.
        headers: {
          'Content-Type': 'application/json',
          ...(await ownDataHeaders(user)),
        },
      });

      const videos = res.data?.data?.videos || [];
      return videos.filter(video => video.status !== 'uploaded');
    } catch (error) {
      console.error('Failed to fetch videos:', error);
      return [];
    } finally {
      setLoading(false);
    }
  };

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery({
    queryKey: ['ProfilePage', user, filter],
    queryFn: fetchVideos,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < pageSize ? undefined : allPages.length,
    // The Drafts tab reads the checker, not the my-videos API.
    enabled: !!user && filter !== 'unsent',
  });

  /* ===============================
       SCHEDULED-POSTS FEED
       (separate source: prod-checker /scheduled-posts)
    =============================== */
  const { data: scheduledData } = useQuery({
    queryKey: ['scheduled-posts', user],
    queryFn: async () => {
      const res = await axios.get(
        `${CHECKER_BASE.replace(/\/$/, '')}/scheduled-posts/${encodeURIComponent(user)}`,
        { params: { status: 'scheduled', limit: 100 }, headers: await ownDataHeaders(user) },
      );
      return Array.isArray(res.data?.scheduled_posts) ? res.data.scheduled_posts : [];
    },
    enabled: !!user,
    staleTime: 30 * 1000,
  });

  // Drafts (checker scheduled posts with status "draft"): video and audio posts
  // saved from a details step, waiting to be published or scheduled.
  const { data: drafts = [] } = useQuery({
    queryKey: ['scheduled-drafts', user],
    queryFn: () => fetchDrafts(user),
    enabled: !!user,
    staleTime: 30 * 1000,
  });
  const refreshDrafts = () => {
    queryClient.invalidateQueries({ queryKey: ['scheduled-drafts', user] });
    queryClient.invalidateQueries({ queryKey: ['scheduled-posts', user] });
  };

  const scheduledItems = (scheduledData || []).map((doc) => normalizeScheduledDoc(doc, t('studio.drafts.untitled')));
  const publishedItems = data?.pages.flat() || [];

  // Filter visibility for scheduled items: show on "all" + "scheduled" tabs;
  // hide on "published" / "publish_manual" (failed). VideoCard's own check
  // already shows the publish-date label.
  const showScheduled = filter === 'all' || filter === 'scheduled';
  const filteredScheduled = showScheduled ? scheduledItems : [];

  // Render order: scheduled posts first (sorted by upcoming time), then the
  // regular published/failed list as the upstream API ordered it.
  const videos = [
    ...filteredScheduled.slice().sort((a, b) =>
      new Date(a.publish_data || 0) - new Date(b.publish_data || 0),
    ),
    ...publishedItems,
  ];

  /* ===============================
       SCROLL HANDLER
    =============================== */
  useEffect(() => {
    const handleScroll = () => {
      if (
        window.innerHeight + window.scrollY >=
          document.body.offsetHeight - 200 &&
        !isFetchingNextPage &&
        hasNextPage
      ) {
        fetchNextPage();
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [isFetchingNextPage, hasNextPage, fetchNextPage]);

  const handleFilterChange = (newFilter) => {
    setFilter(newFilter);
  };

  // Scheduled posts have a different editor (Mongo-backed) than published
  // ones (Hive comment-update); both open as popups here.
  const [editing, setEditing] = useState(null);
  const handleEdit = (video) => setEditing(video);
  const closeEdit = () => setEditing(null);
  const afterEdit = () => {
    setEditing(null);
    queryClient.invalidateQueries({ queryKey: ['ProfilePage', user] });
    refreshDrafts();
  };

  // Views per video over the last 28 days, for the rows (the Analytics tab
  // reads the same overview; the studio links there instead of repeating it).
  const { data: overview } = useQuery({
    queryKey: ['studio-overview', user],
    queryFn: () => fetchCreatorOverview(user, { days: 28 }),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const { data: counts } = useQuery({
    queryKey: ['studio-counts', user],
    queryFn: () => fetchStatusCounts(user),
    enabled: !!user,
    staleTime: 60 * 1000,
    retry: false,
  });

  // Views per video over the same 28 days (rows show "–" until this answers).
  const viewsByPermlink = (() => {
    if (!overview) return null;
    const m = new Map();
    for (const v of overview.videos || []) m.set(v.hivePermlink || v.permlink, v.sessions || 0);
    return m;
  })();
  const scheduledCount = (counts?.scheduled || 0) + scheduledItems.length;
  const filterCounts = {
    ...(counts
      ? { all: counts.all + scheduledItems.length, published: counts.published, scheduled: scheduledCount, publish_manual: counts.publish_manual }
      : (scheduledItems.length ? { scheduled: scheduledItems.length } : {})),
    ...(drafts.length ? { unsent: drafts.length } : {}),
  };

  const openStats = () => navigate('/profile?tab=stats');
  const listLoading = loading || isLoading;

  return (
    <div className="studio">
      <header className="studio__head">
        <img className="studio__mark" src={mark} alt="" aria-hidden="true" />
        <h1 className="studio__title">{t('studio.drafts.title')}</h1>
        <Button as={Link} to="/embed-studio" variant="primary" size={56} trailing="add" className="studio__create">
          {t('studio.drafts.create')}
        </Button>
      </header>

      {/* Views, followers and watch time live on the Analytics tab of the
          profile: one link instead of a second, smaller copy here. */}
      <div className="studio__stats-link">
        <Button as={Link} to="/profile?tab=stats" variant="secondary" size={40} icon="monitoring" trailing="chevron_right">
          {t('nav.profile.analytics')}
        </Button>
      </div>

      <FilterBar
        onFilterChange={handleFilterChange}
        activeFilter={filter}
        counts={filterCounts}
      />

      {filter === 'unsent' ? (
        drafts.length === 0 ? (
          <EmptyState className="studio__empty" icon="edit_note" title={t('episodes.drafts.empty')}>
            {t('episodes.drafts.emptyHint')}
          </EmptyState>
        ) : (
          <div className="studio__list">
            {drafts.map((d) => <DraftCard key={d.id || d.permlink} draft={d} owner={user} onChanged={refreshDrafts} />)}
          </div>
        )
      ) : listLoading ? (
        <div className="studio__list" aria-busy="true">
          {[0, 1, 2, 3].map((k) => <div key={k} className="studio__ghost v2-skeleton" />)}
        </div>
      ) : videos.length === 0 ? (
        <EmptyState
          className="studio__empty"
          icon="video_library"
          title={t('studio.drafts.empty')}
          action={
            <Button as={Link} to="/embed-studio" variant="secondary" icon="add">
              {t('studio.select.createNew')}
            </Button>
          }
        />
      ) : (
        <div className="studio__list">
          {videos.map(video => (
            <VideoCard
              key={video._id}
              video={video}
              onEdit={() => handleEdit(video)}
              onStats={openStats}
              views={viewsByPermlink ? (viewsByPermlink.get(video.permlink) || 0) : null}
            />
          ))}
          {isFetchingNextPage && <div className="studio__ghost v2-skeleton" />}
        </div>
      )}

      <MountWhenOpened when={!!editing && !editing._scheduled} name="edit video">
        <EditVideoModal
          isOpen={!!editing && !editing._scheduled}
          onClose={closeEdit}
          author={editing?.owner || user}
          permlink={editing?.permlink}
          isShort={!!editing?.short}
          onSaved={afterEdit}
        />
      </MountWhenOpened>
      <MountWhenOpened when={!!editing?._scheduled} name="edit scheduled post">
        <EditScheduledModal
          isOpen={!!editing?._scheduled}
          permlink={editing?.permlink}
          onClose={closeEdit}
          onSaved={afterEdit}
          onCancelled={afterEdit}
        />
      </MountWhenOpened>
    </div>
  );
};

export default DraftStudio;
