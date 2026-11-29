import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import axios from "axios";
import { toastIn } from '../utils/toast';
import { useAppStore } from "../lib/store";
import { getFollowers } from "../hive-api/api";
import { MY_VIDEOS_URL, CHECKER_URL } from "../utils/config";

import Card3 from "../components/Cards/Card3";
import Follower from "../components/Userprofilepage/Follower";
import BarLoader from "../components/Loader/BarLoader";
import CreatorStats from "../components/CreatorStats/CreatorStats";
import CommunitySnaps from "../components/Userprofilepage/CommunitySnaps";
import SpotlightEditor from "../components/Spotlight/SpotlightEditor";
import { fetchSnaps } from "../lib/snaps";
import { useContentBatch } from "../hooks/useContentBatch";
import { useWatchHistory } from "../hooks/useWatchHistory";
import useViewCounts from "../hooks/useViewCounts";
import { fetchUserShortsWithDetails } from "../hive-api/hiveApi";

import useGalaxyFits from "../hooks/useGalaxyFits";
import SocialLinks from "../components/Userprofilepage/SocialLinks";
import LeaderboardBadges from "../components/LeaderboardBadges/LeaderboardBadges";
import SupportersList from "../components/Supporters/SupportersList";
import HiveBadges from "../components/HiveBadges/HiveBadges";
import ProfileStreams, { ProfileLiveNow } from "../components/Userprofilepage/ProfileStreams";
import UpcomingPremieres from "../components/Premiere/UpcomingPremieres";
import AddSocialLink_modal, { SOCIAL_LINKS_CHANGED } from "../components/modal/AddSocialLink_modal";
import EditVideoHintModal from "../components/modal/EditVideoHintModal";
import { fetchScheduledPosts, normalizeScheduledForCard } from "../utils/scheduledPosts";

import { LineSpinner, Quantum } from "ldrs/react";
import "ldrs/react/Quantum.css";

import { UPLOAD_TOKEN, UPLOAD_URL } from "../utils/config";
import "./ProfilePage.scss";
import { useMyPlaylists } from "../hooks/useMyPlaylists";
import { useWatchedVideosCount } from "../hooks/useWatchedVideos";
import PlaylistCard, { PlaylistCardSkeleton } from "../components/Cards/PlaylistCard";
import CardSkeleton from "../components/Cards/CardSkeleton";
import WatchedPlaylistCard from "../components/Cards/WatchedPlaylistCard";
import WatchLaterPlaylistCard from "../components/Cards/WatchLaterPlaylistCard";
import UserAudioList from "../components/Userprofilepage/UserAudioList";
import { createPlaylist } from "../utils/playlistOperations";
import PlaylistTypePicker from "../components/PlaylistTypePicker/PlaylistTypePicker";
import { useQueryClient } from "@tanstack/react-query";
import ProfileHeader from "../components/ProfileHeader/ProfileHeader";
import CollabInvites from "../components/Collabs/CollabInvites";
import ProfileStats from "../components/ProfileHeader/ProfileStats";
import ProfileOverview from "../components/Userprofilepage/ProfileOverview";
import ProfileEmptyState from "../components/Userprofilepage/ProfileEmptyState";
import ProfileEditModal from "../components/WelcomePrompt/ProfileEditModal";
import { Button, Dialog, Field, Segmented, Progress } from "../components/v2/ui";
import { Icon } from "../components/v2/Icon";
import { ProfileTile, ProfileMoreMenu, ProfileTabs, ProfileSearch, ProfileSearchResults } from "../components/Userprofilepage/ProfileActions";
import { requestLayoutEdit } from "../lib/profileLayout";
import { useTranslation } from "react-i18next";
import MembersWall from "../components/memberships/MembersWall";
import { useMembershipSettings } from "../hooks/useMemberships";
const CommentInbox = React.lazy(() => import("../components/CommentInbox/CommentInbox"));
const CurationView = React.lazy(() => import("./Curation").then((m) => ({ default: m.CurationView })));

// Every toast from this module is headed "Profile"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Profile');

// Reserved playlist name for Watch Later
const WATCH_LATER_NAME = 'Watch Later';

