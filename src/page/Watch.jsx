import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { getHiveClient } from '../utils/hiveNode';
import './Watch.scss';
import './WatchV2.scss';
import PlayVideo from '../components/playVideo/PlayVideo';
import SEOHead from '../components/SEOHead';
import { useIndexMeta, indexChapters, betterTitle } from '../lib/videoIndex';
import Card3 from '../components/Cards/Card3';
import { useContentBatch } from '../hooks/useContentBatch';
import { useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../i18n';
import { useQuery, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { aiKey, isAiFlagged, useAiFlags } from '../utils/aiFlags';
import { fetchVideoDetails, fetchPlaySource, fetchTrendingFeed, fetchAuthorVideos, fetchRelatedFeed, fetchDiscoverPage } from '../lib/videoData';
import InfiniteSentinel from '../components/InfiniteSentinel/InfiniteSentinel';
// BarLoader is intentionally not imported: this page renders immediately rather
// than blocking on the post-metadata query (see the note above the render return).
import { useSimpleLayout } from '../lib/simpleLayout';
import SimpleFold from '../components/Simple/SimpleFold';
import { useAppStore } from '../lib/store';
import { withViewer } from '../utils/userFilters';
import { hasConsent } from '../lib/consent';
import { recordWatch, batchCheckWatched } from '../utils/watchHistory';
import { dropWatchedFromFeeds } from '../utils/feedWatched';
import { Client } from '@hiveio/dhive';
import { HIVE_API_NODES, SHORTS_API_URL, PLAYLISTS_READ_URL, appendNsfw } from '../utils/config';
import { fetchVideosForPlaylist } from '../utils/playlistVideos';
import { getPlayerUrl } from '../utils/playerUrl';
import { withGatewayFallback } from '../lib/hlsGatewayFallback.js';
import ShortsRow from '../components/ShortsRow/ShortsRow';
import { useAiFilteredShorts } from '../hooks/useAiFilteredShorts';
import { useGridColumns, useShortsPerRow } from '../hooks/useGridMetrics';
import { useStreamChatMirror } from '../hooks/useStreamChatMirror';
import { getFeedSeed } from '../utils/feedSeed';
import ReactionPlayer from '../components/ReactionPlayer/ReactionPlayer';
import { parseChapters } from '../utils/timestamps';
import { readTimeline, chaptersWithEnds } from '../utils/videoTimeline';
import { Button, EmptyState } from '../components/v2/ui';
import { Icon } from '../components/v2/Icon';
import { batchGetReputations, LOW_REP_THRESHOLD } from '../utils/reputation';
import { batchCheckFlags } from '../utils/hiddenCreators';
import useModerationBlock from '../hooks/useModerationBlock';
import { usePlayer } from '@mantequilla-soft/3speak-player/react';
import { useAdPlayback } from '../hooks/useAdPlayback';
import usePictureTurn from '../hooks/usePictureTurn';
import { pictureSize } from '../lib/pictureTurn';

import { useGatedPlayback } from '../hooks/useGatedPlayback';
import GuestListEditor from '../components/gated/GuestListEditor';
import EarlyAccessEditor from '../components/memberships/EarlyAccessEditor';
import JoinMembershipButton from '../components/memberships/JoinMembershipButton';
import { PostUnlockButton, PostOneTimeEditor } from '../components/memberships/PostUnlock';
import SurfBar from '../components/SurfBar/SurfBar';
import { SURF_PARAM, getChannel } from '../utils/surf';
import { ThreeSpeakApi } from '@mantequilla-soft/3speak-player';
import { recordView } from '../lib/recordView';
import { fixVideoThumbnail, fallbackImg } from '../utils/fixThumbnails';
import { reportVideoUnavailable } from '../lib/reportUnavailable';
import { useDeadVideos, videoKey } from '../lib/deadVideos';
import { notifyMediaPlay, onMediaPlay } from '../utils/mediaCoordinator';
import AmbientGlow, { useAmbientGlow } from '../components/AmbientGlow/AmbientGlow';
import useSubtitles from '../hooks/useSubtitles';
import useWatchDuration from '../hooks/useWatchDuration';
import { usePremiumStatus } from '../hooks/usePremiumStatus';
import { fetchScheduledPost, getScheduledEmbedRef } from '../utils/scheduledPosts';
import EditScheduledModal from '../components/modal/EditScheduledModal';
import { getHiveRenderer } from '../lib/hiveRenderer';
import { reportOpen } from '../lib/cardReach';
import { captureShare } from '../utils/shareBounty';
import { readTheater, saveTheater } from '../lib/playerKeys';
import usePremiere from '../hooks/usePremiere';
import PremiereCountdown from '../components/Premiere/PremiereCountdown';
import PremiereBar from '../components/Premiere/PremiereBar';
import PremiereChat from '../components/Premiere/PremiereChat';
import StreamChatReplay from '../components/StreamChatReplay/StreamChatReplay';
import { isDataSaverOn, pickStartLevel } from '../lib/dataSaver';
import { plainTextToHtml } from '../lib/hiveRenderer/plainText';

// The reaction iframe only ever shows our player: the host is checked exactly,
// not by substring (https://evil.example/?play.3speak.tv would pass that).
const isPlayerUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'play.3speak.tv';
  } catch {
    return false;
  }
};

// Stable identity so `related?.videos || EMPTY_LIST` doesn't hand a NEW [] to the
// memo on every render.
const EMPTY_LIST = [];

// A shorts rail every N rows of recommendations. The sidebar is a ONE-column grid,
// so N here is literally "every N recommended videos" — 3 keeps the rail present
// without letting it out-number the videos it's sitting between.
const WATCH_ROWS_PER_SHORTS_RAIL = 3;
const WATCH_SHORTS_LIMIT = 30;
// Keeps the watch rail from being the same shorts, in the same order, as the home
// feed's rails within one session.
const WATCH_SHORTS_SEED_OFFSET = 4231;
// "More videos" never ends: after the recommendations it keeps adding pages of
// the discover feed as you scroll, in an order of its own (not Home's).
const WATCH_MORE_PAGE = 24;
const WATCH_MORE_SEED_OFFSET = 7919;

// Build the videoDetails shape PlayVideo expects from a checker scheduled-post
// doc (the post isn't on Hive yet, so there are no stats/payout/votes).
// Autoplay-next only moves on while the viewer is actually looking at the player:
// the tab is visible and at least half of the player is on screen (or it is
// fullscreen). Someone scrolled down reading comments, or in another tab, keeps
// their place instead of being carried off to a video they never chose.
function isPlayerInFocus(el) {
  if (typeof document === 'undefined' || document.hidden) return false;
  if (document.fullscreenElement) return true;
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (!r.height) return false;
  const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
  return visible / r.height >= 0.5;
}

// Published within the last day (Hive dates are UTC without a zone): a premiere
// published a little early, whose metadata may not say it is one.
function isFreshPost(created) {
  if (!created) return false;
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(created) ? created : `${created}Z`;
  const at = Date.parse(iso);
  return Number.isFinite(at) && Date.now() - at < 24 * 3600 * 1000;
}

// Seconds the "Next video in 3, 2, 1" card shows before autoplay-next moves on.
const NEXT_UP_SECONDS = 3;

const videoAuthorOf = (v) => v?.author?.username || v?.author?.id || v?.author || v?.owner;

function buildScheduledVideoDetails(doc) {
  if (!doc) return null;
  return {
    title: doc.title || '',
    body: doc.body || doc.description || '',
    author: {
      id: doc.owner,
      username: doc.owner,
      profile: { name: doc.owner, images: { avatar: `/img/u/${doc.owner}/avatar/small` } },
    },
    stats: { num_comments: 0, num_votes: 0, total_hive_reward: 0 },
    community: doc.parentPermlink ? { _id: doc.parentPermlink, title: doc.parentPermlink } : null,
    created_at: doc.createdAt,
    tags: Array.isArray(doc.tags) ? doc.tags : (doc.jsonMetadata?.tags || []),
    parent_permlink: doc.parentPermlink,
    spkvideo: { play_url: null, thumbnail_url: doc.thumbnail || null, duration: 0 },
    // The post's metadata as it will be broadcast: the timeline (chapters, link
    // toasters) previews from it like on a published video.
    json_metadata: doc.jsonMetadata || null,
    _scheduled: true,
    scheduledOn: doc.scheduledOn,
  };
}

const hiveClient = getHiveClient();

// Number of author videos to show at the top of recommendations
const AUTHOR_VIDEOS_COUNT = 4;
const QUALITY_STORAGE_KEY = '3speak-quality-pref';

// Drop videos whose asset is gone. Everything here comes from the checker, and it
// returns TWO shapes: embed docs are normalised by the discover pool's hydrate()
// (`created_at` + `spkvideo.play_url`), while legacy docs are passed through raw
// (`created` + `video_v2`). This filter only understood the embed shape — a
// leftover from the retired union GraphQL API — so it silently discarded ~95% of
// the related feed (23 of 24 for a typical video). The sidebar was then left with
// too few results and fell back to TRENDING, which is what put unrelated topics
// (e.g. gaming) next to an art/music video. Accept both shapes.
//
// No date cutoff here on purpose: video age is a single policy owned by the
// checker (FEED_MAX_AGE_YEARS). A second, stricter cutoff in the frontend just
// re-created the same bug by starving the list.
function filterValidVideos(videos) {
  if (!videos || !Array.isArray(videos)) return [];
  return videos.filter((video) => {
    if (!video) return false;
    if (!(video.created_at || video.created)) return false;
    // Playable? embed → spkvideo.play_url, legacy → video_v2.
    return Boolean(video?.spkvideo?.play_url || video?.video_v2 || video?.playUrl);
  });
}

// Statuses whose placeholder is a final notice (deleted, failed), not "still processing".
const DEAD_SOURCE_STATUSES = new Set(['delete', 'deleted', 'self_deleted', 'encoding_failed', 'failed', 'error', 'cancelled']);
function isStillProcessing(src) {
  return !!src?.placeholder && !DEAD_SOURCE_STATUSES.has(src.status);
}

// Safari on macOS, or any browser on iPhone/iPad (all WebKit). Detected the way
// the player SDK does it; an iPad reports itself as a Mac with touch.
const IS_APPLE_WEBKIT = typeof navigator !== 'undefined' && (
  /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
);
// Apple's SourceBuffer quota. The same numbers the embed player has used on
// Apple devices since January 2026, and that SDK 0.3.3 applies by itself.
const APPLE_HLS_CAPS = {
  maxBufferLength: 20,
  maxMaxBufferLength: 40,
  maxBufferSize: 20 * 1000 * 1000,
  backBufferLength: 10,
};

