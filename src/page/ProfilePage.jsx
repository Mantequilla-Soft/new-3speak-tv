import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useTranslation, Trans } from "react-i18next";
import { toastIn } from '../utils/toast';
import { useAppStore } from "../lib/store";
import { getFollowers, getRelationshipBetweenAccounts, isAccountValid } from "../hive-api/api";
import { followWithAioha } from "../hive-api/aioha";
import { fetchUserShortsWithDetails } from "../hive-api/hiveApi";
// Aliased: `isCreatorHidden` below is the viewer's PERSONAL "not interested"
// hide state. This one is the moderation check.
import { isCreatorHidden as isModeratedCreatorHidden } from "../utils/hiddenCreators";
import { getHidden, hideCreator, unhideCreator, refreshRailsAfterHide } from "../utils/userFilters";
import { MY_VIDEOS_URL, CHECKER_URL, UPLOAD_URL } from "../utils/config";
import { ownDataHeaders } from "../utils/ownDataHeaders";
import { fetchScheduledPosts, normalizeScheduledForCard } from "../utils/scheduledPosts";
import { createPlaylist } from "../utils/playlistOperations";
import { fetchSnaps } from "../lib/snaps";
import { useSupporters, useSupported } from "../lib/supports";
import { requestLayoutEdit } from "../lib/profileLayout";

import { useContentBatch } from "../hooks/useContentBatch";
import { useWatchHistory } from "../hooks/useWatchHistory";
import useViewCounts from "../hooks/useViewCounts";
import useGalaxyFits from "../hooks/useGalaxyFits";
import { useOpenChat } from "../hooks/useOpenChat";
import { useMyPlaylists } from "../hooks/useMyPlaylists";
import { useUserPlaylists } from "../hooks/useUserPlaylists";
import { useWatchedVideosCount } from "../hooks/useWatchedVideos";
import { useMembershipSettings } from "../hooks/useMemberships";

import Card3 from "../components/Cards/Card3";
import CardSkeleton from "../components/Cards/CardSkeleton";
import PlaylistCard, { PlaylistCardSkeleton } from "../components/Cards/PlaylistCard";
import WatchedPlaylistCard from "../components/Cards/WatchedPlaylistCard";
import WatchLaterPlaylistCard from "../components/Cards/WatchLaterPlaylistCard";
import BarLoader from "../components/Loader/BarLoader";
import CreatorStats from "../components/CreatorStats/CreatorStats";
import Follower from "../components/Userprofilepage/Follower";
import CommunitySnaps from "../components/Userprofilepage/CommunitySnaps";
import UserAudioList from "../components/Userprofilepage/UserAudioList";
import SocialLinks from "../components/Userprofilepage/SocialLinks";
import ProfileStreams, { ProfileLiveNow } from "../components/Userprofilepage/ProfileStreams";
import ProfileOverview from "../components/Userprofilepage/ProfileOverview";
import ProfileEmptyState from "../components/Userprofilepage/ProfileEmptyState";
import ProfileSkeleton from "../components/Userprofilepage/ProfileSkeleton";
import { useLinksPageHref } from "../components/Userprofilepage/useLinksPageHref";
import { ProfileTile, ProfileMoreMenu, ProfileTabs, ProfileChips, ChannelSort, ProfileSearch, ProfileSearchResults } from "../components/Userprofilepage/ProfileActions";
import { parseProfileTab, buildProfileTabs, profileViewForTab, profileTabParam, profileGroupOf } from "../components/Userprofilepage/profileTabs";
import { channelSortFor } from "../lib/channelSort";
import SpotlightEditor from "../components/Spotlight/SpotlightEditor";
import LeaderboardBadges from "../components/LeaderboardBadges/LeaderboardBadges";
import SupportersList from "../components/Supporters/SupportersList";
import PointsSupporters from "../components/Supporters/PointsSupporters";
import HiveBadges from "../components/HiveBadges/HiveBadges";
import UpcomingPremieres from "../components/Premiere/UpcomingPremieres";
import ChannelSeries from "../components/Episodes/ChannelSeries";
import { SOCIAL_LINKS_CHANGED } from "../components/modal/AddSocialLink_modal";
import ReportModal, { isReported } from "../components/modal/ReportModal";
import TipModal from "../components/tip-reward/TipModal";
import PlaylistTypePicker from "../components/PlaylistTypePicker/PlaylistTypePicker";
import ProfileHeader from "../components/ProfileHeader/ProfileHeader";
import ProfileStats from "../components/ProfileHeader/ProfileStats";
import CollabInvites from "../components/Collabs/CollabInvites";
import ProfileEditModal from "../components/WelcomePrompt/ProfileEditModal";
import NotifyLevelButton from "../components/NotifyLevel/NotifyLevelButton";
import JoinMembershipButton from "../components/memberships/JoinMembershipButton";
import MembersWall from "../components/memberships/MembersWall";
import ShopDialog from "../components/Shop/ShopDialog";
import { usePointsInfo, usePointsShop } from "../components/Wallet/channelPoints";
import { Button, Dialog, Field, Segmented, Progress, EmptyState } from "../components/v2/ui";
import useAccountMoments from "../components/Moments/useAccountMoments";
import { Icon } from "../components/v2/Icon";
import "./ProfilePage.scss";
import { blockIfMaintenance } from "../lib/uploadsPaused";