function ProfilePage() {
  const { t } = useTranslation();
  const galaxyFits = useGalaxyFits(); // the galaxy is desktop only

  const { user } = useAppStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [follower, setFollower] = useState(null);
  // "Search this channel" (20b): filters the uploads this page has loaded.
  const [channelQuery, setChannelQuery] = useState('');
  const [show, setShow] = useState(() => {
    // Initialize show based on URL tab parameter
    const tab = searchParams.get('tab');
    if (tab === 'playlists') return 'playlists';
    if (tab === 'shorts') return 'shorts';
    if (tab === 'members') return 'members';
    if (tab === 'wall') return 'wall';
    // `supporters` was the members-only shelf's old id; it now means tippers.
    if (tab === 'supports' || tab === 'supporters') return 'supports';
    if (tab === 'audio') return 'audio';
    if (tab === 'community') return 'community';
    if (tab === 'streams') return 'streams';
    if (tab === 'links') return 'links';
    if (tab === 'stats') return 'stats';
    if (tab === 'comments') return 'comments';
    if (tab === 'curation') return 'curation';
    if (tab === 'video') return 'video';
    // Same landing tab as the public profile — one profile screen, one behaviour.
    return 'overview';
  });
  // Sync tab state when URL search params change (e.g. navigating from sidebar)
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'playlists') setShow('playlists');
    else if (tab === 'shorts') setShow('shorts');
    else if (tab === 'members') setShow('members');
    else if (tab === 'wall') setShow('wall');
    else if (tab === 'supports' || tab === 'supporters') setShow('supports');
    else if (tab === 'audio') setShow('audio');
    else if (tab === 'community') setShow('community');
    else if (tab === 'streams') setShow('streams');
    else if (tab === 'links') setShow('links');
    else if (tab === 'stats') setShow('stats');
    else if (tab === 'comments') setShow('comments');
    else if (tab === 'curation') setShow('curation');
    else if (tab === 'video') setShow('video');
    else if (!tab) setShow('overview');
  }, [searchParams]);

  // Switch tab AND reflect it in the URL so browser back-navigation
  // (e.g. returning from an opened short/playlist) lands on the same tab.
  // `permlink`/`opts` are the Overview page's community cards routing to one
  // specific snap (`opts.openComments` additionally opens + focuses its thread)
  // — see ProfileOverview's openCommunityTab and SnapCard's onOpenTab.
  const selectTab = useCallback((tab, permlink, opts) => {
    setShow(tab);
    setChannelQuery((q) => (q ? '' : q));
    const params = new URLSearchParams();
    if (tab && tab !== 'overview') params.set('tab', tab);
    if (permlink) params.set('snap', permlink);
    if (opts?.openComments) params.set('comments', '1');
    const q = params.toString() ? `?${params.toString()}` : '';
    navigate(`/profile${q}`, { replace: true });
  }, [navigate]);

  // The specific snap an Overview card routed here for (if any).
  const targetSnap = searchParams.get('snap') || null;
  const openSnapComments = searchParams.get('comments') === '1';

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistAccess, setNewPlaylistAccess] = useState('public');
  const [newPlaylistTags, setNewPlaylistTags] = useState([]);
  const [newPlaylistType, setNewPlaylistType] = useState({ type: 'video', kind: null });
  const [tagInput, setTagInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [showSocialLinkModal, setShowSocialLinkModal] = useState(false);
  const [showEditHint, setShowEditHint] = useState(false);
  const [socialLinksRefreshKey, setSocialLinksRefreshKey] = useState(0);
  // Links added or removed in Settings > Connections while this page is open.
  useEffect(() => {
    const bump = () => setSocialLinksRefreshKey((k) => k + 1);
    window.addEventListener(SOCIAL_LINKS_CHANGED, bump);
    return () => window.removeEventListener(SOCIAL_LINKS_CHANGED, bump);
  }, []);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  // Bumped after a profile save so the header re-reads the bio from Hive.
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);

  // The Share menu's Playlist entry lands here with ?create=playlist: open the
  // create modal, then drop the param so a reload doesn't reopen it.
  useEffect(() => {
    if (searchParams.get('create') !== 'playlist') return;
    setShowCreateModal(true);
    navigate('/profile?tab=playlists', { replace: true });
  }, [searchParams, navigate]);

  // Fetch user's playlists (all - public and private)
  const { data: playlists = [], isLoading: playlistsLoading, refetch: refetchPlaylists } = useMyPlaylists();

  // Fetch watched videos count
  const { data: watchedCount = 0, isLoading: watchedCountLoading } = useWatchedVideosCount();

  // Handle create playlist
  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) {
      toast.error(t('profile.playlists.enterName'));
      return;
    }

    setIsCreating(true);
    try {
      await createPlaylist(newPlaylistName.trim(), newPlaylistAccess, null, newPlaylistTags, newPlaylistType.type, null, newPlaylistType.kind);
      toast.success(t('profile.playlists.created'));
      setShowCreateModal(false);
      setNewPlaylistName('');
      setNewPlaylistAccess('public');
      setNewPlaylistTags([]);
      setNewPlaylistType({ type: 'video', kind: null });
      setTagInput('');
      setTimeout(() => {
        refetchPlaylists();
        queryClient.invalidateQueries(['myPlaylists', user]);
      }, 3000);
    } catch (error) {
      toast.error(t('profile.playlists.createFailed', { error: error.message }));
    } finally {
      setIsCreating(false);
    }
  };

  /* ===============================
     IN-PROGRESS UPLOAD STATE
  =============================== */
  const [inProgress, setInProgress] = useState(null);
  const pollingRef = useRef(null);
  const refetchRef = useRef(null);
  // Polling only ever stopped on a successful `count === 0`, so a failing
  // upload service (502) kept it going every 5s for as long as the page was
  // open. Give up after a few failures in a row.
  const inProgressFailuresRef = useRef(0);
  const IN_PROGRESS_MAX_FAILURES = 3;

  /* ===============================
     FETCH IN-PROGRESS UPLOADS
  =============================== */
  const fetchInProgressUploads = useCallback(async () => {
    if (!user) return;

    try {
      const res = await axios.get(
        `${UPLOAD_URL}/api/upload/in-progress`,
        {
          headers: {
            "X-Hive-Username": user,
          },
        }
      );

      const json = res.data;
      inProgressFailuresRef.current = 0;

      if (!json.success) return;

      setInProgress(json.data);

      // stop polling when done
      if (json.data.count === 0 && pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
        if (refetchRef.current) {
          refetchRef.current();
        }
      }
    } catch (err) {
      console.error(
        "In-progress fetch error:",
        err.response?.data || err.message
      );
      inProgressFailuresRef.current += 1;
      if (inProgressFailuresRef.current >= IN_PROGRESS_MAX_FAILURES && pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    }
  }, [user]);


  /* ===============================
     START POLLING ON LOAD
  =============================== */
  useEffect(() => { 
    if (!user) return;

    // Clear any existing interval first
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }

    inProgressFailuresRef.current = 0;

    // Run immediately
    fetchInProgressUploads();

    // Set up polling interval
    pollingRef.current = setInterval(() => { 
      fetchInProgressUploads(); 
    }, 5000); 

    return () => { 
      if (pollingRef.current) { 
        clearInterval(pollingRef.current); 
        pollingRef.current = null;
      } 
    };
  }, [user, fetchInProgressUploads]);


  /* ===============================
     FOLLOWERS
  =============================== */
  useEffect(() => {
    if (!user) return;
    getFollowers(user)
      .then(setFollower)
      .catch(console.error);
  }, [user]);

  /* ===============================
     VIDEO FEED (INFINITE SCROLL)
  =============================== */
  const fetchVideos = async ({ pageParam = 0 }) => {
    if (!user) {
      console.error('No user found');
      return [];
    }

    const pageSize = 20;

    try {
      // Use new reliable API endpoint with server-side pagination
      const res = await axios.get(`${MY_VIDEOS_URL}/api/my-videos`, {
        params: {
          username: user,
          limit: pageSize,
          offset: pageParam * pageSize,
          status: 'all', // Get published and scheduled videos
          sort: 'newest', // Sort by newest first
          include_unlisted: 1, // own profile: show unlisted videos (badged) so they can be re-listed
        },
        headers: {
          'Content-Type': 'application/json'
        }
      });

      const responseData = res.data?.data || {};
      const allVideos = responseData.videos || [];
      
      // Filter out "uploaded" status videos (incomplete uploads)
      const filteredVideos = allVideos.filter(video => video.status !== 'uploaded');
      
      // Attach original count for pagination logic
      filteredVideos._originalCount = allVideos.length;
      
      return filteredVideos;
    } catch (error) {
      console.error('Failed to fetch videos:', error.response?.status, error.response?.data);
      toast.error(t('profile.page.loadVideosFailed'));
      return [];
    }
  };

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["ProfilePage", user],
    queryFn: fetchVideos,
    getNextPageParam: (lastPage, allPages) => {
      // Check original count before filtering to determine if more pages exist
      const originalCount = lastPage?._originalCount || lastPage?.length || 0;
      if (!lastPage || originalCount < 20) return undefined;
      // Return the next page number
      return allPages.length;
    },
  });

  // Store refetch in ref for use in fetchInProgressUploads
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  const videos = useMemo(() => data?.pages.flat() || [], [data]);

  // ───── Scheduled posts (own profile only) ─────
  // Scheduled videos aren't on Hive yet, so they come from the checker, not the
  // my-videos API. We surface them in the Videos list at the position they will
  // occupy once live — i.e. above the published posts (their publish date is in
  // the future), newest scheduled first — each with a "Scheduled" badge. The
  // card links to the watch page in scheduled mode (see Card3 + Watch).
  const { data: scheduledData } = useQuery({
    queryKey: ["profile-scheduled-posts", user],
    queryFn: () => fetchScheduledPosts(user),
    enabled: !!user,
    staleTime: 30 * 1000,
  });

  // Community-post count for the tab header (like Playlists shows its count).
  const { data: snapCountData } = useQuery({
    queryKey: ["community-snaps-count", user],
    queryFn: () => fetchSnaps(user, 1, 1),
    enabled: !!user,
    staleTime: 60 * 1000,
  });
  const snapCount = snapCountData?.total || 0;

  // 🔐 Members-only shelf. Public and unfiltered by entitlement on purpose:
  // it exists to show non-subscribers what they are missing. The tab is hidden
  // entirely when the creator has none, so nobody sees an empty paywall pitch.
  const { data: gatedData, isLoading: isGatedLoading } = useQuery({
    queryKey: ["profile-gated", user],
    queryFn: async () =>
      (await axios.get(`${CHECKER_URL}/feeds/creator-gated/${encodeURIComponent(user)}?limit=48`)).data,
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const gatedVideos = gatedData?.videos || [];
  const hasGated = gatedVideos.length > 0;
  // Your members wall, when you show one (Memberships studio, perk `wall`).
  const { data: membershipSettings } = useMembershipSettings(user);
  const hasWall = !!membershipSettings?.perks?.wall;

  // Tips on your videos: always a tab here (this page is only ever your own
  // profile, so it's where you find out the feature exists).



  // Streams tab only exists when there's something to show — a running
  // OpenPods session, or the VOD of a finished one. Counts both.
  const { data: streamCount = 0 } = useQuery({
    queryKey: ["profile-streams-count", user],
    queryFn: async () => {
      const hangoutsApi = (import.meta.env.VITE_HANGOUTS_API_URL || '').replace(/\/$/, '');
      const [vods, rooms] = await Promise.all([
        axios
          .get(`${MY_VIDEOS_URL}/api/my-videos?username=${encodeURIComponent(user)}&limit=50&status=published&openpod=1`)
          .then((r) => r.data?.data?.videos || [])
          .catch(() => []),
        hangoutsApi
          ? fetch(`${hangoutsApi}/streams`)
              .then((r) => (r.ok ? r.json() : []))
              .then((list) => (Array.isArray(list) ? list : []).filter(
                (x) => String(x.host || '').toLowerCase() === String(user).toLowerCase(),
              ))
              .catch(() => [])
          : Promise.resolve([]),
      ]);
      return vods.length + rooms.length;
    },
    enabled: !!user,
    staleTime: 60 * 1000,
  });

  const scheduledCards = useMemo(() => {
    return (scheduledData || [])
      .map(normalizeScheduledForCard)
      .sort((a, b) => new Date(b.scheduledOn || 0) - new Date(a.scheduledOn || 0));
  }, [scheduledData]);

  // The Videos tab list: scheduled (future) on top, then the published feed.
  // Kept separate from `videos` so the on-chain batch hooks below don't try to
  // resolve content/views for posts that don't exist on Hive yet.
  const videoListItems = useMemo(
    () => [...scheduledCards, ...videos],
    [scheduledCards, videos],
  );

  // Batch fetch content data
  const { getContentForVideo } = useContentBatch(videos);

  // Batch check watch history
  const { isWatched } = useWatchHistory(videos);

  // Batch fetch view counts
  const { getViewCount } = useViewCounts(videos);

  /* ===============================
     SHORTS FEED
  =============================== */
  const fetchMyShorts = async ({ pageParam = 1 }) => {
    // Own profile: include unlisted shorts (badged) so they can be re-listed.
    const data = await fetchUserShortsWithDetails(user, pageParam, 20, true);
    return data;
  };

  const {
    data: shortsData,
    fetchNextPage: fetchNextShortsPage,
    hasNextPage: hasNextShortsPage,
    isFetchingNextPage: isFetchingNextShortsPage,
    isLoading: isShortsLoading,
  } = useInfiniteQuery({
    queryKey: ["MyShorts", user],
    queryFn: fetchMyShorts,
    getNextPageParam: (lastPage) => {
      if (lastPage?.page < lastPage?.totalPages) {
        return lastPage.page + 1;
      }
      return undefined;
    },
    // The Overview's Shorts section reads this same list. Gated on the Shorts
    // tab alone, the Overview only showed shorts after that tab had been
    // opened in the same visit, and the section vanished again on reload.
    enabled: !!user && (show === 'shorts' || show === 'overview' || !!channelQuery.trim()),
  });

  const shortsVideos = useMemo(() => (
    (shortsData?.pages || []).flatMap(page =>
      (page?.shorts || []).map(s => ({
        author: s.author,
        permlink: s.permlink,
        title: (s.heading || s.caption || s.title || '').slice(0, 80), // `## Title` first (utils/shortTitle.js)
        images: { thumbnail: s.thumbnailUrl },
        duration: 0,
        stats: {
          total_hive_reward: parseFloat(s.stats?.payout) || 0,
          num_votes: s.stats?.likes || 0,
        },
        created_at: s.createdAt,
        unlisted: s.unlisted, // Card3 shows the "Unlisted" badge
      }))
    )
  ), [shortsData?.pages]);

  /* ===============================
     SCROLL HANDLER
  =============================== */
  useEffect(() => {
    const handleScroll = () => {
      if (
        window.innerHeight + window.scrollY >=
          document.body.offsetHeight - 200
      ) {
        if (show === 'shorts' && !isFetchingNextShortsPage && hasNextShortsPage) {
          fetchNextShortsPage();
        } else if (show === 'video' && !isFetchingNextPage && hasNextPage) {
          fetchNextPage();
        }
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [show, isFetchingNextPage, hasNextPage, fetchNextPage, isFetchingNextShortsPage, hasNextShortsPage, fetchNextShortsPage]);

  const profileUrl = `${window.location.origin}/@${user}`;
  const shareProfile = async () => {
    const shareData = { title: t('profile.page.onThreeSpeak', { user }), url: profileUrl };
    try {
      if (navigator.share && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(profileUrl);
        toast.success(t('profile.page.linkCopied'));
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        await navigator.clipboard.writeText(profileUrl);
        toast.success(t('profile.page.linkCopied'));
      }
    }
  };
  const copyProfileLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      toast.success(t('profile.page.linkCopied'));
    } catch { /* clipboard blocked: nothing to do */ }
  };

  // The order of the boards (37a), no counts on the tabs (20b).
  const tabs = [
    { value: 'overview', label: t('profile.tabs.overview') },
    { value: 'video', label: t('profile.tabs.videos') },
    { value: 'shorts', label: t('profile.tabs.shorts') },
    { value: 'audio', label: t('profile.tabs.audio') },
    { value: 'playlists', label: t('profile.tabs.playlists') },
    { value: 'community', label: t('profile.tabs.community') },
    streamCount > 0 && { value: 'streams', label: t('profile.tabs.streams') },
    { value: 'supports', label: t('profile.tabs.supporters') },
    hasGated && { value: 'members', label: t('profile.tabs.members') },
    hasWall && { value: 'wall', label: t('memberships.wall.tab') },
    { value: 'curation', label: t('curation.page.title') },
    { value: 'links', label: t('profile.tabs.links') },
    { value: 'stats', label: t('profile.tabs.analytics') },
    // The comment inbox (the account menu's "Comment inbox" opens it here)
    { value: 'comments', label: t('creator.inbox.tab') },
  ].filter(Boolean);

  const uploads = inProgress?.count > 0 ? inProgress.videos : [];
  const newestUploadMin = uploads.length
    ? Math.min(...uploads.map((v) => Number(v.elapsed_minutes) || 0))
    : 0;

  return (
    <div className="profile-page-container">
      {/* Podcast / RSS feed for the channel, the same feed public profiles
          (UserProfilePage) advertise. Hive accounts only: an off-chain account
          has no feed. */}
      {user && (
        <link
          rel="alternate"
          type="application/rss+xml"
          title={t('profile.page.onThreeSpeak', { user })}
          href={`${window.location.origin}/rss/${user}.xml`}
        />
      )}
      {/* ================= PROFILE HEADER ================= */}
      <ProfileHeader
        username={user}
        name={user}
        fetchBio
        showHandle
        meta={<ProfileStats username={user} followers={follower?.follower_count} onFollowersClick={() => setShow("follower")} />}
        refreshKey={profileRefreshKey}
        onAvatarClick={() => setEditProfileOpen(true)}
        badges={
          <>
            {/* Hive/PeakD badges take the first line; ours wrap underneath.
                This page is only ever the signed-in user's own profile, so the
                arrange controls always apply. */}
            <HiveBadges username={user} canArrange />
            <div className="own-badges">
              <LeaderboardBadges username={user} />
            </div>
          </>
        }
        aside={
          // Linked channels, with "link a profile" as a + tile at the end.
          <div className="social-links-aside">
            <SocialLinks
              hiveUsername={user}
              refreshKey={socialLinksRefreshKey}
              canDelete
              column
              onChange={() => setSocialLinksRefreshKey((k) => k + 1)}
            />
            <button
              type="button"
              className="social-links__add"
              onClick={() => setShowSocialLinkModal(true)}
              title={`${t('profile.page.addProfile')}: ${t('profile.page.linkExternalTitle')}`}
              aria-label={t('profile.page.addProfile')}
            >
              <Icon name="add_link" size={18} />
            </button>
          </div>
        }
        nameActions={
          <>
            {/* Edit mode for the Overview's layout (ProfileOverview): the big
                button on your own channel. Secondary, so the red stays free for
                the empty tabs' upload buttons on the same screen. */}
            <Button
              variant="secondary"
              size={64}
              className="ph-follow"
              onClick={() => { selectTab('overview'); requestLayoutEdit(); }}
              title={t('profile.layout.customize')}
              trailing={<Icon name="dashboard_customize" size={24} />}
            >
              {t('profile.layout.customize')}
            </Button>
            <ProfileTile
              icon="edit"
              label={t('common.actions.edit')}
              title={t('profile.page.editTitle')}
              onClick={() => setEditProfileOpen(true)}
            />
            <ProfileTile icon="ios_share" label={t('common.actions.share')} onClick={shareProfile} />
            <ProfileMoreMenu
              title={t('profile.page.more')}
              items={[
                { icon: 'link', label: t('profile.page.copyProfileLink'), onClick: copyProfileLink },
                // Wallet left the tab row for "Search this channel" (20b).
                { icon: 'account_balance_wallet', label: t('common.nav.wallet'), onClick: () => navigate(`/wallet/${user}`) },
                { icon: 'rss_feed', label: t('profile.page.podcastFeed'), href: `/rss/${user}.xml`, external: true, title: t('profile.page.podcastFeedTitle', { user }), hidden: !user },
                { icon: 'add_link', label: t('profile.page.linkExternalTitle'), onClick: () => setShowSocialLinkModal(true) },
                // Your Hive galaxy, same entry as on public profiles (UserProfilePage).
                { icon: 'hub', label: t('galaxy.profileButton', { user }), href: `/galaxy/${user}`, hidden: !galaxyFits || !user },
              ]}
            />
          </>
        }
      />

      {/* Pending collab invites to this channel (lib/collabs.js). */}
      {user && <CollabInvites user={user} />}

      {/* ================= TABS ================= */}
      <ProfileTabs
        tabs={tabs}
        value={show}
        onChange={(v) => selectTab(v)}
        label={t('profile.layout.title')}
        search={<ProfileSearch value={channelQuery} onChange={setChannelQuery} />}
      />

      {/* Uploads still encoding (37a): one card, a cyan spinner and a bar each. */}
      {uploads.length > 0 && (
        <div className="active-renders v2-card r20 is-dense" role="status">
          <div className="active-renders__head">
            <Icon name="progress_activity" size={24} className="v2-spin active-renders__spin" />
            <div>
              <b>{t('profile.uploads.processing')}</b>
              <span>{t('profile.uploads.minAgo', { count: newestUploadMin })}</span>
            </div>
          </div>
          {uploads.map(video => {
            const progress = Number(video.progress_percent).toFixed(2);
            return (
              <div key={video.video_id} className="render-card">
                <div className="render-card__line">
                  <b className="render-card__title">{video.title}</b>
                  <span className="render-card__pct">{progress}%</span>
                </div>
                <Progress value={Number(progress)} tone="cyan" thin label={video.title} />
                <div className="render-card__meta">
                  <span className="status">{video.status_label}</span>
                  <span>{t('profile.uploads.minAgo', { count: video.elapsed_minutes })}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ================= VIDEO LIST / PLAYLISTS ================= */}
      <div className="container-video">
        {channelQuery.trim() ? (
          <ProfileSearchResults
            query={channelQuery}
            videos={videoListItems}
            shorts={shortsVideos}
            hasMore={!!hasNextPage || !!hasNextShortsPage}
            loadingMore={isFetchingNextPage || isFetchingNextShortsPage}
            onMore={() => {
              if (hasNextPage) fetchNextPage();
              if (hasNextShortsPage) fetchNextShortsPage();
            }}
            getContentForVideo={getContentForVideo}
            isWatched={isWatched}
            getViewCount={getViewCount}
            username={user}
          />
        ) : show === "overview" ? (
          <ProfileOverview
            username={user}
            /* /profile IS the signed-in user's own profile, and /p/<self>
               redirects here, so this is unconditionally true. Without it
               ChannelTrailer defaulted to isOwnProfile=false and swallowed the
               "Add a channel trailer" prompt, leaving the feature undiscoverable
               for anyone who hadn't already set one. */
            isOwnProfile
            videos={videoListItems}
            shorts={shortsVideos}
            playlists={playlists}
            snapCount={snapCount}
            onOpenTab={selectTab}
            videosLoading={isLoading}
            shortsLoading={isShortsLoading}
            getContentForVideo={getContentForVideo}
            isWatched={isWatched}
            getViewCount={getViewCount}
          />
        ) : show === "video" ? (
          <>
            {/* A live stream comes first, ahead of the videos. */}
            <ProfileLiveNow user={user} />
            <UpcomingPremieres owner={user} />
            {isLoading ? (
              <CardSkeleton count={6} />
            ) : videoListItems.length === 0 ? (
              <ProfileEmptyState kind="video" isOwnProfile username={user} />
            ) : (
              <Card3 windowed videos={videoListItems} loading={isFetchingNextPage} getContentForVideo={getContentForVideo} isWatched={isWatched} getViewCount={getViewCount} hideAuthor />
            )}
          </>
        ) : show === "shorts" ? (
          isShortsLoading ? (
            <CardSkeleton count={8} shorts />
          ) : shortsVideos.length === 0 ? (
            <ProfileEmptyState kind="shorts" isOwnProfile username={user} />
          ) : (
            <Card3 windowed videos={shortsVideos} loading={isFetchingNextShortsPage} linkPrefix="/shorts" linkQuery={`&user=${user}`} getViewCount={getViewCount} shortsGrid />
          )
        ) : show === "wall" ? (
          <MembersWall channel={user} />
        ) : show === "members" ? (
          isGatedLoading ? (
            <CardSkeleton count={6} />
          ) : (
            <Card3 videos={gatedVideos} getViewCount={getViewCount} hideAuthor />
          )
        ) : show === "audio" ? (
          <UserAudioList user={user} isOwnProfile />
        ) : show === "supports" ? (
          <SupportersList user={user} isOwnProfile />
        ) : show === "streams" ? (
          <ProfileStreams user={user} getViewCount={getViewCount} />
        ) : show === "community" ? (
          <CommunitySnaps user={user} canPost={!!user} targetPermlink={targetSnap} openComments={openSnapComments} />
        ) : show === "links" ? (
          <SpotlightEditor username={user} />
        ) : show === "stats" ? (
          <CreatorStats user={user} />
        ) : show === "comments" ? (
          <React.Suspense fallback={<BarLoader />}><CommentInbox user={user} /></React.Suspense>
        ) : show === "curation" ? (
          <div className="watched-view-container curation-page is-tab">
            <React.Suspense fallback={<BarLoader />}><CurationView user={user} withSub /></React.Suspense>
          </div>
        ) : show === "playlists" ? (
          <>
            <div className="profile-tab-actions">
              <Button variant="secondary" icon="playlist_add" onClick={() => setShowCreateModal(true)}>
                {t('profile.playlists.create')}
              </Button>
            </div>
            {playlistsLoading && watchedCountLoading ? (
              <PlaylistCardSkeleton />
            ) : (
              <>
                {/* Watch Later and Watched lead the same grid as the rest (28d). */}
                {playlists.filter(p => p.name !== WATCH_LATER_NAME).length === 0 && watchedCount === 0 && !playlists.find(p => p.name === WATCH_LATER_NAME) ? (
                  <ProfileEmptyState
                    kind="playlists"
                    isOwnProfile
                    username={user}
                    onAction={() => setShowCreateModal(true)}
                  />
                ) : (
                  <PlaylistCard
                    playlists={playlists.filter(p => p.name !== WATCH_LATER_NAME)}
                    loading={playlistsLoading}
                    showPrivacyBadge={true}
                    leading={(
                      <>
                        {playlists.find(p => p.name === WATCH_LATER_NAME) && (
                          <WatchLaterPlaylistCard
                            playlist={playlists.find(p => p.name === WATCH_LATER_NAME)}
                            username={user}
                          />
                        )}
                        {watchedCount > 0 && (
                          <WatchedPlaylistCard count={watchedCount} username={user} />
                        )}
                      </>
                    )}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <Follower count={follower} username={user} />
        )}
      </div>

      {/* Create playlist: the shared v2 dialog (a bottom sheet on phones). */}
      <Dialog
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        dismissible={!isCreating}
        title={t('profile.playlists.modalTitle')}
        closeLabel={t('common.actions.close')}
        className="create-playlist-dialog"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)} disabled={isCreating}>
              {t('common.actions.cancel')}
            </Button>
            <Button variant="primary" onClick={handleCreatePlaylist} disabled={isCreating} loading={isCreating} trailing="check">
              {isCreating ? t('profile.playlists.creating') : t('profile.playlists.create')}
            </Button>
          </>
        }
      >
        <Field
          label={t('profile.playlists.nameLabel')}
          value={newPlaylistName}
          onChange={(e) => setNewPlaylistName(e.target.value)}
          placeholder={t('profile.playlists.namePlaceholder')}
          autoFocus
        />
        <div className="v2-field">
          <span className="v2-eyebrow">{t('profile.playlists.visibility')}</span>
          <Segmented
            options={[
              { value: 'public', label: t('profile.playlists.public'), icon: 'public' },
              { value: 'private', label: t('profile.playlists.private'), icon: 'lock' },
            ]}
            value={newPlaylistAccess}
            onChange={setNewPlaylistAccess}
            label={t('profile.playlists.visibility')}
          />
        </div>
        <PlaylistTypePicker groupClass="v2-seg is-block pl-type-seg" btnClass="v2-seg__opt h32" labelClass="v2-eyebrow" iconSize={16} type={newPlaylistType.type} kind={newPlaylistType.kind} onChange={setNewPlaylistType} disabled={isCreating} />
        <Field label={t('profile.playlists.tags')} id="create-playlist-tags">
          <div className="pl-tags v2-input">
            {newPlaylistTags.map((tag) => (
              <span key={tag} className="v2-chip h28 pl-tags__chip">
                {tag}
                <button
                  type="button"
                  className="pl-tags__x"
                  aria-label={`${t('common.actions.remove')} ${tag}`}
                  onClick={() => setNewPlaylistTags(prev => prev.filter(x => x !== tag))}
                >
                  <Icon name="close" size={14} />
                </button>
              </span>
            ))}
            <input
              id="create-playlist-tags"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && tagInput.trim()) {
                  e.preventDefault();
                  const tag = tagInput.trim().toLowerCase().replace(/,/g, '');
                  if (tag && !newPlaylistTags.includes(tag)) {
                    setNewPlaylistTags(prev => [...prev, tag]);
                  }
                  setTagInput('');
                } else if (e.key === 'Backspace' && !tagInput && newPlaylistTags.length > 0) {
                  setNewPlaylistTags(prev => prev.slice(0, -1));
                }
              }}
              placeholder={newPlaylistTags.length === 0 ? t('profile.playlists.tagPlaceholder') : t('profile.playlists.tagMore')}
            />
          </div>
        </Field>
      </Dialog>

      <AddSocialLink_modal
        isOpen={showSocialLinkModal}
        onClose={() => setShowSocialLinkModal(false)}
        hiveUsername={user}
        onChange={() => setSocialLinksRefreshKey((k) => k + 1)}
      />

      <EditVideoHintModal
        isOpen={showEditHint}
        onClose={() => setShowEditHint(false)}
      />

      <ProfileEditModal
        open={editProfileOpen}
        username={user}
        onClose={() => setEditProfileOpen(false)}
        onSaved={() => setProfileRefreshKey((k) => k + 1)}
      />
    </div>
  );
}

export default ProfilePage;