// `routeV` ("author/permlink") comes from the /@author/permlink path (see
// App.jsx); the old /watch?v=author/permlink form carries it as `v`.
function Watch({ v2 = false, routeV = null }) {
  const simple = useSimpleLayout();
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, watchHistoryEnabled, setMiniPlayer, clearMiniPlayer, showNsfw, inlineShorts } = useAppStore();
  const queryClient = useQueryClient();
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const v = routeV || searchParams.get('v');
  const playlistId = searchParams.get('playlist');
  const posParam = searchParams.get('pos');
  const [author, permlink] = (v ?? 'unknown/unknown').split('/');
  // Channel Surfing: only links built by /surf carry this, so the surf bar and the
  // flip-on-end below never touch a watch page opened any other way.
  const surfChannel = getChannel(searchParams.get(SURF_PARAM))?.slug || null;
  // Set by SurfBar while it is mounted; the `ended` handler calls it.
  const surfFlipRef = useRef(null);
  // For the player's event handlers, which outlive a flip to the next video.
  const surfChannelRef = useRef(surfChannel);
  surfChannelRef.current = surfChannel;

  // Scheduled mode: the post isn't on Hive yet, so we load it from the checker
  // and play it via its embed asset instead of the Hive/GraphQL path. Set by the
  // profile card link (`&scheduled=1`).
  const scheduled = searchParams.get('scheduled') === '1';
  const [scheduledDoc, setScheduledDoc] = useState(null);
  const [scheduledLoading, setScheduledLoading] = useState(scheduled);
  const [scheduledEditOpen, setScheduledEditOpen] = useState(false);
  // Bumped after an in-place edit so the watch page re-fetches the updated doc.
  const [scheduledRefreshKey, setScheduledRefreshKey] = useState(0);
  // The player's onError is registered once, so it reads scheduled mode from a ref.
  const scheduledRef = useRef(scheduled);
  scheduledRef.current = scheduled;

  // Where this video was found: the card that was clicked, or the page that
  // linked here (creator stats' "where viewers found it", lib/cardReach.js).
  useEffect(() => {
    if (!scheduled && v && author !== 'unknown') reportOpen(author, permlink);
  }, [author, permlink, scheduled, v]);

  // A Share & earn link (&s=sharer): kept for this video in this tab, so the watch
  // session (useWatchDuration) can say whose link brought the viewer.
  const shareParam = searchParams.get('s');
  useEffect(() => {
    if (!scheduled && shareParam) captureShare(author, permlink, shareParam);
  }, [author, permlink, scheduled, shareParam]);

  useEffect(() => {
    if (!scheduled || !author || !permlink || author === 'unknown') {
      setScheduledLoading(false);
      return;
    }
    let cancelled = false;
    setScheduledLoading(true);
    fetchScheduledPost(author, permlink)
      .then((doc) => { if (!cancelled) setScheduledDoc(doc); })
      .catch(() => { if (!cancelled) setScheduledDoc(null); })
      .finally(() => { if (!cancelled) setScheduledLoading(false); });
    return () => { cancelled = true; };
  }, [scheduled, author, permlink, scheduledRefreshKey]);

  // The embed asset (owner/permlink) the player should load for a scheduled post.
  const scheduledEmbedRef = useMemo(
    () => (scheduledDoc ? getScheduledEmbedRef(scheduledDoc) : null),
    [scheduledDoc],
  );
  const scheduledDetails = useMemo(
    () => buildScheduledVideoDetails(scheduledDoc),
    [scheduledDoc],
  );

  // Media unavailable: the player exhausted every CDN source (a FATAL error) or the
  // checker already confirmed this video's media is gone (deadVideos store). Feeds
  // already hide dead videos, but a direct link from a creator's profile can still
  // land here — show an honest hint instead of a stuck/black player. Reset per video.
  const [playbackFailed, setPlaybackFailed] = useState(false);
  useEffect(() => { setPlaybackFailed(false); }, [author, permlink]);
  // A RECOVERABLE playback failure (CORS-blocked gateway, network drop, 5xx,
  // timeout) as opposed to genuinely missing media. Kept separate so we never
  // tell someone their video is gone — or report it as dead — over a transport
  // hiccup that usually clears on a retry.
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  useEffect(() => { setPlaybackBlocked(false); }, [author, permlink]);
  // Retrying has to force a NEW gateway race, not replay the poisoned result:
  // /hls sends `max-age=300`, so the browser would otherwise hand back the same
  // unreadable manifest for five minutes. Bumping this remounts the load effect
  // and the SDK requests the source again with a cache-busting reload.
  const [playbackAttempt, setPlaybackAttempt] = useState(0);
  const retryPlayback = useCallback(() => {
    setPlaybackBlocked(false);
    setPlaybackAttempt((n) => n + 1);
  }, []);
  const deadVideos = useDeadVideos();
  const mediaUnavailableRaw = playbackFailed
    || (!!author && !!permlink && deadVideos.has(videoKey(author, permlink)));

  // Before calling a video "no longer available", ask the checker whether the
  // post is scheduled for a future date. A scheduled post has no published media
  // yet, so the player shows "This post is scheduled" instead. The lookup only
  // runs once a video has actually failed, so healthy videos cost nothing.
  //   undefined = not checked yet, null = not scheduled, string = scheduledOn
  const [unavailableScheduledOn, setUnavailableScheduledOn] = useState(undefined);
  useEffect(() => { setUnavailableScheduledOn(undefined); }, [author, permlink]);
  useEffect(() => {
    if (!mediaUnavailableRaw || unavailableScheduledOn !== undefined) return undefined;
    const isFuture = (d) => !!d?.scheduledOn && new Date(d.scheduledOn).getTime() > Date.now();
    // Scheduled mode already holds the checker doc.
    if (scheduled && scheduledDoc) {
      setUnavailableScheduledOn(isFuture(scheduledDoc) ? scheduledDoc.scheduledOn : null);
      return undefined;
    }
    // The queue is the author's own (the checker reads it with their session
    // vouch): anyone else is told the video is unavailable.
    if (!user || String(user).toLowerCase() !== String(author || '').toLowerCase()) {
      setUnavailableScheduledOn(null);
      return undefined;
    }
    let alive = true;
    fetchScheduledPost(author, permlink)
      .then((doc) => { if (alive) setUnavailableScheduledOn(isFuture(doc) ? doc.scheduledOn : null); })
      .catch(() => { if (alive) setUnavailableScheduledOn(null); });
    return () => { alive = false; };
  }, [mediaUnavailableRaw, unavailableScheduledOn, scheduled, scheduledDoc, author, permlink, user]);
  // Held back until the lookup answers, so a scheduled post never flashes
  // "no longer available" first.
  const mediaUnavailable = mediaUnavailableRaw && unavailableScheduledOn !== undefined;

  // Show the branded loader OVER the player until it's actually ready to paint a
  // frame (SDK `onReady`). We can't drive this off playerState.loading: the SDK's
  // react hook never re-renders on its "loading" event, and the poster stays black
  // until the Hive metadata arrives — so without this the user just sees a black
  // box while the source loads. Reset per video.
  const [videoReady, setVideoReady] = useState(false);
  useEffect(() => { setVideoReady(false); }, [author, permlink]);
  const mediaLoading = !videoReady && !mediaUnavailable && !scheduled;

  // Track which videos we've recorded to avoid duplicate API calls
  const recordedWatchRef = useRef(new Set());

  // Track videos played in this autoplay session to avoid loops
  const playedVideosRef = useRef(new Set());

  // Watched status from backend (Map of "author/permlink" → watch data)
  const [watchedMap, setWatchedMap] = useState(new Map());
  const watchedMapRef = useRef(watchedMap);
  watchedMapRef.current = watchedMap;

  // Get playlist data from location state (passed from PlaylistView)
  const [playlistData, setPlaylistData] = useState(null);
  const [showPlaylist, setShowPlaylist] = useState(true);

  // A shared ?playlist= link arrives without the state a click inside the app
  // carries, so fetch the playlist here (same query keys as PlaylistView, so the
  // cache is shared) and open the bar just as a click would have.
  const playlistFromLink = !!playlistId && !(location.state?.playlist && location.state?.videos);
  const { data: linkedPlaylist } = useQuery({
    queryKey: ['playlist', playlistId],
    queryFn: async () => {
      const res = await fetch(`${PLAYLISTS_READ_URL}/playlists/${playlistId}`);
      if (!res.ok) throw new Error(`playlist ${res.status}`);
      return res.json();
    },
    enabled: playlistFromLink,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  // Private playlists (Watch Later too) stay owner-only, as on PlaylistView.
  const linkedPlaylistHidden = linkedPlaylist?.access === 'private'
    && linkedPlaylist?.owner?.toLowerCase() !== user?.toLowerCase();
  const { data: linkedVideos } = useQuery({
    queryKey: ['playlistVideos', playlistId, linkedPlaylist?.items],
    queryFn: () => fetchVideosForPlaylist(linkedPlaylist?.items),
    enabled: playlistFromLink && !linkedPlaylistHidden && !!linkedPlaylist?.items?.length,
    staleTime: 5 * 60 * 1000,
  });

  // Initialize playlist data from location state, or from the fetched playlist
  useEffect(() => {
    if (location.state?.playlist && location.state?.videos) {
      setPlaylistData({
        playlist: location.state.playlist,
        videos: location.state.videos,
        currentIndex: location.state.currentIndex ?? parseInt(posParam) ?? 0,
      });
      setShowPlaylist(true);
    } else if (!playlistId) {
      // Clear playlist data if not in playlist mode
      setPlaylistData(null);
    } else if (linkedPlaylist && linkedVideos && !linkedPlaylistHidden) {
      // Locate the video by author/permlink: `pos` is the playlist's stored
      // position, which need not match the index in the fetched list.
      const index = linkedVideos.findIndex(
        (vid) => vid.author === author && vid.permlink === permlink
      );
      if (index === -1) {
        setPlaylistData(null);
      } else {
        setPlaylistData({ playlist: linkedPlaylist, videos: linkedVideos, currentIndex: index });
        setShowPlaylist(true);
      }
    }
  }, [location.state, playlistId, posParam, linkedPlaylist, linkedVideos, linkedPlaylistHidden, author, permlink]);

  // Update current index when video changes
  useEffect(() => {
    if (playlistData && posParam !== null) {
      const newIndex = parseInt(posParam);
      if (!isNaN(newIndex) && newIndex !== playlistData.currentIndex) {
        setPlaylistData(prev => prev ? { ...prev, currentIndex: newIndex } : null);
      }
    }
  }, [posParam]);

  // --- SDK Player ---
  const wrapperRef = useRef(null);
  const videoIsVerticalRef = useRef(false);
  // The same, for rendering: a video reaction may only be wide under a landscape video.
  const [videoVertical, setVideoVertical] = useState(false);
  const fullscreenFromButtonRef = useRef(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const hideTimerRef = useRef(null);
  const [videoEnded, setVideoEnded] = useState(false);
  // Theater (wide) mode: the player across the page, the side panel under it.
  // Remembered in this browser, as YouTube does.
  const [theater, setTheater] = useState(readTheater);
  const toggleTheater = useCallback(() => {
    setTheater((on) => { saveTheater(!on); return !on; });
  }, []);
  // Loop this video: it starts again from the top when it ends, instead of the
  // autoplay-next. For this video only, like the player's own loop.
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(false);
  loopRef.current = loop;
  useEffect(() => { setLoop(false); }, [author, permlink]);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const clipModeActiveRef = useRef(false);
  const popupOpenRef = useRef(false);

  // Autoplay next video preference
  const AUTOPLAY_STORAGE_KEY = '3speak-autoplay';
  const [autoplayNext, setAutoplayNext] = useState(() => localStorage.getItem('3speak-autoplay') !== '0');
  const autoplayNextRef = useRef(autoplayNext);
  autoplayNextRef.current = autoplayNext;
  // True while the player is on the encoder's "still processing" clip (set below).
  const stillProcessingRef = useRef(false);
  const toggleAutoplayNext = useCallback(() => {
    setAutoplayNext(prev => {
      const next = !prev;
      localStorage.setItem(AUTOPLAY_STORAGE_KEY, next ? '1' : '0');
      return next;
    });
  }, []);
  // The countdown before autoplay-next moves on: { video, seconds } or null.
  // `autoplayHeld` = autoplay was due but did not happen (player out of view,
  // or the viewer cancelled the countdown), so the end screen shows the
  // suggestions to pick from instead.
  const [nextUp, setNextUp] = useState(null);
  const [autoplayHeld, setAutoplayHeld] = useState(false);
  useEffect(() => { setNextUp(null); setAutoplayHeld(false); }, [author, permlink]);
  useEffect(() => {
    if (!nextUp) return undefined;
    if (nextUp.seconds <= 0) {
      setNextUp(null);
      navigate(`/@${videoAuthorOf(nextUp.video)}/${nextUp.video.permlink}`);
      return undefined;
    }
    const id = setTimeout(() => {
      // Scrolled away or switched tabs mid-countdown: stay put.
      if (!isPlayerInFocus(wrapperRef.current)) {
        setNextUp(null);
        setAutoplayHeld(true);
        return;
      }
      setNextUp((n) => (n ? { ...n, seconds: n.seconds - 1 } : n));
    }, 1000);
    return () => clearTimeout(id);
  }, [nextUp, navigate]);
  const cancelNextUp = useCallback(() => { setNextUp(null); setAutoplayHeld(true); }, []);
  const playNextNow = useCallback(() => setNextUp((n) => (n ? { ...n, seconds: 0 } : n)), []);

  const { glowMode, toggleGlow } = useAmbientGlow();

  // Pro status for the logged-in viewer, from the checker rather than inferred
  // from whether an ad happened to be served. See the `premium` note below.
  const premiumStatus = usePremiumStatus(user);

  // Subtitles
  const {
    availableLanguages: subtitleLanguages,
    selectedLang: selectedSubtitleLang,
    selectLanguage: selectSubtitleLang,
    cues: subtitleCues,
    loading: subtitleLoading,
    subtitleStyle,
    updateStyle: updateSubtitleStyle,
  } = useSubtitles(author, permlink);

  // True once the loaded post is a live OpenPods stream (video.live). A ref so
  // the player's onError / load-failure callbacks read the latest value — a
  // live post has NO VOD source, so we must NOT report it "unavailable" (that
  // would flag the stream post as a dead video).
  const isLiveRef = useRef(false);

  // 🔐 Supporters-only playback, resolved by the gate. Held in a ref for the
  // same reason as isLiveRef: the player load effect is declared above the
  // query that reveals whether this post is gated.
  // `resolved` distinguishes "known not to be gated" from "we do not know yet".
  // Without it the loader reads isGated:false on first run — before the post's
  // metadata has arrived — and starts the ordinary public load for what turns
  // out to be a supporters-only video.
  const gatedRef = useRef({ isGated: false, state: 'idle', isEntitled: false, manifestUrl: null, previewUrl: null, resolved: false });
  const [gatedTick, setGatedTick] = useState(0);
  // Persist mute/volume preference across video navigations
  const MUTE_STORAGE_KEY = '3speak-muted';
  const VOLUME_STORAGE_KEY = '3speak-volume';
  const SPEED_STORAGE_KEY = '3speak-speed';
  /* The speed picked from the speed menu, kept like volume. Re-applied on every video
     load, because a new source resets the element to 1x. Anything unreadable or out of
     the menu's range is 1x. */
  const preferredRateRef = useRef(null);
  if (preferredRateRef.current === null) {
    let saved = NaN;
    try { saved = parseFloat(localStorage.getItem(SPEED_STORAGE_KEY)); } catch { /* storage off */ }
    preferredRateRef.current = saved >= 0.25 && saved <= 2 ? saved : 1;
  }
  const storedMuted = localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  const storedVolume = parseFloat(localStorage.getItem(VOLUME_STORAGE_KEY)) || 1;

  // Quality levels state
  const [qualityLevels, setQualityLevels] = useState([]);
  const [currentQuality, setCurrentQuality] = useState(-1); // -1 = auto

  const {
    ref: sdkVideoRef,
    state: playerState,
    player,
    load: loadVideo,
    pause,
    togglePlay,
    seek,
    setMuted: sdkSetMuted,
    setVolume: sdkSetVolume,
    togglePip,
    setQuality: sdkSetQuality,
    setPlaybackRate,
  } = usePlayer({
    apiBase: getPlayerUrl(),
    muted: storedMuted,
    loop: false,
    poster: false, // we set an optimized poster ourselves — see posterUrl below
    // Resume playhead to the last position — but only if the user consented to the
    // optional "functional" storage (the SDK persists the position in localStorage
    // as `3speak_pos_*`). Was hardcoded `false`, which disabled resume entirely.
    // The storage guard in lib/consent.js enforces the same choice at write time.
    // Not while surfing: a channel starts every video from the top, and a resumed
    // playhead near the end would end it again straight away.
    resume: hasConsent('functional') && !surfChannel,
    // FATAL means the player already tried its alternate CDN sources (it emits a
    // separate `fallback` event for those) and every one of them failed — so the
    // media is a real candidate for being gone. Non-fatal errors recover; ignore them.
    // The checker re-verifies across every gateway before banning anything, so being
    // wrong here is free.
    onError: (err) => {
      // A live post has no VOD source — an error here is expected, not a dead
      // video. Never report it unavailable or show the "not available" hint.
      if (!err?.fatal || isLiveRef.current) return;
      // A scheduled post's preview is not a published video: never report it to
      // the checker as dead. The player then shows "This post is scheduled".
      if (scheduledRef.current) {
        setPlaybackFailed(true);
        return;
      }

      // Distinguish "the media is gone" from "we couldn't reach it".
      //
      // Every fatal used to be treated as missing media, which meant a TRANSPORT
      // failure got a permanent-sounding message AND a reportVideoUnavailable()
      // call — so a perfectly healthy video could be reported dead because one
      // gateway had a bad moment. The live example: ipfs.3speak.tv serves
      // manifests without access-control-allow-origin, so when the /hls race
      // picks it the browser blocks the read. hls.js sees a load failure with NO
      // http status (a CORS block is opaque to JS), which is indistinguishable
      // from a network drop and nothing at all like a 404.
      //
      // The player hands us `{ message: 'HLS fatal error: <hls details>', code }`
      // where `code` is the response status when there was one.
      const status = Number(err.code) || 0;
      const details = String(err.message || '');
      // Only a definitive "not there" answer from the origin counts as missing.
      const mediaIsGone = status === 404 || status === 410;
      // Everything else — no status (CORS/network), 5xx, or a timeout — is a
      // transport problem that may well succeed on the next attempt.
      const transportProblem = !mediaIsGone
        && (status === 0 || status >= 500 || /timeout/i.test(details));

      if (mediaIsGone) {
        reportVideoUnavailable(author, permlink, videoDetails?.playUrl || null);
        setPlaybackFailed(true); // swap the player for a "not available" hint
      } else if (transportProblem) {
        setPlaybackBlocked(true); // recoverable — offer a retry, report nothing
      } else {
        // An unexpected fatal we can't classify (e.g. a decode error): show the
        // softer hint rather than accusing the video of being gone.
        setPlaybackBlocked(true);
      }
      console.warn('[Watch] fatal playback error', { status, details });
    },
    // First frame decoded — drop the branded loader and reveal the player.
    onReady: () => setVideoReady(true),
    // Tuned for 3Speak's reality: older uploads sit on COLD IPFS and a segment can
    // take 30–45s to serve the first time (then the CDN has it hot). See the HAR
    // analysis of 2026-07-15.
    // Stalled IPFS segments retry on another gateway (lib/hlsGatewayFallback.js).
    hlsConfig: withGatewayFallback({
      // Buffer a sane amount ahead. The old 600s (10 min) made hls.js fire dozens of
      // fragment requests far in advance — against a slow gateway those pile up, time
      // out and retry in a storm, which also loaded segments wildly out of order. 60s
      // of runway is plenty without the flood.
      maxBufferLength: 60,
      maxMaxBufferLength: 120,
      maxBufferSize: 60 * 1000 * 1000, // 60 MB
      // Give each fragment room to FINISH instead of aborting at hls.js's 20s default
      // and re-downloading it — those aborts were the bulk of the wasted/duplicated
      // requests. Bound the retries so a genuinely dead segment still gives up.
      fragLoadingTimeOut: 60000,
      fragLoadingMaxRetry: 3,
      fragLoadingRetryDelay: 1000,
      fragLoadingMaxRetryTimeout: 60000,
      manifestLoadingTimeOut: 20000,
      levelLoadingTimeOut: 20000,
      // Don't cold-start at 1080p on a slow gateway (the first segment took ~42s). The
      // SDK's default startLevel:0 picks the first-listed variant, and 3Speak masters
      // list highest-first — so it forced 1080p. Let ABR choose from a conservative
      // bandwidth estimate instead; it ramps up within a segment or two once real
      // throughput is known.
      startLevel: -1,
      abrEwmaDefaultEstimate: 1000000, // ~1 Mbps → starts around 480p, not 1080p
      // hls.js keeps everything already played (backBufferLength: Infinity) until the
      // browser's own quota evicts it, so a long video held hundreds of MB on Chrome,
      // Firefox and Android. A minute behind the playhead covers a quick skip back;
      // further back is re-fetched, by then from a warm CDN.
      backBufferLength: 60,
      // Apple devices cap how much video a page may buffer. The 60s / 60MB above
      // trips that limit on iPad and Mac Safari and playback stalls further into
      // a video, so they get the limits the embed player uses there.
      ...(IS_APPLE_WEBKIT ? APPLE_HLS_CAPS : {}),
    }),
  });

  // The main player's CURRENT rung height in px (0 if unknown). The scrubber's low-res
  // preview reads this to skip loading when its smallest rung isn't smaller than what's
  // already playing — otherwise it re-downloads the exact segments playback needs.
  const getPlaybackHeight = useCallback(() => {
    const hls = player?.hls;
    if (!hls || hls.currentLevel == null || hls.currentLevel < 0) return 0;
    return hls.levels?.[hls.currentLevel]?.height || 0;
  }, [player]);

  // Track watch DURATION instead of incrementing a view. On first play we open a
  // server-measured session (POST /api/watch/start) and heartbeat while playing
  // (/api/watch/beat) — the backend records watched seconds + % of duration with
  // the viewer IP into `view-durations`, WITHOUT bumping the view counter. This
  // is the non-polluting path (mirrors the player's /play route), so preview
  // playback never inflates production view counts. See useWatchDuration.
  const sdkApiRef = useRef(new ThreeSpeakApi(getPlayerUrl()));
  // Track when the <video> element is mounted and attached to the Player
  const [videoAttached, setVideoAttached] = useState(false);
  const videoElRef = useRef(null); // handle on the element, so we can set our own poster
  const videoRef = useCallback((element) => {
    // React calls this with null while unmounting, by which point the player may
    // already have torn itself down — detaching from a destroyed one throws, and
    // an error from a ref callback is not contained the way a render error is:
    // it unmounts the tree, leaving a blank page. Navigating away from a watch
    // page mid-load is the usual way to hit it.
    try {
      sdkVideoRef(element); // pass to usePlayer's internal attach
    } catch {
      /* player already destroyed — nothing left to detach from */
    }
    videoElRef.current = element;
    if (element) {
      // Apply stored volume immediately after attach (SDK has no volume config option)
      const savedVol = parseFloat(localStorage.getItem('3speak-volume'));
      if (!isNaN(savedVol)) element.volume = savedVol;
    }
    setVideoAttached(!!element);
  }, [sdkVideoRef]);

  // Server-side ads: spot, disclosure, Skip, seek lock, banner, ticker. Shared with
  // the inline chat player; see hooks/useAdPlayback.jsx.
  const {
    adBreakRef, chrome: adChrome, beginVideo, loadWithSpot, tickerVisible, tickerHeld,
  } = useAdPlayback({ player, playerState, videoElRef, videoAttached });
  // The way the creator turned it, except while a sponsor spot is in the picture.
  const turned = usePictureTurn({
    elRef: videoElRef,
    attached: videoAttached,
    author,
    permlink,
    inSpot: () => !!adBreakRef.current?.resolved && adBreakRef.current.isInside(videoElRef.current?.currentTime || 0),
  });

  /* Speed changes from the controls. Only a pick from the speed menu (`chosen`) is
     saved: press-and-hold calls this too, and puts the old speed back on release. */
  const choosePlaybackRate = useCallback((rate, opts) => {
    setPlaybackRate(rate);
    if (!opts?.chosen) return;
    preferredRateRef.current = rate;
    try { localStorage.setItem(SPEED_STORAGE_KEY, String(rate)); } catch { /* storage off */ }
  }, [setPlaybackRate]);

  /* An ad plays at 1x whatever the viewer's speed. The controls are down during the
     spot so it could not be changed there, but a speed set before it carried straight
     in: a 30-second spot ran in 15 at 2x, and the advertiser is credited only the
     seconds that really passed. The chosen speed comes back when the ad ends. */
  const adPlayingRef = useRef(false);
  adPlayingRef.current = !!adChrome.adPlaying;
  useEffect(() => {
    if (!player) return;
    const want = adChrome.adPlaying ? 1 : preferredRateRef.current;
    if (player.element && player.element.playbackRate !== want) player.setPlaybackRate(want);
  }, [player, adChrome.adPlaying]);



  useWatchDuration({
    api: sdkApiRef.current,
    author,
    permlink,
    playerState,
    enabled: !scheduled,
    // Report CONTENT time. Without this a stitched spot's seconds are credited as
    // watch time on the creator's video.
    mapPosition: (tSec) => adBreakRef.current.contentTime(tSec),
    /* 🚨 Asked of the checker directly, NOT taken from the ad response.
     *
     * `adBreak.isPremiumViewer` starts false and is only set when /m/session
     * answers, which happens AFTER this hook has already opened the watch session.
     * So every session was stamped `premium: false`, a Pro subscriber's included,
     * and services/adInventory.js — which filters `premium: {$ne: true}` precisely
     * so we never sell inventory we will not serve — was counting them as sellable.
     * Serving itself was never affected: adDecision() resolves premium server-side
     * from embed-users.
     *
     * usePremiumStatus returns null while loading, so `=== true` keeps an
     * unresolved answer out of the flag rather than guessing either way. */
    premium: premiumStatus?.premium === true,
  });

  // Also record a normal view once playback actually starts (increments the view
  // count via the player backend's /api/view). A video lives in exactly one
  // collection, so we try 'embed' (also matches hive_permlink) then 'legacy';
  // whichever owns it counts, and we stop. Deduped per author/permlink so
  // seeking/pausing never double-counts.
  const recordedViewsRef = useRef(new Set());
  useEffect(() => {
    if (scheduled) return; // unpublished post — no view to record
    if (playerState?.paused !== false) return; // only once it's really playing
    const key = `${author}/${permlink}`;
    if (recordedViewsRef.current.has(key)) return;
    recordedViewsRef.current.add(key);
    recordView(sdkApiRef.current, author, permlink);
  }, [scheduled, author, permlink, playerState?.paused]);

  // "Most replayed" heatmap — aggregate timeline coverage from all viewers
  // (GET /api/heatmap). Fed into the scrubber to render a bar above the timeline.
  const [replayHeatmap, setReplayHeatmap] = useState(null);
  useEffect(() => {
    setReplayHeatmap(null);
    if (!author || author === 'unknown' || !permlink) return;
    let cancelled = false;
    (async () => {
      // Try embed (matches hive_permlink) then legacy; use whichever has data.
      for (const type of ['embed', 'legacy']) {
        try {
          const r = await fetch(`${getPlayerUrl()}/api/heatmap?v=${author}/${permlink}&type=${type}`);
          if (!r.ok) continue;
          const data = await r.json();
          if (!cancelled && data?.tracked && Array.isArray(data.normalized) && data.normalized.some((v) => v > 0)) {
            setReplayHeatmap(data.normalized);
            return;
          }
        } catch { /* ignore — heatmap is best-effort */ }
      }
    })();
    return () => { cancelled = true; };
  }, [author, permlink]);

  // Wrap setMuted/setVolume to persist to localStorage
  const setMuted = useCallback((muted) => {
    sdkSetMuted(muted);
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  }, [sdkSetMuted]);

  const setVolume = useCallback((vol) => {
    sdkSetVolume(vol);
    localStorage.setItem(VOLUME_STORAGE_KEY, String(vol));
  }, [sdkSetVolume]);

  // Cross-player coordination: announce when this video starts, and pause
  // when another player (audio / short) takes over.
  useEffect(() => {
    if (!playerState.paused) notifyMediaPlay('video');
  }, [playerState.paused]);
  useEffect(() => onMediaPlay('video', () => pause()), [pause]);


  // Refs synced on every render so event handlers avoid stale closures
  const playlistDataRef = useRef(playlistData);
  playlistDataRef.current = playlistData;
  const showPlaylistRef = useRef(showPlaylist);
  showPlaylistRef.current = showPlaylist;

  // Navigate to next video in playlist
  const navigateToNextVideo = useCallback(() => {
    if (!playlistData || !playlistData.videos || playlistData.videos.length === 0) {
      return;
    }

    const { playlist, videos, currentIndex } = playlistData;
    const nextIndex = currentIndex + 1;

    // Check if there's a next video
    if (nextIndex < videos.length) {
      const nextVideo = videos[nextIndex];
      navigate(`/@${nextVideo.author}/${nextVideo.permlink}?playlist=${playlist.id}&pos=${nextIndex}`, {
        state: { playlist, videos, currentIndex: nextIndex },
      });
    }
  }, [playlistData, navigate]);

  const navigateToNextVideoRef = useRef(navigateToNextVideo);
  navigateToNextVideoRef.current = navigateToNextVideo;

  // What the SDK player should load. Normally the Hive author/permlink, but for a
  // scheduled post the Hive post doesn't exist yet — its embed asset is keyed by
  // its own (owner/embedPermlink), so we load that instead (resolved once the
  // checker doc arrives).
  const playerLoadId = scheduled
    ? (scheduledEmbedRef ? `${scheduledEmbedRef.owner}/${scheduledEmbedRef.permlink}` : null)
    : `${author}/${permlink}`;

  // Load video when the target changes (wait for video element to be attached)
  useEffect(() => {
    if (!playerLoadId || author === 'unknown' || !player || !videoAttached) return undefined;
    let active = true;
    setVideoEnded(false);
    // Record this video as played in the current session
    playedVideosRef.current.add(`${author}/${permlink}`);
    // Reset playhead to 0 immediately so the UI doesn't show the old video's position
    seek(0);
    // 🔐 Supporters-only videos never resolve through the player backend: the
    // gate hands us a per-viewer manifest whose key requests carry a session
    // token. A locked viewer gets the unencrypted preview instead, and an
    // unresolved gate state must not fall through to the normal loader, which
    // would report a perfectly healthy paid video as a dead one.
    const g = gatedRef.current;
    // Wait until we know whether this post is gated. Starting the public loader
    // first and correcting afterwards is not merely wasteful: it fetches the
    // encrypted manifest through the ordinary path, so hls.js reads the
    // #EXT-X-KEY line written for the gate and retries that key endpoint without
    // a session token, forever. The visible result is a spinning player and a
    // stream of 401s that look like an entitlement failure when the viewer is
    // perfectly entitled.
    if (!g.resolved) return () => { active = false; };
    if (g.isGated) {
      if (g.state === 'loading' || g.state === 'idle') return () => { active = false; };
      const gatedSource = g.isEntitled ? g.manifestUrl : g.previewUrl;
      if (!gatedSource) return () => { active = false; };
      loadVideo({ url: gatedSource }).catch(err => {
        console.error('[Watch] Failed to load gated video:', err);
        if (active) setPlaybackFailed(true);
        // Deliberately NOT reported to the checker: a paid video the viewer
        // cannot decrypt is not a dead video, and reporting it would shadow-ban
        // the creator's catalogue.
      });
      return () => { active = false; };
    }

    // Ask whether this playback carries a sponsor spot. The source is resolved
    // here rather than letting the SDK do it, because the stitcher needs the
    // content manifest URL to splice against. Anything short of a clear yes falls
    // through to the ordinary path — no ad is always better than no video.
    //
    // Gated (paid) videos never reach this: they load on their own branch above.
    // Someone who paid for content should no more see an ad than a Pro subscriber.
    const viewer = (useAppStore.getState().user || '').toLowerCase() || null;
    beginVideo();
    (async () => {
      const got = await loadWithSpot({
        api: sdkApiRef.current, author, permlink, viewer, loadVideo,
        isActive: () => active,
      });
      if (got !== 'plain') return;

      // The ordinary path, unchanged in behaviour: let the SDK resolve and load.
      loadVideo(playerLoadId).catch(err => {
        // A live OpenPods post has no VOD source to resolve — the live player
        // handles playback separately, so a load failure here is expected. Don't
        // show "unavailable" or report the stream post as a dead video.
        if (isLiveRef.current) return;
        // Scheduled post: the embed asset could not be resolved. Do NOT report
        // it: that report is keyed by the Hive author/permlink, i.e. the very
        // post that is about to be published. The player shows "scheduled".
        if (scheduledRef.current) {
          console.warn('[Watch] Scheduled preview unavailable:', err);
          if (active) setPlaybackFailed(true);
          return;
        }
        console.error('[Watch] Failed to load video:', err);
        // The player backend couldn't resolve ANY playable stream — e.g. /api/embed
        // and /api/watch both 404 for a very old post whose media isn't indexed. No
        // hls source is ever created, so the player's fatal onError never fires — show
        // the "no longer available" hint from here instead of leaving a blank player.
        // `active` guards against a stale load rejecting after we've moved on.
        if (active) setPlaybackFailed(true);
        // Also tell the checker (as the fatal path does): a post whose stream can't be
        // resolved is dead weight in feeds. The checker re-decides from its OWN doc — it
        // only shadow-bans a settled, published, no-stream archive video, never a
        // still-encoding one — so this sloppy client report is safe.
        reportVideoUnavailable(author, permlink, videoDetails?.playUrl || null);
      });
    })();
    return () => { active = false; };
    // `playbackAttempt` is in the deps purely so "Try again" re-runs this load.
    // `gatedTick` re-runs this load once the gate has answered. The gate state
    // lives in a ref because this effect is declared above the query that tells
    // us the post is gated at all — the same reason `isLiveRef` exists.
  }, [playerLoadId, author, permlink, player, loadVideo, videoAttached, seek, playbackAttempt, gatedTick]);

  // Subscribe to player events (stable effect — uses refs for mutable values)
  useEffect(() => {
    if (!player) return;

    let canPlayCleanup = null;

    const unsubReady = player.on('ready', ({ isVertical: fileIsVertical }) => {
      // As it stands on screen: a turned portrait file is a landscape picture.
      const shape = pictureSize(player.element);
      const isVertical = shape.width ? shape.height > shape.width : fileIsVertical;
      videoIsVerticalRef.current = isVertical;
      setVideoVertical(!!isVertical);
      wrapperRef.current?.classList.toggle('vertical-video', isVertical);

      // Seek to timestamp if ?t= parameter is present
      const startTime = parseInt(new URLSearchParams(window.location.search).get('t'), 10);
      if (startTime > 0) {
        setTimeout(() => player.seek(startTime), 200);
      }

      // Restore persisted mute/volume preference on each video load
      const shouldMute = localStorage.getItem('3speak-muted') === '1';
      player.setMuted(shouldMute);
      const savedVol = parseFloat(localStorage.getItem('3speak-volume'));
      if (!isNaN(savedVol)) player.setVolume(savedVol);
      // And the speed. Not into a spot that is already playing: the ad effect owns
      // the speed until it ends, then hands back this same preference.
      if (!adPlayingRef.current) player.setPlaybackRate(preferredRateRef.current);

      // Autoplay: wait for canplay (enough data buffered) instead of playing
      // immediately on metadata load, which fails on slow connections.
      const videoEl = player.element;
      const tryAutoplay = () => {
        player.play().then(() => {
          setAutoplayBlocked(false);
        }).catch((err) => {
          if (err?.name !== 'NotAllowedError') return;
          // Surfing plays on by itself. A browser that refuses sound without a tap
          // still allows muted playback, so the channel keeps going muted rather than
          // stopping. player.setMuted does not touch the saved mute preference.
          if (surfChannelRef.current && !player.element?.muted) {
            player.setMuted(true);
            player.play().then(() => setAutoplayBlocked(false)).catch(() => setAutoplayBlocked(true));
            return;
          }
          setAutoplayBlocked(true);
        });
      };
      if (videoEl) {
        // Clean up any previous canplay listener
        if (canPlayCleanup) { canPlayCleanup(); canPlayCleanup = null; }

        if (videoEl.readyState >= 3) {
          tryAutoplay();
        } else {
          const onCanPlay = () => tryAutoplay();
          videoEl.addEventListener('canplay', onCanPlay, { once: true });
          canPlayCleanup = () => videoEl.removeEventListener('canplay', onCanPlay);
        }
      }

      // Fetch quality levels and apply stored preference
      const levels = player.getQualities();
      setQualityLevels(levels);

      // The stored quality (or the nearest below it), capped at 360p with
      // data saver (lib/dataSaver.js); none = automatic.
      let storedPref = null;
      try { storedPref = localStorage.getItem(QUALITY_STORAGE_KEY); } catch { /* storage blocked */ }
      const start = pickStartLevel(levels, storedPref, isDataSaverOn());
      if (start) {
        player.setQuality(start.index);
        setCurrentQuality(start.index);
      } else {
        setCurrentQuality(player.getCurrentQuality());
      }
    });

    const unsubQuality = player.on('qualitychange', (level) => {
      setCurrentQuality(level.index);
    });

    const unsubEnded = player.on('ended', () => {
      /* 🚨 Is this a REAL end, or did the buffer just run dry?
       *
       * `ended` is not only fired by reaching the end of a video. Anything that empties
       * the media element's buffer can produce one, and then autoplay-next carries the
       * viewer off to another video for no reason they can see. Closing a banner ad did
       * exactly that: it flushes the buffer so the ad stops sooner, the element found
       * itself with nothing, and the page moved on.
       *
       * A real end has the playhead AT the end. Anything else is the player having a
       * moment, and the right response is to ignore it rather than to navigate. */
      const el = videoElRef.current;
      if (el && Number.isFinite(el.duration) && el.duration > 0
        && el.currentTime < el.duration - 1.5) {
        return;
      }
      if (loopRef.current) {
        player.seek(adBreakRef.current.playerTimeFor?.(0) ?? 0);
        player.play().catch(() => {});
        return;
      }
      // Don't autoplay when user is selecting clip start/end or a popup is open
      if (clipModeActiveRef.current || popupOpenRef.current) {
        setVideoEnded(true);
        return;
      }
      if (surfFlipRef.current) {
        // Surfing: always stay on the channel, whatever the autoplay-next toggle or
        // an open playlist would do otherwise.
        surfFlipRef.current();
      } else if (stillProcessingRef.current) {
        // What just ended is the few-second "still processing" clip, not the video.
        // Moving on would carry a creator off their own fresh upload; stay put.
        setVideoEnded(true);
      } else if (playlistDataRef.current && showPlaylistRef.current) {
        navigateToNextVideoRef.current();
      } else if (autoplayNextRef.current && suggestedVideosRef.current?.length > 0) {
        // Find the first suggested video not already watched (backend) or played (session)
        const next = suggestedVideosRef.current.find(v => {
          const a = videoAuthorOf(v);
          if (!a || !v.permlink) return false;
          const key = `${a}/${v.permlink}`;
          return !playedVideosRef.current.has(key) && !watchedMapRef.current.has(key);
        });
        if (next) {
          // A short "Next video in 3, 2, 1" first, and only while the player is
          // in view; otherwise the end screen waits with the suggestions.
          if (isPlayerInFocus(wrapperRef.current)) {
            setNextUp({ video: next, seconds: NEXT_UP_SECONDS });
          } else {
            setAutoplayHeld(true);
          }
          setVideoEnded(true);
        } else {
          setVideoEnded(true);
        }
      } else {
        setVideoEnded(true);
      }
    });

    const unsubPlay = player.on('play', () => {
      setVideoEnded(false);
      setAutoplayBlocked(false);
      setNextUp(null);
      setAutoplayHeld(false);
    });

    return () => {
      unsubReady();
      unsubQuality();
      unsubEnded();
      unsubPlay();
      if (canPlayCleanup) canPlayCleanup();
    };
  }, [player]);

  /* Vertical or not follows the VIDEO's frames, never the spot's. A landscape spot in a
   * portrait video is encoded landscape so it fills the 16:9 box (the checker's
   * adConform.js), and a pre-roll is the first picture `ready` measures. So it is
   * decided again whenever the picture changes size, skipping frames inside the spot. */
  useEffect(() => {
    const el = videoElRef.current;
    if (!videoAttached || !el) return undefined;
    const onResize = () => {
      const { width: w, height: h } = pictureSize(el);
      if (!w || !h) return;
      const ab = adBreakRef.current;
      if (ab?.resolved && ab.isInside(el.currentTime)) return;
      const vertical = h > w;
      if (vertical === videoIsVerticalRef.current) return;
      videoIsVerticalRef.current = vertical;
      setVideoVertical(vertical);
      wrapperRef.current?.classList.toggle('vertical-video', vertical);
    };
    el.addEventListener('resize', onResize);
    return () => el.removeEventListener('resize', onResize);
  }, [videoAttached, adBreakRef]);

  // Handle quality change with optimistic UI update + persist preference
  const handleQualityChange = useCallback((level) => {
    setCurrentQuality(level);
    sdkSetQuality(level);
    // Persist: store the height for cross-video matching, or 'auto'
    if (level === -1) {
      localStorage.setItem(QUALITY_STORAGE_KEY, 'auto');
    } else {
      const match = qualityLevels.find(q => q.index === level);
      if (match) localStorage.setItem(QUALITY_STORAGE_KEY, String(match.height));
    }
  }, [sdkSetQuality, qualityLevels]);

  // Handle replay (when video ended)
  const handleReplay = useCallback(() => {
    if (!player) return;
    player.seek(0);
    player.play().catch(() => {});
    setVideoEnded(false);
  }, [player]);

  // Comment-based timeline markers
  const [commentMarkers, setCommentMarkers] = useState(null);
  const [markersRefreshKey, setMarkersRefreshKey] = useState(0);
  const refreshMarkers = useCallback(() => setMarkersRefreshKey(k => k + 1), []);

  useEffect(() => {
    if (!author || !permlink || author === 'unknown') return;
    let cancelled = false;

    (async () => {
      try {
        const replies = await hiveClient.call('condenser_api', 'get_content_replies', [author, permlink]);
        if (cancelled || !replies || replies.length === 0) return;

        // Pre-render comment bodies as HTML
        let render;
        try { render = await getHiveRenderer(); } catch (e) { render = null; }

        // Only include comments that have parentTimestamp in their metadata
        const markers = [];
        for (const comment of replies) {
          let meta = {};
          try { meta = typeof comment.json_metadata === 'string' ? JSON.parse(comment.json_metadata) : (comment.json_metadata || {}); } catch (_) {}
          const parentTimestamp = typeof meta.parentTimestamp === 'number' ? meta.parentTimestamp : null;

          const replyCount = comment.children || 0;
          let bodyHtml = '';
          if (render && comment.body) {
            try { bodyHtml = render(comment.body); } catch (_) { bodyHtml = plainTextToHtml(comment.body); }
          } else {
            bodyHtml = plainTextToHtml(comment.body);
          }

          // Detect video reactions by checking for video metadata
          // Ensure the URL points to play.3speak.tv for proper iframe embedding
          let videoUrl = typeof meta.video?.url === 'string' ? meta.video.url : null;
          if (videoUrl && !isPlayerUrl(videoUrl)) {
            // Try to extract video ID from embed.3speak.tv or other URL formats
            // and convert to play.3speak.tv/embed?v=user/videoId
            const match = videoUrl.match(/^https?:\/\/embed\.3speak\.tv\/(?:watch|embed|uploads)\/([^?#]+)/);
            videoUrl = match
              ? `https://play.3speak.tv/embed?v=${comment.author}/${match[1]}`
              // Anything else would be someone else's page in the reaction iframe.
              : null;
          }

          markers.push({
            pct: parentTimestamp,
            pctIsSeconds: true,
            avatar: `/img/u/${comment.author}/avatar/small`,
            label: comment.author,
            permlink: comment.permlink,
            replyCount,
            body: bodyHtml,
            isVideo: !!videoUrl,
            videoUrl,
          });
        }

        // Batch-fetch reputations and hidden status; mark low-rep + hidden authors.
        const authors = markers.map(m => m.label);
        const [reputations, { hidden: hiddenSet, muted: mutedSet }] = await Promise.all([
          batchGetReputations(authors),
          batchCheckFlags(authors),
        ]);
        // Bots on the comment mutelist leave no marker, moment or reaction at all
        // (never the viewer's own comments).
        const me = String(useAppStore.getState().user || '').toLowerCase();
        for (let i = markers.length - 1; i >= 0; i -= 1) {
          const m = markers[i];
          const name = String(m.label || '').toLowerCase();
          if (mutedSet.has(name) && name !== me) { markers.splice(i, 1); continue; }
          const rep = reputations.get(m.label) ?? 25;
          m.isLowReputation = rep < LOW_REP_THRESHOLD;
          m.isHidden = hiddenSet.has(name);
        }

        // Sort by timestamp: timestamped first (ascending), then no-timestamp at end
        markers.sort((a, b) => {
          if (a.pct === null && b.pct === null) return 0;
          if (a.pct === null) return 1;
          if (b.pct === null) return -1;
          return a.pct - b.pct;
        });

        if (!cancelled) setCommentMarkers(markers);
      } catch (err) {
        // "Invalid parameters" → post doesn't exist on Hive (social-only, deleted,
        // or bad permlink). Markers are non-essential, so log quietly.
        const benign = err?.name === 'RPCError';
        (benign ? console.warn : console.error)(
          `[markers] ${author}/${permlink}:`, err?.jse_shortmsg || err?.message || err,
        );
      }
    })();

    return () => { cancelled = true; };
  }, [author, permlink, markersRefreshKey]);

  // Resolve markers with actual time values when duration is known
  const resolvedMarkers = useMemo(() => {
    if (!commentMarkers || playerState.duration <= 0) return undefined;
    return commentMarkers
      .filter(m => m.pct !== null)
      .map(m => ({
        time: Math.round(m.pct),
        avatar: m.avatar,
        label: m.label,
        replyCount: m.replyCount,
        isVideo: m.isVideo,
      }));
  }, [commentMarkers, playerState.duration]);

  // Reaction player state
  const [selectedReactionIndex, setSelectedReactionIndex] = useState(0);
  const [isReactionPlayerVisible, setIsReactionPlayerVisible] = useState(() => {
    return localStorage.getItem('3speak-reactions-visible') !== 'false';
  });
  const [reactionSize, setReactionSize] = useState(() => {
    const stored = localStorage.getItem('3speak-reaction-size');
    // Migrate legacy 'large' → 'big'
    if (stored === 'large') return 'big';
    return stored || 'standard';
  });

  const setReactionsVisible = useCallback((visible) => {
    setIsReactionPlayerVisible(visible);
    localStorage.setItem('3speak-reactions-visible', String(visible));
  }, []);

  const handleReactToMoment = useCallback(() => {
    // Exit fullscreen first if active
    const wrapper = wrapperRef.current;
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else if (wrapper?.classList.contains('landscape-fullscreen')) {
      wrapper.classList.remove('landscape-fullscreen');
      setIsFullscreen(false);
    }

    // Activate the React tab in the comment section's composer (PlayVideo has
    // already opened the Discussion panel it lives in).
    // Scoped to the main composer: an open reply box has the same switch, and
    // in panel mode the list (and its replies) comes before the composer.
    const reactTab = document.querySelector('.vid-comment-wrap > .add-comment-wrap .comment-mode-seg .v2-seg__opt:nth-child(2)')
      || document.querySelector('.add-comment-wrap .comment-mode-seg .v2-seg__opt:nth-child(2)');
    if (reactTab) reactTab.click();
    // Wait for React to render the tab content, then scroll it into view
    setTimeout(() => {
      const addCommentWrap = document.querySelector('.add-comment-wrap');
      if (addCommentWrap) {
        addCommentWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  }, []);

  // The player's size beside the reactions (48b: S / M / Std / Big / Cin), picked
  // on the reactions panel's size track. The player controls have no size button
  // any more: theater mode covers it (owner 2026-11-16).
  const chooseReactionSize = useCallback((next) => {
    setReactionSize(next);
    localStorage.setItem('3speak-reaction-size', next);
  }, []);

  // Desktop: show controls on mouse movement, auto-hide after 3s
  const showControlsTemporarily = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
  }, []);

  // Mobile: tap toggles controls on/off (with auto-hide when showing)
  const toggleControlsVisibility = useCallback(() => {
    setControlsVisible(prev => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (prev) return false;
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
      return true;
    });
  }, []);

  // Hold controls visible (e.g. while a menu is open) — cancel auto-hide
  const holdControls = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
  }, []);

  // Release hold — restart auto-hide timer
  const releaseControls = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3000);
  }, []);

  // On opening a video, show the controls for the first 3s, then fade out
  // (instead of starting hidden). Re-runs when navigating to another video.
  useEffect(() => {
    if (!author || author === 'unknown' || !permlink) return;
    showControlsTemporarily();
  }, [author, permlink, showControlsTemporarily]);

  const handleToggleFullscreen = useCallback(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    // If currently in CSS landscape-fullscreen, exit that first
    if (wrapper.classList.contains('landscape-fullscreen')) {
      wrapper.classList.remove('landscape-fullscreen');
      setIsFullscreen(false);
      return;
    }

    if (!document.fullscreenElement) {
      fullscreenFromButtonRef.current = true;
      wrapper.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }, []);

  // Auto CSS-fullscreen when phone rotates to landscape (horizontal videos only)
  // Note: the Fullscreen API requires a user gesture, so we use a CSS class instead
  useEffect(() => {
    if (!screen.orientation) return;

    const handleOrientationChange = () => {
      // Don't interfere when real fullscreen is active (triggered by button)
      if (document.fullscreenElement) return;

      const wrapper = wrapperRef.current;
      if (!wrapper) return;

      // This immersive CSS-fullscreen is a TOUCH-device (phone/tablet) behaviour
      // for landscape rotation. A desktop monitor always reports "landscape" with
      // a large short side, so without this guard a horizontal video fills the
      // whole viewport on desktop — and it fires whenever the page renders with
      // the wrapper already mounted (e.g. warm react-query cache). Desktop uses
      // the real fullscreen button instead, so gate this to touch devices.
      const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

      const isLandscape = screen.orientation.type.startsWith('landscape');
      const shortSide = Math.min(screen.width, screen.height);
      const isPhoneLandscape = isLandscape && shortSide <= 500;

      if (isTouch && isLandscape && !videoIsVerticalRef.current && !isPhoneLandscape) {
        wrapper.classList.add('landscape-fullscreen');
        setIsFullscreen(true);
      } else if (wrapper.classList.contains('landscape-fullscreen')) {
        wrapper.classList.remove('landscape-fullscreen');
        setIsFullscreen(false);
      }

      // Collapse reactions in phone landscape to save vertical space
      if (isPhoneLandscape) {
        setIsReactionPlayerVisible(false);
      }
    };

    // Also run on mount in case page loads in landscape
    handleOrientationChange();

    screen.orientation.addEventListener('change', handleOrientationChange);
    return () => screen.orientation.removeEventListener('change', handleOrientationChange);
  }, []);

  // Fullscreen change handler (orientation lock)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isNowFullscreen = !!document.fullscreenElement;
      setIsFullscreen(isNowFullscreen);

      // Lock screen orientation only when fullscreen was triggered by the button
      if (screen.orientation?.lock && fullscreenFromButtonRef.current) {
        if (isNowFullscreen) {
          const lockType = videoIsVerticalRef.current ? 'portrait' : 'landscape';
          screen.orientation.lock(lockType).catch(() => {});
        } else {
          screen.orientation.unlock?.();
        }
      }
      fullscreenFromButtonRef.current = false;
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // PiP handler — SDK operates directly on the native <video> element
  const handleTogglePip = useCallback(() => {
    if (turned) return; // the browser's little window shows the file as it is, on its side
    togglePip();
  }, [togglePip, turned]);

  // Video post details — sourced from Hive (via lib/videoData), not the retired
  // union GraphQL API. The player loads its own HLS source by author/permlink,
  // so this only supplies post metadata (title/body/stats/tags/author).
  const {
    data: videoDetailsData,
    isLoading: videoLoading,
    isError: videoIsError,
    refetch: refetchVideo,
  } = useQuery({
    queryKey: ['video-details', author, permlink],
    queryFn: () => fetchVideoDetails(author, permlink),
    enabled: !scheduled && !!author && author !== 'unknown',
    retry: 1,
    staleTime: 60 * 1000,
  });

  // 🔐 Supporters-only (gated) playback. The post's json_metadata marks it and
  // names the embed asset the gate knows it by, which is not always the Hive
  // permlink (a remix reuses an existing asset).
  const gatedMeta = (() => {
    const raw = videoDetailsData?.json_metadata ?? videoDetailsData?.jsonMetadata;
    if (!raw) return null;
    try {
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return null;
    }
  })();
  const isGatedPost = gatedMeta?.gated === true;
  const gateVideoId = isGatedPost ? (gatedMeta?.gatedVideoId || permlink) : null;
  const gatedPlayback = useGatedPlayback(gateVideoId, isGatedPost);
  // Whose membership opens it: the gate says (402 `channel`), else the author.
  const gatedChannel = String(gatedPlayback.channel || author || '').toLowerCase();

  // Publish gate state to the ref the player load effect reads, then nudge it.
  useEffect(() => {
    gatedRef.current = {
      isGated: isGatedPost,
      state: gatedPlayback.state,
      isEntitled: gatedPlayback.isEntitled,
      manifestUrl: gatedPlayback.manifestUrl,
      previewUrl: gatedPlayback.previewUrl,
      // The post query settles before the gate is even asked, so this says only
      // "we now know whether it is gated", not "the gate has answered" — the
      // loader waits on the gate separately, via `state`. A disabled query (a
      // scheduled post, no author) reports not-loading, which correctly resolves
      // to the ordinary path rather than stalling the player forever.
      resolved: !videoLoading,
    };
    setGatedTick((n) => n + 1);
  }, [isGatedPost, gatedPlayback.state, gatedPlayback.isEntitled, gatedPlayback.manifestUrl, gatedPlayback.previewUrl, videoLoading]);

  // Optimistic override populated right after the author saves an edit.
  // The GraphQL indexer may lag a few minutes behind the Hive blockchain,
  // so we merge these values onto videoDetails immediately, then let a
  // scheduled refetch replace them with real server data.
  const [editOverride, setEditOverride] = useState(null);
  const baseVideoDetails = scheduled ? scheduledDetails : (videoDetailsData || null);
  const videoDetails = useMemo(() => {
    if (!baseVideoDetails || !editOverride) return baseVideoDetails;
    const merged = { ...baseVideoDetails, ...editOverride };
    // Update thumbnail inside nested spkvideo shape as well
    if (editOverride.thumbnail_url && baseVideoDetails.spkvideo) {
      merged.spkvideo = { ...baseVideoDetails.spkvideo, thumbnail_url: editOverride.thumbnail_url };
    }
    return merged;
  }, [baseVideoDetails, editOverride]);

  // 🎬 Premieres (lib/premieres.js): a scheduled video its creator listed as one.
  // Asked of the checker only where one can be: a post not on Hive yet, one whose
  // metadata says so (video.premiere, set at upload), or one a day old at most.
  // Before the start the page is the countdown; at the start everyone plays it
  // from the same second, with the premiere chat beside it; afterwards the chat
  // stays as timecoded messages.
  const premiereCandidate = !scheduled && !!author && author !== 'unknown' && !!permlink && (
    (!videoLoading && !videoDetails)
    || gatedMeta?.video?.premiere === true
    || isFreshPost(videoDetails?.created_at)
  );
  const premiereInfo = usePremiere(author, permlink, { enabled: premiereCandidate });
  const premiereState = premiereInfo.premiere ? premiereInfo.state : null;
  // Started, but the Hive post has not reached us yet: ask again until it has.
  useEffect(() => {
    if (premiereState !== 'live' || videoDetails) return undefined;
    refetchVideo();
    const id = setInterval(() => refetchVideo(), 10 * 1000);
    return () => clearInterval(id);
  }, [premiereState, !!videoDetails, refetchVideo]); // eslint-disable-line react-hooks/exhaustive-deps

  // A premiere that is running: start where everyone else is (now minus the
  // start, by the checker's clock), once per video, when its first frame is in.
  const premiereSyncedRef = useRef(null);
  useEffect(() => {
    if (premiereState !== 'live' || !videoReady || !player) return;
    const key = `${author}/${permlink}`;
    if (premiereSyncedRef.current === key) return;
    premiereSyncedRef.current = key;
    const at = premiereInfo.offset();
    if (at == null) return;
    seek(adBreakRef.current.playerTimeFor?.(at) ?? at);
    player.play?.()?.catch?.(() => {});
  }, [premiereState, videoReady, player, author, permlink]); // eslint-disable-line react-hooks/exhaustive-deps

  // A finished OpenPods stream publishes its recording as a VOD under the SAME
  // owner/permlink, but the Hive post keeps `video.live: true` forever (we
  // never rewrite the post). So "is this still live?" = the post says live AND
  // no published video exists yet — otherwise we'd show "Connecting to the
  // stream…" over a room that ended hours ago.
  const [liveVodReady, setLiveVodReady] = useState(false);
  // Whether that check has answered at least once. Until it has, a finished
  // stream looks live, and mounting the live player means signing in to the
  // hangouts room: a wallet prompt for a recording nobody can chat in.
  const [liveChecked, setLiveChecked] = useState(false);
  // The encoder has an asset for this post but hasn't published it yet — i.e.
  // the stream is over and the recording is still being transcoded. Shown over
  // the (now dead) live player so the page says "coming back shortly" instead
  // of just "the streamer is offline".
  const [vodProcessing, setVodProcessing] = useState(false);
  useEffect(() => {
    setLiveVodReady(false);
    setVodProcessing(false);
    setLiveChecked(false);
    if (!videoDetails?.live || !author || !permlink) return undefined;
    let alive = true;
    let timer = null;
    // Poll: a viewer who sits on the page while the host wraps up should see
    // the VOD appear on its own, not have to reload to find out.
    const check = () => {
      fetchPlaySource(author, permlink)
        .then((src) => {
          if (!alive) return;
          setLiveChecked(true);
          if (src?.published) { setLiveVodReady(true); return; }   // done — stop polling
          // No asset at all means nothing was ever recorded (the host didn't
          // tick "replace the stream with a video"), and a failed encode is
          // not "processing" either — don't promise a video in either case.
          const dead = ['failed', 'error', 'deleted', 'cancelled'].includes(src?.status);
          setVodProcessing(!!src && !dead);
          timer = setTimeout(check, 20000);
        })
        .catch(() => {
          if (!alive) return;
          // Could not tell. Treat it as live, as before, rather than hide a
          // stream that may really be on.
          setLiveChecked(true);
          timer = setTimeout(check, 20000);
        });
    };
    check();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [videoDetails?.live, author, permlink]);

  // Two answers on purpose. `livePending` (live, or not known yet) is what the
  // player's failure handling needs: a live post has no VOD, and a load error
  // during the check must not flag it as a dead video. `isLive` (confirmed) is
  // what mounts the live player, the chat column and the hangouts sign-in.
  const livePending = !!videoDetails?.live && !liveVodReady;
  const isLive = livePending && liveChecked;

  // Is the player on the encoder's "still processing" clip? Then autoplay-next stays
  // off until the real video is published (re-checked every 20 s). Deleted and failed
  // notices are placeholders too, but nothing is coming, so moving on is right there.
  // Same query key as PlayVideo's, so the two share one request. Fails OPEN.
  const { data: playSourceNow } = useQuery({
    queryKey: ['play-source', author, permlink],
    queryFn: () => fetchPlaySource(author, permlink),
    enabled: !scheduled && !videoDetails?.live && !!author && !!permlink,
    staleTime: 5 * 60 * 1000,
    refetchInterval: (q) => (isStillProcessing(q.state.data) ? 20000 : false),
  });
  stillProcessingRef.current = !scheduled && !videoDetails?.live && isStillProcessing(playSourceNow);
  // Hidden (moderated) creator — hard-block the watch page. The checker also 404s
  // /videodetails for these, but this page loads its metadata from Hive directly,
  // so it needs its own check. Fails open (plays) on a check error. Repeated while
  // the page is open, together with the video's own ban.
  const { authorHidden, bannedSince } = useModerationBlock({
    author,
    permlink,
    checkVideo: !scheduled && !videoDetails?.live,
  });

  // An admin banned this video (`banned` on its doc): the player only serves the
  // deleted notice for it, so the page says "not available", as for a hidden creator.
  const videoBanned = playSourceNow?.banned === true || bannedSince;
  const blocked = authorHidden || videoBanned;
  // Blocked while it was playing: stop it, the page below goes away.
  useEffect(() => { if (blocked) pause(); }, [blocked, pause]);

  // Chapters from a timestamp list in the description, YouTube style. Content
  // seconds, like the rest of the timeline; nothing until the duration is known,
  // because a chapter past the end of the video must not be drawn.
  const chapterDurationSec = Math.floor(adBreakRef.current.contentDuration(playerState.duration) || 0);
  // ⏱️ The creator's timeline (Timeline step / Edit dialog): chapters and link
  // toasters in json_metadata. Its chapters win over a list in the description;
  // a post without them falls back to the description, as before.
  const timelineRaw = videoDetails?.json_metadata ?? videoDetails?.jsonMetadata;
  const postTimeline = useMemo(() => readTimeline(timelineRaw), [timelineRaw]);
  // Right after posting, the player plays the encoder's "still processing" card
  // (a placeholder clip), not the creator's video: its chapters and link toasters
  // would sit on the wrong clip. So while the real video isn't published yet they
  // stay off, re-checked every 20 s until it is. Fails OPEN: if the check can't
  // answer, the timeline shows as usual. Scheduled previews are not encodes.
  const hasTimeline = postTimeline.links.length > 0 || postTimeline.chapters.length > 0;
  const [timelineReady, setTimelineReady] = useState(true);
  useEffect(() => {
    setTimelineReady(true);
    if (!hasTimeline || isLive || scheduled || !author || !permlink) return undefined;
    let alive = true;
    let timer = null;
    const check = () => {
      fetchPlaySource(author, permlink)
        .then((src) => {
          if (!alive) return;
          const ready = !src || src.published;
          setTimelineReady(ready);
          if (!ready) timer = setTimeout(check, 20000);
        })
        .catch(() => { if (alive) setTimelineReady(true); });
    };
    check();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [hasTimeline, isLive, scheduled, author, permlink]);
  // Last: the chapters the video index found in the transcript
  // (lib/videoIndex.js), for a video whose creator set none. Same query as
  // PlayVideo's summary card, so no extra call.
  const indexAnalysis = useIndexMeta(!isLive && !scheduled ? author : null, permlink).data?.analysis || null;
  const uiLang = i18n.resolvedLanguage || i18n.language;
  const chapters = useMemo(() => {
    if (isLive || !timelineReady) return [];
    const fromMeta = chaptersWithEnds(postTimeline.chapters, chapterDurationSec);
    if (fromMeta.length) return fromMeta;
    const fromBody = parseChapters(videoDetails?.body, chapterDurationSec);
    if (fromBody.length) return fromBody;
    const fromIndex = chaptersWithEnds(indexChapters(indexAnalysis, uiLang), chapterDurationSec);
    return fromIndex.length >= 2 ? fromIndex : [];
  }, [postTimeline, videoDetails?.body, chapterDurationSec, isLive, timelineReady, indexAnalysis, uiLang]);
  const liveUnknown = livePending && !liveChecked;
  useEffect(() => { isLiveRef.current = livePending; }, [livePending]);

  // Reported by <LiveStreamPlayer>, which already resolves the room's endpoint.
  const [streamRoomMeta, setStreamRoomMeta] = useState(null);
  const mirrorChatToHive = useStreamChatMirror({
    author,
    permlink,
    // `liveAt` is the server's stamp of the moment the host hit Start, which is
    // also when recording began — so timecodes line up with the VOD's timeline.
    // The post's own timestamp is only a fallback: the announcement broadcast
    // lands some seconds after go-live, and older rooms have no stamp at all.
    startedAt: streamRoomMeta?.liveAt || videoDetails?.created_at,
    hasPost: true,   // we ARE on the post — an announced stream always has one
  });

  // Poster: the SDK's `poster: true` would set <video poster> straight from the
  // RAW metadata thumbnail — for legacy uploads that's the full-resolution
  // original (one is a 12MB JPEG), downloaded just to show a still frame. We turn
  // the SDK's poster off (see usePlayer config) and set the resize-proxied
  // thumbnail ourselves instead (~24KB via fixVideoThumbnail).
  const posterUrl = useMemo(
    () => (videoDetails ? fixVideoThumbnail(videoDetails) : null),
    [videoDetails],
  );
  useEffect(() => {
    const el = videoElRef.current;
    if (el && posterUrl) el.poster = posterUrl;
  }, [posterUrl, videoAttached]);


  const handleVideoEdited = useCallback((changes) => {
    if (!changes) return;
    setEditOverride({
      title: changes.title,
      body: changes.body,
      tags: changes.tags,
      thumbnail_url: changes.thumbnail || undefined,
      // The saved metadata, so an edited timeline (chapters, link toasters)
      // shows at once instead of after the indexer catches up.
      ...(changes.json_metadata ? { json_metadata: changes.json_metadata } : {}),
    });
    // Re-fetch from Hive a few times — the edit may take a moment to propagate
    // across nodes.
    const timers = [8000, 20000, 45000].map((delay) =>
      setTimeout(() => { refetchVideo().catch(() => {}); }, delay)
    );
    return () => timers.forEach(clearTimeout);
  }, [refetchVideo]);

  // Record watch history when video loads (if tracking is enabled)
  useEffect(() => {
    // A handle records history just as well as a Hive name: this is 3Speak's
    // own store, not the chain. Without it an incubating viewer built no
    // history, so nothing could be hidden from them later.
    const historyUser = user || incubationHandle;
    if (scheduled || !historyUser || !author || !permlink || author === 'unknown' || watchHistoryEnabled === false) {
      return;
    }

    const watchKey = `${author}/${permlink}`;
    if (recordedWatchRef.current.has(watchKey)) {
      return; // Already recorded this video in this session
    }

    // Mark as recorded and send to API
    recordedWatchRef.current.add(watchKey);
    recordWatch(historyUser, author, permlink);
    // Take it out of the feeds the viewer already has loaded, so going back shows
    // the same list minus this one video rather than a refetched, reordered feed.
    dropWatchedFromFeeds(queryClient, { author, permlink });
  }, [scheduled, user, incubationHandle, author, permlink, watchHistoryEnabled, queryClient]);

  // Save mini player state on unmount or when switching videos
  const miniPlayerDataRef = useRef(null);
  const prevVideoRef = useRef(v);
  useEffect(() => {
    // A blocked video must not carry on in the mini player.
    miniPlayerDataRef.current = blocked ? null : {
      author,
      permlink,
      title: videoDetails?.title || '',
      currentTime: playerState.currentTime || 0,
      duration: playerState.duration || 0,
    };
  });
  // When the video param changes (clicking another video), save previous video to mini player
  useEffect(() => {
    const prevV = prevVideoRef.current;
    prevVideoRef.current = v;

    if (prevV && prevV !== v) {
      // Save the previous video's data to mini player
      const d = miniPlayerDataRef.current;
      if (d && d.author && d.author !== 'unknown') {
        setMiniPlayer(d);
      }
    }
  }, [v]);
  useEffect(() => {
    // Clear mini player when arriving at watch page
    clearMiniPlayer();
    return () => {
      const d = miniPlayerDataRef.current;
      if (d && d.author && d.author !== 'unknown') {
        setMiniPlayer(d);
      }
    };
  }, []);

  // Suggestion feeds from the checker (items already match the Card3 shape).
  // The related feed is topic/interest/creator-aware (see /feeds/related); it's
  // keyed by the current video so it re-pulls when you navigate to a new one.
  const { data: related, isLoading: relatedLoading } = useQuery({
    queryKey: ['watch-related', author, permlink, showNsfw],
    queryFn: () => fetchRelatedFeed(author, permlink, 24, { nsfw: showNsfw }),
    enabled: !!author && author !== 'unknown' && !!permlink,
    staleTime: 5 * 60 * 1000,
  });
  const relatedItems = related?.videos || EMPTY_LIST;
  // The topic the checker resolved for THIS video — reused by the shorts rail below.
  const currentTopic = related?.currentTopic || null;
  // Recommended SHORTS, interleaved into the recommendation list the same way the
  // home feed does it. Biased to the current video's topic via `?topic=` — a BOOST
  // on the checker, not a filter, so a narrow topic still returns a full rail
  // instead of an empty one.
  //
  // Gated on the related query so we ask ONCE, with the topic already known,
  // rather than firing a topic-less request and refetching a moment later.
  const { data: rawRelatedShorts = EMPTY_LIST } = useQuery({
    queryKey: ['watch-related-shorts', currentTopic, showNsfw, user || null],
    queryFn: async () => {
      const topicParam = currentTopic ? `&topic=${encodeURIComponent(currentTopic)}` : '';
      const url = appendNsfw(
        // The viewer rides along so creators they hid stay out of these rails.
        withViewer(`${SHORTS_API_URL}?page=1&limit=${WATCH_SHORTS_LIMIT}&seed=${getFeedSeed() + WATCH_SHORTS_SEED_OFFSET}${topicParam}`, user),
        showNsfw,
      );
      const r = await fetch(url);
      const j = await r.json();
      return j?.shorts || EMPTY_LIST;
    },
    // Off in Settings → never requested (not fetched-then-hidden).
    enabled: inlineShorts !== false && !relatedLoading && !!permlink,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  // Filter "Hide AI-generated" on the pool, before the rails slice it, so a flagged
  // short is replaced by the next one instead of leaving a hole in the row.
  const relatedShorts = useAiFilteredShorts(rawRelatedShorts);

  // The desktop sidebar list and the mobile list are BOTH mounted (CSS picks one),
  // so each needs its own measurement — a hidden container measures 0 and simply
  // renders no rails, which is exactly what we want.
  const desktopRecRef = useRef(null);
  const mobileRecRef = useRef(null);
  const desktopCols = useGridColumns(desktopRecRef, relatedShorts.length);
  const desktopPerRow = useShortsPerRow(desktopRecRef, relatedShorts.length);
  const mobileCols = useGridColumns(mobileRecRef, relatedShorts.length);
  const mobilePerRow = useShortsPerRow(mobileRecRef, relatedShorts.length);

  // One rail per slot, each a fresh slice — never a PARTIAL row: the tracks are 1fr
  // and stretch to fill, so a short slice would render as a few over-wide cards.
  const renderDesktopRail = useCallback((slot) => {
    if (!desktopPerRow) return null;
    const slice = relatedShorts.slice(slot * desktopPerRow, slot * desktopPerRow + desktopPerRow);
    if (slice.length < desktopPerRow) return null;
    return <ShortsRow shorts={slice} columns={desktopPerRow} />;
  }, [relatedShorts, desktopPerRow]);

  const renderMobileRail = useCallback((slot) => {
    if (!mobilePerRow) return null;
    const slice = relatedShorts.slice(slot * mobilePerRow, slot * mobilePerRow + mobilePerRow);
    if (slice.length < mobilePerRow) return null;
    return <ShortsRow shorts={slice} columns={mobilePerRow} />;
  }, [relatedShorts, mobilePerRow]);

  // Plain trending is only a fallback when the related feed is thin — and now it
  // is only FETCHED then, too. It used to run on every watch page (a ~1.4s
  // request competing with playback) while the recommendation builder below only
  // reads it when there are fewer than 5 related videos, which is the uncommon
  // case. Waiting for `related` costs one sequential request in that rare path
  // and saves the request entirely in the common one.
  const relatedIsThin = !relatedLoading && filterValidVideos(relatedItems).length < 5;
  // NOTE the `= EMPTY_LIST` defaults, not `= []`. A DISABLED query's `data` stays
  // `undefined` indefinitely, so an inline `[]` default mints a brand-new array on
  // every render. `trendingItems` is a dependency of the `suggestedVideos` memo
  // below, which feeds `useContentBatch` — an unstable identity there re-runs its
  // effect every render and spins the page into an infinite render loop, freezing
  // the whole tab (no clicks, no navigation). Harmless while the query was always
  // enabled and its data settled into a stable array; adding `enabled` is what
  // made the default permanent. Same reasoning as EMPTY_LIST at the top of this file.
  const { data: trendingItems = EMPTY_LIST, isLoading: trendingLoading } = useQuery({
    queryKey: ['watch-trending', showNsfw],
    queryFn: () => fetchTrendingFeed(24, { nsfw: showNsfw }),
    enabled: relatedIsThin,
    staleTime: 5 * 60 * 1000,
  });
  const { data: authorItems = EMPTY_LIST, isLoading: authorVideosLoading } = useQuery({
    queryKey: ['watch-author-videos', author],
    queryFn: () => fetchAuthorVideos(author, 12),
    enabled: !!author && author !== 'unknown',
    staleTime: 60 * 1000,
  });
  const suggestionsLoading = relatedLoading;

  // Promoted videos — shown first in recommendations with a "Promoted" badge.
  const [promotedVideos, setPromotedVideos] = useState([]);
  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.VITE_CHECKER_URL}/feeds/promoted?limit=10`)
      .then(r => r.json())
      .then(d => { if (!cancelled && d?.success) setPromotedVideos(d.videos || []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Smart recommendation logic:
  // 1. One promoted video first (badged)
  // 2. Show up to 4 videos from the same author
  // 3. Then show related/recommended videos
  // 4. Fall back to trending if not enough related videos
  // 5. Exclude the current video from all lists
  // The viewer's NSFW and "Hide AI-generated" settings on every list here, before
  // they are cut and before autoplay picks the next one from them. The creator's
  // own uploads (/api/my-videos) come unfiltered from the checker; the feeds
  // leave NSFW out already but are checked the same way. Card3 would hide AI
  // cards on screen, but only after the cut, and autoplay reads this list.
  const hideAi = useAppStore((s) => s.hideAi);
  const aiCandidateKeys = useMemo(() => (hideAi
    ? [authorItems, relatedItems, trendingItems, promotedVideos].flatMap((l) => (Array.isArray(l) ? l : [])).flatMap((v) => [
      aiKey(v?.author?.username || v?.author || v?.owner, v?.permlink),
      v?.owner ? aiKey(v.owner, v.permlink) : null,
    ]).filter(Boolean)
    : EMPTY_LIST), [hideAi, authorItems, relatedItems, trendingItems, promotedVideos]);
  const aiVersion = useAiFlags(aiCandidateKeys);
  const suggestionAllowed = useMemo(() => {
    const me = String(user || '').toLowerCase();
    return (v) => {
      if (!v) return false;
      const by = v.author?.username || v.author || v.owner;
      if (!showNsfw && (v.isNsfwContent === true || v.nsfw === true
        || (Array.isArray(v.tags) && v.tags.some((x) => String(x).toLowerCase() === 'nsfw')))) return false;
      if (hideAi && !(me && [by, v.owner].some((a) => String(a || '').toLowerCase() === me))
        && (isAiFlagged(by, v.permlink) || (v.owner && isAiFlagged(v.owner, v.permlink)))) return false;
      return true;
    };
    // aiVersion: isAiFlagged reads a module cache; the counter is what makes
    // the lists recompute when its answers arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNsfw, hideAi, user, aiVersion]);

  const suggestedVideos = useMemo(() => {
    // Track permlinks to avoid duplicates
    const usedPermlinks = new Set();
    usedPermlinks.add(permlink); // Exclude current video

    // 1. Get up to AUTHOR_VIDEOS_COUNT valid videos from the same author
    const authorVideos = filterValidVideos(authorItems)
      .filter(suggestionAllowed)
      .filter(v => {
        if (usedPermlinks.has(v.permlink)) return false;
        usedPermlinks.add(v.permlink);
        return true;
      })
      .slice(0, AUTHOR_VIDEOS_COUNT);

    // 2. Get related/recommended videos (excluding author's videos and current)
    let recommendations = filterValidVideos(relatedItems)
      .filter(suggestionAllowed)
      .filter(v => {
        if (usedPermlinks.has(v.permlink)) return false;
        usedPermlinks.add(v.permlink);
        return true;
      });

    // 3. If not enough related videos, supplement with trending
    if (recommendations.length < 5) {
      const validTrending = filterValidVideos(trendingItems).filter(suggestionAllowed);
      for (const video of validTrending) {
        if (!usedPermlinks.has(video.permlink) && recommendations.length < 16) {
          recommendations.push(video);
          usedPermlinks.add(video.permlink);
        }
      }
    }

    // 0. One promoted video first (excluding the current one + dupes)
    const promoted = (promotedVideos || [])
      .filter(suggestionAllowed)
      .filter(v => v.permlink !== permlink && !usedPermlinks.has(v.permlink))
      .slice(0, 1)
      .map(v => ({ ...v, _promoted: true }));
    promoted.forEach(v => usedPermlinks.add(v.permlink));

    // Combine: promoted first, then author videos, then recommendations
    return [...promoted, ...authorVideos, ...recommendations];
  }, [authorItems, relatedItems, trendingItems, promotedVideos, author, permlink, suggestionAllowed]);

  // The rest of "More videos": discover pages, asked for only once the viewer
  // scrolls to the end of the recommendations (the sentinel turns it on).
  const [moreWanted, setMoreWanted] = useState(false);
  useEffect(() => { setMoreWanted(false); }, [author, permlink]);
  const moreQ = useInfiniteQuery({
    queryKey: ['watch-more', author, permlink, showNsfw, user || null],
    queryFn: ({ pageParam }) => fetchDiscoverPage(pageParam, {
      limit: WATCH_MORE_PAGE, seed: getFeedSeed() + WATCH_MORE_SEED_OFFSET, nsfw: showNsfw,
    }),
    initialPageParam: 1,
    // Keep paging while a page brings anything: filtering can trim a page short.
    getNextPageParam: (lastPage, allPages) => (lastPage?.length ? allPages.length + 1 : undefined),
    enabled: moreWanted && !!permlink,
    staleTime: 5 * 60 * 1000,
  });
  const moreVideos = useMemo(() => {
    const seen = new Set([permlink, ...suggestedVideos.map((v) => v.permlink)]);
    const out = [...suggestedVideos];
    for (const v of filterValidVideos(moreQ.data?.pages.flat())) {
      if (seen.has(v.permlink) || !suggestionAllowed(v)) continue;
      seen.add(v.permlink);
      out.push(v);
    }
    return out;
  }, [suggestedVideos, moreQ.data, permlink, suggestionAllowed]);
  const moreHasNext = !moreWanted || !!moreQ.hasNextPage;
  const moreLoading = moreQ.isFetching;
  const fetchMorePage = moreQ.fetchNextPage;
  const loadMore = useCallback(() => {
    if (!moreWanted) setMoreWanted(true);
    // A page already on its way is left alone, not cancelled and asked again
    else fetchMorePage({ cancelRefetch: false });
  }, [moreWanted, fetchMorePage]);

  // Batch the Hive content for the recommended list so the tiles can show the
  // real comment count (the feed payload's num_comments is a hardcoded 0).
  const { getContentForVideo: getSuggestedContent } = useContentBatch(moreVideos);

  const suggestedVideosRef = useRef(suggestedVideos);
  suggestedVideosRef.current = suggestedVideos;

  // Batch-check which suggested videos the user has already watched
  useEffect(() => {
    if (!user || suggestedVideos.length === 0) {
      setWatchedMap(new Map());
      return;
    }
    let cancelled = false;
    const videos = suggestedVideos.map(v => ({
      author: v?.author?.username || v?.author?.id || v?.author || v?.owner,
      permlink: v.permlink,
    })).filter(v => v.author && v.permlink);

    batchCheckWatched(user, videos).then(result => {
      if (!cancelled) setWatchedMap(result);
    }).catch(() => {});

    return () => { cancelled = true; };
  }, [user, suggestedVideos]);

  // Build reactions from comment markers: video reactions use the embed URL from metadata
  const reactions = useMemo(() => {
    if (!commentMarkers) return [];
    return commentMarkers
      .filter(m => !m.isLowReputation && !m.isHidden)
      .map((m, i) => {
        const base = {
          id: `reaction-${i}`,
          author: m.label,
          avatar: m.avatar,
          replyCount: m.replyCount,
          pct: m.pct,
          pctIsSeconds: m.pctIsSeconds,
        };
        if (m.isVideo && m.videoUrl) {
          return {
            ...base,
            type: 'video',
            videoUrl: m.videoUrl,
            permlink: m.permlink,
            body: m.body,
          };
        }
        return {
          ...base,
          type: 'comment',
          body: m.body,
          permlink: m.permlink,
        };
      });
  }, [commentMarkers]);

  const reactionCountLabel = useMemo(() => {
    const videoCount = reactions.filter(r => r.type === 'video').length;
    const commentCount = reactions.length - videoCount;
    return (
      <>
        {videoCount > 0 && <span className="watch-reaction-count"><Icon name="videocam" size={16} />{videoCount}</span>}
        {commentCount > 0 && <span className="watch-reaction-count"><Icon name="chat_bubble" size={16} />{commentCount}</span>}
      </>
    );
  }, [reactions]);

  const handleSelectReaction = useCallback((index) => {
    if (index < 0 || index >= (reactions?.length ?? 0)) return;
    setSelectedReactionIndex(index);
    setReactionsVisible(true);
    // Seek main video to this reaction's timeline position (only if it has a timestamp)
    const reaction = reactions[index];
    if (reaction && reaction.pct !== null && playerState.duration > 0) {
      seek(reaction.pct);
    }
  }, [reactions, playerState.duration, seek]);

  // When loading with ?t= parameter and reactions are available, select the closest reaction
  const initialReactionSetRef = useRef(false);
  useEffect(() => {
    if (initialReactionSetRef.current) return;
    if (!reactions || reactions.length === 0) return;
    const startTime = parseInt(searchParams.get('t'), 10);
    if (!(startTime > 0)) return;

    let closestIdx = 0;
    let closestDist = Infinity;
    for (let i = 0; i < reactions.length; i++) {
      const dist = Math.abs(reactions[i].pct - startTime);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
    }

    initialReactionSetRef.current = true;
    setSelectedReactionIndex(closestIdx);
    setReactionsVisible(true);
  }, [reactions, searchParams]);

  // The reaction player (another creator's take, synced to this video), or the
  // way to bring it back once hidden.
  const reactionPanel = reactions.length > 0 ? (
    isReactionPlayerVisible ? (
      <ReactionPlayer
        reactions={reactions}
        selectedIndex={selectedReactionIndex}
        onSelectReaction={handleSelectReaction}
        onClose={() => setReactionsVisible(false)}
        size={reactionSize}
        onSetSize={chooseReactionSize}
        currentTime={playerState.currentTime}
        duration={playerState.duration}
        mainIsPlaying={!playerState.paused}
        onReactionPlay={pause}
      />
    ) : (
      <Button variant="secondary" block className="show-reactions-btn" icon="smart_display" onClick={() => setReactionsVisible(true)}>
        {t('watch.reactions.show')}
        <span className="watch-reaction-counts">{reactionCountLabel}</span>
      </Button>
    )
  ) : null;

  const isNetworkError = videoIsError && !videoDetails;
  const isLoading = scheduled ? scheduledLoading : videoLoading;

  if (blocked) {
    return (
      <div className="watch-error">
        <EmptyState
          icon="visibility_off"
          title={t('watch.errors.notAvailable')}
          action={<Button variant="inverse" next onClick={() => navigate('/')}>{t('watch.errors.goHome')}</Button>}
        />
      </div>
    );
  }

  // Do NOT block the whole page on `isLoading`.
  //
  // The player needs only author/permlink — both parsed from the URL with zero
  // I/O — but the <video> element lives in the JSX below and `loadVideo` waits on
  // `videoAttached`. A full-page loader here made the chain strictly serial:
  // Hive RPC (condenser_api.get_content) → render → element attaches →
  // /api/embed → playable URL. Rendering straight away lets /api/embed run
  // CONCURRENTLY with the RPC, so playback no longer waits on metadata it does
  // not need. Both this component and PlayVideo treat `videoDetails` as optional
  // (PlayVideo has zero unguarded derefs plus its own `mediaLoading` prop), so
  // title/description/stats simply fill in when the RPC lands.
  //
  // The "not found" branch must therefore wait for loading to FINISH — otherwise
  // every video flashes an error before its metadata arrives.
  // A premiere before its start (or started, while its post is on the way): the
  // countdown with Notify me, in place of the page.
  if (premiereInfo.premiere && (premiereState === 'soon' || (premiereState === 'live' && !videoDetails))) {
    return (
      <div className="play-container watch-page watch-premiere">
        <SEOHead title={premiereInfo.premiere.title || permlink} author={author} url={`https://3speak.tv/@${author}/${permlink}`} />
        <PremiereCountdown premiere={premiereInfo.premiere} serverNow={premiereInfo.serverNow} starting={premiereState === 'live'} />
      </div>
    );
  }
  // Not on Hive (yet): is it a premiere? Wait for that answer before "not found".
  if (!isLoading && !videoDetails && premiereInfo.loading) {
    return (
      <div className="watch-error" role="status">
        <Icon name="progress_activity" size={32} className="v2-spin" />
      </div>
    );
  }

  if (!isLoading && !videoDetails) {
    return (
      <div className="watch-error">
        <EmptyState
          icon={scheduled ? 'event_busy' : (isNetworkError ? 'wifi_off' : 'search_off')}
          title={scheduled
            ? t('watch.errors.scheduledNotFound')
            : (isNetworkError ? t('watch.errors.network') : t('watch.errors.notFound'))}
          action={scheduled
            ? <Button variant="secondary" onClick={() => navigate('/profile')}>{t('watch.errors.backToProfile')}</Button>
            : <Button variant="inverse" icon="refresh" onClick={() => refetchVideo()}>{t('common.actions.retry')}</Button>}
        />
      </div>
    );
  }

  // What search engines read after rendering (the OG prerender answers bots
  // that run no JavaScript the same way): the video index's one-line summary as
  // the description, and a VideoObject whose chapters are Clips.
  const seo = (() => {
    const url = `https://3speak.tv/@${author}/${permlink}`;
    const title = betterTitle(videoDetails?.title, indexAnalysis) || videoDetails?.title || '';
    const description = String(indexAnalysis?.summary_short_en || '').trim() || undefined;
    let image;
    try { image = posterUrl ? new URL(posterUrl, 'https://3speak.tv').href : undefined; } catch { image = undefined; }
    const secs = Math.floor(chapterDurationSec || 0);
    const uploaded = videoDetails?.created_at ? new Date(videoDetails.created_at) : null;
    const uploadIso = uploaded && !Number.isNaN(uploaded.getTime()) ? uploaded.toISOString() : null;
    const ld = {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: title,
      description: description || title,
      url,
      ...(image ? { thumbnailUrl: image } : {}),
      ...(uploadIso ? { uploadDate: uploadIso } : {}),
      ...(secs > 0 ? { duration: `PT${Math.floor(secs / 3600) ? `${Math.floor(secs / 3600)}H` : ''}${Math.floor((secs % 3600) / 60)}M${secs % 60}S` } : {}),
      author: { '@type': 'Person', name: `@${author}`, url: `https://3speak.tv/@${author}` },
      ...(chapters.length ? {
        hasPart: chapters.map((c) => ({
          '@type': 'Clip',
          name: c.title,
          startOffset: c.start,
          ...(c.end ? { endOffset: c.end } : {}),
          url: `${url}?t=${c.start}`,
        })),
      } : {}),
    };
    return { url, title, description, image, ld };
  })();

  return (
    <div className={`play-container watch-page${isReactionPlayerVisible && reactions.length > 0 ? ` reaction-${reactionSize}` : ''}${v2 ? ' watch-v2' : ''}${theater && !isLive ? ' is-theater' : ''}`}>
      {/* Put the video's title in the browser tab (Helmet → <title>). SEOHead
          appends " | 3Speak"; falls back to the default title when unknown. */}
      {videoDetails?.title && (
        <SEOHead
          title={seo.title}
          description={seo.description}
          image={seo.image}
          author={author}
          url={seo.url}
          type="video.other"
          structuredData={seo.ld}
        />
      )}
      <AmbientGlow getVideoEl={() => player?.element} glowMode={simple ? 'off' : glowMode} />
      <PlayVideo
        belowPlayerSlot={(
          <>
        {premiereState === 'live' && (
          <PremiereBar
            premiere={premiereInfo.premiere}
            serverNow={premiereInfo.serverNow}
            currentTime={adBreakRef.current.contentTime(playerState.currentTime)}
            onJump={(sec) => { seek(adBreakRef.current.playerTimeFor?.(sec) ?? sec); player?.play?.()?.catch?.(() => {}); }}
          />
        )}
        {surfChannel && (
          <SurfBar
            channel={surfChannel}
            author={author}
            permlink={permlink}
            flipRef={surfFlipRef}
            overlayTarget={isFullscreen ? wrapperRef.current : null}
            overlayVisible={controlsVisible}
          />
        )}
        {/* 🔐 The creator's own guest list, shown only to them. Server re-checks
            ownership on every call, so rendering this is a convenience, not a
            permission. Keyed on the EMBED asset id, which is what the gate knows
            the video by and is not always the Hive permlink. */}
        {isGatedPost && user && author && user.toLowerCase() === String(author).toLowerCase() && (
          <>
            <GuestListEditor permlink={gateVideoId || permlink} />
            <EarlyAccessEditor permlink={gateVideoId || permlink} />
            <PostOneTimeEditor author={author} permlink={permlink} videoId={gateVideoId || permlink} />
          </>
        )}
        {/* 🔐 Supporters-only posts. With a free preview playing above, a state
            card (33a "You're watching a free preview"); with nothing to play, the
            lock is drawn over the player (31c) and this is its one action. */}
        {/* "Join to watch": only members of the channel unlock it (3Speak Pro no
            longer does). The gate's 402 names the channel; early access says
            from when everyone can watch. */}
        {isGatedPost && gatedPlayback.isLocked && (gatedPlayback.previewUrl || gatedPlayback.state === 'error' ? (
          <div className="gated-paywall" role="status">
            <span className="gated-paywall__icon" aria-hidden="true"><Icon name="workspace_premium" size={24} /></span>
            <div className="gated-paywall__text">
              <strong>{gatedPlayback.state === 'error' ? t('watch.gated.title') : t('watch.gated.preview')}</strong>
              <span>
                {gatedPlayback.state === 'error' ? t('watch.gated.checkFailed') : t('memberships.toJoin.previewSub', { channel: gatedChannel })}
              </span>
              {gatedPlayback.publicAt && (
                <span>{t('memberships.toJoin.earlyAccess', { date: formatDate(gatedPlayback.publicAt, { dateStyle: 'medium', timeStyle: 'short' }) })}</span>
              )}
              <div className="gated-paywall__actions">
                <JoinMembershipButton channel={gatedChannel} variant="primary" size={36} always label={t('memberships.toJoin.cta')} className="gated-paywall__cta" />
                <PostUnlockButton author={author} permlink={permlink} size={36} className="gated-paywall__cta" onUnlocked={gatedPlayback.retry} />
              </div>
            </div>
          </div>
        ) : (
          <div className="gated-lock-actions">
            <JoinMembershipButton channel={gatedChannel} variant="primary" size={48} block always label={t('memberships.toJoin.cta')} className="gated-lock-cta" />
            <PostUnlockButton author={author} permlink={permlink} size={48} block className="gated-lock-cta" onUnlocked={gatedPlayback.retry} />
          </div>
        ))}
          </>
        )}
        playerOverlay={isGatedPost && gatedPlayback.isLocked && !gatedPlayback.previewUrl && gatedPlayback.state !== 'error' ? (
          <div className="gated-lock" role="status">
            <span className="gated-lock__icon" aria-hidden="true"><Icon name="workspace_premium" size={28} /></span>
            <b>{t('memberships.toJoin.title')}</b>
            <span>{t('memberships.toJoin.body', { channel: gatedChannel })}</span>
            {gatedPlayback.publicAt && (
              <span>{t('memberships.toJoin.earlyAccess', { date: formatDate(gatedPlayback.publicAt, { dateStyle: 'medium', timeStyle: 'short' }) })}</span>
            )}
          </div>
        ) : null}
        videoDetails={videoDetails}
        author={author}
        permlink={permlink}
        isLive={isLive}
        streamRoom={videoDetails?.roomName}
        onLiveChatSent={mirrorChatToHive}
        vodAssetPending={vodProcessing}
        onStreamRoomMeta={setStreamRoomMeta}
        mediaUnavailable={!livePending && mediaUnavailable}
        mediaBlocked={!livePending && playbackBlocked}
        onRetryPlayback={retryPlayback}
        mediaLoading={liveUnknown || (!livePending && mediaLoading)}
        videoRef={videoRef}
        // Disclosure, countdown, Skip, banner click target and ticker: built by
        // useAdPlayback, so the chat's inline player draws exactly the same thing.
        {...adChrome}
        wrapperRef={wrapperRef}
        playlistData={showPlaylist ? playlistData : null}
        onClosePlaylist={() => setShowPlaylist(false)}
        onVideoEdited={handleVideoEdited}
        overrideBody={editOverride?.body}
        timelineLinks={isLive || !timelineReady ? null : postTimeline.links}
        timelineResetKey={`${author}/${permlink}`}
        tickerShown={!!tickerVisible && !tickerHeld}
        surfActive={!!surfChannel}
        scheduled={scheduled}
        scheduledOn={scheduledDoc?.scheduledOn}
        mediaScheduledOn={unavailableScheduledOn || null}
        onEditScheduled={() => { pause(); setScheduledEditOpen(true); }}
        videoControls={{
          /* 🚨 THE TIMELINE IS DRAWN IN CONTENT SECONDS, NOT THE FILE'S.
           *
           * The spot is stitched into the manifest, so the file is longer than the
           * creator's video by exactly the ad and every position after the cut sits
           * that much further along. A bar measured against the file therefore shows
           * a region belonging to the ad and puts every chapter marker, every heatmap
           * peak and every scrub thumbnail out by the ad's length once past it.
           *
           * VideoControls is a pure function of currentTime, duration and onSeek, so
           * mapping those three here makes the whole control content-native — the
           * progress fill, the markers, the preview and the clock — with nothing
           * inside it needing to know an ad exists.
           *
           * While the spot runs, contentTime() pins to the cut point, so the bar
           * holds still for the ad's length rather than advancing through seconds the
           * creator never made. That is also why the ad cannot be scrubbed into any
           * more: no content second maps inside it. */
          currentTime: adBreakRef.current.contentTime(playerState.currentTime),
          duration: adBreakRef.current.contentDuration(playerState.duration),
          // A fraction of the FILE, so it has to be re-expressed as a fraction of the
          // content or the buffered bar runs ahead of the fill it sits behind.
          buffered: (() => {
            const ab = adBreakRef.current;
            const d = ab.contentDuration(playerState.duration);
            if (!(d > 0) || !(playerState.duration > 0)) return playerState.buffered;
            return Math.min(1, ab.contentTime(playerState.buffered * playerState.duration) / d);
          })(),
          isPlaying: !playerState.paused,
          isMuted: playerState.muted,
          volume: playerState.volume,
          isFullscreen,
          isVisible: controlsVisible,
          onTogglePlay: togglePlay,
          onToggleMute: () => setMuted(!playerState.muted),
          onVolumeChange: (val) => {
            setVolume(val);
            if (val === 0) {
              setMuted(true);
            } else if (playerState.muted) {
              setMuted(false);
            }
          },
          /* Ten seconds of the VIDEO, not of the file. Stepping back over a spot in
             file seconds would land inside it and then be bounced out again. */
          onSeekBackward: () => {
            const ab = adBreakRef.current;
            const at = ab.contentTime(playerState.currentTime);
            seek(ab.playerTimeFor(Math.max(0, at - 10)));
          },
          /* 🚨 Refused while the lock is on, and refused HERE as well as in the guard.
           *
           * The guard alone would work — it puts the playhead back either way — but it
           * does so after the seek has been issued, which is a visible twitch of the
           * bar and, on HLS, a real seek the player then has to unwind. Saying no at
           * the source costs nothing and the viewer sees a control that simply does
           * not respond, which is what a disabled control should look like. */
          onSeekForward: () => {
            const ab = adBreakRef.current;
            if (ab.seekLocked(playerState.currentTime)) return;
            const at = ab.contentTime(playerState.currentTime);
            const end = ab.contentDuration(playerState.duration);
            seek(ab.playerTimeFor(Math.min(end, at + 10)));
          },
          // The bar hands back a content second; the player needs the file's.
          onSeek: (tSec) => {
            const ab = adBreakRef.current;
            const to = ab.playerTimeFor(tSec);
            if (ab.lockedSeekTarget(to, playerState.currentTime) != null) return;
            seek(to);
          },
          onRefreshReactions: refreshMarkers,
          onToggleFullscreen: handleToggleFullscreen,
          onMouseMove: showControlsTemporarily,
          onToggleControls: toggleControlsVisibility,
          onPause: pause,
          // The editor over the page (PlayVideo): the player stops downloading the
          // video behind it (it buffers up to a minute ahead, even paused), so the
          // editor gets the line for its own copy; on again once it closes.
          onStopLoading: () => player?.hls?.stopLoad?.(),
          onResumeLoading: () => player?.hls?.startLoad?.(),
          // A wide reaction only under a landscape video at the top of a post.
          reactLandscape: !videoVertical && !videoDetails?.parent_author,
          onReactToMoment: handleReactToMoment,
          markers: resolvedMarkers,
          chapters,
          replayHeatmap,
          previewVideoId: playerLoadId,
          getPlaybackHeight,
          onMarkerSelect: handleSelectReaction,
          onTogglePip: handleTogglePip,
          videoEnded,
          onReplay: handleReplay,
          onClipModeChange: (active) => { clipModeActiveRef.current = active; },
          onPopupOpen: (open) => { popupOpenRef.current = open; },
          autoplayBlocked,
          onAutoplayTap: togglePlay,
          autoplayNext,
          onToggleAutoplay: toggleAutoplayNext,
          autoplayHeld,
          nextUp,
          onCancelNextUp: cancelNextUp,
          onPlayNextNow: playNextNow,
          endSuggestions: suggestedVideos
            .filter(v => {
              const a = v?.author?.username || v?.author?.id || v?.author || v?.owner;
              const key = `${a}/${v.permlink}`;
              return !playedVideosRef.current.has(key) && !watchedMap.has(key);
            })
            .slice(0, 5),
          qualityLevels,
          currentQuality,
          onQualityChange: handleQualityChange,
          glowMode,
          onToggleGlow: toggleGlow,
          subtitleLanguages,
          selectedSubtitleLang,
          onSubtitleChange: selectSubtitleLang,
          subtitleLoading,
          subtitleCues,
          // CONTENT time, not player time. Cues are timed against the creator's
          // video; a stitched spot pushes everything after it later in the PLAYER's
          // timeline, so raw currentTime runs every cue early by the length of the
          // spot for the whole rest of the video. Same mapping the watch tracking
          // already uses, and for the same reason.
          subtitleCurrentTime: adBreakRef.current.contentTime(playerState.currentTime),
          subtitleStyle,
          onSubtitleStyleChange: updateSubtitleStyle,
          playbackRate: playerState.playbackRate,
          onPlaybackRateChange: choosePlaybackRate,
          onHoldControls: holdControls,
          onReleaseControls: releaseControls,
          isTheater: theater,
          onToggleTheater: isLive ? null : toggleTheater,
          loop,
          onToggleLoop: () => setLoop((v) => !v),
        }}
        // The reactions on the timeline: full width under the description at
        // the cinema size. No tab in the side panel (owner 2026-11-12).
        onReact={handleReactToMoment}
        upNext={suggestedVideos.slice(0, 10)}
        cinemaReactionPanel={reactionSize === 'cinema' && reactions.length > 0 ? reactionPanel : null}
        // The premiere's chat: live beside the player while it runs, then the
        // timecoded replay ("Premiere chat") whose times seek.
        premiereTab={premiereState === 'live' || premiereState === 'ended' ? {
          live: premiereState === 'live',
          render: (onSeek) => (
            <PremiereChat owner={author} permlink={permlink} live={premiereState === 'live'} onSeek={premiereState === 'ended' ? onSeek : null} />
          ),
        } : (videoDetails?.live && liveVodReady ? {
          // A finished stream's VOD: its live chat (the timecoded Hive comments
          // the chat mirror wrote) and its polls, following the video.
          live: false,
          label: t('liveInteract.replay.tab'),
          render: (onSeek, currentTime) => (
            <StreamChatReplay author={author} permlink={permlink} currentTime={currentTime} onSeek={onSeek} />
          ),
        } : null)}
      />

      {/* Next in the playlist (02): the next five from the same playlist, then
          the playlist page behind the chevron. */}
      {showPlaylist && playlistData?.playlist && Array.isArray(playlistData.videos) && playlistData.currentIndex != null
        && playlistData.videos.length > playlistData.currentIndex + 1 && (() => {
        const { playlist, videos, currentIndex } = playlistData;
        const first = currentIndex + 1;
        const next = videos.slice(first, first + 5);
        const name = playlist.name || playlist.title;
        // The community's name; a bare id (hive-123456) says nothing, so leave it out.
        const fromTitle = videoDetails?.community?.title;
        const from = fromTitle && !/^hive-\d+$/.test(fromTitle) ? fromTitle : null;
        return (
          <section className="watch-more watch-next" aria-label={t('watch.nextIn', { name })}>
            <div className="watch-more__head">
              <h2>{t('watch.nextIn', { name })}</h2>
              <span className="watch-more__count num">{first + 1} / {videos.length}</span>
              <span className="watch-more__rule" aria-hidden="true" />
              {from && <span className="watch-more__from">{t('watch.fromCommunity', { name: from })}</span>}
              {playlist.id && (
                <Link to={`/playlist/${playlist.id}`} className="watch-more__all" aria-label={name} title={name}>
                  <Icon name="chevron_right" size={20} />
                </Link>
              )}
            </div>
            <div className="watch-next__grid">
              {next.map((v, i) => {
                const pos = first + i;
                const d = Number(v.duration) || 0;
                return (
                  <Link
                    key={`${v.author}-${v.permlink}`}
                    to={`/@${v.author}/${v.permlink}?playlist=${playlist.id}&pos=${pos}`}
                    state={{ playlist, videos, currentIndex: pos }}
                    className="watch-next__card"
                  >
                    <span className="watch-next__thumb">
                      <img src={fixVideoThumbnail(v)} alt="" loading="lazy" onError={(e) => { e.currentTarget.src = fallbackImg; }} />
                      <span className="watch-next__n num">{String(pos + 1).padStart(2, '0')}</span>
                      {d > 0 && <span className="watch-next__d num">{Math.floor(d / 60)}:{String(Math.floor(d % 60)).padStart(2, '0')}</span>}
                    </span>
                    <b className="watch-next__title">{v.title}</b>
                    <span className="watch-next__author">{v.author}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* More videos (02 "what's next" shelf), with a shorts rail every few rows,
          growing as you scroll. The wide grid and the phone grid are BOTH mounted
          (CSS picks one), so each measures its own columns for the rails; the
          hidden one's sentinel never comes into view. */}
      {/* Simple layout: one plain list behind its own row. */}
      {simple && suggestedVideos.length > 0 && (
        <SimpleFold row label={t('watch.moreVideos')} className="watch-more-fold">
          <Card3 videos={moreVideos} loading={false} shortTimeAgo={false} getContentForVideo={getSuggestedContent} />
          <InfiniteSentinel hasMore={moreHasNext} loading={moreLoading} onLoadMore={loadMore} />
        </SimpleFold>
      )}
      {!simple && suggestedVideos.length > 0 && (
        <section className="watch-more watch-more--wide" ref={desktopRecRef} aria-label={t('watch.moreVideos')}>
          <div className="watch-more__head">
            <h2>{t('watch.moreVideos')}</h2>
            <span className="watch-more__rule" aria-hidden="true" />
          </div>
          <Card3
            videos={moreVideos}
            loading={false}
            shortTimeAgo={false}
            getContentForVideo={getSuggestedContent}
            interleaveEvery={desktopCols > 0 && relatedShorts.length ? desktopCols * WATCH_ROWS_PER_SHORTS_RAIL : 0}
            renderInterleave={relatedShorts.length ? renderDesktopRail : null}
          />
          <InfiniteSentinel hasMore={moreHasNext} loading={moreLoading} onLoadMore={loadMore} />
        </section>
      )}

      {!simple && suggestedVideos.length > 0 && (
        <section className="watch-more watch-more--narrow mobile-recommended" ref={mobileRecRef} aria-label={t('watch.moreVideos')}>
          <div className="watch-more__head">
            <h2>{t('watch.moreVideos')}</h2>
            <span className="watch-more__rule" aria-hidden="true" />
          </div>
          <Card3
            videos={moreVideos}
            loading={false}
            shortTimeAgo={false}
            getContentForVideo={getSuggestedContent}
            interleaveEvery={mobileCols > 0 && relatedShorts.length ? mobileCols * WATCH_ROWS_PER_SHORTS_RAIL : 0}
            renderInterleave={relatedShorts.length ? renderMobileRail : null}
          />
          <InfiniteSentinel hasMore={moreHasNext} loading={moreLoading} onLoadMore={loadMore} />
        </section>
      )}

      {/* Scheduled-post editor popup — opened by the pen on the watch page so the
          author stays on the video instead of being sent to /draft. */}
      <EditScheduledModal
        isOpen={scheduled && scheduledEditOpen}
        permlink={permlink}
        onClose={() => setScheduledEditOpen(false)}
        onSaved={() => { setScheduledEditOpen(false); setScheduledRefreshKey((k) => k + 1); }}
        onCancelled={() => { setScheduledEditOpen(false); navigate('/profile'); }}
      />
    </div>
  );
}

export default Watch;