// Lazy: the inbox carries the video-reply recorder (tus upload), which no other tab needs.
const CommentInbox = React.lazy(() => import("../components/CommentInbox/CommentInbox"));
const AccountMoments = React.lazy(() => import("../components/Moments/AccountMoments"));
const CurationView = React.lazy(() => import("./Curation").then((m) => ({ default: m.CurationView })));

// Every toast from this module is headed "Profile"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Profile');

// Reserved playlist name for Watch Later
const WATCH_LATER_NAME = 'Watch Later';

// Uploads per page of the Content tab's video list.
const PAGE_SIZE = 20;

// Stats are the owner's, except these admins who can view any channel's.
const STATS_ADMINS = ['tibfox', 'badadib'];

// The in-progress uploads poll stopped only on a successful `count === 0`, so a
// failing upload service (502) kept it going every 5s for as long as the page
// was open. It gives up after a few failures in a row.
const IN_PROGRESS_MAX_FAILURES = 3;

/**
 * A channel page: the signed-in user's own (/profile, `isOwn`) and everyone
 * else's (/@user, /p/:user, through Incubation/ProfileRouter). One page, so the
 * two cannot drift apart; what only the owner gets (Edit profile, uploads still
 * encoding, scheduled and unlisted posts, private playlists, Create playlist,
 * the "+" social link tile, collab invites, Links) renders only when `isOwn`,
 * and what only a visitor gets (Follow, Tip, Message, Hide, Report, the 404 and
 * moderated states) only when not.
 *
 * `user` comes as a prop on /@user (App.jsx parses it: the router cannot match a
 * segment that starts with "@"), else from the /p/:user route; none on /profile.
 * A visitor's URL naming your own channel moves to /profile.
 */
