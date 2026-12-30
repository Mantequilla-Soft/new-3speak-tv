import PropTypes from "prop-types";
import WatchCollaborators from './WatchCollaborators';
import { usePostCollaborators } from '../../lib/collabs';
import { getHiveUrl } from '../../utils/hiveNode';
import "./PlayVideo.scss";
import VideoControls from "../VideoControls/VideoControls";
import PayoutAmount from "../PayoutAmount/PayoutAmount";
import { lazy, Suspense, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { fetchHiveProfile, fetchPlaySource } from "../../lib/videoData";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import BlogContent from "./BlogContent";
import PollCard from "../Polls/PollCard";
import { pollFromMeta, pollQuestionFromMeta } from "../../lib/polls";
import CommentSection from "./CommentSection";
import LiveStreamPlayer from "./LiveStreamPlayer";
import VideoStats from "../CreatorStats/VideoStats";
import { fetchVideoHasStats } from "../../lib/creatorStats";
import ShortsFromVideo from "../ShortsFromVideo/ShortsFromVideo";
import { useClipPreview, useShortRangeParam } from "../../hooks/useClipPreview";
import ShareChooserModal from "../Chat/ShareChooserModal";
import { useAppStore } from '../../lib/store';
import { fetchIncubationLikes, voteIncubation } from '../../lib/incubation';
import { estimate, getUersContent, getVotePower } from "../../utils/hiveUtils";
import ToolTip from "../tooltip/ToolTip";
import BeneficiariesTooltip from "../tooltip/BeneficiariesTooltip";
import { useNavigate } from "react-router-dom";
import SkeletonLoader from "./SkeletonLoader";
import TipModal from "../../components/tip-reward/TipModal";
import BoostWall from "../boosts/BoostWall";
import { useBoostWall } from "../../lib/boosts";
import { createDoubleTapSeek, STREAK_MS } from '../../lib/doubleTapSeek';
import { toastIn } from '../../utils/toast';
import { TailChase } from 'ldrs/react';
import 'ldrs/react/TailChase.css';
import { getFollowers, getRelationshipBetweenAccounts } from "../../hive-api/api";
import CommentVoteTooltip from "../tooltip/CommentVoteTooltip";
import { prefetchVideoTagsV2 } from '../../utils/tagsV2';
import AiBadge from '../AiBadge/AiBadge';
import axios from "axios";
import { useTranslation, Trans } from "react-i18next";
import { formatTimeAgo } from "../../i18n";
import mantequillaLogo from "../../assets/mantequilla-logo.png";
import threespeakLogoDark from "../../assets/image/3S_logodark.png";
import { HIVE_API_URL, CHECKER_URL, FEATURE_EDITOR, storiesEnabledFor } from '../../utils/config';
import { getViewerTags, getMyViewerTag } from '../../utils/viewerTag';
import { displayTag, saveInterestsToHive } from '../../utils/interests';
import { ALL_TOPIC_SLUGS } from '../../utils/tagsV2';

// Show the crowd topic consensus (viewer votes + auto/transcription tags, each
// with its % share) under the author tags. Set VITE_SHOW_TOPIC_TAGS=false to hide.
const SHOW_TOPIC_TAGS =
  String(import.meta.env.VITE_SHOW_TOPIC_TAGS).toLowerCase() !== 'false';
import { fixVideoThumbnail, fallbackImg } from '../../utils/fixThumbnails';
import { isLoggedIn, followWithAioha } from "../../hive-api/aioha";
import AddToPlaylistModal from "../AddToPlaylistModal/AddToPlaylistModal";
import VideoPlaylists from "../VideoPlaylists/VideoPlaylists";
import PlaylistBar from "../PlaylistBar/PlaylistBar";
import { useMyPlaylists, isVideoInPlaylist } from "../../hooks/useMyPlaylists";
import { removeFromPlaylist } from "../../utils/playlistOperations";
import { hideVideo, unhideVideo, hideCreator, unhideCreator, refreshRailsAfterHide } from "../../utils/userFilters";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import AuthorBadge from "../AuthorBadge/AuthorBadge";
import useReblog from '../../hooks/useReblog';
import PromoteModal from '../Promote/PromoteModal';
import { recordReshare, getResharesForVideo } from '../../utils/reshares';
import EditorModal from '../modal/EditorModal';
import { checkRemix, remixBlockedMessage, remixChainAuthors } from '../../utils/remixChain';
import { teaserLengthOk, POST_AS_SHORT_MIN_SECONDS } from '../../lib/teaserSourceFile';
import { blockIfUploadsPausedNow } from '../../lib/uploadsPaused';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import SubtitleOverlay from '../SubtitleOverlay/SubtitleOverlay';
import TimelineToasters from './TimelineToasters';
import ReportModal, { isReported } from '../modal/ReportModal';
import EditVideoModal from './EditVideoModal';
import FullscreenActions from './FullscreenActions';
import useTitleMeta from '../../hooks/useTitleMeta';
import TitleTranslate from '../TitleTranslate/TitleTranslate';
import VideoAbout from '../VideoIndex/VideoAbout';
import MoreLikeThis from '../VideoIndex/MoreLikeThis';
import { useIndexMeta, betterTitle } from '../../lib/videoIndex';
import AccountImg from '../HiveAvatar/AccountImg';
import useUnstickPlayerWhileTyping from '../../hooks/useUnstickPlayerWhileTyping';
import Transcript from './Transcript';
import { useSimpleLayout } from '../../lib/simpleLayout';
import SimplePanels from '../Simple/SimplePanels';
import SimpleFold from '../Simple/SimpleFold';
import WatchTabs, { useWideWatch, useSideTab } from './WatchTabs';
import WatchDock from './WatchDock';
import useListenAndSaveTiles from './useListenAndSaveTiles';
import { SupportersPane, VotersPane, ChapterCards, ChapterList, UpNextList, MediaState, compactNumber } from './WatchPanels';
import { listSubtitleLanguages } from '../../hooks/useSubtitles';
import { canSubscribe, setCommunitySubscription } from '../Communities/communitySubscribe';
import { Button as UiButton, Segmented, StatusPill } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import { SUPPORTED_LANGUAGES } from '../../utils/translate';
import KeyboardShortcuts from './KeyboardShortcuts';
import { isTypingTarget, volumeAfter, percentSeekTarget, captionToggleTarget, arrowsSetVolume } from '../../lib/playerKeys';
import MadeFromThis from "../MadeFromThis/MadeFromThis";
import StreamChapters from "../openpods/StreamChapters";
import { audioVersionUpload, makeAudioVersion } from "../../lib/audioVersion";
import JoinMembershipButton from '../memberships/JoinMembershipButton';
import { useShareBounty, useShareEarnOpen, useVideoBounty } from '../../lib/shareBountyApi';
import { shareLink, earnsFromSharing, canFundShare, fundShareLabels } from '../../utils/shareBounty';
import { rememberShareJoined } from '../../lib/shareJoined';
import ShareEarnNote from '../ShareBounty/ShareEarnNote';
import MountWhenOpened from '../common/LazyMount';
const QuoteCardModal = lazy(() => import("../QuoteCard/QuoteCardModal"));
const SavePartDialog = lazy(() => import("../Moments/SavePartDialog"));
const FundShareModal = lazy(() => import("../ShareBounty/FundShareModal"));

// Every toast from this module is headed "Video"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Video');

dayjs.extend(relativeTime);

// Stable identity for "no chapters", so memo deps don't change every render.
const EMPTY_CHAPTERS = [];

// The dock's actions that work over the fullscreen player (FullscreenActions):
// in place, or in a dialog that portals into it. The rest leave fullscreen first.
const FULLSCREEN_STAY = new Set(['share', 'shareEarn', 'save', 'tip', 'hype', 'promote', 'fundShare', 'follow', 'watch-later', 'not-interested', 'hide-creator', 'report']);

const PlayVideo = ({ videoDetails, author, permlink, mediaUnavailable = false, mediaBlocked = false, onRetryPlayback = null, mediaLoading = false, playlistData, onClosePlaylist, videoControls, cinemaReactionPanel, videoRef, wrapperRef, onVideoEdited, overrideBody, scheduled = false, scheduledOn = null, mediaScheduledOn = null, onEditScheduled, isLive = false, streamRoom = null, liveChatSlot = null, onLiveChatSent = null, vodAssetPending = false, onStreamRoomMeta = null, belowPlayerSlot = null, sponsorLabel = null, adCountdown = null, bannerHit = null, tickerSlot = null, adSkip = null, adPlaying = false, adLocked = false, timelineLinks = null, timelineResetKey = null, tickerShown = false, surfActive = false, onReact = null, upNext = null, playerOverlay = null, premiereTab = null }) => {
  const { t } = useTranslation();
  const { user, authenticated } = useAppStore();
  const isPremium = !!usePremiumStatus(user)?.premium;
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  // Actions that move value on Hive: promoting spends funds, tipping sends
  // them, and a clip/remix publishes a post that pays its original author
  // through beneficiaries. None can work without a Hive account.
  const viewerHasNoAccount = !!incubationHandle;
  // The POST itself is off-chain. Nobody can vote, tip or promote it — not even
  // a Hive user — because there is nothing on chain to act on. A different
  // situation from the viewer lacking an account, so it gets its own wording.
  const postIsOffChain = !!videoDetails?._incubation;
  const videoMeta = videoDetails?.json_metadata ?? videoDetails?.jsonMetadata;
  const videoPoll = useMemo(() => pollFromMeta(videoMeta), [videoMeta]);
  // A live stream's post (openpodAnnounce): its recording is the VOD here.
  const isStreamPost = useMemo(() => {
    let m = videoMeta;
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch { m = null; } }
    return !!(m?.video?.live || m?.video?.info?.live || (Array.isArray(m?.tags) && m.tags.includes('openpod')));
  }, [videoMeta]);
  const videoPollQuestion = useMemo(() => pollQuestionFromMeta(videoMeta), [videoMeta]);
  const lockedForIncubation = viewerHasNoAccount || postIsOffChain;

  // VOTING is the exception to that lock. A vote on an off-chain post is stored
  // rather than broadcast — it moves no rewards and is never replayed — so it
  // works for everyone, including a Hive user, and including an incubating
  // viewer voting on anything. Only a signed-out visitor is refused.
  //
  // Deliberately NOT relabelled: it is the same gesture in the same place, and
  // a second word for it would make people wonder which one counted.
  const voteIsOffChain = postIsOffChain || viewerHasNoAccount;
  const [offChainVoted, setOffChainVoted] = useState(false);
  const [offChainVotes, setOffChainVotes] = useState(null);
  // Keyed on voteIsOffChain, NOT postIsOffChain. An incubating viewer's vote is
  // stored off-chain wherever it lands, including on an ordinary Hive video, so
  // loading the count only for off-chain POSTS meant their vote was saved and
  // then never shown: the count stayed null, the optimistic bump below leaves
  // null alone, and the label renders nothing for a falsy count. From the
  // viewer's side, voting did nothing at all.
  // `token` cancels a load whose video has since changed, so a slow response for
  // the previous post cannot land on this one.
  const loadOffChainLikes = useCallback((token) => {
    if (!voteIsOffChain || !author || !permlink) return undefined;
    return fetchIncubationLikes(author, permlink, user || incubationHandle)
      .then((d) => {
        if (token?.cancelled) return;
        setOffChainVotes(d.count ?? 0);
        setOffChainVoted(!!d.liked);
      })
      .catch(() => { /* the count is decoration; the button still works */ });
  }, [voteIsOffChain, author, permlink, user, incubationHandle]);

  useEffect(() => {
    const token = { cancelled: false };
    loadOffChainLikes(token);
    return () => { token.cancelled = true; };
  }, [loadOffChainLikes]);

  const handleOffChainVote = useCallback(async () => {
    if (!authenticated) return;
    const next = !offChainVoted;
    // Optimistic: the write is a single row and the failure path puts it back.
    setOffChainVoted(next);
    setOffChainVotes((n) => (n == null ? n : Math.max(0, n + (next ? 1 : -1))));
    try {
      await voteIncubation(author, permlink, next ? 10000 : 0);
      // Re-read rather than trust the guess: the optimistic bump cannot move a
      // count that was still unknown, and other people vote on this too.
      loadOffChainLikes();
    } catch (err) {
      setOffChainVoted(!next);
      setOffChainVotes((n) => (n == null ? n : Math.max(0, n + (next ? -1 : 1))));
      toast.error(err.message || t('watch.vote.saveFailed'));
    }
  }, [authenticated, offChainVoted, author, permlink, loadOffChainLikes]);
  // The viewer's own reason wins when both apply: it is the one they can act on.
  const LOCKED_TITLE = viewerHasNoAccount
    ? t('watch.locked.noAccount')
    : t('watch.locked.offChainPost');

  // Spread LAST onto a locked button so it overrides that button's own title
  // and onClick.
  //
  // aria-disabled rather than `disabled`: a disabled button fires no mouse
  // events in Chrome or Firefox, so its title tooltip never appears — and the
  // tooltip explaining WHY it is locked is the whole point. This keeps the
  // element interactive enough to be hovered while refusing the action, and
  // a click says the same thing for anyone on a touch screen with no hover.
  const lockProps = lockedForIncubation
    ? {
        'aria-disabled': true,
        title: LOCKED_TITLE,
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          toast.info(LOCKED_TITLE);
        },
      }
    : {};
  const interests = useAppStore((s) => s.interests);
  const setInterests = useAppStore((s) => s.setInterests);

  // Add a topic to the user's interests (from the topic popup), persisting to Hive.
  const addToInterests = useCallback(async (tag) => {
    if (!user) { toast.error(t('watch.interests.loginRequired')); return; }
    if (!ALL_TOPIC_SLUGS.includes(tag)) return;
    const cur = useAppStore.getState().interests || [];
    if (cur.includes(tag)) return;
    const next = [...cur, tag];
    setInterests(next); // optimistic
    try {
      const saved = await saveInterestsToHive(user, next);
      setInterests(saved);
      toast.success(t('watch.interests.added', { tag: displayTag(tag) }));
    } catch (e) {
      setInterests(cur); // revert on failure
      toast.error(e?.message || t('watch.interests.saveFailed'));
    }
  }, [user, setInterests]);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const lastTouchRef = useRef(0); // prevent touch+mouse double-fire
  // Our own handle on the <video>. Watch passes `videoRef` as a CALLBACK ref (the
  // player attaches through it), so there is no `.current` to read; this ref
  // forwards the element to that callback and keeps it for the hold-to-speed-up
  // and frame-rate code here. Stable, so the player is never re-attached.
  const [videoNode, setVideoNode] = useState(null);
  const attachVideo = useCallback((el) => {
    setVideoNode(el);
    if (typeof videoRef === 'function') videoRef(el);
    else if (videoRef) videoRef.current = el;
  }, [videoRef]);
  // Press-and-hold on the video plays it fast (2x) for as long as it is held, the
  // way YouTube does; sliding left / right while holding picks another temporary
  // speed, and letting go puts the viewer's own speed back. The tap action
  // (play/pause, or show the controls on a phone) therefore runs on RELEASE, and
  // only when the hold didn't fire.
  const LONG_PRESS_MS = 500;
  // From one frame a second up to 10x. Browsers play that fast, but most go silent
  // somewhere above 4x and the stream has to arrive that much faster too, so the
  // top end is for skimming. The bottom end, FRAME_STEP, is below what any browser
  // will set as a playback rate (~0.06x), so it is done by hand: paused, one frame
  // forward every second.
  const FRAME_STEP = 'frame';
  const HOLD_SPEEDS = [FRAME_STEP, 0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const HOLD_START_INDEX = HOLD_SPEEDS.indexOf(2);
  const HOLD_STEP_PX = 32;   // slide this far for the next speed
  const PRESS_SLOP_PX = 12;  // moving more than this before the hold fires = not a hold
  const pressTimerRef = useRef(null);
  const pressFiredRef = useRef(false);
  const pressStartXRef = useRef(0);
  // The running hold: { base, wasPaused, startX, index, end } or null.
  const holdRef = useRef(null);
  // The speed badge on the video: { rate, holding } while held, then briefly the
  // restored speed as it fades out.
  const [speedBadge, setSpeedBadge] = useState(null);
  const speedBadgeTimerRef = useRef(null);
  // A one-second icon in the middle of the video confirming what a key, click or
  // tap on the video just did. `n` restarts the animation on a repeat press.
  const [actionFlash, setActionFlash] = useState(null);
  const flashTimerRef = useRef(null);
  const flashAction = (kind) => {
    clearTimeout(flashTimerRef.current);
    setActionFlash((f) => ({ kind, n: (f?.n || 0) + 1 }));
    flashTimerRef.current = setTimeout(() => setActionFlash(null), 1000);
  };
  useEffect(() => () => clearTimeout(flashTimerRef.current), []);

  // Double tap on the left or right of the picture skips 10 s (touch only, like
  // phone video apps and the embed player). `dtap` is the side's ripple with the
  // seconds skipped so far; it fades once the run of taps ends.
  const dtapRef = useRef(null);
  if (!dtapRef.current) dtapRef.current = createDoubleTapSeek();
  const [dtap, setDtap] = useState(null);
  const dtapTimerRef = useRef(null);
  // Where the run of taps started (content seconds). Each tap jumps to start ± total
  // rather than "10 s from now": between quick taps the player has not reported the
  // last jump yet, so "now" would still be the old time.
  const dtapStartRef = useRef(0);
  useEffect(() => () => clearTimeout(dtapTimerRef.current), []);

  const titleMeta = useTitleMeta(author, permlink);
  // The video index's analysis (lib/videoIndex.js): summary card, a readable
  // title for a file-name title, "More like this". Not for a live stream or a
  // scheduled post, which the index has not seen.
  const indexMeta = useIndexMeta(!isLive && !scheduled ? author : null, permlink).data;
  const analysis = indexMeta?.analysis || null;
  const improvedTitle = betterTitle(videoDetails?.title, analysis);
  const shownTitle = titleMeta.translatedTitle || improvedTitle || videoDetails?.title;
  const [videoStatsOpen, setVideoStatsOpen] = useState(false);
  const [videoHasStats, setVideoHasStats] = useState(false);
  // Watch-page stats show to the video's owner and to admins (tibfox/badadib)...
  const STATS_ADMINS = ['tibfox', 'badadib'];
  const isStatsViewer = authenticated && !scheduled && !!author && !!permlink &&
    (user?.toLowerCase() === author?.toLowerCase() || STATS_ADMINS.includes(user?.toLowerCase()));
  // ...but only once we've confirmed the video actually has watch records.
  const canSeeVideoStats = isStatsViewer && videoHasStats;

  // Long press on the video. Not while an ad plays: the controls are down for the
  // spot, the advertiser's seconds are not ours to fast-forward, and a hold then
  // is just a slow tap.
  const videoEl = () => videoNode;

  const endHold = () => {
    const h = holdRef.current;
    if (!h) return;
    holdRef.current = null;
    h.end();
    h.stopFrames();
    const vc = controlsRef.current;
    vc?.onPlaybackRateChange?.(h.base);
    // It was paused before the hold played it: pause it again.
    if (h.wasPaused && videoEl() && !videoEl().paused) vc?.onTogglePlay?.();
    clearTimeout(speedBadgeTimerRef.current);
    setSpeedBadge({ rate: h.base, holding: false });
    speedBadgeTimerRef.current = setTimeout(() => setSpeedBadge(null), 700);
  };

  const beginHold = () => {
    const vc = controlsRef.current;
    if (!vc?.onPlaybackRateChange) return;
    const el = videoEl();
    const base = el?.playbackRate || vc.playbackRate || 1;
    const wasPaused = el ? el.paused : !vc.isPlaying;
    if (wasPaused) vc.onTogglePlay?.();
    let frameTimer = null;
    const stopFrames = () => {
      if (!frameTimer) return;
      clearInterval(frameTimer);
      frameTimer = null;
      videoEl()?.play?.()?.catch?.(() => {});
    };
    const setRate = (index) => {
      const rate = HOLD_SPEEDS[index];
      const v = videoEl();
      if (rate === FRAME_STEP) {
        if (!frameTimer && v) {
          v.pause();
          frameTimer = setInterval(() => {
            const el = videoEl();
            if (el && Number.isFinite(el.duration)) el.currentTime = Math.min(el.duration, el.currentTime + frameSecRef.current);
          }, 1000);
        }
      } else {
        stopFrames();
        // A browser that will not play this fast (or slow) throws; stay at the last speed.
        try { controlsRef.current?.onPlaybackRateChange?.(rate); } catch { /* unsupported rate */ }
      }
      clearTimeout(speedBadgeTimerRef.current);
      setSpeedBadge({ rate, holding: true });
    };
    // Tracked on the window, not the video: the pointer may slide off the frame,
    // and letting go anywhere must still end the hold.
    const onMove = (e) => {
      const h = holdRef.current;
      if (!h) return;
      const x = e.touches ? e.touches[0]?.clientX : e.clientX;
      if (x == null) return;
      const index = Math.max(0, Math.min(HOLD_SPEEDS.length - 1,
        HOLD_START_INDEX + Math.round((x - h.startX) / HOLD_STEP_PX)));
      if (index !== h.index) { h.index = index; setRate(index); }
    };
    const onEnd = () => endHold();
    const onHidden = () => { if (document.hidden) endHold(); };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    window.addEventListener('blur', onEnd);
    document.addEventListener('visibilitychange', onHidden);
    holdRef.current = {
      base,
      wasPaused,
      startX: pressStartXRef.current,
      index: HOLD_START_INDEX,
      stopFrames,
      end: () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onEnd);
        window.removeEventListener('blur', onEnd);
        document.removeEventListener('visibilitychange', onHidden);
      },
    };
    setRate(HOLD_START_INDEX);
  };

  const startPress = (clientX) => {
    pressFiredRef.current = false;
    pressStartXRef.current = clientX;
    clearTimeout(pressTimerRef.current);
    if (adPlaying || !videoControls?.onPlaybackRateChange) return;
    pressTimerRef.current = setTimeout(() => {
      pressTimerRef.current = null;
      pressFiredRef.current = true;
      try { navigator.vibrate?.(15); } catch { /* not supported */ }
      beginHold();
    }, LONG_PRESS_MS);
  };
  // Moving before the hold fires means a swipe or a drag, not a hold.
  const pressMoved = (clientX) => {
    if (pressTimerRef.current && Math.abs(clientX - pressStartXRef.current) > PRESS_SLOP_PX) cancelPress();
  };
  // True when the press was a plain tap, so the caller runs the tap action.
  const endPress = () => {
    clearTimeout(pressTimerRef.current);
    pressTimerRef.current = null;
    return !pressFiredRef.current;
  };
  const cancelPress = () => {
    clearTimeout(pressTimerRef.current);
    pressTimerRef.current = null;
  };
  // Leaving the page mid-hold must not leave the video stuck fast.
  useEffect(() => () => {
    clearTimeout(pressTimerRef.current);
    clearTimeout(speedBadgeTimerRef.current);
    if (holdRef.current) { holdRef.current.end(); holdRef.current.stopFrames(); holdRef.current = null; }
  }, []);

  // Keyboard, YouTube style: ← / → skip (the same 10s and the same ad lock as the
  // on-screen buttons), space plays/pauses, "," / "." step one frame back /
  // forward (pausing first, as stepping only makes sense on a still frame).
  // Never while typing, and never with a modifier held, so browser and OS
  // shortcuts keep working.
  const controlsRef = useRef(videoControls);
  controlsRef.current = videoControls;
  const flashActionRef = useRef(flashAction);
  flashActionRef.current = flashAction;
  const adLockedRef = useRef(adLocked);
  adLockedRef.current = adLocked || adPlaying;
  // S saves, Shift+S shares: the keys the action menu shows on its tiles (07d).
  // Filled in below, once the handlers exist.
  const menuKeysRef = useRef({});
  // The "?" sheet listing every key (KeyboardShortcuts).
  const [keysOpen, setKeysOpen] = useState(false);
  // Channel surfing (SurfBar): the up / down arrows change the channel then.
  const surfActiveRef = useRef(surfActive);
  surfActiveRef.current = surfActive;
  const wideRef = useRef(false);
  // Frame length, measured from the decoder while the video plays (the smallest
  // gap between two presented frames: a dropped frame only makes a gap larger).
  const frameSecRef = useRef(1 / 30);
  // Where the last frame step went. Steps arrive faster than the player reports
  // the new time, so the next one starts from here rather than from a stale clock.
  const stepRef = useRef({ to: 0, at: 0 });
  useEffect(() => {
    const el = videoNode;
    if (!el || typeof el.requestVideoFrameCallback !== 'function') return undefined;
    let last = null; let id = 0; let best = Infinity;
    const onFrame = (_now, meta) => {
      if (last != null && !el.paused && el.playbackRate === 1) {
        const d = meta.mediaTime - last;
        if (d > 1 / 121 && d < 1 / 9 && d < best) { best = d; frameSecRef.current = d; }
      }
      last = meta.mediaTime;
      id = el.requestVideoFrameCallback(onFrame);
    };
    id = el.requestVideoFrameCallback(onFrame);
    return () => el.cancelVideoFrameCallback?.(id);
  }, [videoNode, permlink]);

  useEffect(() => {
    if (isLive) return undefined;
    const onKey = (e) => {
      const vc = controlsRef.current;
      if (!vc || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const tgt = e.target;
      const tag = tgt?.tagName;
      if (isTypingTarget(tgt)) return;
      // A dialog the key was pressed in, or a modal that's open, owns the
      // keyboard. Not any [role=dialog] on the page: the cookie banner is one,
      // and it would switch the shortcuts off for every new visitor.
      if (tgt?.closest?.('[role="dialog"], [aria-modal="true"]')) return;
      const modal = document.querySelector('[aria-modal="true"]');
      if (modal && modal.getClientRects().length) return;
      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          flashActionRef.current('back');
          vc.onSeekBackward?.();
          break;
        case 'ArrowRight':
          e.preventDefault();
          // Refused while an ad break holds the playhead; don't claim a skip.
          if (!adLockedRef.current) flashActionRef.current('forward');
          vc.onSeekForward?.();
          break;
        case 'j':
        case 'J':
          e.preventDefault();
          flashActionRef.current('back');
          vc.onSeekBackward?.();
          break;
        case 'l':
        case 'L':
          e.preventDefault();
          if (!adLockedRef.current) flashActionRef.current('forward');
          vc.onSeekForward?.();
          break;
        case 'k':
        case 'K':
          e.preventDefault();
          flashActionRef.current(vc.isPlaying ? 'pause' : 'play');
          vc.onTogglePlay?.();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          vc.onToggleFullscreen?.();
          break;
        case 'm':
        case 'M':
          e.preventDefault();
          flashActionRef.current(vc.isMuted ? 'unmuted' : 'muted');
          vc.onToggleMute?.();
          break;
        case 'c':
        case 'C': {
          if (!vc.onSubtitleChange) break;
          let remembered = null;
          try { remembered = localStorage.getItem('3speak-subtitle-lang'); } catch { /* storage off */ }
          const next = captionToggleTarget(vc.subtitleLanguages, vc.selectedSubtitleLang, {
            remembered, uiLang: document.documentElement.lang,
          });
          if (next === undefined) break;
          e.preventDefault();
          flashActionRef.current(next ? 'captions' : 'captionsOff');
          vc.onSubtitleChange(next);
          break;
        }
        case 't':
        case 'T':
          if (!vc.onToggleTheater || !wideRef.current || document.fullscreenElement) break;
          e.preventDefault();
          vc.onToggleTheater();
          break;
        case 'ArrowUp':
        case 'ArrowDown': {
          // Volume only while the player is what the viewer is at, and never while
          // surfing: the surf bar's channel up / down (lib/playerKeys.js).
          const wrap = wrapperRef && typeof wrapperRef === 'object' ? wrapperRef.current : null;
          if (!vc.onVolumeChange || !arrowsSetVolume(tgt, wrap, {
            surfing: surfActiveRef.current,
            fullscreen: !!document.fullscreenElement,
            viewportHeight: window.innerHeight,
          })) break;
          e.preventDefault();
          const vol = volumeAfter(vc.volume, vc.isMuted, e.key === 'ArrowUp' ? 1 : -1);
          flashActionRef.current(vol > 0 ? 'volume' : 'muted');
          vc.onVolumeChange(vol);
          break;
        }
        case '?':
          e.preventDefault();
          setKeysOpen(true);
          break;
        case ' ':
        case 'Spacebar': {
          // A focused button or link already acts on space; don't toggle twice.
          // Except the player's own control buttons: one keeps focus after a
          // click, and space then pressed IT again, so clicking fullscreen and
          // hitting space left fullscreen instead of pausing. There space means
          // play/pause, like any video player; the preventDefault below stops
          // the button's own activation. (Enter still presses the button.)
          const playerButton = !!tgt?.closest?.('.video-controls .vc-btn');
          if (!playerButton && (tag === 'BUTTON' || tag === 'A' || tgt?.getAttribute?.('role') === 'button')) return;
          e.preventDefault(); // and don't scroll the page
          flashActionRef.current(vc.isPlaying ? 'pause' : 'play');
          vc.onTogglePlay?.();
          break;
        }
        case 's':
        case 'S': {
          const run = e.shiftKey ? menuKeysRef.current.share : menuKeysRef.current.save;
          if (!run) break;
          e.preventDefault();
          run();
          break;
        }
        case ',':
        case '.': {
          e.preventDefault();
          if (vc.isPlaying) vc.onTogglePlay?.();
          const now = Date.now();
          const from = now - stepRef.current.at < 1000 ? stepRef.current.to : (vc.currentTime || 0);
          const end = vc.duration || Infinity;
          const to = Math.min(end, Math.max(0, from + (e.key === '.' ? 1 : -1) * frameSecRef.current));
          stepRef.current = { to, at: now };
          vc.onSeek?.(to);
          break;
        }
        default: {
          // 0 to 9: that tenth of the video (0 is the start).
          const to = percentSeekTarget(e.key, vc.duration);
          if (to === null) break;
          e.preventDefault();
          vc.onSeek?.(to);
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isLive, wrapperRef]);

  // A timestamp clicked in the description or a comment. The reader is usually
  // scrolled down past the player by then, so bring it back into view, and
  // start it if it was paused: clicking "4:12" means "show me 4:12".
  const seekFromText = (tSec) => {
    if (!videoControls?.onSeek) return;
    videoControls.onSeek(tSec);
    const el = wrapperRef && typeof wrapperRef === 'object' ? wrapperRef.current : null;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (videoControls.isPlaying === false) videoControls.onTogglePlay?.();
  };

  useEffect(() => {
    setVideoHasStats(false);
    setVideoStatsOpen(false);
    if (!isStatsViewer) return;
    let cancelled = false;
    fetchVideoHasStats(author, permlink)
      .then((d) => { if (!cancelled) setVideoHasStats(!!d?.hasData); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isStatsViewer, author, permlink]);

  // State
  const [tooltipVoters, setTooltipVoters] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [payoutInfo, setPayoutInfo] = useState(null);
  const [showBeneficiaries, setShowBeneficiaries] = useState(false);
  const [pinnedBeneficiaries, setPinnedBeneficiaries] = useState(false);
  const payoutRef = useRef(null);
  const [isTipModalOpen, setIsTipModalOpen] = useState(false);
  // The Boost button's window: the tip window with a message for the boost wall.
  const [isBoostOpen, setIsBoostOpen] = useState(false);
  const [tipNudgeVisible, setTipNudgeVisible] = useState(false);
  const tipNudgeShownRef = useRef(false);
  const [isVoted, setIsVoted] = useState(false);
  const [followData, setFollowData] = useState(null);
  const [showTooltip, setShowTooltip] = useState(false);
  const [optimisticVoteCount, setOptimisticVoteCount] = useState(0);
  const [accountData, setAccountData] = useState(null);
  const [voteValue, setVoteValue] = useState(0.0);
  const [weight, setWeight] = useState(100);
  const [view, setView] = useState(0);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  // The transcript line a quote card is being made of (components/QuoteCard).
  const [quoteCue, setQuoteCue] = useState(null);
  // "Save this part" (components/Moments/SavePartDialog): { at, resume } while open.
  const [savePart, setSavePart] = useState(null);
  const [savedMoment, setSavedMoment] = useState(null); // its comment, for the discussion
  // "Publish as audio": the MP3 is being made on the server (lib/audioVersion.js).
  const [audioVersionBusy, setAudioVersionBusy] = useState(false);
  // Chapters the edit dialog starts from (a stream's highlights, StreamChapters).
  const [suggestedChapters, setSuggestedChapters] = useState(null);
  const [promoteOpen, setPromoteOpen] = useState(false);
  // "Fund sharing" (Share & earn) on your own video.
  const [fundShareOpen, setFundShareOpen] = useState(false);
  const shareEarnOpen = useShareEarnOpen();
  const [isRemovingWatchLater, setIsRemovingWatchLater] = useState(false);
  const [communityData, setCommunityData] = useState(null);
  const [communitySubscribed, setCommunitySubscribed] = useState(false);
  const [joinBusy, setJoinBusy] = useState(false);
  // Phones: the sticky player gives way while a comment is being typed.
  useUnstickPlayerWhileTyping();
  const [shareChooserOpen, setShareChooserOpen] = useState(false);
  const [isFollowingCreator, setIsFollowingCreator] = useState(null);
  // A collab post's co-creators who accepted (lib/collabs.js): on the video beside the author.
  const collaborators = usePostCollaborators(postIsOffChain || scheduled ? null : author, permlink);
  const [followLoading, setFollowLoading] = useState(false);

  // Reshare state
  const [reshareCount, setReshareCount] = useState(0);
  const [hasReshared, setHasReshared] = useState(false);

  // Remix/clip eligibility (embed videos only, except meno)
  const [canRemixClip, setCanRemixClip] = useState(false);
  const [remixClipKnown, setRemixClipKnown] = useState(false);

  // Editor modal state
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editorVideoUrl, setEditorVideoUrl] = useState(null);
  const [editorVideoName, setEditorVideoName] = useState(null);
  const [editorClipStart, setEditorClipStart] = useState(null);
  const [editorClipEnd, setEditorClipEnd] = useState(null);
  const [editorRemixChain, setEditorRemixChain] = useState(null);
  const [editorVideoType, setEditorVideoType] = useState('video');
  // "Post as Short": the video the Short teases ({ author, permlink }), else null
  const [editorTeaser, setEditorTeaser] = useState(null);
  // While the editor is open the player behind it neither plays nor keeps
  // downloading the video (Watch's onStopLoading): the editor downloads the same
  // video and needs the line. Loading goes on again when it closes.
  useEffect(() => {
    if (!showEditorModal) return undefined;
    controlsRef.current?.onPause?.();
    controlsRef.current?.onStopLoading?.();
    return () => { controlsRef.current?.onResumeLoading?.(); };
  }, [showEditorModal]);
  const [remixDropdownOpen, setRemixDropdownOpen] = useState(false);
  const remixDropdownRef = useRef(null);

  // Clip mode state
  const [clipMode, setClipMode] = useState(false); // false | 'start' | 'end' | 'done'
  const [clipStart, setClipStart] = useState(null);
  const [clipEnd, setClipEnd] = useState(null);

  // Notify parent when clip mode changes (disables autoplay)
  useEffect(() => {
    if (videoControls?.onClipModeChange) {
      videoControls.onClipModeChange(!!clipMode);
    }
  }, [clipMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tip nudge at 90% playtime, for anyone watching someone else's video. Signed
  // out, the tip window opens on Lightning, which needs no Hive account.
  useEffect(() => {
    const duration = videoControls?.duration;
    const currentTime = videoControls?.currentTime;
    if (!duration || duration < 10 || tipNudgeShownRef.current) return;
    if (user === author) return;
    const triggerAt = duration * 0.9;
    if (currentTime >= triggerAt) {
      setTipNudgeVisible(true);
      tipNudgeShownRef.current = true;
    }
  }, [videoControls?.currentTime, videoControls?.duration, authenticated, user, author]);

  // Reset nudge state when video changes
  useEffect(() => {
    tipNudgeShownRef.current = false;
    setTipNudgeVisible(false);
  }, [author, permlink]);

  // Warm the v2-tag lookup while the page loads, so the vote dialog already knows
  // which tag picker to draw when it opens (otherwise the wrong one flashes).
  useEffect(() => {
    prefetchVideoTagsV2(author, permlink);
  }, [author, permlink]);

  // Report popup open state to parent (blocks autoplay). Not the tip nudge: it
  // shows at 90% on nearly every video and stays until dismissed, so counting it
  // stopped autoplay-next and channel surfing at the end of almost everything.
  useEffect(() => {
    const isVotePopupOpen = showTooltip && authenticated && isLoggedIn();
    videoControls?.onPopupOpen?.(isTipModalOpen || isBoostOpen || isVotePopupOpen);
  }, [isTipModalOpen, isBoostOpen, showTooltip, authenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  // Watch Later detection
  const { data: myPlaylists = [], refetch: refetchPlaylists } = useMyPlaylists({ enabled: !!user });
  const watchLaterPlaylist = useMemo(() => myPlaylists.find(p => p.name === 'Watch Later'), [myPlaylists]);
  const isInWatchLater = useMemo(() => watchLaterPlaylist ? isVideoInPlaylist(watchLaterPlaylist, author, permlink) : false, [watchLaterPlaylist, author, permlink]);

  const handleRemoveFromWatchLater = useCallback(async () => {
    if (!watchLaterPlaylist || isRemovingWatchLater) return;
    setIsRemovingWatchLater(true);
    try {
      await removeFromPlaylist(watchLaterPlaylist.id, author, permlink);
      toast.success(t('watch.watchLater.removed'));
      setTimeout(() => {
        refetchPlaylists();
        queryClient.invalidateQueries({ queryKey: ['myPlaylists'] });
        queryClient.invalidateQueries({ queryKey: ['userPlaylists'] });
      }, 2000);
    } catch (error) {
      toast.error(t('watch.watchLater.removeFailed', { error: error.message }));
    } finally {
      setIsRemovingWatchLater(false);
    }
  }, [watchLaterPlaylist, author, permlink, isRemovingWatchLater, refetchPlaylists, queryClient]);

  // Memoized format function
  const formatRelativeTime = useCallback((date) => formatTimeAgo(dayjs(date).toDate(), { style: 'narrow' }), []);

  // Uploader profile — from Hive (lib/videoData), not the retired union API.
  const profileName = videoDetails?.author?.username || videoDetails?.author?.id || author;
  const { data: profile } = useQuery({
    queryKey: ['hive-profile', profileName],
    queryFn: () => fetchHiveProfile(profileName),
    enabled: !!profileName && profileName !== 'unknown',
    staleTime: 5 * 60 * 1000,
  });

  // HLS source — resolved from play.3speak.tv by author/permlink (only used by
  // the clip/remix editor; the main player resolves its own source).
  const { data: playSource } = useQuery({
    queryKey: ['play-source', author, permlink],
    queryFn: () => fetchPlaySource(author, permlink),
    enabled: !!author && !!permlink,
    staleTime: 5 * 60 * 1000,
  });
  const spkvideo = playSource || videoDetails?.spkvideo;
  
  // Fetch extended video details (mantecurated etc.) from checker API
  const [extendedDetails, setExtendedDetails] = useState({});
  useEffect(() => {
    if (!author || !permlink) return;
    const url = `${import.meta.env.VITE_CHECKER_URL}/videodetails/${author}/${permlink}`;
    fetch(url).then(r => r.json()).then(setExtendedDetails).catch(() => {});
  }, [author, permlink]);

  // ── Topic consensus: viewer votes + auto/transcription tags, each with its %.
  // Shown under the author tags. Set VITE_SHOW_TOPIC_TAGS=false to hide.
  // `topicRefreshKey` lets a successful vote-with-tag re-pull the fresh shares.
  const [topicTags, setTopicTags] = useState(null);
  const [topicRefreshKey, setTopicRefreshKey] = useState(0);
  useEffect(() => {
    if (!SHOW_TOPIC_TAGS || !author || !permlink) return undefined;
    let alive = true;
    getViewerTags(author, permlink)
      .then((d) => { if (alive) setTopicTags(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, [author, permlink, topicRefreshKey]);
  const refreshTopicTags = useCallback(() => setTopicRefreshKey((k) => k + 1), []);

  // Topic-chip voters tooltip: hover previews it, click pins it (like the vote
  // counter). Each holds { tag, el } where el is the hovered/clicked chip.
  const [tagTipHover, setTagTipHover] = useState(null);
  const [tagTipPinned, setTagTipPinned] = useState(null);
  const activeTagTip = tagTipPinned || tagTipHover;

  // After the 7-day payout window the vote does nothing — the button becomes a
  // "Tag" button (the popup itself switches to tag-only, see CommentVoteTooltip).
  const votingClosed = useMemo(() => {
    const c = videoDetails?.created || videoDetails?.created_at;
    return !!c && (Date.now() - new Date(c).getTime()) > 7 * 24 * 60 * 60 * 1000;
  }, [videoDetails?.created, videoDetails?.created_at]);

  // Once voting is closed, the CTA becomes a one-shot "Tag" button — hide it
  // entirely if this user has already tagged the video. Re-checks after a tag
  // (topicRefreshKey bumps on success).
  const [alreadyTagged, setAlreadyTagged] = useState(false);
  useEffect(() => {
    if (!votingClosed || !authenticated || !user || !author || !permlink) { setAlreadyTagged(false); return undefined; }
    let alive = true;
    getMyViewerTag(user, author, permlink).then((r) => { if (alive) setAlreadyTagged(!!r?.tagged); });
    return () => { alive = false; };
  }, [votingClosed, authenticated, user, author, permlink, topicRefreshKey]);

  // Memoized values. Clean up author tags: split any comma-joined values,
  // strip a leading '#', trim, drop empties + dupes — so both the chip label
  // and the /t/:tag link use the bare tag.
  const tags = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const raw of (videoDetails?.tags || [])) {
      for (const part of String(raw).split(',')) {
        const tag = part.trim().replace(/^#+/, '').trim();
        if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
      }
    }
    return out.slice(0, 7);
  }, [videoDetails?.tags]);
  const comunity_name = useMemo(
    () => communityData?.title || videoDetails?.community?.title,
    [communityData?.title, videoDetails?.community?.title]
  );
  const community_id = useMemo(() => {
    const raw = videoDetails?.community?._id;
    return raw ? raw.split('/').pop() : null;
  }, [videoDetails?.community?._id]);

  // Memoized video URL
  const videoUrlSelected = useMemo(() => {
    if (!spkvideo?.play_url) return null;
    
    const url = spkvideo.play_url;
    if (url.startsWith("ipfs://")) {
      const ipfsHash = url.replace("ipfs://", "");
      return `https://hotipfs-3speak-1.b-cdn.net/ipfs/${ipfsHash}`;
    }
    return url;
  }, [spkvideo?.play_url]);

  // Memoized callbacks to prevent recreating functions
  const calculateVoteValue = useCallback(async (account, percent) => {
    try {
      const data = await estimate(account, percent);
      setVoteValue(data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  const getTooltipVoters = useCallback(async () => {
    try {
      const data = await getUersContent(author, permlink);
      if (!data) return;

      // Batch state updates to prevent multiple re-renders
      const updates = {};

      if (data.active_votes) {
        updates.optimisticVoteCount = data.active_votes.length;
        updates.isVoted = data.active_votes.some(vote => vote.voter === user);

        const totalRshares = data.active_votes.reduce(
          (sum, vote) => sum + parseInt(vote.rshares),
          0
        );

        const totalPayout =
          parseFloat(data.pending_payout_value) > 0
            ? parseFloat(data.pending_payout_value)
            : parseFloat(data.total_payout_value) + parseFloat(data.curator_payout_value);

        // Keep ALL voters (sorted by weight). The tooltip shows the top 10 on
        // hover and the full list when pinned (click).
        const topVotes = data.active_votes
          .sort((a, b) => parseInt(b.rshares) - parseInt(a.rshares))
          .map(vote => {
            const reward =
              totalRshares > 0
                ? (parseInt(vote.rshares) / totalRshares) * totalPayout
                : 0;
            return {
              username: vote.voter,
              reward: +reward.toFixed(3),
              // The voter's own weight (10000 = 100%) and when, for the
              // voters list beside the description.
              weight: vote.percent != null ? Number(vote.percent) / 100 : null,
              time: vote.time || null,
            };
          });

        updates.tooltipVoters = topVotes;
      }

      // Extract beneficiaries and payout breakdown
      const isPaidOut = parseFloat(data.pending_payout_value) === 0 && parseFloat(data.total_payout_value) > 0;
      if (data.beneficiaries?.length) {
        setBeneficiaries(
          data.beneficiaries
            .map(b => ({ account: b.account, weight: b.weight / 100 }))
            .sort((a, b) => b.weight - a.weight)
        );
      } else {
        setBeneficiaries([]);
      }
      if (isPaidOut) {
        const curatorPayout = parseFloat(data.curator_payout_value);
        const authorPayout = parseFloat(data.total_payout_value);
        setPayoutInfo({ isPaidOut: true, curatorPayout, authorPayout, totalPayout: curatorPayout + authorPayout });
      } else {
        setPayoutInfo({ isPaidOut: false, pendingPayout: parseFloat(data.pending_payout_value) });
      }

      // Single state update
      setOptimisticVoteCount(updates.optimisticVoteCount || 0);
      setIsVoted(updates.isVoted || false);
      setTooltipVoters(updates.tooltipVoters || []);

      // Determine remix/clip eligibility from MongoDB via checker
      setRemixClipKnown(false);
      try {
        const reusableRes = await axios.get(`${CHECKER_URL}/api/video/${author}/${permlink}`);
        setCanRemixClip(reusableRes.data?.success && !!reusableRes.data.reusable);
        setRemixClipKnown(true);
      } catch {
        setCanRemixClip(false);
      }
    } catch (error) {
      console.error("Error fetching upvotes:", error);
    }
  }, [author, permlink, user]);

  const speakWatchData = useCallback(async () => {
    // The legacy `/apiv2/@author/permlink` call that used to lead this function is
    // gone: the endpoint is retired (it answers 401) and the only thing it fed —
    // `speakData` — was never read anywhere. So every watch page was paying for a
    // request that could only fail, to populate state nothing consumes.
    //
    // View count from the checker /views — the same source the cards use
    // (the legacy apiv2 endpoint is gone, which is why this read as 0 before).
    try {
      const vres = await axios.post(
        `${CHECKER_URL}/views`,
        { videos: [{ author, permlink }] },
        { timeout: 15000 },
      );
      const count = vres.data?.data?.[`${author}/${permlink}`];
      if (typeof count === 'number') setView(count);
    } catch (err) {
      console.error('Error fetching view count:', err.message);
    }
  }, [author, permlink]);

  const getFollowersCount = useCallback(async (authorName) => {
    try {
      const follower = await getFollowers(authorName);
      setFollowData(follower);
    } catch (err) {
      console.error(err);
    }
  }, []);


  // Effect: Fetch account data (only once when user changes)
  useEffect(() => {
    if (!user) return;
    
    const fetchAccountData = async () => {
      try {
        const result = await getVotePower(user);
        if (result?.account) {
          setAccountData(result.account);
          await calculateVoteValue(result.account, weight);
        }
      } catch (err) {
        console.error('Error fetching account:', err);
      }
    };
    
    fetchAccountData();
  }, [user, calculateVoteValue, weight]);

  // Effect: Fetch speak data, followers, reputation, and follow status (only when author/permlink changes)
  // A warm-up (off-chain) post's author has no Hive account: no followers,
  // reputation or follow relationship to ask Hive for. Which kind of post this is
  // is only known once videoDetails has loaded, so the Hive half waits for it.
  const detailsReady = !!videoDetails;
  useEffect(() => {
    if (!author || !permlink) return;

    speakWatchData();
    if (!detailsReady || postIsOffChain) return;
    getFollowersCount(author);

    // Check follow relationship for FAB button
    if (user && author !== user) {
      setIsFollowingCreator(null);
      getRelationshipBetweenAccounts(user, author).then((relation) => {
        if (relation?.follows != null) setIsFollowingCreator(relation.follows);
      }).catch(() => {});
    }
  }, [author, permlink, speakWatchData, getFollowersCount, user, postIsOffChain, detailsReady]);

  // Effect: Get tooltip voters (only when author/permlink/user changes). Off-chain
  // posts have no Hive votes; their likes come from loadOffChainLikes.
  useEffect(() => {
    if (!author || !permlink || !detailsReady || postIsOffChain) return;
    getTooltipVoters();
  }, [author, permlink, getTooltipVoters, postIsOffChain, detailsReady]);

  // Effect: Fetch community data (subscribers count)
  useEffect(() => {
    if (!community_id) {
      setCommunityData(null);
      return;
    }
    const fetchCommunity = async () => {
      try {
        const response = await axios.post(getHiveUrl(), {
          jsonrpc: '2.0',
          method: 'bridge.get_community',
          params: { name: community_id, observer: user || '' },
          id: 1,
        });
        const data = response.data?.result;
        if (data) {
          setCommunityData({ subscribers: data.subscribers, title: data.title });
          setCommunitySubscribed(!!data.context?.subscribed);
        }
      } catch (err) {
        console.error('Error fetching community data:', err);
      }
    };
    fetchCommunity();
  }, [community_id, user]);

  // Effect: Recalculate vote value when weight changes
  useEffect(() => {
    if (!accountData) return;
    calculateVoteValue(accountData, weight);
  }, [weight, accountData, calculateVoteValue]);

  // Memoized handlers
  const handleSelectTag = useCallback((tag) => {
    navigate(`/t/${tag}`);
  }, [navigate]);


  // Fetch reshare data
  useEffect(() => {
    if (!author || !permlink) return;
    setReshareCount(0);
    setHasReshared(false);
    (async () => {
      try {
        const { reshares, count } = await getResharesForVideo(author, permlink);
        setReshareCount(count);
        if (user) {
          setHasReshared(reshares.some(r => r.username === (user || incubationHandle)));
        }
      } catch (err) {
        console.warn('Failed to fetch reshares:', err);
      }
    })();
  }, [author, permlink, user, incubationHandle]);

  // The real Hive reblog. Nothing to reblog yet on a scheduled post or a live
  // stream, nor on an incubating creator's post (it is not on Hive).
  const reblog = useReblog(author, !scheduled && !isLive && !postIsOffChain ? permlink : null, toast);

  // "Hype" in the UI (it was called Reshare, which people took for a reblog).
  const handleReshare = useCallback(async () => {
    // A reshare is not a chain operation: it is a row in 3Speak's own reshare
    // store, keyed by name. So an incubating user can make one under their
    // handle, and the only thing that was stopping them was this gate asking
    // for a Hive username they do not have.
    const asWho = user || incubationHandle;
    if (!authenticated || !asWho) {
      toast.error(t('common.hype.loginRequired'));
      return;
    }
    if (hasReshared) return;
    const result = await recordReshare(asWho, author, permlink);
    if (result) {
      setHasReshared(true);
      setReshareCount(prev => prev + 1);
      toast.success(t('common.hype.success'));
    } else {
      toast.error(t('common.hype.failed'));
    }
  }, [authenticated, user, incubationHandle, author, permlink, hasReshared]);

  // A remix (or clip) of a remix pays every earlier creator: refuse a chain with
  // no room left, else keep the chain for the editor (utils/remixChain.js)
  const remixAllowed = useCallback(async () => {
    const { chain, blocked } = await checkRemix({ author, permlink }, { user, isPremium });
    if (blocked) {
      toast.info(remixBlockedMessage(blocked, t));
      return false;
    }
    setEditorRemixChain(chain);
    return true;
  }, [author, permlink, user, isPremium, t]);

  const handleRemix = useCallback(async (mediaType = 'video') => {
    if (!videoUrlSelected) {
      toast.error(t('watch.clip.noVideoUrlRemix'));
      return;
    }
    if (!(await remixAllowed())) return;
    if (videoControls?.onPause) videoControls.onPause();
    setEditorVideoUrl(videoUrlSelected);
    setEditorVideoName(`${author} - ${videoDetails?.title || permlink}`);
    setEditorClipStart(null);
    setEditorClipEnd(null);
    setEditorVideoType(mediaType);
    setShowEditorModal(true);
  }, [videoUrlSelected, author, permlink, videoDetails?.title, videoControls, remixAllowed]);

  // Close remix dropdown on click outside
  useEffect(() => {
    if (!remixDropdownOpen) return;
    const handleClickOutside = (e) => {
      if (remixDropdownRef.current && !remixDropdownRef.current.contains(e.target)) {
        setRemixDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [remixDropdownOpen]);

  // Clip mode helpers
  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const handleStartClipMode = useCallback(async () => {
    if (!(await remixAllowed())) return;
    setClipMode('start');
    setClipStart(null);
    setClipEnd(null);
    toast.info(t('watch.clip.startHint'));
  }, [remixAllowed]);

  const handleSetClipStart = useCallback(() => {
    const time = Math.floor(videoControls?.currentTime || 0);
    setClipStart(time);
    setClipMode('end');
    toast.info(t('watch.clip.endHint'));
  }, [videoControls?.currentTime]);

  const handleSetClipEnd = useCallback(() => {
    let time = Math.floor(videoControls?.currentTime || 0);
    if (clipStart !== null && time <= clipStart) {
      toast.error(t('watch.clip.endBeforeStart'));
      return;
    }
    // The Shorts editor's timeline holds 2 minutes (MAX_TIMELINE_SECONDS there).
    if (clipStart !== null && time - clipStart > 120) {
      time = clipStart + 120;
      toast.info(t('watch.clip.trimmedTwoMinutes'));
    }
    setClipEnd(time);
    setClipMode('done');
    toast.success(t('watch.clip.set', { start: formatTime(clipStart), end: formatTime(time) }));
  }, [videoControls?.currentTime, clipStart]);

  const handleCancelClip = useCallback(() => {
    setClipMode(false);
    setClipStart(null);
    setClipEnd(null);
  }, []);

  const handleCreateClip = useCallback(() => {
    if (!videoUrlSelected) {
      toast.error(t('watch.clip.noVideoUrl'));
      return;
    }
    if (videoControls?.onPause) videoControls.onPause();
    setEditorVideoUrl(videoUrlSelected);
    setEditorVideoName(`${author} - ${videoDetails?.title || permlink} (clip)`);
    setEditorClipStart(clipStart);
    setEditorClipEnd(clipEnd);
    setShowEditorModal(true);
    setClipMode(false);
  }, [videoUrlSelected, author, permlink, videoDetails?.title, clipStart, clipEnd, videoControls]);

  const handleProfileNavigate = useCallback((userName) => {
    navigate(`/@${userName}`);
  }, [navigate]);

  const toggleTooltip = useCallback(() => {
    if (!authenticated || !isLoggedIn()) return;
    setShowTooltip((prev) => !prev);
  }, [authenticated]);

  // Share & earn: the active pool on this video, from the shared list (no request
  // of its own). With one, a signed-in viewer shares a link with their name in it.
  const shareBounty = useShareBounty(author, permlink, !scheduled && !isLive && !postIsOffChain);
  const shareEarnUrl = shareBounty && authenticated && user ? shareLink('watch', author, permlink, user) : null;

  const handleShare = useCallback(async () => {
    const time = Math.floor(videoControls?.currentTime || 0);
    // With a Share & earn pool, a signed-in viewer's link carries their name (&s=).
    const shareUrl = shareEarnUrl
      ? `${shareEarnUrl}${time > 0 ? `&t=${time}` : ''}`
      : `${window.location.origin}/@${author}/${permlink}${time > 0 ? `?t=${time}` : ''}`;
    const shareData = { title: videoDetails?.title || t('watch.share.defaultTitle'), url: shareUrl };
    rememberShareJoined(shareUrl); // a personal link (&s=) joins its Share & earn pool
    try {
      if (navigator.share && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast.success(t('watch.share.linkCopied'));
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(shareUrl);
          toast.success(t('watch.share.linkCopied'));
        } catch {
          toast.error(t('watch.share.failed'));
        }
      }
    }
  }, [author, permlink, videoDetails?.title, videoControls?.currentTime, shareEarnUrl]);

  const handleFabFollow = useCallback(async () => {
    if (!isLoggedIn()) { toast.error(t('watch.follow.loginRequired')); return; }
    if (followLoading) return;
    setFollowLoading(true);
    setIsFollowingCreator(true);
    try {
      await followWithAioha(author, true);
      toast.success(t('watch.follow.followed', { user: author }));
    } catch (err) {
      setIsFollowingCreator(false);
      toast.error(t('watch.follow.failed', { error: err.message }));
    } finally {
      setFollowLoading(false);
    }
  }, [author, followLoading]);

  const handleCommunityNavigate = useCallback((community) => {
    navigate(`/community/${community}`);
  }, [navigate]);

  // ── Watch v2 layout (02) ────────────────────────────────────────────────────
  // Wide: the player and a side panel side by side, the dock, chapters and the
  // description below, supporters and voters in a card beside them. Narrow: one
  // column, and every panel is a chip tab above one fixed scroll area.
  // The simple layout is one column at every width, its panels rows that open.
  const simple = useSimpleLayout();
  const wide = useWideWatch() && !simple;
  wideRef.current = wide;
  const isOwner = !!user && user.toLowerCase() === String(author || '').toLowerCase();
  const loggedInOnChain = authenticated && isLoggedIn();
  // Anyone signed in with a Hive wallet may fund Share & earn on someone else's
  // video, unless its creator refuses pools from others (the checker's video
  // answer says so, and also says no when nobody may earn from the video).
  const fundableByOthers = shareEarnOpen && loggedInOnChain && !isOwner && !isLive && !scheduled && !postIsOffChain;
  const othersMayFund = useVideoBounty(author, permlink, fundableByOthers).data?.acceptsOthers === true;
  // The live chat's portal target, when Watch did not hand one in.
  const [chatSlotEl, setChatSlotEl] = useState(null);
  const sidePanelRef = useRef(null);
  const creditsRef = useRef(null);
  const [creditTab, setCreditTab] = useState('supporters');

  // One cheap list call decides whether there's a transcript to offer; the
  // panel itself only mounts once its tab is chosen.
  const [hasSubtitles, setHasSubtitles] = useState(false);
  useEffect(() => {
    setHasSubtitles(false);
    if (isLive || scheduled || !author || !permlink) return undefined;
    let alive = true;
    listSubtitleLanguages(author, permlink)
      .then((list) => { if (alive) setHasSubtitles(list.length > 0); })
      .catch(() => {});
    return () => { alive = false; };
  }, [author, permlink, isLive, scheduled]);

  const chapters = videoControls?.chapters || EMPTY_CHAPTERS;
  const nowSec = videoControls?.currentTime || 0;
  const chapterAt = chapters.findIndex((c) => nowSec >= c.start && nowSec < c.end);
  // A running premiere's chat is the 'chat' tab, so it opens first like a
  // stream's; afterwards its replay is a tab of its own after the discussion.
  const premiereLive = !!premiereTab?.live && !isLive;
  const sideIds = [
    (isLive || premiereLive) && 'chat',
    'discussion',
    premiereTab && !premiereLive && 'premiere',
    hasSubtitles && 'transcript',
    !!analysis && 'about',
    !wide && chapters.length > 0 && 'chapters',
    !wide && !scheduled && 'supporters',
    !wide && !scheduled && 'voters',
    !wide && upNext?.length > 0 && 'upnext',
  ].filter(Boolean);
  const [sideTab, pickSideTab] = useSideTab(sideIds);
  const [openPanels, setOpenPanels] = useState(() => new Set());
  const togglePanel = useCallback((id, on) => setOpenPanels((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  }), []);
  // All closed on every new video; a live chat is what a stream is watched for.
  const hasChatPanel = isLive || premiereLive;
  useEffect(() => { setOpenPanels(new Set(hasChatPanel ? ['chat'] : [])); }, [author, permlink, hasChatPanel]);

  // A chip below the player opens its panel; on a narrow screen the panel is
  // further down the page, so bring it into view (under the sticky player).
  const openSide = useCallback((id, { remember = true } = {}) => {
    if (simple) {
      togglePanel(id, true);
      requestAnimationFrame(() => document.getElementById(`simple-panel-${id}`)?.scrollIntoView({ block: 'start' }));
      return;
    }
    pickSideTab(id, { remember });
    if (!wide) sidePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [pickSideTab, wide, simple, togglePanel]);
  const openDiscussion = useCallback(() => {
    openSide('discussion');
    setTimeout(() => {
      sidePanelRef.current?.querySelector('.add-comment-wrap .textarea-box')?.focus({ preventScroll: true });
    }, 350);
  }, [openSide]);
  const showVoters = useCallback(() => {
    if (wide) {
      setCreditTab('voters');
      creditsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      openSide('voters', { remember: false });
    }
  }, [wide, openSide]);
  // A chapter (card, list or summary sheet): jump there and play.
  const seekChapter = useCallback((sec) => {
    if (!videoControls?.onSeek) return;
    videoControls.onSeek(sec);
    if (videoControls.isPlaying === false) videoControls.onTogglePlay?.();
  }, [videoControls]);

  // Shorts from this video (the owner's clip suggestions, under the stats).
  // Preview plays the range and pauses at its end; Make a Short opens the editor
  // on it, as the clip tool does. Their own video, so no `reusable` check, only
  // the remix chain (a remix still pays its earlier creators).
  const canSuggestShorts = isOwner && !isLive && !scheduled;
  const clipPreview = useClipPreview({
    currentTime: videoControls?.currentTime,
    seek: seekFromText,
    pause: () => controlsRef.current?.onPause?.(),
  });
  const makeShortFrom = async ({ start, end }) => {
    if (!videoUrlSelected) {
      toast.error(t('watch.clip.noVideoUrl'));
      return;
    }
    if (!(await remixAllowed())) return;
    videoControls?.onPause?.();
    clipPreview.stop();
    setEditorVideoUrl(videoUrlSelected);
    setEditorVideoName(`${author} - ${videoDetails?.title || permlink} (clip)`);
    setEditorVideoType('video');
    setEditorClipStart(start);
    setEditorClipEnd(end);
    setShowEditorModal(true);
  };
  useShortRangeParam({ ready: canSuggestShorts && FEATURE_EDITOR && !!videoUrlSelected, open: makeShortFrom });

  // "Save this part" (the player's button, and in Extras): the last 30 seconds into
  // a stash (lib/moments.js) or a quote card. On a published video only.
  const canSavePart = !isLive && !scheduled && !postIsOffChain && !mediaUnavailable && !mediaBlocked;
  const openSavePart = () => {
    if (!loggedInOnChain) { toast.info(lockedForIncubation ? LOCKED_TITLE : t('moments.save.signIn')); return; }
    // The dialog is drawn over the page, which fullscreen hides.
    if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
    setSavePart({ at: videoControls?.currentTime || 0, resume: !!videoControls?.isPlaying });
    videoControls?.onPause?.();
  };
  const closeSavePart = ({ keepPaused = false } = {}) => {
    if (savePart?.resume && !keepPaused) controlsRef.current?.onTogglePlay?.();
    setSavePart(null);
  };
  // "Turn into clip" on a moment links here with clip=S-E.
  useShortRangeParam({
    param: 'clip',
    ready: FEATURE_EDITOR && loggedInOnChain && !lockedForIncubation && !!videoUrlSelected && (remixClipKnown || canSuggestShorts),
    open: (range) => { if (canRemixClip || canSuggestShorts) makeShortFrom(range); else toast.info(t('moments.clipOff')); },
  });

  // "Post as Short" (More, the creator's own video): what a finished upload's
  // "Make a Short from this video" does (TeaserShortCard), from the published
  // video. The whole video goes on the Shorts editor's track, the creator picks
  // the moment, and the Short links back here (EditorModal `teaser`). Videos of
  // 2 to 30 minutes (owner 2026-12-26; the upload card: 5 to 30, lib/teaserSourceFile.js). A video that
  // is itself a remix keeps paying its earlier creators: its Short goes out as a
  // remix of it instead, as "Make a Short" under the stats does.
  const postAsShortLength = spkvideo?.duration || videoControls?.duration;
  const canPostAsShort = canSuggestShorts && FEATURE_EDITOR && loggedInOnChain && !postIsOffChain
    && !!videoUrlSelected && !spkvideo?.placeholder && teaserLengthOk(postAsShortLength, POST_AS_SHORT_MIN_SECONDS);
  const [postAsShortBusy, setPostAsShortBusy] = useState(false);
  const handlePostAsShort = async () => {
    if (postAsShortBusy) return;
    setPostAsShortBusy(true);
    try {
      if (await blockIfUploadsPausedNow()) return;
      const { chain, blocked } = await checkRemix({ author, permlink }, { user, isPremium });
      if (blocked) { toast.info(remixBlockedMessage(blocked, t)); return; }
      const builtOnOthers = remixChainAuthors(chain, user).length > 0;
      videoControls?.onPause?.();
      clipPreview.stop();
      setEditorVideoUrl(videoUrlSelected);
      setEditorVideoName(`${author} - ${videoDetails?.title || permlink}`);
      setEditorVideoType('video');
      // From its start, so the editor never asks how to remix it (that is for
      // somebody else's video); no end: the whole video
      setEditorClipStart(builtOnOthers ? 0 : null);
      setEditorClipEnd(null);
      setEditorRemixChain(builtOnOthers ? chain : null);
      setEditorTeaser(builtOnOthers ? null : { author: String(author).toLowerCase(), permlink });
      setShowEditorModal(true);
    } finally {
      setPostAsShortBusy(false);
    }
  };

  // The creator chip on the player shows with the controls (and while paused),
  // never over a spot, the preload cover or a media state.
  const creatorShown = !adPlaying && !mediaLoading && !mediaUnavailable && !mediaBlocked
    && (videoControls ? (videoControls.isVisible || !videoControls.isPlaying) : true);

  // Join the community it was posted in, right from the strip (same write as the
  // community page: on-chain subscribe, or off-chain while incubating).
  const handleJoinCommunity = useCallback(async () => {
    if (!community_id || joinBusy) return;
    if (!canSubscribe({ authenticated, incubationHandle })) {
      toast.error(t('communities.page.loginToSubscribe'));
      return;
    }
    const next = !communitySubscribed;
    const label = comunity_name || community_id;
    setJoinBusy(true);
    try {
      const { onChain } = await setCommunitySubscription({
        id: community_id,
        next,
        incubationHandle,
        prompt: next ? t('communities.page.subscribeTo', { label }) : t('communities.page.unsubscribeFrom', { label }),
      });
      setCommunitySubscribed(next);
      if (onChain) {
        setCommunityData((d) => (d && typeof d.subscribers === 'number'
          ? { ...d, subscribers: Math.max(0, d.subscribers + (next ? 1 : -1)) }
          : d));
      }
      toast.success(next ? t('communities.page.subscribedTo', { label }) : t('communities.page.unsubscribedFrom', { label }));
    } catch (err) {
      toast.error(t('communities.page.subscriptionFailed', { error: err?.message || t('communities.page.unknownError') }));
    } finally {
      setJoinBusy(false);
    }
  }, [community_id, joinBusy, authenticated, incubationHandle, communitySubscribed, comunity_name, t]);

  // Listen and Download in the More menu (before the loading return: it is a hook).
  const listenSaveTiles = useListenAndSaveTiles({
    author, permlink, videoDetails,
    currentTime: videoControls?.currentTime,
    available: !!videoDetails && !isLive && !scheduled && !mediaUnavailable && !mediaBlocked,
  });

  // Loading state - show loader if essential data is missing
  // The post's boost wall (lib/boosts.js): a Hive post that is out, not a stream.
  // A hook, so it stays above the loading return below.
  const hasBoosts = !scheduled && !isLive && !postIsOffChain;
  const boostWall = useBoostWall(author, permlink, hasBoosts);

  if (!videoDetails) {
    return <SkeletonLoader />;
  }

  // ── The dock (02): vote, comment, tip, save, share, react, more ─────────────
  const voteCount = postIsOffChain ? (offChainVotes ?? 0) : optimisticVoteCount;
  const tagMode = votingClosed && !voteIsOffChain;
  const voted = voteIsOffChain ? offChainVoted : isVoted;
  const signInToVote = () => toast.info(t('watch.actions.signInToVote'));
  let onVote;
  if (voteIsOffChain) onVote = authenticated ? handleOffChainVote : signInToVote;
  else if (!loggedInOnChain) onVote = signInToVote;
  // You can't vote for yourself, and a tag is one-shot: the tile shows who voted.
  else if (isOwner || (tagMode && alreadyTagged)) onVote = showVoters;
  else onVote = toggleTooltip;
  // Once the payout window has closed a vote only tags (CommentVoteTooltip).
  const canTag = tagMode && loggedInOnChain && !alreadyTagged && !isOwner && !scheduled;
  const hypeDisabled = !authenticated || (!isLoggedIn() && !incubationHandle);
  const needPlaylistLogin = () => toast.error(t('playlists.loginToAdd'));

  // The dock (02): vote, comments, reblog, save, More. Vote is the dock's
  // primary, always in the accent tint; Reblog falls back to Share when this
  // viewer can't reblog (signed out, their own video). Every action has ONE
  // place: what the dock shows, the More menu doesn't repeat.
  const reblogInDock = !!reblog.canReblog;
  const reblogTile = reblogInDock && {
    id: 'reblog',
    icon: 'repeat',
    label: reblog.label,
    active: reblog.reblogged || reblog.armed,
    tone: reblog.armed ? 'cyan' : 'accent',
    disabled: reblog.busy,
    title: reblog.reblogged ? t('common.reblog.reblogged') : t('common.reblog.title'),
    onClick: () => { reblog.press(); },
  };
  const handlePublishAudio = async () => {
    if (audioVersionBusy) return;
    setAudioVersionBusy(true);
    const id = toast.loading(t('videoAudio.publish.making'));
    try {
      const blob = await makeAudioVersion(author, permlink);
      toast.dismiss(id);
      window.dispatchEvent(new CustomEvent('open-audio-upload', {
        detail: audioVersionUpload({
          blob, author, permlink,
          title: videoDetails?.title,
          body: videoDetails?.body,
          tags,
          cover: fixVideoThumbnail(videoDetails),
          watchLabel: t('videoAudio.publish.watchLine'),
        }),
      }));
    } catch (err) {
      toast.dismiss(id);
      toast.error(err?.code === 'daily_limit' ? t('videoAudio.publish.dailyLimit') : err?.code === 'not_ready' ? t('videoAudio.publish.notReady') : t('videoAudio.publish.failed'));
    } finally {
      setAudioVersionBusy(false);
    }
  };
  // "Share & earn" while the video has a pool (lib/shareBountyApi.js).
  // On their own video a creator gets a plain Share: they never earn from their
  // own pool, and "Share & earn" in the More menu is where they fund it.
  // Share & earn wears the vote tile's accent tint (`primary`, owner 2026-12-01).
  const earnTile = earnsFromSharing(shareBounty, user, author);
  const shareTile = { id: earnTile ? 'shareEarn' : 'share', icon: 'share', label: earnTile ? t('shareEarn.watch.shareAndEarn') : t('common.actions.share'), primary: !!earnTile, onClick: () => setShareChooserOpen(true) };
  // The owner's Edit: in the dock on a wide screen, in More on a phone. A
  // viewer's Tip is the "Support @creator" button under the supporters (credits
  // card on a wide screen, Supporters tab on a phone), so it only gets a tile
  // of its own on a premiere, which shows no supporters.
  const tipTile = isOwner ? {
    id: 'edit',
    icon: 'edit',
    label: t('common.actions.edit'),
    title: t('watch.actions.editTitle'),
    onClick: () => { videoControls?.onPause?.(); setIsEditOpen(true); },
  } : {
    // Nobody tips themselves. Signed out, the tip window opens on Lightning,
    // which needs no Hive account.
    id: 'tip',
    icon: 'volunteer_activism',
    label: t('watch.actions.tip'),
    title: t('watch.actions.tipTitle'),
    lock: lockProps,
    onClick: () => setIsTipModalOpen(true),
  };
  const tipOrEditTile = (isOwner || scheduled) ? tipTile : null;

  // Hype: in the dock on a wide screen (owner 2026-12-02), in More on a phone
  // (the phone dock stays five tiles).
  const hypeTile = {
    id: 'hype',
    icon: 'local_fire_department',
    label: reshareCount > 0 ? t('common.hype.withCount', { count: reshareCount }) : t('common.hype.hype'),
    active: hasReshared,
    disabled: hypeDisabled,
    title: !authenticated ? t('common.hype.loginRequired') : hasReshared ? t('common.hype.hyped') : t('common.hype.title'),
    onClick: handleReshare,
  };

  const shareInDock = !!earnTile || !reblogTile;
  const dockTiles = [
    {
      id: 'vote',
      icon: tagMode ? 'sell' : 'arrow_upward',
      label: voteCount > 0 ? compactNumber(voteCount) : (tagMode ? t('watch.actions.tag') : t('watch.actions.vote')),
      active: !!voted,
      primary: true,
      fill: true,
      title: voteIsOffChain
        ? (authenticated ? t('watch.actions.voteOffChain') : t('watch.actions.signInToVote'))
        : (tagMode ? t('watch.actions.tagVideo') : t('watch.actions.voteVideo')),
      ariaLabel: tagMode ? t('watch.actions.tagVideo') : t('watch.actions.voteVideo'),
      onClick: onVote,
    },
    {
      id: 'comment',
      icon: 'chat_bubble',
      label: videoDetails?.stats?.num_comments > 0 ? compactNumber(videoDetails.stats.num_comments) : t('comments.section.commentTab'),
      ariaLabel: t('comments.section.commentTab'),
      onClick: openDiscussion,
    },
    // With a Share & earn pool, Share takes Reblog's place (Reblog stays in the share sheet).
    shareInDock ? shareTile : reblogTile,
    { ...hypeTile, wideOnly: true },
    {
      id: 'save',
      icon: 'bookmark',
      label: t('common.actions.save'),
      active: isInWatchLater,
      fill: isInWatchLater,
      title: t('watch.actions.addToPlaylist'),
      lock: loggedInOnChain ? lockProps : undefined,
      onClick: loggedInOnChain ? () => setIsPlaylistModalOpen(true) : needPlaylistLogin,
    },
    tipOrEditTile && { ...tipOrEditTile, wideOnly: true },
  ].filter(Boolean);

  // The video action menu (07d): the extras as tiles, then the feed-tuning rows
  // and Report. Save and Share live in the dock; their keys (S, Shift+S) work
  // all the same.
  const saveAction = loggedInOnChain ? () => setIsPlaylistModalOpen(true) : needPlaylistLogin;
  menuKeysRef.current = {
    save: () => {
      if (loggedInOnChain && lockedForIncubation) { toast.info(LOCKED_TITLE); return; }
      saveAction();
    },
    share: () => setShareChooserOpen(true),
  };
  // "Not interested" and "Don't show @creator": the card menu's feed tuning
  // (CardOptionsMenu), here for the video being watched.
  const feedTuningOk = () => {
    if (isLoggedIn() && user) return true;
    toast.error(t('engagement.cardMenu.loginToPersonalize'));
    return false;
  };
  const onNotInterested = () => {
    if (!feedTuningOk()) return;
    hideVideo(user, author, permlink);
    toast.success(t('engagement.cardMenu.notInterestedToast'), {
      action: { label: t('engagement.cardMenu.undo'), onClick: () => unhideVideo(user, author, permlink) },
    });
  };
  const onHideCreator = () => {
    if (!feedTuningOk()) return;
    hideCreator(user, author).then((ok) => { if (ok) refreshRailsAfterHide(queryClient); });
    toast.success(t('engagement.cardMenu.hidingCreatorToast', { author }), {
      action: {
        label: t('engagement.cardMenu.undo'),
        onClick: () => { unhideCreator(user, author).then((ok) => { if (ok) refreshRailsAfterHide(queryClient); }); },
      },
    });
  };
  // Listen (the global audio player) and Download (offline), for every viewer.
  const [listenTile, downloadTile] = listenSaveTiles;
  // The Extras menu, a button of its own next to More (owner 2026-12-27): what to
  // do with this video beyond watching it.
  const extrasTiles = [
    // The last 30 seconds as a moment in a stash or a quote card.
    canSavePart && {
      id: 'savePart',
      icon: 'bookmark_add',
      label: t('moments.save.button'),
      title: t('moments.save.button'),
      lock: lockProps,
      onClick: openSavePart,
    },
    FEATURE_EDITOR && canRemixClip && {
      id: 'clip',
      icon: 'content_cut',
      label: t('watch.clip.label'),
      active: !!clipMode,
      disabled: !authenticated,
      title: !authenticated ? t('watch.clip.loginRequired') : clipMode ? t('watch.clip.cancel') : t('watch.clip.clipVideo'),
      lock: lockProps,
      onClick: clipMode ? handleCancelClip : handleStartClipMode,
    },
    !isLive && { id: 'react', icon: 'videocam', label: t('comments.section.reactTab'), title: t('player.controls.reactToMoment'), onClick: () => { openSide('discussion'); onReact?.(); } },
    // Share & earn: put HBD on this video so people earn by sharing it. The
    // creator on their own video; anyone else when the creator accepts pools
    // from others (default yes). "Add to the pool" once a pool runs, so it never
    // shares its label with the "Share & earn" share tile.
    canFundShare({ open: shareEarnOpen, onChain: loggedInOnChain, isOwner, othersMayFund, isLive, scheduled, offChain: postIsOffChain }) && {
      id: 'fundShare',
      icon: 'payments',
      label: t(`shareEarn.${fundShareLabels(shareBounty).label}`),
      title: t(`shareEarn.${fundShareLabels(shareBounty).title}`),
      onClick: () => setFundShareOpen(true),
    },
  ].filter(Boolean);
  const moreTiles = [
    // Share sits in More only while Reblog holds its place in the dock.
    !shareInDock && { ...shareTile, kbd: isLive ? null : '⇧S', keys: isLive ? null : 'Shift+S' },
    tipOrEditTile && { ...tipOrEditTile, narrowOnly: true },
    listenTile,
    downloadTile,
    { ...hypeTile, narrowOnly: true },
    loggedInOnChain && { id: 'promote', icon: 'rocket_launch', label: t('watch.actions.promote'), title: t('watch.actions.promoteTitle'), lock: lockProps, onClick: () => setPromoteOpen(true) },
    canSeeVideoStats && {
      id: 'stats',
      icon: 'bar_chart',
      label: t('watch.actions.analytics'),
      title: t('watch.actions.analyticsTitle'),
      active: videoStatsOpen,
      tone: 'cyan',
      onClick: () => setVideoStatsOpen((o) => !o),
    },
    canPostAsShort && {
      id: 'postAsShort',
      icon: 'movie_edit',
      label: t('watch.clip.postAsShort'),
      title: t('watch.clip.postAsShortTitle'),
      disabled: postAsShortBusy,
      onClick: handlePostAsShort,
    },
    // A Story (or Short) teasing this video or premiere, pointing back at it (lib/derived.js teaser).
    isOwner && loggedInOnChain && !isLive && !postIsOffChain && storiesEnabledFor(user) && {
      id: 'teaser',
      icon: 'history_toggle_off',
      label: t('derived.teaser.label'),
      title: scheduled ? t('derived.teaser.titlePremiere') : t('derived.teaser.title'),
      onClick: () => navigate(`/embed-studio?from=story&teaser=${author}/${permlink}`),
    },
    // The creator's own video again as an audio episode (lib/audioVersion.js).
    isOwner && loggedInOnChain && !isLive && !scheduled && !postIsOffChain && {
      id: 'audioVersion',
      icon: 'podcasts',
      label: t('videoAudio.publish.label'),
      title: t('videoAudio.publish.title'),
      disabled: audioVersionBusy,
      onClick: handlePublishAudio,
    },
    // Follow is on the creator badge over the video; a live stream has none.
    isLive && loggedInOnChain && isFollowingCreator === false && !isOwner && {
      id: 'follow',
      icon: 'person_add',
      label: t('common.actions.follow'),
      title: t('watch.actions.followCreator'),
      lock: lockProps,
      onClick: handleFabFollow,
    },
  ];
  const moreRows = [
    isInWatchLater && {
      id: 'watch-later',
      icon: 'bookmark_remove',
      label: t('watch.watchLater.removeTitle'),
      disabled: isRemovingWatchLater,
      onClick: handleRemoveFromWatchLater,
    },
    !isOwner && { id: 'not-interested', icon: 'block', label: t('engagement.cardMenu.notInterested'), muted: true, onClick: onNotInterested },
    !isOwner && { id: 'hide-creator', icon: 'person_off', label: t('engagement.cardMenu.dontShowCreator', { author }), muted: true, onClick: onHideCreator },
    {
      id: 'report',
      icon: 'flag',
      active: isReported('post', `${author}/${permlink}`),
      label: t('common.actions.report'),
      title: t('watch.actions.reportTitle'),
      danger: true,
      onClick: () => setIsReportOpen(true),
    },
  ];

  // The simple layout's dock: vote, save, share and More, which takes the rest.
  const simpleDock = (() => {
    const byId = Object.fromEntries(dockTiles.map((tile) => [tile.id, tile]));
    const main = [byId.vote && { ...byId.vote, label: voteCount > 0 ? `${tagMode ? t('watch.actions.tag') : t('watch.actions.vote')} (${compactNumber(voteCount)})` : byId.vote.label }, byId.save, shareTile].filter(Boolean);
    const inMain = new Set(main.map((tile) => tile.id));
    const more = [...dockTiles.filter((tile) => tile.id !== 'comment' && !tile.wideOnly), ...extrasTiles, ...moreTiles]
      .filter((tile) => tile && !inMain.has(tile.id));
    return { main, more };
  })();

  // The fullscreen player's action row (FullscreenActions, owner 2026-12-27,
  // "like on YouTube"): vote, comment, share, save, then More with the rest of
  // the dock's menu. Share is always in the row (the reblog is in its sheet),
  // so More drops it; Hype and the owner's Edit come along in More, as on a
  // phone. `stay`: the action works over the fullscreen player, in place or
  // in a dialog that portals into it (utils/portalDocument), toasts included.
  // Everything else opens below the video, so it leaves fullscreen first.
  const fsItem = (item) => item && { ...item, stay: FULLSCREEN_STAY.has(item.id) };
  const fsDock = Object.fromEntries(dockTiles.map((tile) => [tile.id, tile]));
  const fsTiles = [
    // The voters list opens below the video; the vote window and the off-chain vote stay.
    fsDock.vote && { ...fsDock.vote, stay: onVote !== showVoters },
    fsItem(fsDock.comment),
    fsItem({ ...shareTile, primary: false }),
    fsItem(fsDock.save),
  ].filter(Boolean);
  const fsMoreTiles = [...extrasTiles, ...moreTiles]
    .filter((tile) => tile && tile.id !== 'share' && tile.id !== 'shareEarn')
    .map(fsItem);
  const fsMoreRows = moreRows.filter(Boolean).map(fsItem);
  // Out of fullscreen, then the action: right away from a turned phone's CSS
  // fullscreen, after the browser has left it otherwise.
  const leaveFullscreenThen = (run) => {
    if (!document.fullscreenElement) {
      if (videoControls?.isFullscreen) videoControls.onToggleFullscreen?.();
      run();
      return;
    }
    let done = false;
    let timer = null;
    const go = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      document.removeEventListener('fullscreenchange', go);
      run();
    };
    document.addEventListener('fullscreenchange', go);
    timer = setTimeout(go, 800);
    videoControls?.onToggleFullscreen?.();
  };

  // "Support @creator" under supporters and voters (02): the tip window.
  const supportButton = !isOwner ? (
    <UiButton variant="danger" size={44} block next className="wv2-support-btn" title={t('watch.actions.tipTitle')} onClick={() => setIsTipModalOpen(true)} {...lockProps}>
      {t('watch.actions.support', { name: videoDetails?.author?.id || author })}
    </UiButton>
  ) : null;
  // "Join" the channel (memberships), under Support; nothing while it takes no members.
  const joinButton = !isOwner && !postIsOffChain ? (
    <JoinMembershipButton channel={videoDetails?.author?.id || author} variant="secondary" size={44} block className="wv2-join-btn" />
  ) : null;
  const boostCount = boostWall.data?.count || undefined;
  const openBoost = () => { videoControls?.onPause?.(); setIsBoostOpen(true); };
  const boostsPane = hasBoosts ? (
    <BoostWall author={author} permlink={permlink} onBoost={!isOwner ? openBoost : undefined} />
  ) : null;
  const votersPane = (
    <VotersPane
      voters={tooltipVoters}
      total={videoDetails?.stats?.total_hive_reward ?? 0}
      offChain={postIsOffChain}
      offChainCount={offChainVotes}
    />
  );

  const sideTabs = [
    isLive && {
      id: 'chat',
      label: t('watch.liveChat'),
      icon: 'sensors',
      keepMounted: true,
      flush: true,
      // On a phone the panel follows the conversation instead of keeping a
      // fixed, mostly empty area under the stream.
      fit: true,
      // The portal target <LiveStreamPlayer> draws the room's chat into, so it
      // shares the player's single LiveKit connection. Empty until it connects.
      content: <div className="wv2-chat" ref={setChatSlotEl} />,
    },
    premiereLive && {
      id: 'chat',
      label: t('premieres.chat.liveTab'),
      icon: 'theaters',
      keepMounted: true,
      flush: true,
      content: premiereTab.render(seekFromText),
    },
    {
      id: 'discussion',
      label: t('communities.page.tabs.discussion'),
      simpleLabel: t('simple.watch.comments'),
      count: videoDetails?.stats?.num_comments || null,
      keepMounted: true,
      flush: true,
      content: (
        <CommentSection
          panel
          videoDetails={videoDetails}
          author={author}
          permlink={permlink}
          setIsVoted={setIsVoted}
          currentTime={videoControls?.currentTime}
          duration={videoControls?.duration}
          onSeek={isLive ? videoControls?.onSeek : seekFromText}
          onRefreshReactions={videoControls?.onRefreshReactions}
          posted={savedMoment}
          onPause={videoControls?.onPause}
          pinnedComments={extendedDetails?.pinned_comments}
          pinnable={!isLive && !scheduled}
          reactLandscape={!!videoControls?.reactLandscape}
        />
      ),
    },
    premiereTab && !premiereLive && {
      id: 'premiere',
      // A stream VOD's chat replay brings its own label (Watch.jsx).
      label: premiereTab.label || t('premieres.chat.replayTab'),
      flush: true,
      content: premiereTab.render(seekFromText, videoControls?.currentTime || 0),
    },
    hasSubtitles && {
      id: 'transcript',
      label: t('comments.tabs.transcript'),
      flush: true,
      content: (
        <Transcript
          author={author}
          permlink={permlink}
          currentTime={videoControls?.currentTime || 0}
          onSeek={videoControls?.onSeek}
          embedded
          onQuote={loggedInOnChain && !postIsOffChain && !scheduled && !isLive ? setQuoteCue : null}
        />
      ),
    },
    // The video index's analysis (summary, key points, what is mentioned),
    // next to the transcript it was made from.
    !!analysis && {
      id: 'about',
      label: t('watch.about.tab'),
      // The simple layout has its own "About this video" row.
      simpleLabel: t('simple.watch.summary'),
      content: <VideoAbout analysis={analysis} embedded />,
    },
    !wide && chapters.length > 0 && {
      id: 'chapters',
      label: t('audio.player.chapters'),
      count: chapters.length,
      content: <ChapterList chapters={chapters} current={chapterAt} onSeek={seekChapter} videoId={videoControls?.previewVideoId} />,
    },
    !wide && !scheduled && {
      id: 'supporters',
      label: t('profile.tabs.supporters'),
      content: (
        <>
          <SupportersPane author={author} avatars />
          {supportButton}
          {joinButton}
        </>
      ),
    },
    !wide && hasBoosts && {
      id: 'boosts',
      label: t('boosts.wall.title'),
      count: boostCount || null,
      content: boostsPane,
    },
    !wide && !scheduled && {
      id: 'voters',
      label: t('watch.voters.title'),
      count: postIsOffChain ? (offChainVotes || null) : (tooltipVoters.length || null),
      content: votersPane,
    },
    !wide && upNext?.length > 0 && {
      id: 'upnext',
      label: t('audio.player.upNext'),
      content: <UpNextList videos={upNext} />,
    },
  ];

  // The supporters-only paywall and the creator's guest list (from Watch), then
  // the clip bar. Between the player and the title on purpose: they comment on
  // the thing just above them.
  const clipBar = FEATURE_EDITOR && clipMode ? (
    <div className="wv2-clipbar" role="status">
      <Icon name="content_cut" size={24} className="wv2-clipbar__icon" />
      <span className="wv2-clipbar__label">
        {clipMode === 'start' && t('watch.clip.barStart')}
        {clipMode === 'end' && t('watch.clip.barEnd', { start: formatTime(clipStart) })}
        {clipMode === 'done' && t('watch.clip.barDone', { start: formatTime(clipStart), end: formatTime(clipEnd) })}
      </span>
      {clipMode === 'start' && <UiButton variant="primary" size={36} onClick={handleSetClipStart}>{t('watch.clip.setStart')}</UiButton>}
      {clipMode === 'end' && <UiButton variant="primary" size={36} onClick={handleSetClipEnd}>{t('watch.clip.setEnd')}</UiButton>}
      {clipMode === 'done' && <UiButton variant="primary" size={36} onClick={handleCreateClip}>{t('watch.clip.createClip')}</UiButton>}
      <UiButton variant="secondary" size={36} onClick={handleCancelClip}>{t('common.actions.cancel')}</UiButton>
    </div>
  ) : null;

  // Views · age · payout (02 meta line). The payout opens who shares it.
  const metaLine = (
              <div className="wv2-meta">
                <span>{t('nav.search.views', { count: view || 0, formatted: compactNumber(view || 0) })}</span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(videoDetails?.created_at)}</span>
                {/* Collab post: "with @fan" once the co-creator accepted. */}
                {!postIsOffChain && !scheduled && <WatchCollaborators author={author} permlink={permlink} />}
                {!postIsOffChain && !scheduled && (
                  <>
                    <span aria-hidden="true">·</span>
                    {/* An off-chain post has no payout and no beneficiaries: there is
                        no Hive post to reward. "$0.00" beside it read as "this earned
                        nothing", which is a different and much worse statement. */}
                    <span
                      ref={payoutRef}
                      className="wv2-meta__payout"
                      onMouseEnter={() => setShowBeneficiaries(true)}
                      onMouseLeave={() => setShowBeneficiaries(false)}
                    >
                      <PayoutAmount amount={videoDetails?.stats?.total_hive_reward ?? 0} size={12} onClick={() => setPinnedBeneficiaries(prev => !prev)} />
                    </span>
                    {(showBeneficiaries || pinnedBeneficiaries) && beneficiaries.length > 0 && (
                      <BeneficiariesTooltip
                        beneficiaries={beneficiaries}
                        payoutInfo={payoutInfo}
                        displayTotal={videoDetails?.stats?.total_hive_reward ?? 0}
                        anchorRef={payoutRef}
                        pinned={pinnedBeneficiaries}
                        onClose={() => setPinnedBeneficiaries(false)}
                      />
                    )}
                  </>
                )}
                {/* The author's tags, as chips in the meta line (02). */}
                {tags.map((tag) => (
                  <button type="button" key={tag} className="wv2-tag" onClick={() => handleSelectTag(tag)}>#{tag}</button>
                ))}
              </div>
  );

  // Curated, then the crowd's topics with their share, then "Tag this
  // video" once voting has closed (33a): a row of 36px chips.
  const topicChips = (extendedDetails?.mantecurated || (SHOW_TOPIC_TAGS && topicTags?.counts?.length > 0) || canTag) && (
                <div className="wv2-topics">
                  {extendedDetails?.mantecurated && (
                    <button type="button" className="wv2-topic is-curated" onClick={() => handleSelectTag('mantecurated')}>
                      <img src={mantequillaLogo} alt="" className="wv2-topic__logo" />
                      {t('watch.tags.curated')}
                    </button>
                  )}
                  {SHOW_TOPIC_TAGS && topicTags?.counts?.map((c) => {
                    const mine = (interests || []).includes(c.tag);
                    return (
                      <button
                        type="button"
                        key={`topic-${c.tag}`}
                        className={cx('wv2-topic', c.count > 0 && 'is-voted', c.auto && 'is-auto', mine && 'is-mine')}
                        onMouseEnter={(e) => { if (!tagTipPinned) setTagTipHover({ tag: c.tag, el: e.currentTarget }); }}
                        onMouseLeave={() => { if (!tagTipPinned) setTagTipHover(null); }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setTagTipPinned((prev) => (prev?.tag === c.tag ? null : { tag: c.tag, el: e.currentTarget }));
                        }}
                      >
                        <Icon name={mine ? 'check' : 'sell'} size={16} />
                        {displayTag(c.tag)}
                        <span className="wv2-topic__n num">{c.pct}%</span>
                      </button>
                    );
                  })}
                  {canTag && (
                    <button type="button" className="wv2-topic is-add" onClick={toggleTooltip}>
                      <Icon name="sell" size={16} />
                      {t('watch.actions.tagVideo')}
                    </button>
                  )}
                </div>
              );

  // Where it was posted (02 community strip), with Join, the playlist
  // this video is part of, and the title's translation (22a). Above the
  // player and the side panel on a wide screen, under the player on a
  // narrow one.
  const communityStrip = (community_id || playlistData?.playlist || titleMeta.selectedLang) && (
          <div className="wv2-community">
            {community_id ? (
              <button type="button" className="wv2-community__link" onClick={() => handleCommunityNavigate(community_id)}>
                {/* The community's letter, under its picture (shown when there is none). */}
                <span className="wv2-community__mark" aria-hidden="true">
                  {String(comunity_name || community_id).replace(/^hive-/, '').slice(0, 1).toUpperCase()}
                  <AccountImg account={community_id} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                </span>
                <span className="wv2-community__text">
                  <span className="is-muted is-posted">{t('watch.community.postedIn')}</span>{' '}
                  <b>{comunity_name || community_id}</b>
                  {communityData?.subscribers != null && (
                    <span className="is-muted is-members"> · {t('watch.community.members', { count: communityData.subscribers })}</span>
                  )}
                  {playlistData?.playlist && Array.isArray(playlistData.videos) && playlistData.currentIndex != null && (
                    <span className="is-narrow-only"> · {playlistData.playlist.name || playlistData.playlist.title} {playlistData.currentIndex + 1}/{playlistData.videos.length}</span>
                  )}
                </span>
              </button>
            ) : <span className="wv2-community__spacer" />}
            {playlistData?.playlist && (
              <span className="wv2-community__playlist">
                <Icon name="playlist_play" size={18} />
                <span>{t('watch.community.partOf')}</span>
                <b>{playlistData.playlist.name || playlistData.playlist.title}</b>
                {Array.isArray(playlistData.videos) && playlistData.currentIndex != null && (
                  <span>· {t('watch.community.position', { current: playlistData.currentIndex + 1, total: playlistData.videos.length })}</span>
                )}
              </span>
            )}
            {titleMeta.selectedLang && (
              <button type="button" className="wv2-community__translated" onClick={() => titleMeta.selectLanguage(null)}>
                <Icon name="translate" size={16} />
                <span>{t('watch.summary.translatedTo', { language: SUPPORTED_LANGUAGES.find((l) => l.code === titleMeta.selectedLang)?.native || titleMeta.selectedLang.toUpperCase() })}</span>
                <span aria-hidden="true">·</span>
                <span>{t('watch.summary.showOriginal')}</span>
              </button>
            )}
            {community_id && !scheduled && (
              <UiButton
                variant={communitySubscribed ? 'secondary' : 'cyan'}
                size={32}
                className="wv2-community__join"
                onClick={handleJoinCommunity}
                loading={joinBusy}
                aria-pressed={communitySubscribed}
              >
                {communitySubscribed ? t('communities.page.subscribed') : t('chat.channels.join')}
              </UiButton>
            )}
          </div>
        );

  // Who made it. On the player in the full layout; under the title, always
  // there, in the simple one.
  const creatorBadges = (
    <>
      <AuthorBadge
        author={videoDetails?.author?.id || author}
        followersCount={followData?.follower_count}
        showFollow
        // A follow of an author with no Hive account is stored
        // off-chain, and they are told when it lands.
        offChainAuthor={!!postIsOffChain}
        // Left to the badge for an off-chain author: it reads that
        // state from the incubation store.
        isFollowing={postIsOffChain ? undefined : isFollowingCreator}
        onFollow={(_, willFollow) => setIsFollowingCreator(willFollow)}
      />
      {/* A collab post: every co-creator who accepted, each with Follow. */}
      {collaborators.map((c) => (
        <AuthorBadge key={c.account} author={c.account} fetchFollowers showFollow />
      ))}
    </>
  );

  return (
    <>
      <div className={cx('play-video', 'wv2', simple && 'is-simple', wide ? 'is-wide' : 'is-narrow', isLive && 'is-live')}>
        {!simple && communityStrip}

        <div className="wv2-stage">
          <span className="wv2-glow" aria-hidden="true" />
          {(author && permlink) ? (
            <div className="video-iframe-wrapper" ref={wrapperRef}>
              {/* Live OpenPods stream: the WebRTC live player takes the player
                  slot in place of the (idle) VOD <video>. Everything around it —
                  title, description, voting, comments — is the real post. */}
              {isLive && streamRoom && (
                <LiveStreamPlayer
                  roomName={streamRoom}
                  chatSlot={liveChatSlot || chatSlotEl}
                  onChatSent={onLiveChatSent}
                  vodAssetPending={vodAssetPending}
                  onRoomMeta={onStreamRoomMeta}
                />
              )}
              {adCountdown != null && (
                // Bottom-right, opposite the disclosure, so the two never collide.
                // aria-live so it is announced once rather than on every tick.
                <div className="watch-ad-countdown" role="status" aria-live="polite">
                  {t('watch.ad.countdown', { seconds: adCountdown })}
                </div>
              )}
              {/* Skip, bottom-right. Its own slot rather than part of the disclosure:
                  the disclosure sits at the TOP of the frame, and a child of it can
                  only be positioned against that box, not against the video. */}
              {adSkip}
              {sponsorLabel && (
                // Disclosure while a sponsor spot is playing. Rendered inside the
                // player frame rather than as a page-level element: a filter list
                // cannot hide it without hiding the video with it.
                <div className="watch-sponsor-note watch-sponsor-slot">{sponsorLabel}</div>
              )}
              {/* Click target over a burned-in banner. Positions itself against the
                  <video> element's displayed frame, so it belongs inside the same
                  wrapper the video is in. */}
              {bannerHit}
              {/* The ticker crawl, drawn above the controls bar. */}
              {tickerSlot}
              <video ref={attachVideo} className="wv2-video" playsInline />
              {/* The creator on the video (02): who made this, and Follow. Shown
                  with the controls, so it never sits on a playing picture. */}
              {!isLive && !simple && (
                <div className={cx('wv2-creator', creatorShown && 'is-shown')}>{creatorBadges}</div>
              )}
              {/* Branded preload cover — the SAME splash as the site's initial load
                  (EmergencyScreen "checking"): 3Speak logo + TailChase. Opaque, so it
                  HIDES the black player until the first frame is ready (driven by the
                  onReady gate in Watch.jsx). Cleared the moment playback is ready, and
                  suppressed once a video is known unavailable so the overlays don't stack. */}
              {mediaLoading && !mediaUnavailable && (
                <div className="video-preload-overlay" aria-hidden="true">
                  <img
                    className="video-preload-logo"
                    // The player is a media surface in both themes (STYLE_GUIDE §2),
                    // so its splash is the dark one: the light-on-dark mark.
                    src={threespeakLogoDark}
                    alt="3Speak"
                  />
                  <TailChase size="42" speed="1.75" color="var(--accent)" />
                </div>
              )}
              {/* Media gone (old upload whose IPFS content is unpinned), or a post
                  scheduled for later (Watch looks that up first): an honest state
                  over the black frame instead of a stuck spinner. The post itself
                  still loads below. */}
              {mediaUnavailable && (mediaScheduledOn ? (
                <MediaState icon="event" tone="cyan" title={t('watch.media.scheduledTitle')}>
                  {t('watch.media.scheduledBody', { date: new Date(mediaScheduledOn).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) })}
                </MediaState>
              ) : (
                <MediaState icon="cloud_off" title={t('watch.media.unavailableTitle')}>
                  {t('watch.media.unavailableBody')}
                </MediaState>
              ))}
              {/* Recoverable transport failure — a gateway that couldn't be read
                  (CORS), a network drop, a 5xx or a timeout. The media is very
                  likely fine, so say so and offer a retry rather than claiming
                  the video is gone. Nothing is reported to the checker. */}
              {/* A lock drawn over the video (31c), handed in by Watch. */}
              {playerOverlay}
              {mediaBlocked && !mediaUnavailable && (
                <MediaState
                  icon="dns"
                  tone="accent"
                  title={t('watch.media.blockedTitle')}
                  action={onRetryPlayback && (
                    <UiButton variant="media" size={36} next onClick={onRetryPlayback}>{t('common.actions.tryAgain')}</UiButton>
                  )}
                >
                  {t('watch.media.blockedBody')}
                </MediaState>
              )}
              {/* Not over the spot. contentTime() clamps to the cut point while the
                  break runs, so without this the last cue before the ad would sit
                  frozen on top of somebody else's video for its whole length. */}
              {videoControls?.subtitleCues?.length > 0 && !adPlaying && (
                <SubtitleOverlay
                  currentTime={videoControls.subtitleCurrentTime}
                  cues={videoControls.subtitleCues}
                  style={videoControls.subtitleStyle}
                />
              )}
              {/* ⏱️ The creator's link toasters, top-right. Content seconds, like the
                  subtitles; never over a sponsor spot. Pushed down under the ticker
                  band, the tip nudge and the fullscreen surf remote rather than
                  covering them (z map in TimelineToasters.scss). */}
              {timelineLinks?.length > 0 && (() => {
                const tipShown = tipNudgeVisible && !isTipModalOpen && user !== author;
                const top = 10
                  + (tickerShown ? 34 : 0)
                  + (tipShown ? 58 : 0)
                  + (surfActive && videoControls?.isFullscreen ? 50 : 0);
                return (
                  <TimelineToasters
                    links={timelineLinks}
                    currentTime={videoControls?.currentTime}
                    hidden={adPlaying || adCountdown != null || mediaUnavailable || mediaBlocked || isLive}
                    top={top}
                    resetKey={timelineResetKey}
                    onBeforeNavigate={() => videoControls?.onPause?.()}
                  />
                );
              })()}
              {/* The tip nudge (33a), at 90% of someone else's video. */}
              {tipNudgeVisible && !isTipModalOpen && user !== author && (
                <div className="tip-nudge" role="status">
                  <Icon name="volunteer_activism" size={24} className="tip-nudge-icon" />
                  <span className="tip-nudge-text"><Trans i18nKey="watch.tipNudge.text" values={{ author }} components={{ hide: <span className="hide-mobile" />, b: <strong /> }} /></span>
                  <button type="button" className="tip-nudge-btn" onClick={() => { setTipNudgeVisible(false); setIsTipModalOpen(true); }}>
                    {t('watch.actions.tip')}
                  </button>
                  <button type="button" className="tip-nudge-close" onClick={() => setTipNudgeVisible(false)} aria-label={t('watch.tipNudge.dismiss')}>
                    <Icon name="close" size={16} />
                  </button>
                </div>
              )}
              {videoControls?.videoEnded && videoControls.nextUp && (() => {
                const v = videoControls.nextUp.video;
                const vAuthor = v?.author?.username || v?.author?.id || v?.author || v?.owner;
                return (
                  <div className="video-ended-overlay video-next-up" role="status" aria-live="polite">
                    <span className="video-next-up-label">{t('player.overlay.nextIn', { seconds: videoControls.nextUp.seconds })}</span>
                    <a
                      className="video-ended-card"
                      href={`/@${vAuthor}/${v.permlink}`}
                      onClick={(e) => { e.preventDefault(); videoControls.onPlayNextNow?.(); }}
                    >
                      <img src={fixVideoThumbnail(v)} alt={v.title} onError={(e) => (e.currentTarget.src = fallbackImg)} />
                      <div className="video-ended-card-info">
                        <span className="video-ended-card-title">{v.title?.length > 60 ? v.title.slice(0, 60) + '...' : v.title}</span>
                        <span className="video-ended-card-author">@{vAuthor}</span>
                      </div>
                    </a>
                    <button type="button" className="video-next-up-cancel" onClick={videoControls.onCancelNextUp}>
                      {t('common.actions.cancel')}
                    </button>
                  </div>
                );
              })()}
              {videoControls?.videoEnded && !videoControls.nextUp && (() => {
                // Suggestions when autoplay is off, or when it was due but held
                // back (player out of view, or the countdown was cancelled).
                const showSuggestions = !videoControls.autoplayNext || videoControls.autoplayHeld;
                const suggestions = (showSuggestions && videoControls.endSuggestions?.length > 0) ? videoControls.endSuggestions : [];
                const renderCard = (v, i) => {
                  const vAuthor = v?.author?.username || v?.author?.id || v?.author || v?.owner;
                  return (
                    <a
                      key={`${vAuthor}-${v.permlink}-${i}`}
                      className="video-ended-card"
                      href={`/@${vAuthor}/${v.permlink}`}
                      onClick={(e) => { e.preventDefault(); navigate(`/@${vAuthor}/${v.permlink}`); }}
                    >
                      <img src={fixVideoThumbnail(v)} alt={v.title} onError={(e) => (e.currentTarget.src = fallbackImg)} />
                      <div className="video-ended-card-info">
                        <span className="video-ended-card-title">{v.title?.length > 40 ? v.title.slice(0, 40) + '...' : v.title}</span>
                        <span className="video-ended-card-author">@{vAuthor}</span>
                      </div>
                    </a>
                  );
                };
                return (
                  <div className="video-ended-overlay">
                    {/* Mobile: 1 card left of replay */}
                    {suggestions.length > 0 && (
                      <div className="video-ended-mobile-card">{renderCard(suggestions[0], 0)}</div>
                    )}
                    <button type="button" className="video-replay-btn" onClick={videoControls.onReplay} title={t('player.overlay.replay')} aria-label={t('player.overlay.replay')}>
                      <Icon name="replay" size={40} />
                    </button>
                    {/* Mobile: 1 card right of replay */}
                    {suggestions.length > 1 && (
                      <div className="video-ended-mobile-card">{renderCard(suggestions[1], 1)}</div>
                    )}
                    {/* Desktop: all cards below replay */}
                    {suggestions.length > 0 && (
                      <div className="video-ended-suggestions">
                        {suggestions.map((v, i) => renderCard(v, i))}
                      </div>
                    )}
                  </div>
                );
              })()}
              {videoControls?.autoplayBlocked && !videoControls?.videoEnded && (
                <div className="video-replay-overlay" onClick={videoControls.onAutoplayTap}>
                  <button type="button" className="video-replay-btn" title={t('common.actions.play')} aria-label={t('common.actions.play')}>
                    <Icon name="play_arrow" size={40} fill />
                  </button>
                </div>
              )}
              {videoControls && (
                <>
                  <div
                    className="video-interact-overlay"
                    style={showTooltip ? { pointerEvents: 'none' } : undefined}
                    onMouseMove={(e) => {
                      if (window.innerWidth > 767) videoControls.onMouseMove();
                      pressMoved(e.clientX);
                    }}
                    onMouseDown={(e) => {
                      if (e.button !== 0 || Date.now() - lastTouchRef.current < 500) return;
                      startPress(e.clientX);
                    }}
                    onMouseUp={(e) => {
                      if (e.button !== 0 || Date.now() - lastTouchRef.current < 500) return;
                      if (!endPress()) return;
                      // While a spot is on screen the controls are hidden, so the
                      // small-screen gesture that normally reveals them has nothing
                      // to reveal. Pause instead — a tap has to do SOMETHING, and
                      // pausing is what tapping a playing ad should do anyway.
                      if (window.innerWidth <= 767 && !adPlaying) videoControls.onToggleControls();
                      else {
                        flashAction(videoControls.isPlaying ? 'pause' : 'play');
                        videoControls.onTogglePlay();
                      }
                    }}
                    onMouseLeave={cancelPress}
                    onTouchStart={(e) => {
                      lastTouchRef.current = Date.now();
                      e.preventDefault();
                      startPress(e.touches[0]?.clientX ?? 0);
                    }}
                    onTouchMove={(e) => pressMoved(e.touches[0]?.clientX ?? 0)}
                    onTouchEnd={(e) => {
                      lastTouchRef.current = Date.now();
                      e.preventDefault();
                      if (!endPress()) { dtapRef.current.reset(); return; }
                      if (adPlaying) {
                        dtapRef.current.reset();
                        flashAction(videoControls.isPlaying ? 'pause' : 'play');
                        videoControls.onTogglePlay();
                        return;
                      }
                      const box = e.currentTarget.getBoundingClientRect();
                      const tap = dtapRef.current.tap(e.changedTouches[0]?.clientX ?? 0, box.left, box.width);
                      if (tap.kind !== 'seek') { videoControls.onToggleControls(); return; }
                      // The double tap's first tap showed or hid the controls: put them back.
                      if (tap.first) {
                        videoControls.onToggleControls();
                        dtapStartRef.current = videoControls.currentTime || 0;
                      }
                      // Forward is refused while an ad break holds the playhead: no ripple then.
                      if (tap.side === 'forward' && adLocked) { dtapRef.current.reset(); return; }
                      const start = dtapStartRef.current;
                      const end = videoControls.duration > 0 ? videoControls.duration : Infinity;
                      // onSeek takes content seconds and keeps the ad lock, like the bar.
                      videoControls.onSeek?.(tap.side === 'back' ? Math.max(0, start - tap.total) : Math.min(end, start + tap.total));
                      clearTimeout(dtapTimerRef.current);
                      setDtap((d) => ({ side: tap.side, total: tap.total, n: (d?.n || 0) + 1 }));
                      dtapTimerRef.current = setTimeout(() => setDtap(null), STREAK_MS);
                    }}
                    onTouchCancel={cancelPress}
                    onContextMenu={(e) => { if (pressFiredRef.current) e.preventDefault(); }}
                  />
                  {speedBadge && (
                    <div className={`video-speed-badge${speedBadge.holding ? '' : ' video-speed-badge--leaving'}`} aria-live="polite">
                      <span className="video-speed-badge__rate">{speedBadge.rate === FRAME_STEP ? '1 fps' : `${speedBadge.rate}x`}</span>
                      {speedBadge.holding && <Icon name="fast_forward" size={16} fill className="video-speed-badge__icon" />}
                    </div>
                  )}
                  {dtap && (
                    <div key={dtap.n} className={`video-dtap video-dtap--${dtap.side}`} aria-hidden="true">
                      <Icon name={dtap.side === 'back' ? 'keyboard_double_arrow_left' : 'keyboard_double_arrow_right'} size={28} />
                      <span className="video-dtap__label">{t('player.controls.skipSeconds', { n: dtap.total })}</span>
                    </div>
                  )}
                  {actionFlash && (
                    <div key={actionFlash.n} className="video-action-flash" aria-hidden="true">
                      {actionFlash.kind === 'play' && <Icon name="play_arrow" fill className="video-action-flash__icon video-action-flash__icon--play" />}
                      {actionFlash.kind === 'pause' && <Icon name="pause" fill className="video-action-flash__icon" />}
                      {actionFlash.kind === 'back' && <Icon name="replay_10" className="video-action-flash__icon" />}
                      {actionFlash.kind === 'forward' && <Icon name="forward_10" className="video-action-flash__icon" />}
                      {actionFlash.kind === 'muted' && <Icon name="volume_off" className="video-action-flash__icon" />}
                      {(actionFlash.kind === 'unmuted' || actionFlash.kind === 'volume') && <Icon name="volume_up" className="video-action-flash__icon" />}
                      {actionFlash.kind === 'captions' && <Icon name="closed_caption" className="video-action-flash__icon" />}
                      {actionFlash.kind === 'captionsOff' && <Icon name="closed_caption_disabled" className="video-action-flash__icon" />}
                    </div>
                  )}
                  <VideoControls
                    adPlaying={adPlaying}
                    adLocked={adLocked}
                    currentTime={videoControls.currentTime}
                    duration={videoControls.duration}
                    buffered={videoControls.buffered}
                    isPlaying={videoControls.isPlaying}
                    isMuted={videoControls.isMuted}
                    volume={videoControls.volume}
                    isFullscreen={videoControls.isFullscreen}
                    isVisible={videoControls.isVisible}
                    onTogglePlay={videoControls.onTogglePlay}
                    onToggleMute={videoControls.onToggleMute}
                    onVolumeChange={videoControls.onVolumeChange}
                    onSeekBackward={videoControls.onSeekBackward}
                    onSeekForward={videoControls.onSeekForward}
                    onSeek={videoControls.onSeek}
                    onToggleFullscreen={videoControls.onToggleFullscreen}
                    markers={videoControls.markers}
                    chapters={videoControls.chapters}
                    replayHeatmap={videoControls.replayHeatmap}
                    previewVideoId={videoControls.previewVideoId}
                    getPlaybackHeight={videoControls.getPlaybackHeight}
                    onMarkerSelect={videoControls.onMarkerSelect}
                    onReactToMoment={() => { openSide('discussion'); videoControls.onReactToMoment?.(); }}
                    onSavePart={canSavePart && !adPlaying ? openSavePart : null}
                    onTogglePip={videoControls.onTogglePip}
                    qualityLevels={videoControls.qualityLevels}
                    currentQuality={videoControls.currentQuality}
                    onQualityChange={videoControls.onQualityChange}
                    glowMode={videoControls.glowMode}
                    onToggleGlow={videoControls.onToggleGlow}
                    autoplayNext={videoControls.autoplayNext}
                    onToggleAutoplay={videoControls.onToggleAutoplay}
                    subtitleLanguages={videoControls.subtitleLanguages}
                    selectedSubtitleLang={videoControls.selectedSubtitleLang}
                    onSubtitleChange={videoControls.onSubtitleChange}
                    subtitleLoading={videoControls.subtitleLoading}
                    subtitleStyle={videoControls.subtitleStyle}
                    onSubtitleStyleChange={videoControls.onSubtitleStyleChange}
                    playbackRate={videoControls.playbackRate}
                    onPlaybackRateChange={videoControls.onPlaybackRateChange}
                    onHoldControls={videoControls.onHoldControls}
                    onReleaseControls={videoControls.onReleaseControls}
                    isTheater={!!videoControls.isTheater}
                    onToggleTheater={wide ? videoControls.onToggleTheater : null}
                    loop={!!videoControls.loop}
                    onToggleLoop={videoControls.onToggleLoop}
                    onShowShortcuts={() => setKeysOpen(true)}
                    actionsSlot={videoControls.isFullscreen && !adPlaying && !scheduled && !clipMode ? (
                      <FullscreenActions tiles={fsTiles} moreTiles={fsMoreTiles} moreRows={fsMoreRows} leave={leaveFullscreenThen} raised={(videoControls.markers?.length || 0) > 0} />
                    ) : null}
                  />
                </>
              )}
            </div>
          ) : (
            <div className="video-loader">
              <Icon name="progress_activity" size={40} className="v2-spin" />
            </div>
          )}
        </div>

        {!simple && (
          <WatchTabs
            tabs={sideTabs}
            active={sideTab}
            onChange={(id) => pickSideTab(id)}
            wide={wide}
            label={t('watch.side.label')}
            panelRef={sidePanelRef}
          />
        )}

        <div className="wv2-main">
          {/* Notices that belong to the video rather than the page — the
              supporters-only paywall, the creator's guest list, channel surfing. */}
          {belowPlayerSlot}
          {/* Under the player in every layout: over the picture the timeline
              and the controls covered it. */}
          {clipBar}

          {/* Title, meta and tags on the left, the dock on the right (02);
              stacked when the column is narrow. */}
          <div className={cx('wv2-headrow', scheduled && 'is-solo')}>
            <div className="wv2-head">
              {isLive && (
                <div className="wv2-head__pills">
                  <StatusPill tone="live">{t('cards.badges.live')}</StatusPill>
                </div>
              )}
              <div className="wv2-title-row">
                <h1 className="wv2-title">{shownTitle}</h1>
                <AiBadge key={`${author}/${permlink}`} author={author} permlink={permlink} />
                <TitleTranslate
                  languages={titleMeta.availableLangs}
                  selectedLang={titleMeta.selectedLang}
                  onSelect={titleMeta.selectLanguage}
                />
              </div>
              {/* A file-name title shows the index's suggested one above; the
                  creator's own stays readable under it. */}
              {improvedTitle && !titleMeta.translatedTitle && (
                <p className="wv2-title-original">{t('watch.about.originalTitle', { title: videoDetails?.title })}</p>
              )}

              {!simple && metaLine}

              {!simple && topicChips}

            </div>
            {simple && !isLive && <div className="wv2-creator-row">{creatorBadges}</div>}
            {!scheduled && (simple
              ? <WatchDock tiles={simpleDock.main} moreTiles={simpleDock.more} moreRows={moreRows} wide={false} />
              : <WatchDock tiles={dockTiles} extrasTiles={extrasTiles} moreTiles={moreTiles} moreRows={moreRows} wide={wide} />)}
          </div>

          {/* Voters list for the hovered/pinned topic chip. */}
          {activeTagTip && (() => {
            const c = topicTags?.counts?.find((x) => x.tag === activeTagTip.tag);
            const voters = (c?.voters || []).map((v) => ({ username: v.voter, weight: v.weight }));
            const label = displayTag(activeTagTip.tag);
            return (
              <ToolTip
                tooltipVoters={voters}
                anchorRef={{ current: activeTagTip.el }}
                pinned={!!tagTipPinned}
                onClose={() => { setTagTipPinned(null); setTagTipHover(null); }}
                title={t('watch.topics.taggedBy', { label, count: voters.length })}
                pinnedTitle={t('watch.topics.viewers', { label, count: voters.length })}
                emptyText={c?.auto ? t('watch.topics.autoNoVotes') : t('watch.topics.noVotes')}
                footer={(() => {
                  const isInterest = ALL_TOPIC_SLUGS.includes(activeTagTip.tag);
                  const already = (interests || []).includes(activeTagTip.tag);
                  return (
                    <>
                      {isInterest && authenticated && (
                        already ? (
                          <div className="votes-tooltip-note">{t('watch.topics.inInterests')}</div>
                        ) : (
                          <button
                            type="button"
                            className="votes-tooltip-feed-btn secondary"
                            onClick={() => addToInterests(activeTagTip.tag)}
                          >
                            {t('watch.topics.addToInterests')}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="votes-tooltip-feed-btn"
                        onClick={() => { setTagTipPinned(null); setTagTipHover(null); navigate(`/t/${activeTagTip.tag}`); }}
                      >
                        {t('watch.topics.openTagFeed')}
                      </button>
                    </>
                  );
                })()}
              />
            );
          })()}

          {/* A scheduled post isn't public yet: no dock, only the owner's way to
              edit, reschedule or cancel it (33a). */}
          {scheduled ? (
            <div className="wv2-state is-cyan">
              <span className="wv2-state__icon"><Icon name="event" size={24} /></span>
              <div className="wv2-state__body">
                <span className="wv2-state__text">
                  <b>
                    <Trans
                      i18nKey="watch.scheduled.notice"
                      values={{ date: scheduledOn ? new Date(scheduledOn).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : t('watch.scheduled.futureDate') }}
                      components={{ b: <span /> }}
                    />
                  </b>
                  <span>{t('watch.scheduled.notPublished')}</span>
                </span>
                {(authenticated && user === author) && onEditScheduled && (
                  <UiButton variant="secondary" size={36} next onClick={() => onEditScheduled()} title={t('watch.scheduled.editTitle')}>
                    {t('watch.scheduled.edit')}
                  </UiButton>
                )}
              </div>
            </div>
          ) : null}

          {/* Why value-moving actions are off for this viewer or this post (33a). */}
          {lockedForIncubation && !scheduled && (
            <div className="wv2-state is-cyan is-compact">
              <span className="wv2-state__icon"><Icon name="lock_clock" size={24} /></span>
              <div className="wv2-state__body"><b>{LOCKED_TITLE}</b></div>
            </div>
          )}

          {authenticated && isLoggedIn() && !scheduled && (
            <CommentVoteTooltip
              showTooltip={showTooltip}
              setShowTooltip={setShowTooltip}
              author={author}
              permlink={permlink}
              weight={weight}
              setWeight={setWeight}
              voteValue={voteValue}
              setVoteValue={setVoteValue}
              accountData={accountData}
              setAccountData={setAccountData}
              compact
              enableViewerTag
              post={{
                title: titleMeta.translatedTitle || videoDetails?.title,
                thumbnail: fixVideoThumbnail(videoDetails),
                payout: videoDetails?.stats?.total_hive_reward ?? 0,
                votes: voteCount,
              }}
              postCreatedAt={videoDetails?.created || videoDetails?.created_at}
              onVoteSuccess={(a, p, isNewVote) => {
                setIsVoted(true);
                if (isNewVote) setOptimisticVoteCount(prev => prev + 1);
                refreshTopicTags();
                getTooltipVoters();
              }}
            />
          )}

          {/* Show PlaylistBar when watching from a playlist, otherwise show VideoPlaylists */}
          {!playlistData && simple ? null : playlistData ? (
            <PlaylistBar
              playlist={playlistData.playlist}
              videos={playlistData.videos}
              currentIndex={playlistData.currentIndex}
              onClose={onClosePlaylist}
            />
          ) : (
            <VideoPlaylists author={author} permlink={permlink} />
          )}

          {/* Video-stats panel (owner/admins), toggled from the More menu. */}
          {canSeeVideoStats && videoStatsOpen && (
            <div className="watch-stats-panel">
              <VideoStats username={author} permlink={permlink} compact onSeek={videoControls?.onSeek} />
              {canSuggestShorts && (
                <ShortsFromVideo
                  owner={author}
                  permlink={permlink}
                  onPreview={videoControls?.onSeek ? clipPreview.toggle : null}
                  onMakeShort={makeShortFrom}
                  canMake={FEATURE_EDITOR && !!videoUrlSelected}
                  previewing={clipPreview.previewing?.start ?? null}
                  chapters={chapters}
                />
              )}
            </div>
          )}

          {wide && <ChapterCards chapters={chapters} current={chapterAt} onSeek={seekChapter} videoId={videoControls?.previewVideoId} />}

          <SimpleFold row label={t('simple.watch.about')}>
          {simple && (
            <>
              {communityStrip}
              {metaLine}
              {topicChips}
              {!playlistData && <VideoPlaylists author={author} permlink={permlink} />}
            </>
          )}
          <div className="wv2-desc">
            {/* BlogContent falls back to fetching the post from Hive, which has
                never heard of an off-chain one — that is the "No content
                available" it was showing. Hand it the body we already have. */}
            <BlogContent
              author={author}
              permlink={permlink}
              // A scheduled post is not on Hive yet: its text comes from the
              // checker's scheduled-post record (Watch buildScheduledVideoDetails),
              // never from a Hive lookup that can only come back empty.
              description={overrideBody ?? ((postIsOffChain || scheduled) ? (videoDetails?.body || undefined) : undefined)}
              duration={videoControls?.duration}
              onSeek={isLive ? null : seekFromText}
            />
          </div>

          {/* The video's poll (ours, or one made on PeakD or Ecency), on Hive
              only: not on a scheduled or off-chain post. */}
          {videoPoll && !postIsOffChain && !scheduled && (
            <div className="wv2-poll">
              <PollCard snap={{ owner: author, permlink, poll: videoPoll }} question={videoPollQuestion} />
            </div>
          )}

          {/* Clips, Shorts, remixes, reactions made from this video (lib/derived.js);
              nothing can be made from a post that is not on Hive yet. */}
          {/* The host's own stream recording without chapters: chapters from its highlights. */}
          {isOwner && isStreamPost && !isLive && !scheduled && !postIsOffChain && !chapters.length && (
            <StreamChapters
              room={permlink}
              duration={videoControls?.duration || 0}
              onUse={(list) => { setSuggestedChapters(list); setIsEditOpen(true); }}
            />
          )}

          {!postIsOffChain && !scheduled && <MadeFromThis author={author} permlink={permlink} />}

          {analysis && (
            <MoreLikeThis
              author={author}
              permlink={permlink}
              title={improvedTitle || videoDetails?.title || analysis.suggested_title?.en}
              analysis={analysis}
            />
          )}

          </SimpleFold>

          {/* Cinema reaction size: the reactions run full width under the description. */}
          {cinemaReactionPanel && (
            <div className="cinema-reactions-slot">
              {cinemaReactionPanel}
            </div>
          )}
        </div>

        {simple && (
          <SimplePanels
            tabs={sideTabs.filter((tab) => tab && tab.id !== 'upnext')}
            open={openPanels}
            onToggle={togglePanel}
            label={t('watch.side.label')}
            panelRef={sidePanelRef}
          />
        )}

        {wide && !scheduled && (
          <aside className="wv2-aside" ref={creditsRef}>
            <div className="v2-card wv2-credits">
              <Segmented
                size={32}
                value={creditTab}
                onChange={setCreditTab}
                label={t('watch.voters.cardLabel')}
                options={[
                  { value: 'supporters', label: t('profile.tabs.supporters') },
                  ...(hasBoosts ? [{ value: 'boosts', label: t('boosts.wall.title'), count: boostCount }] : []),
                  { value: 'voters', label: t('watch.voters.title'), count: postIsOffChain ? (offChainVotes || undefined) : (tooltipVoters.length || undefined) },
                ]}
              />
              <div className="wv2-credits__body">
                {creditTab === 'supporters' ? <SupportersPane author={author} avatars /> : creditTab === 'boosts' && boostsPane ? boostsPane : votersPane}
              </div>
              {creditTab !== 'boosts' && supportButton}
              {creditTab !== 'boosts' && joinButton}
            </div>
          </aside>
        )}
      </div>

      <KeyboardShortcuts open={keysOpen} onClose={() => setKeysOpen(false)} wide={wide} />

      <ShareChooserModal
        open={shareChooserOpen}
        url={shareEarnUrl || `${window.location.origin}/@${author}/${permlink}`}
        note={shareBounty ? <ShareEarnNote bounty={shareBounty} signedIn={!!shareEarnUrl} onNavigate={() => setShareChooserOpen(false)} /> : null}
        title={videoDetails?.title}
        /* Embed code is offered only for something a stranger's page can
           actually play: a scheduled post isn't public yet, and a live stream
           has no VOD asset for the player to resolve. */
        embed={!scheduled && !isLive ? { author, permlink } : null}
        /* Not for a scheduled post: the link would be dead in a post until it publishes. */
        hivePost={!scheduled ? { author, permlink } : null}
        // 07b: "Start at" the moment you are at, and the Clip tab (when clipping is on).
        startAt={!isLive && !scheduled ? videoControls?.currentTime : undefined}
        onClip={FEATURE_EDITOR && canRemixClip && authenticated && !lockedForIncubation && !clipMode ? handleStartClipMode : undefined}
        onClose={() => setShareChooserOpen(false)}
        onGeneralShare={handleShare}
      />

      {isTipModalOpen && (
        <TipModal
          recipient={author}
          permlink={isLive ? undefined : permlink}
          memoLink={isLive ? undefined : `https://3speak.tv/watch?v=${author}/${permlink}`}
          isOpen={isTipModalOpen}
          onClose={() => setIsTipModalOpen(false)}
        />
      )}

      {isBoostOpen && (
        <TipModal
          boost
          recipient={author}
          permlink={permlink}
          memoLink={`https://3speak.tv/watch?v=${author}/${permlink}`}
          isOpen
          onClose={() => setIsBoostOpen(false)}
        />
      )}

      <AddToPlaylistModal
        isOpen={isPlaylistModalOpen}
        onClose={() => setIsPlaylistModalOpen(false)}
        author={author}
        permlink={permlink}
        videoTitle={videoDetails?.title}
      />

      <EditorModal
        isOpen={showEditorModal}
        onClose={() => { setShowEditorModal(false); setEditorTeaser(null); }}
        videoUrl={editorVideoUrl}
        videoName={editorVideoName}
        videoType={editorVideoType}
        clipStart={editorClipStart}
        clipEnd={editorClipEnd}
        // "Post as Short": the creator's own video, teased, not remixed
        originalAuthor={editorTeaser ? null : author}
        originalPermlink={editorTeaser ? null : permlink}
        remixChain={editorTeaser ? null : editorRemixChain}
        teaser={editorTeaser}
      />

      <ReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        type="video"
        target={{ author, permlink }}
      />



      <EditVideoModal
        isOpen={isEditOpen}
        onClose={() => { setIsEditOpen(false); setSuggestedChapters(null); }}
        author={author}
        permlink={permlink}
        suggestedChapters={suggestedChapters}
        onSaved={(changes) => onVideoEdited?.(changes)}
      />

      {quoteCue && (
        <Suspense fallback={null}>
          <QuoteCardModal
            open
            onClose={() => setQuoteCue(null)}
            author={author}
            permlink={permlink}
            title={videoDetails?.title}
            cue={quoteCue}
          />
        </Suspense>
      )}

      {savePart && (
        <Suspense fallback={null}>
          <SavePartDialog
            onClose={closeSavePart}
            user={user}
            author={author}
            permlink={permlink}
            currentTime={savePart.at}
            duration={videoControls?.duration}
            videoId={videoControls?.previewVideoId || `${author}/${permlink}`}
            canQuote={hasSubtitles}
            onQuote={setQuoteCue}
            onSaved={(comment) => { setSavedMoment(comment); videoControls?.onRefreshReactions?.(); }}
          />
        </Suspense>
      )}

      <PromoteModal
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        author={author}
        permlink={permlink}
      />

      <MountWhenOpened when={fundShareOpen} name="fund-share">
        <FundShareModal
          open={fundShareOpen}
          onClose={() => setFundShareOpen(false)}
          author={author}
          permlink={permlink}
          title={videoDetails?.title}
        />
      </MountWhenOpened>
    </>
  );
};

PlayVideo.propTypes = {
  videoDetails: PropTypes.shape({
    title: PropTypes.string.isRequired,
    description: PropTypes.string,
    thumbnail_url: PropTypes.string,
    body: PropTypes.string,
    stats: PropTypes.shape({
      num_votes: PropTypes.number,
      total_hive_reward: PropTypes.number,
      num_comments: PropTypes.number,
    }),
    author: PropTypes.shape({
      follower_count: PropTypes.number,
      id: PropTypes.string,
    }),
    community: PropTypes.shape({
      title: PropTypes.string,
      username: PropTypes.string,
    }),
    tags: PropTypes.arrayOf(PropTypes.string),
    created_at: PropTypes.string,
  }),
  author: PropTypes.string.isRequired,
  permlink: PropTypes.string.isRequired,
  mediaUnavailable: PropTypes.bool,
  mediaScheduledOn: PropTypes.string,
  mediaBlocked: PropTypes.bool,
  onRetryPlayback: PropTypes.func,
  mediaLoading: PropTypes.bool,
  playlistData: PropTypes.shape({
    playlist: PropTypes.object,
    videos: PropTypes.array,
    currentIndex: PropTypes.number,
  }),
  onClosePlaylist: PropTypes.func,
  cinemaReactionPanel: PropTypes.node,
  videoRef: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
  wrapperRef: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};

export default PlayVideo;