function ProfilePage({ user: userProp }) {
  const { t } = useTranslation();
  const galaxyFits = useGalaxyFits(); // the galaxy is desktop only
  const { user: routeUser } = useParams();
  const { user: authenticatedUser, authenticated } = useAppStore();
  const incubationHandle = useAppStore((st) => st.incubationHandle);
  const navigate = useNavigate();
  const openChat = useOpenChat();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  // The channel the URL names, if any; /profile names none and is your own.
  const channel = userProp || routeUser || null;
  const isOwn = !channel || (!!authenticatedUser && authenticatedUser.toLowerCase() === channel.toLowerCase());
  const user = isOwn ? authenticatedUser : channel;

  // The creator's links page, on a visitor's narrow screen (useLinksPageHref).
  const linksHref = useLinksPageHref(isOwn ? null : user);
  const canSeeStats = isOwn || STATS_ADMINS.includes(authenticatedUser?.toLowerCase());

  const [follower, setFollower] = useState(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  // "Search this channel" (20b): filters the uploads this page has loaded.
  // Tied to the profile it was typed on, so another channel starts empty.
  const [search, setSearch] = useState({ user: null, q: '' });
  const channelQuery = search.user === user ? search.q : '';
  const setChannelQuery = (q) => setSearch({ user, q });

  // The view on screen, from ?tab= (components/Userprofilepage/profileTabs).
  // Overview is the landing tab: it shows what KIND of channel this is before
  // dropping anyone into one endless list.
  const [show, setShow] = useState(() => parseProfileTab(searchParams.get('tab')));
  // Keep it in sync with the URL (back/forward, the account menu, sidebar links).
  useEffect(() => {
    setShow(parseProfileTab(searchParams.get('tab')));
  }, [searchParams]);

  // Switch tab AND reflect it in the URL so browser back-navigation
  // (e.g. returning from an opened short/playlist) lands on the same tab.
  // `permlink`/`opts` are the Overview page's community cards routing to one
  // specific snap (`opts.openComments` additionally opens + focuses its thread);
  // see ProfileOverview's openCommunityTab and SnapCard's onOpenTab.
  const selectTab = useCallback((tab, permlink, opts) => {
    setShow(tab);
    setSearch((sr) => (sr.q ? { ...sr, q: '' } : sr));
    const params = new URLSearchParams();
    if (tab && tab !== 'overview') params.set('tab', profileTabParam(tab));
    if (permlink) params.set('snap', permlink);
    if (opts?.openComments) params.set('comments', '1');
    // The Content tab's order stays while moving between its chips.
    const sortNow = new URLSearchParams(location.search).get('sort');
    if (sortNow && profileGroupOf(tab) === 'content') params.set('sort', sortNow);
    const q = params.toString() ? `?${params.toString()}` : '';
    navigate(`${location.pathname}${q}`, { replace: true });
  }, [navigate, location.pathname, location.search]);

  // The Content tab's order (lib/channelSort.js): `?sort=`, newest first by
  // default; every other tab, the Overview included, is newest first.
  const channelSort = channelSortFor(show, searchParams.get('sort'));
  const setChannelSort = (next) => {
    const params = new URLSearchParams(location.search);
    if (!next || next === 'newest') params.delete('sort');
    else params.set('sort', next);
    const q = params.toString() ? `?${params.toString()}` : '';
    navigate(`${location.pathname}${q}`, { replace: true });
  };
  const videoSort = show === 'video' ? channelSort : 'newest';
  const shortsSort = show === 'shorts' ? channelSort : 'newest';

  // The specific snap an Overview card routed here for (if any).
  const targetSnap = searchParams.get('snap') || null;
  const openSnapComments = searchParams.get('comments') === '1';

  // Your own channel under a visitor's URL: /profile is the same page. Carry
  // the WHOLE query through, not just `tab`: the Overview page's community
  // cards also pass `snap`/`comments`.
  useEffect(() => {
    if (!channel || !isOwn) return;
    const qs = searchParams.toString();
    navigate(qs ? `/profile?${qs}` : '/profile', { replace: true });
  }, [channel, isOwn, navigate, searchParams]);

  /* ===============================
     OWNER: DIALOGS
  =============================== */
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistAccess, setNewPlaylistAccess] = useState('public');
  const [newPlaylistTags, setNewPlaylistTags] = useState([]);
  const [newPlaylistType, setNewPlaylistType] = useState({ type: 'video', kind: null });
  const [tagInput, setTagInput] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [socialLinksRefreshKey, setSocialLinksRefreshKey] = useState(0);
  // Links added or removed in Edit profile's Links & payouts while this page is open.
  useEffect(() => {
    const bump = () => setSocialLinksRefreshKey((k) => k + 1);
    window.addEventListener(SOCIAL_LINKS_CHANGED, bump);
    return () => window.removeEventListener(SOCIAL_LINKS_CHANGED, bump);
  }, []);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  // 'links': Edit profile opened at Links & payouts (the "+" tile, ?edit=links).
  const [editSection, setEditSection] = useState(null);
  const openEditProfile = (section = null) => { setEditSection(section); setEditProfileOpen(true); };
  // Bumped after a profile save so the header re-reads the bio from Hive.
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);

  // The Share menu's Playlist entry lands here with ?create=playlist: open the
  // create modal, then drop the param so a reload doesn't reopen it.
  useEffect(() => {
    if (!isOwn || searchParams.get('create') !== 'playlist') return;
    navigate('/profile?tab=playlists', { replace: true });
    // Paused for maintenance (lib/uploadsPaused.jsx): the popup instead.
    blockIfMaintenance().then((stop) => { if (!stop) setShowCreateModal(true); });
  }, [isOwn, searchParams, navigate]);

  // Settings' "Links and payouts are now in Edit profile" lands here with
  // ?edit=links: open Edit profile at that section, then drop the param.
  useEffect(() => {
    if (!isOwn || channel || searchParams.get('edit') !== 'links') return;
    openEditProfile('links');
    const rest = new URLSearchParams(searchParams);
    rest.delete('edit');
    const qs = rest.toString();
    navigate(qs ? `/profile?${qs}` : '/profile', { replace: true });
  }, [isOwn, channel, searchParams, navigate]);

  /* ===============================
     VISITOR: DIALOGS
  =============================== */
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isTipModalOpen, setIsTipModalOpen] = useState(false);
  // The notification level dialog, opened from More.
  const [notifyOpen, setNotifyOpen] = useState(false);
  // Ask this creator for a video with points (the points shop's request tab).
  const [requestOpen, setRequestOpen] = useState(false);
  const myPoints = usePointsInfo(!isOwn && authenticated ? authenticatedUser : null);
  const pointsShop = usePointsShop(!!myPoints);

  /* ===============================
     PLAYLISTS
  =============================== */
  // Yours: all of them (public and private), Watch Later and Watched first.
  // Someone else's: only their public ones.
  const myPlaylistsQuery = useMyPlaylists({ enabled: isOwn && !!authenticatedUser });
  const userPlaylistsQuery = useUserPlaylists(isOwn ? null : user);
  const { data: playlists = [], isLoading: playlistsLoading, error: playlistsError, refetch: refetchPlaylists } =
    isOwn ? myPlaylistsQuery : userPlaylistsQuery;
  const { data: watchedCount = 0, isLoading: watchedCountLoading } = useWatchedVideosCount(isOwn);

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
     OWNER: UPLOADS STILL ENCODING
  =============================== */
  const [inProgress, setInProgress] = useState(null);
  const pollingRef = useRef(null);
  const refetchRef = useRef(null);
  const inProgressFailuresRef = useRef(0);

  const fetchInProgressUploads = useCallback(async () => {
    if (!user || !isOwn) return;

    try {
      const res = await axios.get(`${UPLOAD_URL}/api/upload/in-progress`, {
        headers: { "X-Hive-Username": user },
      });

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
      console.error("In-progress fetch error:", err.response?.data || err.message);
      inProgressFailuresRef.current += 1;
      if (inProgressFailuresRef.current >= IN_PROGRESS_MAX_FAILURES && pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    }
  }, [user, isOwn]);

  // Poll from load; a visitor never does.
  useEffect(() => {
    if (!user || !isOwn) return undefined;

    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    inProgressFailuresRef.current = 0;

    fetchInProgressUploads();
    pollingRef.current = setInterval(() => {
      fetchInProgressUploads();
    }, 5000);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [user, isOwn, fetchInProgressUploads]);

  /* ===============================
     FOLLOWERS, FOLLOW
  =============================== */
  const loadFollowers = useCallback((name) => {
    getFollowers(name).then(setFollower).catch(console.error);
  }, []);
  useEffect(() => {
    if (user) loadFollowers(user);
  }, [user, loadFollowers]);

  // Does the visitor follow this channel?
  useEffect(() => {
    if (isOwn || !authenticated || !authenticatedUser || !user) return;
    getRelationshipBetweenAccounts(authenticatedUser, user).then((rel) => {
      if (rel) setIsFollowing(rel.follows);
    });
  }, [isOwn, authenticated, authenticatedUser, user]);

  // The same question for someone with no Hive account. Their follows are
  // stored off-chain, so the on-chain relationship above is always "no" for
  // them and the button came back saying Follow on every reload, including
  // for creators they had already followed.
  useEffect(() => {
    if (isOwn || !incubationHandle || !user) return undefined;
    let alive = true;
    import('../lib/incubation')
      .then((m) => m.fetchMyIncubationFollows())
      .then((d) => {
        if (!alive) return;
        const target = String(user).toLowerCase();
        setIsFollowing((d.items || []).some((f) => String(f.following).toLowerCase() === target));
      })
      .catch(() => { /* the button still works; it just starts unfollowed */ });
    return () => { alive = false; };
  }, [isOwn, incubationHandle, user]);

  const handleFollowToggle = async () => {
    // Follow is the point of a profile, so the button shows to signed-out
    // visitors too; it just asks them to sign in (same as AuthorBadge).
    if (!authenticated) {
      toast.error(t('profile.follow.loginRequired'));
      return;
    }
    if (followLoading) return;
    setFollowLoading(true);
    try {
      await followWithAioha(user, !isFollowing);
      setIsFollowing(!isFollowing);
      loadFollowers(user);
      toast.success(isFollowing ? t('profile.follow.unfollowed', { user }) : t('profile.follow.nowFollowing', { user }));
    } catch (err) {
      console.error('Follow error:', err);
      toast.error(t('profile.follow.actionFailed', { error: err.message || t('profile.follow.unknownError') }));
    } finally {
      setFollowLoading(false);
    }
  };

  /* ===============================
     VISITOR: "DON'T SHOW THIS CREATOR"
  =============================== */
  // The same suppression as the card's More menu.
  const [hideLoading, setHideLoading] = useState(false);
  const { data: hiddenData } = useQuery({
    queryKey: ['hidden-creators', authenticatedUser],
    queryFn: () => getHidden(authenticatedUser),
    enabled: !!authenticatedUser && !isOwn,
    staleTime: 5 * 60 * 1000,
  });
  const isCreatorHidden = !!hiddenData?.creators?.some(
    (c) => String(c.creator).toLowerCase() === String(user).toLowerCase()
  );

  const handleHideToggle = useCallback(async () => {
    if (!authenticatedUser || !user || isOwn) return;
    setHideLoading(true);
    const ok = isCreatorHidden
      ? await unhideCreator(authenticatedUser, user)
      : await hideCreator(authenticatedUser, user);
    setHideLoading(false);
    if (!ok) {
      toast.error(t('profile.page.hideUpdateFailed'));
      return;
    }
    // Refresh the toggle itself, then every feed that filters on it.
    await queryClient.invalidateQueries({ queryKey: ['hidden-creators', authenticatedUser] });
    ['discover-grouped', 'trending-grouped', 'newcontent-grouped', 'promoted-grouped',
      'home-grouped', 'follow-feed', 'trending', 'shorts', 'interests-grouped'].forEach((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }));
    // ...and their shorts, audio and playlists on every other rail.
    refreshRailsAfterHide(queryClient);

    toast.success(
      isCreatorHidden
        ? t('profile.page.unhiddenToast', { user })
        : t('profile.page.hiddenToast', { user }),
      {
        action: {
          label: t('profile.snaps.undo'),
          onClick: async () => {
            if (isCreatorHidden) await hideCreator(authenticatedUser, user);
            else await unhideCreator(authenticatedUser, user);
            queryClient.invalidateQueries({ queryKey: ['hidden-creators', authenticatedUser] });
          },
        },
      }
    );
  }, [authenticatedUser, user, isOwn, isCreatorHidden, queryClient, t]);

  /* ===============================
     VISITOR: DOES THE CHANNEL EXIST, IS IT MODERATED
  =============================== */
  const [userExists, setUserExists] = useState(null); // null = loading, true/false = result
  useEffect(() => {
    if (!user || isOwn) return;
    setUserExists(null);
    isAccountValid(user).then(setUserExists);
  }, [user, isOwn]);

  // Hidden (moderated) creator: their whole profile is replaced with a
  // "not available" state. Only for OTHER users: your own URL moves to /profile
  // above, and self-moderation is handled by the app-level gate. Fails open
  // (shows the profile) on any check error.
  const [isHiddenProfile, setIsHiddenProfile] = useState(false);
  useEffect(() => {
    if (!user || isOwn) { setIsHiddenProfile(false); return undefined; }
    let alive = true;
    isModeratedCreatorHidden(user).then((h) => { if (alive) setIsHiddenProfile(h); });
    return () => { alive = false; };
  }, [user, isOwn]);

  /* ===============================
     VIDEO LIST (INFINITE SCROLL)
  =============================== */
  // Yours also lists unlisted videos (badged, so they can be re-listed) and
  // every status but unfinished uploads; someone else's only what is published.
  // Separate cache keys: DraftStudio refreshes yours by ['ProfilePage', user].
  const fetchVideos = async ({ pageParam = 0 }) => {
    if (!user) return [];
    try {
      const res = await axios.get(`${MY_VIDEOS_URL}/api/my-videos`, {
        params: {
          username: user,
          limit: PAGE_SIZE,
          offset: pageParam * PAGE_SIZE,
          status: isOwn ? 'all' : 'published',
          // Sorted over the whole channel by the checker, so later pages continue it.
          sort: videoSort,
          ...(isOwn ? { include_unlisted: 1 } : {}),
        },
        // Your own view goes with your session vouch: the checker shows unlisted
        // and unfinished uploads to their owner only.
        ...(isOwn ? { headers: await ownDataHeaders(user) } : {}),
      });
      const allVideos = res.data?.data?.videos || [];
      // "uploaded" = an upload that never finished.
      const filtered = allVideos.filter((video) => video.status !== 'uploaded');
      // The page's size before that filter decides whether there is another.
      filtered._originalCount = allVideos.length;
      return filtered;
    } catch (error) {
      if (!isOwn) throw error;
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
    // Newest first keeps the key DraftStudio refreshes (['ProfilePage', user]);
    // another order adds itself as an object, apart from DraftStudio's filters.
    queryKey: videoSort === 'newest'
      ? [isOwn ? "ProfilePage" : "UserProfilePage", user]
      : [isOwn ? "ProfilePage" : "UserProfilePage", user, { sort: videoSort }],
    queryFn: fetchVideos,
    getNextPageParam: (lastPage, allPages) => {
      const originalCount = lastPage?._originalCount ?? lastPage?.length ?? 0;
      if (!lastPage || originalCount < PAGE_SIZE) return undefined;
      return allPages.length;
    },
  });

  // The in-progress poll refetches the list once the last upload is done.
  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  const videos = useMemo(() => data?.pages.flat() || [], [data]);

  // ───── Scheduled posts (yours only) ─────
  // Scheduled videos aren't on Hive yet, so they come from the checker, not the
  // my-videos API. They lead the Videos list at the position they will occupy
  // once live, i.e. above the published posts, newest scheduled first, each
  // with a "Scheduled" badge. The card links to the watch page in scheduled
  // mode (see Card3 + Watch).
  const { data: scheduledData } = useQuery({
    queryKey: ["profile-scheduled-posts", user],
    queryFn: () => fetchScheduledPosts(user),
    enabled: !!user && isOwn,
    staleTime: 30 * 1000,
  });
  const scheduledCards = useMemo(() => {
    if (!isOwn) return [];
    return (scheduledData || [])
      .map(normalizeScheduledForCard)
      .sort((a, b) => new Date(b.scheduledOn || 0) - new Date(a.scheduledOn || 0));
  }, [scheduledData, isOwn]);

  // The Videos list: scheduled (future) on top, then the published feed. Kept
  // apart from `videos` so the on-chain batch hooks below don't try to resolve
  // content/views for posts that don't exist on Hive yet.
  // Only newest first: in any other order they would have no place.
  const videoListItems = useMemo(
    () => (scheduledCards.length && videoSort === 'newest' ? [...scheduledCards, ...videos] : videos),
    [scheduledCards, videos, videoSort],
  );

  const { getContentForVideo } = useContentBatch(videos);
  const { isWatched } = useWatchHistory(videos);
  const { getViewCount } = useViewCounts(videos);

  // Community-post count for the Overview.
  const { data: snapCountData } = useQuery({
    queryKey: ["community-snaps-count", user],
    queryFn: () => fetchSnaps(user, 1, 1),
    enabled: !!user && user !== 'unknown',
    staleTime: 60 * 1000,
  });
  const snapCount = snapCountData?.total || 0;

  // 🔐 Members-only shelf. Public and unfiltered by entitlement on purpose:
  // it exists to show non-subscribers what they are missing. The chip is hidden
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
  // Channel memberships: the members wall chip, when the creator shows one.
  const { data: membershipSettings } = useMembershipSettings(user);
  const hasWall = !!membershipSettings?.perks?.wall;

  // Tips on this creator's videos (the `supports` tab, not the 🔒 `members`
  // shelf above), and tips this channel SENT (its Given sub-tab). The tab shows
  // once there is one, and always to the owner so they find the feature.
  const { data: supportersData } = useSupporters(isOwn ? null : user);
  const { data: supportedData } = useSupported(isOwn ? null : user);
  const hasSupports = isOwn || (supportersData?.total || 0) > 0 || (supportedData?.total || 0) > 0;
  // Moments (lib/moments.js): the tab is there once the channel made a stash or
  // somebody saved a part of one of its videos.
  const { data: moments } = useAccountMoments(user);

  // The Streams chip only exists when there's something to show: a running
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
    enabled: !!user && user !== 'unknown',
    staleTime: 60 * 1000,
  });

  /* ===============================
     SHORTS
  =============================== */
  const {
    data: shortsData,
    fetchNextPage: fetchNextShortsPage,
    hasNextPage: hasNextShortsPage,
    isFetchingNextPage: isFetchingNextShortsPage,
    isLoading: isShortsLoading,
  } = useInfiniteQuery({
    queryKey: shortsSort === 'newest' ? ["ProfileShorts", user, isOwn] : ["ProfileShorts", user, isOwn, shortsSort],
    // Yours include unlisted shorts (badged) so they can be re-listed.
    queryFn: ({ pageParam = 1 }) => fetchUserShortsWithDetails(user, pageParam, 20, isOwn, { sort: shortsSort }),
    getNextPageParam: (lastPage) => {
      if (lastPage?.page < lastPage?.totalPages) {
        return lastPage.page + 1;
      }
      return undefined;
    },
    // The Overview's Shorts section and the channel search read this list too.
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
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 200) {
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
    const shareData = {
      title: t('profile.page.onThreeSpeak', { user }),
      ...(isOwn ? {} : { text: t('profile.page.shareText', { user }) }),
      url: profileUrl,
    };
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

  /* ===============================
     A VISITOR'S EARLY STATES
  =============================== */
  if (!isOwn && userExists === null) {
    return <ProfileSkeleton />;
  }

  if (!isOwn && userExists === false) {
    return (
      <div className="profile-page-container">
        <div className="profile-missing">
          <EmptyState
            icon="person_off"
            title="404"
            action={<Button variant="secondary" next onClick={() => navigate('/')}>{t('profile.page.goHome')}</Button>}
          >
            <Trans i18nKey="profile.page.userNotFound" values={{ user }} components={{ b: <strong /> }} />
          </EmptyState>
        </div>
      </div>
    );
  }

  // Hidden (moderated) creator: a neutral notice instead of the profile.
  if (!isOwn && isHiddenProfile) {
    return (
      <div className="profile-page-container">
        <div className="profile-missing">
          <EmptyState
            icon="visibility_off"
            title={t('profile.page.notAvailable')}
            action={<Button variant="secondary" next onClick={() => navigate('/')}>{t('profile.page.goHome')}</Button>}
          />
        </div>
      </div>
    );
  }

  // The tab bar and the open tab's chips (profileTabs.js). Analytics, the
  // comment inbox and Curation are in the owner's account menu; a visitor's
  // More has Curation (and Analytics for the stats admins).
  const { tabs, tab: activeTab, chips } = buildProfileTabs({
    t,
    view: show,
    has: {
      streams: streamCount > 0,
      members: hasGated,
      wall: hasWall,
      supports: hasSupports,
      moments: moments?.stashes.length > 0 || moments?.saved > 0,
      links: isOwn,
      stats: canSeeStats,
      // The creator's own inbox.
      comments: isOwn,
    },
  });

  const uploads = isOwn && inProgress?.count > 0 ? inProgress.videos : [];
  const newestUploadMin = uploads.length
    ? Math.min(...uploads.map((v) => Number(v.elapsed_minutes) || 0))
    : 0;

  const ownActions = (
    <>
      {/* Your own channel: Edit profile is the big button (secondary, so
          the red stays free for the empty tabs' upload buttons), Share
          beside it, and the rest in More, Customize first. */}
      <Button
        variant="secondary"
        size={64}
        className="ph-follow"
        onClick={() => openEditProfile()}
        title={t('profile.page.editTitle')}
        trailing={<Icon name="edit" size={24} />}
      >
        {t('profile.page.editProfile')}
      </Button>
      <ProfileTile icon="ios_share" label={t('common.actions.share')} onClick={shareProfile} />
      <ProfileMoreMenu
        title={t('profile.page.more')}
        items={[
          // Edit mode for the Overview's layout (ProfileOverview).
          { icon: 'dashboard_customize', label: t('profile.layout.customize'), onClick: () => { selectTab('overview'); requestLayoutEdit(); } },
          // Wallet left the tab row for "Search this channel" (20b).
          { icon: 'account_balance_wallet', label: t('common.nav.wallet'), onClick: () => navigate(`/wallet/${user}`) },
          { icon: 'rss_feed', label: t('profile.page.podcastFeed'), href: `/rss/${user}.xml`, external: true, title: t('profile.page.podcastFeedTitle', { user }), hidden: !user },
          { icon: 'hub', label: t('galaxy.profileButton', { user }), href: `/galaxy/${user}`, hidden: !galaxyFits || !user },
        ]}
      />
    </>
  );

  const visitorActions = (
    <>
      {/* Follow is the point of a profile, so it is the one red button
          (20b). Signed-out visitors get it too; it asks them to sign in. */}
      <Button
        variant={isFollowing ? 'secondary' : 'primary'}
        size={64}
        className="ph-follow"
        onClick={handleFollowToggle}
        disabled={followLoading}
        loading={followLoading}
        trailing={followLoading ? null : <Icon name={isFollowing ? 'how_to_reg' : 'person_add'} size={24} />}
      >
        {followLoading ? t('common.status.loading') : isFollowing ? t('common.actions.following') : t('common.actions.follow')}
      </Button>
      {/* Channel memberships: only while the channel takes members. */}
      <JoinMembershipButton channel={user} variant="tile" />
      {/* Signed out too: the tip window opens on Lightning. */}
      <ProfileTile
        icon="volunteer_activism"
        label={t('profile.fab.tip')}
        title={t('profile.fab.tipCreator')}
        className="ph-tile--tip"
        onClick={() => setIsTipModalOpen(true)}
      />
      <ProfileTile
        icon="chat_bubble"
        label={t('profile.page.message')}
        shortLabel={t('profile.page.messageShort')}
        title={t('profile.page.messageTitle', { user })}
        onClick={() => {
          if (!authenticated) { toast.error(t('profile.page.messageLogin')); return; }
          openChat({ dm: user });
        }}
      />
      {/* Follow, Tip and Message stay up front; everything else is in More. */}
      <ProfileMoreMenu
        title={t('profile.page.moreActions', { user })}
        items={[
          // All / Highlights / Off for this creator, once followed (NotifyLevelButton below).
          { icon: 'notifications', label: t('social.levels.button'), onClick: () => setNotifyOpen(true), hidden: !(authenticated && authenticatedUser && isFollowing) },
          { icon: 'ios_share', label: t('common.actions.share'), onClick: shareProfile },
          // Narrow screens: the framed links page beside Overview is desktop only.
          { icon: 'link', label: t('profile.links.button'), href: linksHref, hidden: !linksHref },
          { icon: 'request_quote', label: t('shop.request.profileAction'), onClick: () => setRequestOpen(true), hidden: !pointsShop?.items?.request?.enabled },
          // Wallet left the tab row for "Search this channel" (20b).
          { icon: 'account_balance_wallet', label: t('common.nav.wallet'), onClick: () => navigate(`/wallet/${user}`) },
          { icon: 'rss_feed', label: t('profile.page.podcastFeed'), href: `/rss/${user}.xml`, external: true, title: t('profile.page.podcastFeedTitle', { user }) },
          // What this account voted for on 3Speak (the Curation view; /curation/:user leads there too).
          { icon: 'thumb_up', label: t('curation.page.title'), onClick: () => selectTab('curation') },
          // Analytics: the stats admins' way to any channel's numbers.
          { icon: 'monitoring', label: t('profile.tabs.analytics'), onClick: () => selectTab('stats'), hidden: !canSeeStats },
          // This channel's Hive galaxy: who they follow and who those follow (page/Galaxy.jsx).
          { icon: 'hub', label: t('galaxy.profileButton', { user }), href: `/galaxy/${user}`, hidden: !galaxyFits },
          {
            icon: isCreatorHidden ? 'visibility' : 'visibility_off',
            label: hideLoading ? t('common.status.loading') : isCreatorHidden ? t('profile.page.unhideTitle', { user }) : t('profile.page.hideTitle', { user }),
            onClick: handleHideToggle,
            disabled: hideLoading,
            hidden: !authenticated,
          },
          { icon: 'flag', label: t('profile.page.reportUser'), onClick: () => setIsReportOpen(true), danger: true, title: isReported('user', user) ? t('profile.page.reportUser') : undefined },
        ]}
      />
      {authenticated && authenticatedUser && isFollowing && (
        <NotifyLevelButton creator={user} variant="dialog" open={notifyOpen} onClose={() => setNotifyOpen(false)} />
      )}
    </>
  );

  const watchLater = isOwn ? playlists.find((p) => p.name === WATCH_LATER_NAME) : null;
  const shownPlaylists = isOwn ? playlists.filter((p) => p.name !== WATCH_LATER_NAME) : playlists;

  return (
    <div className="profile-page-container">
      {/* Podcast / RSS feed for the channel. React 19 hoists the <link> into
          <head>, which is what makes browsers and feed readers auto-discover
          it; the More menu has the link for people who want the URL. Hive
          accounts only: an off-chain account has no feed. */}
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
        refreshKey={isOwn ? profileRefreshKey : undefined}
        onAvatarClick={isOwn ? () => openEditProfile() : undefined}
        nameActions={isOwn ? ownActions : visitorActions}
        badges={
          <>
            {/* Hive/PeakD badges take the first line; ours wrap underneath.
                Only the owner can arrange them. */}
            <HiveBadges username={user} canArrange={isOwn} />
            <div className="own-badges">
              <LeaderboardBadges username={user} />
            </div>
          </>
        }
        aside={isOwn ? (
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
              onClick={() => openEditProfile('links')}
              title={`${t('profile.page.addProfile')}: ${t('profile.page.linkExternalTitle')}`}
              aria-label={t('profile.page.addProfile')}
            >
              <Icon name="add_link" size={18} />
            </button>
          </div>
        ) : (
          <SocialLinks hiveUsername={user} column />
        )}
      />

      {/* Pending collab invites to your channel (lib/collabs.js). */}
      {isOwn && user && <CollabInvites user={user} />}

      {!isOwn && pointsShop && myPoints && (
        <ShopDialog open={requestOpen} onClose={() => setRequestOpen(false)} tab="request" shop={pointsShop} balance={myPoints.balance} prefill={{ creator: user }} />
      )}

      {/* ================= TABS ================= */}
      <ProfileTabs
        tabs={tabs}
        value={activeTab}
        onChange={(v) => selectTab(profileViewForTab(v))}
        label={t('profile.layout.title')}
        search={<ProfileSearch value={channelQuery} onChange={setChannelQuery} />}
      />
      {!channelQuery.trim() && (
        <ProfileChips
          chips={chips}
          value={show}
          onChange={(v) => selectTab(v)}
          label={tabs.find((x) => x.value === activeTab)?.label}
          end={activeTab === 'content' ? <ChannelSort view={show} value={channelSort} onChange={setChannelSort} /> : null}
        />
      )}

      {/* Your uploads still encoding (37a): one card, a cyan spinner and a bar each. */}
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

      {/* ================= THE VIEW ================= */}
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
            /* Without it ChannelTrailer swallowed the owner's "Add a channel
               trailer" prompt, leaving the feature undiscoverable. */
            isOwnProfile={isOwn}
            videos={videoListItems}
            shorts={shortsVideos}
            playlists={playlists}
            snapCount={snapCount}
            onOpenTab={selectTab}
            videosLoading={isLoading}
            shortsLoading={isShortsLoading}
            videosHasMore={!!hasNextPage}
            shortsHasMore={!!hasNextShortsPage}
            videosLoadingMore={isFetchingNextPage}
            shortsLoadingMore={isFetchingNextShortsPage}
            onMoreVideos={fetchNextPage}
            onMoreShorts={fetchNextShortsPage}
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
              <ProfileEmptyState kind="video" isOwnProfile={isOwn} username={user} />
            ) : (
              <Card3 windowed videos={videoListItems} loading={isFetchingNextPage} getContentForVideo={getContentForVideo} isWatched={isWatched} getViewCount={getViewCount} hideAuthor />
            )}
          </>
        ) : show === "shorts" ? (
          isShortsLoading ? (
            <CardSkeleton count={8} shorts />
          ) : shortsVideos.length === 0 ? (
            <ProfileEmptyState kind="shorts" isOwnProfile={isOwn} username={user} />
          ) : (
            <>
              {/* The channel's series of Shorts (lib/series.js); the owner also
                  gets the button to start a new series. */}
              <ChannelSeries owner={user} playlists={playlists} isOwnProfile={isOwn} />
              <Card3 windowed videos={shortsVideos} loading={isFetchingNextShortsPage} linkPrefix="/shorts" linkQuery={`&user=${user}`} getViewCount={getViewCount} shortsGrid />
            </>
          )
        ) : show === "audio" ? (
          <UserAudioList user={user} isOwnProfile={isOwn} sort={channelSort} />
        ) : show === "wall" ? (
          <MembersWall channel={user} />
        ) : show === "members" ? (
          isGatedLoading ? (
            <CardSkeleton count={6} />
          ) : (
            <Card3 videos={gatedVideos} getViewCount={getViewCount} hideAuthor />
          )
        ) : show === "supports" ? (
          <>
            {/* Points supporters: shown to visitors and to the owner. */}
            <PointsSupporters channel={user} />
            <SupportersList user={user} isOwnProfile={isOwn} />
          </>
        ) : show === "streams" ? (
          <ProfileStreams user={user} getViewCount={getViewCount} sort={channelSort} />
        ) : show === "community" ? (
          <CommunitySnaps user={user} canPost={isOwn && !!user} targetPermlink={targetSnap} openComments={openSnapComments} />
        ) : show === "links" ? (
          <SpotlightEditor username={user} />
        ) : show === "stats" ? (
          canSeeStats ? <CreatorStats user={user} /> : null
        ) : show === "comments" ? (
          isOwn ? <React.Suspense fallback={<BarLoader />}><CommentInbox user={user} /></React.Suspense> : null
        ) : show === "curation" ? (
          <div className="watched-view-container curation-page is-tab">
            <React.Suspense fallback={<BarLoader />}><CurationView user={user} withSub /></React.Suspense>
          </div>
        ) : show === "moments" ? (
          <React.Suspense fallback={<BarLoader />}><AccountMoments owner={user} own={isOwn} /></React.Suspense>
        ) : show === "playlists" ? (
          <>
            {isOwn && (
              <div className="profile-tab-actions">
                <Button variant="secondary" icon="playlist_add" onClick={() => setShowCreateModal(true)}>
                  {t('profile.playlists.create')}
                </Button>
              </div>
            )}
            {playlistsLoading && (!isOwn || watchedCountLoading) ? (
              <PlaylistCardSkeleton />
            ) : shownPlaylists.length === 0 && !watchLater && !(isOwn && watchedCount > 0) ? (
              <ProfileEmptyState
                kind="playlists"
                isOwnProfile={isOwn}
                username={user}
                onAction={() => setShowCreateModal(true)}
              />
            ) : isOwn ? (
              <PlaylistCard
                playlists={shownPlaylists}
                loading={playlistsLoading}
                showPrivacyBadge
                leading={(
                  <>
                    {/* Watch Later and Watched lead the same grid as the rest (28d). */}
                    {watchLater && <WatchLaterPlaylistCard playlist={watchLater} username={user} />}
                    {watchedCount > 0 && <WatchedPlaylistCard count={watchedCount} username={user} />}
                  </>
                )}
              />
            ) : (
              <PlaylistCard playlists={shownPlaylists} loading={playlistsLoading} error={playlistsError?.message} />
            )}
          </>
        ) : (
          <Follower count={follower} username={user} />
        )}
      </div>

      {isOwn && (
        <>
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

          <ProfileEditModal
            open={editProfileOpen}
            section={editSection}
            username={user}
            onClose={() => setEditProfileOpen(false)}
            onSaved={() => setProfileRefreshKey((k) => k + 1)}
          />
        </>
      )}

      {!isOwn && (
        <>
          {/* Tip Modal: only mounted when open */}
          {isTipModalOpen && (
            <TipModal
              recipient={user}
              isOpen={isTipModalOpen}
              onClose={() => setIsTipModalOpen(false)}
            />
          )}
          <ReportModal
            isOpen={isReportOpen}
            onClose={() => setIsReportOpen(false)}
            type="user"
            target={{ author: user }}
          />
        </>
      )}
    </div>
  );
}

export default ProfilePage;
