import { pressable } from '../lib/pressable';
import { SHORTS_ADS_ENABLED } from '../utils/config';

/* How long a spot may sit there without producing a frame before we give the feed back.
 *
 * Needed because the countdown now starts on PLAYBACK rather than on arrival. That is
 * what stops an 8 second spot being cut short by loading, but it also means a spot that
 * never plays would hold the surface forever, where the old on-arrival timer would at
 * least have run out. Nothing is charged for it either way: an impression is recorded
 * from the measured segments, which a spot that never played never fetches. */
const SHORTS_AD_START_TIMEOUT_MS = 8000;
/* How many seconds of a spot on screen make it a delivered impression.
 *
 * 🚨 Keep in step with AD_COUNT_AFTER_SECONDS on the checker, which is the one that
 * actually decides. This copy only exists so the beat is SENT at the moment the
 * threshold is crossed rather than a second either side of it; the server credits
 * against its own clock regardless, so the two drifting apart costs a beat, not a
 * wrong payout. */
const AD_BILLABLE_SECONDS = 3;
import { countShortWatched, requestShortsAd, reportShortsWatched } from '../lib/shortsAd';
import ShortsAdOverlay from '../components/ads/ShortsAdOverlay';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import "./Short.scss";
import mantequillaLogo from '../assets/mantequilla-logo.png';
import ReportModal, { isReported } from '../components/modal/ReportModal';
import ShareChooserModal from '../components/Chat/ShareChooserModal';
import { useMyPlaylists, isVideoInPlaylist } from '../hooks/useMyPlaylists';
import { addToPlaylist, removeFromPlaylist, createPlaylistAndAdd } from '../utils/playlistOperations';
import useTranslation from '../hooks/useTranslation';
import { useTranslation as useI18n } from 'react-i18next';
import TranslateButton from '../components/TranslateButton/TranslateButton';
import useSubtitles from '../hooks/useSubtitles';
import usePictureTurn from '../hooks/usePictureTurn';
import SubtitleOverlay from '../components/SubtitleOverlay/SubtitleOverlay';
import { SUPPORTED_LANGUAGES } from '../utils/translate';
import Composer from '../components/common/Composer/Composer';
import { FocusBackdropProvider } from '../components/common/FocusWriter/focusBackdrop';
import { prefetchVideoTagsV2 } from '../utils/tagsV2';
import AiBadge from '../components/AiBadge/AiBadge';
import AudiogramEpisodeLink from '../components/AudiogramEpisodeLink/AudiogramEpisodeLink';
import ShortSeriesBar from '../components/Episodes/ShortSeriesBar';
import SourceSeriesBar, { useSourceSeriesPosition } from '../components/Episodes/SourceSeriesBar';
import { useVideoPlaylists } from '../hooks/useVideoPlaylists';
import { seriesOf, seriesPosition } from '../lib/series';
import ShortPollPill from '../components/Polls/ShortPollPill';
import { useShortPolls, pollFromMeta, translatePollOptions } from '../lib/polls';
import PollCard from '../components/Polls/PollCard';
import { stripEpisodeLine } from '../utils/audiogramLink';

// Custom Hive Icon Component
const HiveIcon = ({ size = 24, className = '' }) => (
  <svg
    role="img"
    viewBox="0 0 24 24"
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    className={className}
    fill="currentColor"
  >
    <path d="M6.076 1.637a.103.103 0 00-.09.05L.014 11.95a.102.102 0 000 .104l6.039 10.26c.04.068.14.068.18 0l5.972-10.262a.102.102 0 00-.002-.104L6.166 1.687a.103.103 0 00-.09-.05zm2.863 0c-.079 0-.13.085-.09.154l5.186 8.967a.105.105 0 00.09.053h3.117c.08 0 .13-.088.09-.157l-5.186-8.966a.104.104 0 00-.09-.051H8.94zm5.891 0a.102.102 0 00-.088.154L20.656 12l-5.914 10.209a.102.102 0 00.088.154h3.123a.1.1 0 00.088-.05l5.945-10.262a.1.1 0 000-.102L18.041 1.688a.1.1 0 00-.088-.051H14.83zm-.79 11.7a.1.1 0 00-.089.052l-5.101 8.82c-.04.069.01.154.09.154h3.117a.104.104 0 00.09-.05l5.1-8.82a.103.103 0 00-.09-.155h-3.118z" />
  </svg>
);
import hiveApi, { SHORTS_PAGE_SIZE, consumePreloadedShorts, hasShortsPreloaded, preloadShorts, fetchUserShortsWithDetails } from '../hive-api/hiveApi';
import { useAppStore } from '../lib/store';
import { useRewardDisplay } from '../utils/hivePrice';
import { recordWatch } from '../utils/watchHistory';
import { dropWatchedFromFeeds, rememberWatchedShort, dropWatchedShorts } from '../utils/feedWatched';
import { dropAiShorts } from '../utils/aiFlags';
import IdeaShortOverlay, { IdeaInterestChip } from '../components/IdeaShort/IdeaShortOverlay';
import { playlistHasIdea } from '../lib/playlistIdeas';
import { IDEA_IN_FEED_STATE, activeIdeasTopic, fetchIdea, fetchIdeasToMix, fetchUnseenIdeas, ideaCaptionsOff, ideaLinkOpensIdeasTab, ideaTopicInterests, markIdeaSeen, mixIdeas, mixIdeasInFeed, setIdeaCaptionsOff, shareTakeUrl } from '../lib/ideaShorts';
import { recordReshare, getResharesForVideo, deleteReshare } from '../utils/reshares';
import axios from 'axios';
import { Helmet } from 'react-helmet-async';
import { toastIn } from '../utils/toast';
import { openSettings, settingsPath } from '../lib/settingsLinks';
import { SHORTS_FEED_EVENT, feedToSwitchTo } from '../lib/shortsFeedTabs';
import CommentVoteTooltip from '../components/tooltip/CommentVoteTooltip';
import { FEATURE_EDITOR } from '../utils/config';
import { getHiveRenderer } from '../lib/hiveRenderer';
import { setCommentPinned } from '../lib/commentPins';
import {
  readCommentSort, saveCommentSort, sortComments, pinnedFirst,
} from '../components/playVideo/commentTools';
import { getPlayerUrl } from '../utils/playerUrl';
import { withGatewayFallback } from '../lib/hlsGatewayFallback.js';
import { Player, ThreeSpeakApi } from '@mantequilla-soft/3speak-player';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { fixVideoThumbnail, fallbackImg } from '../utils/fixThumbnails';
import AuthorBadge from '../components/AuthorBadge/AuthorBadge';
import ShortReplyTo from '../components/ShortReplyTo/ShortReplyTo';
import ShortsLoadingScreen from '../components/ShortsLoadingScreen/ShortsLoadingScreen';
import { markByReputation } from '../utils/reputation';
import { markAndDropMuted } from '../utils/hiddenCreators';
import { getVotePower, getDynamicProps } from '../utils/hiveUtils';
import { mergeOffChainReplies, applyOffChainLikes } from '../utils/offChainReplies';
import { fetchIncubationShorts, handleAvatar, postIncubationContent } from '../lib/incubation';
import { timeAgo } from '../lib/creatorStats';
import { warmupRailEnabledFor } from '../utils/config';
import { settleWithin } from '../utils/settleWithin';
import { commentWithAioha, isLoggedIn } from '../hive-api/aioha';
import { isSimpleLayout, useSimpleLayout } from '../lib/simpleLayout';
import AmbientGlow, { useAmbientGlow } from '../components/AmbientGlow/AmbientGlow';
import EditorModal from '../components/modal/EditorModal';
import { checkRemix, remixBlockedMessage } from '../utils/remixChain';
import { usePremiumStatus } from '../hooks/usePremiumStatus';
import EditVideoModal from '../components/playVideo/EditVideoModal';
import PromoteModal from '../components/Promote/PromoteModal';
import TipModal from '../components/tip-reward/TipModal';
import { notifyMediaPlay, onMediaPlay } from '../utils/mediaCoordinator';
import HiveAvatar from '../components/HiveAvatar/HiveAvatar';
import PremiumBadge from '../components/PremiumBadge/PremiumBadge';
import { markStorySeen, useInvalidateStories, useStoryClock } from '../lib/stories';
import StoryOwnerTools from '../components/StoryOwnerTools/StoryOwnerTools';
import ModalHeader from '../components/ModalHeader/ModalHeader';
import { Icon } from '../components/v2/Icon';
import { Button, IconButton, EmptyState, MenuRow, Segmented, Dialog } from '../components/v2/ui';
import { WatchMoreMenu } from '../components/playVideo/WatchDock';
import { pickShortStatus, shortMoreActions } from '../lib/shortsOverlay';
import useReblog from '../hooks/useReblog';
import useLayoutMediaQuery from '../hooks/useLayoutMediaQuery';

import { soundLabel } from '../utils/soundCredits';
import { reportOpen } from '../lib/cardReach';
import { captureShareFromSearch, shareStartFields, shareLink, fetchShareTicket } from '../utils/shareBounty';
import { rememberShareJoined } from '../lib/shareJoined';
import { fetchWatchToken } from '../lib/advertiseData';
import { useShareBounty } from '../lib/shareBountyApi';
import ShareEarnNote from '../components/ShareBounty/ShareEarnNote';
import { soundPathOf } from '../lib/sounds';
import SourceLink, { SOURCE_LINK_KINDS } from '../components/SourceLink/SourceLink';
import ChallengeShortPill from '../components/ChallengeBanner/ChallengeShortPill';
import { challengeWeekOfTags, useShortsChallenge } from '../lib/shortsChallenge';
import RawHtml from '../components/common/RawHtml';
import { plainTextToHtml } from '../lib/hiveRenderer/plainText';
// Every toast from this module is headed "Shorts"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Shorts');
// The Save sheet, for an idea short (its own dock): loaded when first opened.
const AddToPlaylistModal = React.lazy(() => import('../components/AddToPlaylistModal/AddToPlaylistModal'));

// Thin wrapper: reads currentTime from a ref via polling to avoid re-rendering the whole Shorts page
// How long the neighbour prefetch waits for the first player before going ahead
// anyway. Long enough that a healthy load always reports ready first, short enough
// that a broken one barely delays the swipe-ahead warm-up.
const PREFETCH_GRACE_MS = 4000;

// How long the warm-up Shorts (mixed into the feed) may take, counted from the
// start of the load. Later than that the feed shows without them.
const WARMUP_SHORTS_WAIT_MS = 1500;

// A 24h story past its time (checker routes/stories.js). It is never loaded into
// the player: the expired screen stands in for it, so this does not depend on the
// embed player's own expired clip being deployed.
const isExpiredStory = (v) => !!v?.storyExpiresAt && new Date(v.storyExpiresAt).getTime() <= Date.now();

// A comment's body as one plain line (the phone discussion bar): no images,
// link text only, no markup.
const plainCommentText = (body = '') => String(body)
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/^\s*(#+|>)\s*/gm, '')
  .replace(/\*\*|__|`/g, '')
  .replace(/\s+/g, ' ')
  .trim();

// The Watch Later playlist is identified by NAME — same convention as the watch
// page and the add-to-playlist modal. Private, and created on first save.
const WATCH_LATER_NAME = 'Watch Later';
const generatePlaylistId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function ShortsSubtitleOverlay({ timeRef, cues, style }) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!cues || cues.length === 0) return;
    const id = setInterval(() => setTime(timeRef.current), 250);
    return () => clearInterval(id);
  }, [timeRef, cues]);
  if (!cues || cues.length === 0) return null;
  return <SubtitleOverlay currentTime={time} cues={cues} style={style} />;
}

// Markdown collapses single newlines — turn them into hard breaks so multi-line
// comments keep their line breaks when rendered.
const hardBreakMd = (text) => String(text || '').replace(/\n/g, '  \n');

// Write / Preview in the comment boxes: the exact transform fetched comments are
// rendered with (fetchComments: render(hardBreakMd(body))), so the preview is
// the posted comment. See CommentDropZone in components/playVideo/commentTools.
const shortsCommentPreviewHtml = (render, text) => render(hardBreakMd(text));

/* ---- Caption renderer: markdown links → clickable badges, strips HTML ---- */
function renderCaption(text) {
  if (!text) return null;
  // Remove <sup>...</sup> blocks (reply-to metadata)
  let cleaned = text.replace(/<sup>[\s\S]*?<\/sup>/gi, '');
  // Remove any remaining HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');
  // Remove standalone URLs (not inside markdown link syntax)
  cleaned = cleaned.replace(/(?<!\()https?:\/\/\S+/g, '');
  // Remove markdown bold/italic
  cleaned = cleaned.replace(/[*_]{1,3}/g, '');
  // Remove markdown headers
  cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');
  // Remove horizontal rules
  cleaned = cleaned.replace(/^---+$/gm, '');
  // Collapse whitespace
  cleaned = cleaned.replace(/\n{2,}/g, '\n').trim();

  // Split on markdown links: [text](url)
  const parts = cleaned.split(/(\[[^\]]*\]\([^)]*\))/g);
  const elements = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const linkMatch = part.match(/^\[([^\]]*)\]\(([^)]*)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      if (label.trim()) {
        elements.push(
          <a key={i} href={href} className="captionBadge" target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            {label}
          </a>
        );
      }
    } else if (part.trim()) {
      elements.push(<span key={i}>{part}</span>);
    }
  }
  return elements.length > 0 ? elements : null;
}

// Track watch DURATION for a short (non-polluting — never increments the view
// counter). On first play we open a server-measured session
// NO ADS ON SHORTS, deliberately. This player never asks /m/session, so no spot is
// ever stitched into a short. The only slot that could fit is pre-roll, and putting
// a 15-second ad in front of a 12-second short is the same mistake as pre-rolling a
// video half the audience abandons inside 15 seconds — it would deliver an
// impression to someone who never wanted the content. If shorts ever carry ads it
// needs its own slot type, not the mid-roll rules borrowed.
//
// (POST /api/watch/start); the timeupdate handler heartbeats while it plays
// (/api/watch/beat). The backend records watched seconds + % with the viewer IP
// into `view-durations`. Uses the embed *asset* permlink (video.permlink) — the
// SAME id the player loads with; the Hive permlink 404s the lookup. A video
// lives in one collection, so we try 'embed' then 'legacy'. `watchRef.key`
// dedupes per short so a re-open doesn't start a second session.
async function startShortWatch(video, watchRef, duration, position) {
  const permlink = video?.permlink || video?.hivePermlink;
  if (!video?.author || video.author === 'unknown' || !permlink) return;
  const key = `${video.author}/${permlink}`;
  const W = watchRef.current;
  if (W.key === key && (W.sid || W.starting)) return; // already tracking this short
  watchRef.current = { sid: null, token: null, beatMs: 5000, lastBeatAt: 0, key, starting: true };
  // Share & earn: the sharer whose link opened this short (utils/shareBounty.js),
  // kept under the permlink the link carried, which may be either of the two.
  const shareFields = await shareStartFields({
    author: video.author,
    permlinks: [video.permlink, video.hivePermlink].filter(Boolean),
    viewer: useAppStore.getState().user,
    getToken: () => fetchWatchToken(video.author, permlink),
    getTicket: (share) => fetchShareTicket(video.author, permlink, share),
  });
  if (watchRef.current.key !== key) return;          // short changed while awaiting
  for (const type of ['embed', 'legacy']) {
    try {
      const res = await fetch(`${getPlayerUrl()}/api/watch/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner: video.author, permlink, type, duration: duration || undefined, position: position || 0, source: '3speak', private: !!useAppStore.getState().privateMode,
          share: shareFields.share || undefined, shareViewerToken: shareFields.shareViewerToken || undefined,
          shareTicket: shareFields.shareTicket || undefined }),
      });
      if (!res.ok) continue;                          // 404 for the wrong collection → try next
      const data = await res.json().catch(() => null);
      if (watchRef.current.key !== key) return;       // short changed while awaiting
      if (data?.sid) {
        watchRef.current = { sid: data.sid, token: data.token, beatMs: (data.beatSeconds || 5) * 1000, lastBeatAt: Date.now(), key, starting: false };
        return;
      }
      if (data && data.tracked === false) break;      // no measurable duration
    } catch { /* try next type */ }
  }
  if (watchRef.current.key === key) watchRef.current.starting = false;
}

// Send one measured heartbeat for the active short. Best-effort.
// fetch(keepalive) — not sendBeacon: the beat is cross-origin to PLAYER_URL with
// a JSON body (not CORS-safelisted), which a beacon can drop; keepalive survives
// unload and does a proper CORS request.
/**
 * Remix in the Shorts rail's More sheet: the editor is on, the viewer is signed
 * in, the creator allows reuse, and it is somebody else's Short. Your own Short
 * is edited from Edit -> Shorts editor, which replaces its video instead.
 */
export function showRemixButton({ editor, signedIn, ownShort, reusable }) {
  return !!editor && !!signedIn && !ownShort && reusable === true;
}

function shortWatchBeat(watchRef, position) {
  const W = watchRef.current;
  if (!W.sid) return;
  W.lastBeatAt = Date.now(); // throttle before the async call
  try {
    fetch(`${getPlayerUrl()}/api/watch/beat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sid: W.sid, token: W.token, position: position || 0 }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* best-effort */ }
}

/* ================= COMPONENT ================= */
const VideoShort = () => {
  const { user, authenticated, watchHistoryEnabled } = useAppStore();
  const isPremium = !!usePremiumStatus(user)?.premium;
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  // Shorts feed mode — 'discover' (everything, interests just boost the ranking) or
  // 'interests' (ONLY shorts whose winning topic is one of mine). Persisted in the
  // store. Never applies to a creator's feed (?user=…), which stays date-sorted.
  const shortsFeedMode = useAppStore((s) => s.shortsFeedMode);
  const setShortsFeedMode = useAppStore((s) => s.setShortsFeedMode);
  // The Ideas tab narrowed from an idea's topic chip (a topic, 'mine', 'all';
  // null = not picked, which shows the viewer's interests when they have some).
  const ideasTopicPicked = useAppStore((s) => s.ideasTopic);
  const setIdeasTopic = useAppStore((s) => s.setIdeasTopic);
  const myInterests = useAppStore((s) => s.interests);
  const hasInterests = Array.isArray(myInterests) && myInterests.length > 0;
  // Same rule as activeIdeasTopic() in lib/ideaShorts.js (written out here, a
  // call to it makes the React Compiler skip handleTogglePin's memo).
  const ideasTopic = ideasTopicPicked || (hasInterests ? 'mine' : 'all');
  const interestsMode = shortsFeedMode === 'interests' && hasInterests;
  // Optional comment input under the short (Settings → "Comment bar on shorts").
  const shortsCommentBar = useAppStore((s) => s.shortsCommentBar);
  const { translate: onTranslate, getTranslation, clearTranslation, translating } = useTranslation();
  const { t } = useI18n();
  // The spot currently interrupting the feed, or null. Held here rather than in the
  // videos array on purpose: an ad is not a short, and injecting one into the feed
  // would hand it comments, votes, an author and a permlink it does not have.
  const [shortsAd, setShortsAd] = useState(null);
  const [adSecondsLeft, setAdSecondsLeft] = useState(0);
  /* Seconds of the current spot that have actually PLAYED — not since it was handed
   * over, not since it was loaded. A ref rather than state: it ticks every second and
   * nothing renders it, so putting it in state would re-render the feed once a second
   * for a number nobody can see. */
  const adWatchedRef = useRef(0);
  const adBusyRef = useRef(false);
  // A spot the server has already handed over, waiting for the next swipe to play it
  // on. Held in a ref rather than state on purpose: it must not render anything until
  // it is consumed, and a re-render between arriving and being taken would be noise.
  const pendingAdRef = useRef(null);
  // While this is true the surface belongs to the ADVERTISER. The short underneath is
  // only paused, so every piece of chrome that names its creator or acts on their post
  // has to stand down — see the `.ad-playing` block in Short.scss and the guard in
  // quickUpvote(). Leaving them up attributes the spot to the creator, and a stray tap
  // would vote or comment on their post while somebody else's ad is on screen.
  const adPlaying = SHORTS_ADS_ENABLED && !!shortsAd;
  // Has the spot actually put a frame on screen yet? Until it has, the shared <video>
  // is showing black — it was handed a new source and has to fetch a playlist and a
  // segment before it can paint. That gap cannot be prefetched away (lib/shortsAd.js
  // explains why), so it is COVERED instead: the overlay draws the advertiser's card
  // over the top until this flips.
  //
  // Driven off the first timeupdate with a real currentTime rather than the `play`
  // event, because `play` fires when playback is requested, not when a frame lands —
  // covering only until `play` would uncover onto the same black.
  const [adStarted, setAdStarted] = useState(false);
  const adPlayingRef = useRef(false);
  adPlayingRef.current = adPlaying;
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);
  currentIndexRef.current = currentIndex;

  const [videos, setVideos] = useState([]);
  const videosRef = useRef([]);
  videosRef.current = videos;
  // Ideas fetched with page 1 that did not fit there yet; later pages take them in.
  const ideasPoolRef = useRef([]);

  // "Hide AI-generated" switched on while shorts are loaded. Page loads filter on
  // their own; this catches what is already in the list. Only shorts AHEAD of the
  // current one go: the list is index-addressed, so the short on screen and every
  // one before it must keep their positions.
  const hideAi = useAppStore((s) => s.hideAi);
  useEffect(() => {
    if (!hideAi) return;
    let cancelled = false;
    (async () => {
      const ahead = videosRef.current.slice(currentIndexRef.current + 1);
      if (!ahead.length) return;
      const kept = new Set((await dropAiShorts(ahead, { allowEmpty: true, hide: true, viewer: useAppStore.getState().user })).map((v) => v.id));
      const drop = new Set(ahead.filter((v) => !kept.has(v.id)).map((v) => v.id));
      if (cancelled || !drop.size) return;
      setVideos((prev) => prev.filter((v, i) => i <= currentIndexRef.current || !drop.has(v.id)));
    })();
    return () => { cancelled = true; };
  }, [hideAi]);

  // "Hide warm-up users" switched on while shorts are loaded: same rule as above,
  // only the warm-up shorts AHEAD of the current one go.
  const hideWarmup = useAppStore((s) => s.hideWarmup);
  useEffect(() => {
    if (!hideWarmup) return;
    setVideos((prev) => {
      const at = currentIndexRef.current;
      const next = prev.filter((v, i) => i <= at || !v._incubation);
      return next.length === prev.length ? prev : next;
    });
  }, [hideWarmup]);
  // Desktop opens the comments side-panel by default, or as the viewer last left it;
  // mobile keeps it closed (it's a full-screen bottom sheet there, opened per short).
  // Simple layout: only the short, the discussion opens from its button.
  const simple = useSimpleLayout();
  const [showComments, setShowComments] = useState(() => {
    if (isSimpleLayout()) return false;
    if (typeof window === 'undefined' || window.innerWidth <= 768) return false;
    try { return localStorage.getItem('3speak-shorts-comments') !== '0'; } catch { return true; }
  });
  // The comments panel stands down for the length of a spot, like the rest of the
  // chrome in the `.ad-playing` block in Short.scss. It was the one piece that did
  // not, and on desktop it is open by DEFAULT, so an advertiser's spot played with a
  // stranger's comment thread beside it and every reply box in it posted to the short
  // paused underneath.
  //
  // `showComments` itself is deliberately left alone, so whatever the viewer had open
  // comes straight back when the spot ends. The wrapper's `with-comments` shift has to
  // drop with it or the spot would sit 200px off-centre against an empty rail; both
  // transition at 0.3s, so the panel slides out as the spot centres.
  const commentsVisible = showComments && !adPlaying;
  const [newComment, setNewComment] = useState('');
  const mainCommentRef = useRef(null);
  const bottomCommentRef = useRef(null);
  // ":fire:" → 🔥 and the ":" emoji list in both comment boxes, as in the chat.
  const [shareChooserOpen, setShareChooserOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [parentCardVisible, setParentCardVisible] = useState(() => {
    const stored = localStorage.getItem('3speak-chain-visible');
    return stored !== null ? stored === '1' : true;
  });
  const [expandedChainCard, setExpandedChainCard] = useState(null);
  const chainRowRef = useRef(null);
  const chainDragRef = useRef({ isDown: false, startX: 0, scrollLeft: 0 });
  const [shortNavLoading, setShortNavLoading] = useState(false);
  const [firstPlayerReady, setFirstPlayerReady] = useState(false);
  // When the neighbour prefetch stopped waiting for the first player (see below).
  const prefetchGraceStartRef = useRef(null);
  const shortHistoryRef = useRef([]); // Stack of {author, permlink} for back navigation
  const isNavigatingBackRef = useRef(false); // Prevents URL-change effect from pushing to history on back

  // Editor modal state
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [isEditShortOpen, setIsEditShortOpen] = useState(false);
  const [isPromoteOpen, setIsPromoteOpen] = useState(false);
  const [isTipOpen, setIsTipOpen] = useState(false);
  // The rail's More sheet: Tip, Remix, Promote, Edit and Report (lib/shortsOverlay.js).
  const [moreOpen, setMoreOpen] = useState(false);
  const [editorVideoUrl, setEditorVideoUrl] = useState(null);
  const [editorVideoName, setEditorVideoName] = useState(null);
  const [editorOriginalAuthor, setEditorOriginalAuthor] = useState(null);
  const [editorOriginalPermlink, setEditorOriginalPermlink] = useState(null);
  const [editorOriginalShortPermlink, setEditorOriginalShortPermlink] = useState(null);
  const [editorRemixChain, setEditorRemixChain] = useState(null);
  const [editorVideoType, setEditorVideoType] = useState('video');
  // The editor opened from an own Short's Edit dialog ("Shorts editor"): its
  // render goes back to that dialog (replaces the video file), nothing is posted.
  const [editorReplacing, setEditorReplacing] = useState(false);
  const editorResultRef = useRef(null);
  const handleEditorVideoResult = useCallback((file) => { editorResultRef.current?.(file); }, []);
  const [remixDropdownOpen, setRemixDropdownOpen] = useState(false);
  const remixDropdownRef = useRef(null);

  // Ambient glow
  const { glowMode, toggleGlow } = useAmbientGlow();
  // Pick an ambient-light mode directly: the hook only steps through
  // off → page → vivid, so step as many times as it takes to get there.
  const setGlowTo = useCallback((mode) => {
    const modes = ['off', 'page', 'vivid'];
    const steps = (modes.indexOf(mode) - modes.indexOf(glowMode) + modes.length) % modes.length;
    for (let i = 0; i < steps; i += 1) toggleGlow();
  }, [glowMode, toggleGlow]);

  // Player state
  const [isPlaying, setIsPlaying] = useState(false);

  // Cross-player coordination — announce play, pause when another player starts.
  useEffect(() => {
    if (isPlaying) notifyMediaPlay('short');
  }, [isPlaying]);
  useEffect(() => onMediaPlay('short', () => {
    try { playerRef.current?.pause?.(); } catch {}
  }), []);
  const [isMuted, setIsMuted] = useState(() => {
    const stored = localStorage.getItem('3speak-muted');
    if (stored !== null) return stored === '1';
    // Fallback: read legacy cookie
    const cookie = document.cookie.split('; ').find(c => c.startsWith('shorts_muted='));
    return cookie ? cookie.split('=')[1] !== '0' : false;
  });
  // Playback mode: 'auto-replay' (loop), 'auto-swipe' (next near end), 'none' (stop + replay)
  const [playbackMode, setPlaybackMode] = useState(() => {
    const cookie = document.cookie.split('; ').find(c => c.startsWith('shorts_playback_mode='));
    return cookie ? cookie.split('=')[1] : 'auto-replay';
  });
  const playbackModeRef = useRef(playbackMode);
  const [showModeIndicator, setShowModeIndicator] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const modeIndicatorTimeoutRef = useRef(null);
  const autoSwipeTriggeredRef = useRef(false);
  // currentTime/duration as refs instead of state to avoid re-renders on every timeupdate (~4x/sec)
  // Progress bar is updated directly via DOM refs
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const progressFillRef = useRef(null);
  const progressHandleRef = useRef(null);
  const updateProgressBar = useCallback(() => {
    const pct = durationRef.current > 0 ? (currentTimeRef.current / durationRef.current) * 100 : 0;
    if (progressFillRef.current) progressFillRef.current.style.width = `${pct}%`;
    if (progressHandleRef.current) progressHandleRef.current.style.left = `${pct}%`;
  }, []);
  const [showPlayPauseIcon, setShowPlayPauseIcon] = useState(false);
  const [showMuteIcon, setShowMuteIcon] = useState(false);
  const [showHeartAnimation, setShowHeartAnimation] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const isScrubbingRef = useRef(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [postingComment, setPostingComment] = useState(false);

  // Vote tooltip state
  const [showTooltip, setShowTooltip] = useState(false);
  const [activeTooltipPermlink, setActiveTooltipPermlink] = useState(null);
  const [selectedComment, setSelectedComment] = useState({ author: '', permlink: '' });
  const [weight, setWeight] = useState(100);
  const [voteValue, setVoteValue] = useState(0.0);
  const [accountData, setAccountData] = useState(null);
  // Pre-cached vote data (fetched once on mount, refreshed after each vote)
  const cachedDynamicPropsRef = useRef(null);
  const voteDataReady = useRef(false);

  // Rendered comment bodies (permlink -> HTML string)
  const [renderedBodies, setRenderedBodies] = useState({});

  // Reshare state
  const [reshareCount, setReshareCount] = useState(0);
  const [hasReshared, setHasReshared] = useState(false);
  const [reshareUsers, setReshareUsers] = useState([]); // [{username, reshared_at}]

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState({ type: 'video', author: '', permlink: '' });

  // Reply state
  const [activeReply, setActiveReply] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [translatedCaption, setTranslatedCaption] = useState(null);

  // Autoplay blocked fallback (iOS Low Power Mode, etc.)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  // Touch/swipe state for mobile navigation
  const [touchStart, setTouchStart] = useState(null);
  const [touchEnd, setTouchEnd] = useState(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [swipeDirection, setSwipeDirection] = useState(null); // 'up' | 'down' | null
  const [swipeDragY, setSwipeDragY] = useState(0); // live drag offset in px
  const swipeAnimRef = useRef(null);
  // Wheel cooldown. A ref so it survives the effect being torn down and rebuilt, which
  // happens on every render — see the wheel handler below.
  const wheelLockRef = useRef(false);
  const touchStartYRef = useRef(null); // Synchronous mirror of touchStart for gesture detection

  const progressBarRef = useRef(null);
  const playPauseTimeoutRef = useRef(null);
  const commentsFetchedRef = useRef(new Set());
  const recordedShortsViewsRef = useRef(new Set()); // author/permlink already view-counted
  // Active short's watch-duration session (server-measured heartbeat, non-polluting).
  const shortWatchRef = useRef({ sid: null, token: null, beatMs: 5000, lastBeatAt: 0, key: null, starting: false });
  // Watch time only counts while this tab is the one in front. A short left
  // playing in a background tab used to beat exactly like a watched one. There
  // is no long-form exception here (the one in useWatchDuration covers videos
  // past 20 minutes, where background listening is the actual use case) — a
  // short playing out of sight is a forgotten tab, not an audience.
  const shortVisibleRef = useRef(typeof document === 'undefined' || document.visibilityState !== 'hidden');
  const videoContainerRef = useRef(null);
  const playerRef = useRef(null); // Single persistent SDK Player instance
  const videoElRef = useRef(null); // Single persistent <video> element ref
  const handleNextRef = useRef(null); // Ref mirror of handleNext for use in Player event handlers
  const sdkApiRef = useRef(new ThreeSpeakApi(getPlayerUrl())); // Shared API for prefetching
  const prefetchedSourcesRef = useRef(new Map()); // Cache: videoId -> VideoSource (from prefetch)
  const prefetchingRef = useRef(new Set()); // Track in-flight prefetch requests
  const keyboardRef = useRef(null); // capture keyboard events on mobile when focused
  const prevIndexRef = useRef(0); // Track previous index
  const prevVideoIdRef = useRef(null); // Track previous video id to avoid re-running play on enrichment
  const readyPlayers = useRef(new Set()); // Track which SDK players have fired 'ready'
  const [readyPlayerIds, setReadyPlayerIds] = useState(new Set()); // State mirror for render gating
  const pendingPlayRef = useRef(null); // Track video waiting to be played
  const chainPreloadDataRef = useRef(new Map()); // Chain short metadata for instant navigation
  const loadingMoreRef = useRef(false); // Prevent concurrent loadMore calls

  // Gesture detection refs
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const gestureHandledRef = useRef(false); // Prevent touch + click double-fire
  const muteIconTimeoutRef = useRef(null);
  const heartAnimTimeoutRef = useRef(null);
  const isMutedRef = useRef(isMuted); // Mirror of isMuted for use inside message handler closure
  const mouseLongPressRef = useRef(null); // Timer for desktop mouse long-press
  const mouseLongPressHandledRef = useRef(false); // Tracks whether mouse long-press fired
  const recentTouchRef = useRef(false); // Guards click handler from firing after touch events
  const wasPlayingBeforePopupRef = useRef(false); // Tracks play state before vote popup opens

  const commentsDragStartY = useRef(null); // Drag handle touch start Y
  const commentsPanelRef = useRef(null); // Ref for comments panel element

  const accessToken = localStorage.getItem("access_token");
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const isStoriesMode = location.pathname.includes('/shorts/stories');

  // User-specific feed mode: when ?user=username is in the URL, load from the per-user endpoint
  const feedUser = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('user') || null;
  }, [location.search]);
  const feedUserRef = useRef(feedUser);
  feedUserRef.current = feedUser;
  // ?story=1 (with ?user=): the creator's live 24h stories instead of their shorts.
  const storyMode = useMemo(() => !!feedUser && new URLSearchParams(location.search).get('story') === '1', [feedUser, location.search]);
  // The Ideas tab: only idea shorts this viewer has not seen yet (lib/ideaShorts.js).
  // Never on a creator's feed or the stories view, which have no feed switch.
  const ideasMode = shortsFeedMode === 'ideas' && !feedUser && !isStoriesMode;
  const ideasTopicInUse = ideasMode ? ideasTopic : null;
  // A shared idea (/shorts?idea=<id>) opens the Ideas tab: it plays first and
  // scrolling on brings more ideas, not the regular feed (owner 2026-12-29).
  // Once, on arrival, before the feed loads (the load waits for the switch).
  useEffect(() => {
    if (!ideaLinkOpensIdeasTab({ search: window.location.search, historyState: window.history.state, feedUser, storiesMode: isStoriesMode })) return;
    const st = useAppStore.getState();
    if (st.shortsFeedMode === 'ideas') return;
    st.setIdeasTopic(null);
    st.setShortsFeedMode('ideas');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const storyModeRef = useRef(storyMode);
  storyModeRef.current = storyMode;
  const invalidateStories = useInvalidateStories();
  const storyNow = useStoryClock(); // a live story's badge counts down; an expiring one flips to the expired screen

  // Minimum swipe distance to trigger navigation (in pixels)
  const minSwipeDistance = 50;

  // Get shared video from URL parameter
  const getSharedVideoFromUrl = useCallback(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const videoParam = urlParams.get('v');
    if (videoParam) {
      const [author, permlink] = videoParam.split('/');
      if (author && permlink) {
        return { author, permlink };
      }
    }
    return null;
  }, []);

  // The short this page opened on: where it was found (lib/cardReach.js). The
  // ones swiped to after it are the shorts feed's own, not an open.
  useEffect(() => {
    const shared = getSharedVideoFromUrl();
    if (shared) reportOpen(shared.author, shared.permlink);
    // A Share & earn link (&s=sharer): kept for that short in this tab, before the
    // URL is rewritten to the short on screen.
    captureShareFromSearch(window.location.search);
  }, [getSharedVideoFromUrl]);

  // Update URL when current video changes (without page reload)
  const updateUrlWithCurrentVideo = useCallback((video) => {
    if (!video) return;
    // An idea has no author/permlink: its own link is ?idea=<id> (fetchIdea on load).
    if (video._idea) {
      // One mixed into the regular feed is marked, so a reload there stays on it.
      const state = useAppStore.getState().shortsFeedMode === 'ideas' ? {} : IDEA_IN_FEED_STATE;
      window.history.replaceState(state, '', `${window.location.pathname}?idea=${encodeURIComponent(video.ideaId)}`);
      return;
    }
    const newUrl = `${window.location.pathname}?v=${video.author}/${video.permlink}`;
    window.history.replaceState({}, '', newUrl);
  }, []);

  /* ---------- 3SPEAK SDK PLAYER API ---------- */

  // Get stable player id for a video
  // Get the persistent SDK player
  const getPlayer = useCallback(() => {
    return playerRef.current || null;
  }, []);

  // Send command to the persistent SDK player
  const sendCommandToVideo = useCallback((video, command, data = {}) => {
    if (!video) return;
    const player = playerRef.current;
    if (!player || player.destroyed) {
      console.log(`[VideoShort] No SDK player available`);
      return;
    }
    switch (command) {
      case 'play': player.play(); break;
      case 'pause': player.pause(); break;
      case 'toggle-play': player.togglePlay(); break;
      case 'mute': player.setMuted(true); break;
      case 'unmute': player.setMuted(false); break;
      case 'seek': player.seek(data.time || 0); break;
      default: console.warn(`[VideoShort] Unknown command: ${command}`);
    }
  }, []);

  // Send command to current video
  const sendCommand = useCallback((command, data = {}) => {
    const currentVid = videos[currentIndex];
    sendCommandToVideo(currentVid, command, data);
  }, [videos, currentIndex, sendCommandToVideo]);

  // Has the user interacted with the page yet? Browsers only permit autoplay while
  // MUTED until then — and, crucially, if you UN-mute a muted-autoplaying video
  // without user activation, Chrome/Safari respond by PAUSING it.
  //
  // That's exactly what broke "Open shorts on start": the app auto-navigates to
  // /shorts with no interaction yet, we'd start muted (fine), then immediately
  // restore the user's "unmuted" preference — and the browser paused the video, so
  // shorts looked like they didn't autoplay. Arriving by tapping the Shorts tab
  // worked only because that tap counted as activation.
  //
  // So: hold the unmute until there's a real gesture, then apply it.
  const userGestureRef = useRef(false);
  // True while we're autoplaying MUTED even though the user prefers sound, because
  // there's been no gesture yet. Drives the mute icon so it tells the truth (the
  // video really is muted) instead of showing "unmuted" over silent audio.
  const [unmutePending, setUnmutePending] = useState(false);
  const hasActivation = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.userActivation) {
      return navigator.userActivation.hasBeenActive;
    }
    return userGestureRef.current;
  }, []);

  // Stop crediting watch time while the tab is in the background, and flush what
  // was watched up to the moment it went away.
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      shortVisibleRef.current = !hidden;
      if (hidden) shortWatchBeat(shortWatchRef, currentTimeRef.current);
      // Back in front: re-anchor the throttle so the next beat hands the server
      // no gap to credit for time nobody was watching.
      else shortWatchRef.current.lastBeatAt = Date.now();
    };
    const onPageHide = () => {
      shortVisibleRef.current = false;
      shortWatchBeat(shortWatchRef, currentTimeRef.current);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  useEffect(() => {
    if (hasActivation()) return undefined;
    // Sound is wanted but not yet permitted → we'll be playing muted.
    if (!isMutedRef.current) setUnmutePending(true);
    const onGesture = (e) => {
      userGestureRef.current = true;
      // If this very gesture is a tap on the mute control, the user is explicitly
      // choosing — let toggleMute own the outcome. Otherwise we'd unmute here and
      // toggleMute would immediately flip it back to muted, so tapping "unmute"
      // would mute you.
      if (e?.target?.closest?.('.muteIndicator')) return;
      setUnmutePending(false);
      // Apply the deferred unmute now that activation allows it.
      const p = playerRef.current;
      if (p && !p.destroyed && !isMutedRef.current) {
        try { p.setMuted(false); } catch { /* ignore */ }
      }
    };
    const opts = { once: true, capture: true };
    window.addEventListener('pointerdown', onGesture, opts);
    window.addEventListener('touchstart', onGesture, opts);
    window.addEventListener('keydown', onGesture, opts);
    return () => {
      window.removeEventListener('pointerdown', onGesture, opts);
      window.removeEventListener('touchstart', onGesture, opts);
      window.removeEventListener('keydown', onGesture, opts);
    };
  }, [hasActivation]);

  // Play an SDK player with correct mute state.
  // Always start muted so iOS allows the play(), then unmute after playback starts.
  const playPlayerWithMuteSync = useCallback((player) => {
    if (!player || player.destroyed) return;
    player.setMuted(true);
    player.play().then(() => {
      if (!player.destroyed) {
        // Muting is always safe. UN-muting is only safe once the user has
        // interacted — otherwise the browser pauses what we just started.
        // The gesture listener above applies the unmute retroactively.
        if (isMutedRef.current || hasActivation()) {
          player.setMuted(isMutedRef.current);
        }
      }
      setAutoplayBlocked(false);
    }).catch((err) => {
      console.warn('[VideoShort] play() rejected:', err);
      setAutoplayBlocked(true);
    });
  }, [hasActivation]);

  const togglePlayPause = useCallback(() => {
    sendCommand('toggle-play');
    setShowPlayPauseIcon(true);
    if (playPauseTimeoutRef.current) clearTimeout(playPauseTimeoutRef.current);
    playPauseTimeoutRef.current = setTimeout(() => setShowPlayPauseIcon(false), 500);
  }, [sendCommand]);

  // Toggle mute: only send to current (active) player.
  // Other players get mute synced when they become current via playPlayerWithMuteSync.
  const toggleMute = useCallback(() => {
    // While `unmutePending` the video really IS muted (we held the unmute back for
    // the autoplay policy) even though the stored pref says otherwise — so base the
    // toggle on what's actually playing, not on the pref alone.
    const currentlyMuted = isMuted || unmutePending;
    const newMuted = !currentlyMuted;
    setUnmutePending(false);
    const command = newMuted ? 'mute' : 'unmute';
    sendCommand(command);
    setIsMuted(newMuted);
    isMutedRef.current = newMuted;
    localStorage.setItem('3speak-muted', newMuted ? '1' : '0');
    document.cookie = `shorts_muted=${newMuted ? '1' : '0'}; path=/; max-age=${365 * 24 * 3600}`;
    // Show mute/unmute icon feedback
    setShowMuteIcon(true);
    if (muteIconTimeoutRef.current) clearTimeout(muteIconTimeoutRef.current);
    muteIconTimeoutRef.current = setTimeout(() => setShowMuteIcon(false), 600);
  }, [isMuted, unmutePending, sendCommand]);

  // Switch to one playback mode: auto-replay (loop), auto-swipe (next near the end)
  // or none (stop + replay). Picked in the playback options menu.
  const applyPlaybackMode = useCallback((nextMode) => {
    setPlaybackMode(nextMode);
    playbackModeRef.current = nextMode;
    document.cookie = `shorts_playback_mode=${nextMode}; path=/; max-age=${365 * 24 * 3600}`;
    // Update loop setting on the persistent SDK player
    const shouldLoop = nextMode === 'auto-replay';
    const player = playerRef.current;
    if (player && !player.destroyed) player.setLoop(shouldLoop);
    // Reset ended state when switching modes
    setVideoEnded(false);
    autoSwipeTriggeredRef.current = false;
    // Show mode indicator
    setShowModeIndicator(true);
    if (modeIndicatorTimeoutRef.current) clearTimeout(modeIndicatorTimeoutRef.current);
    modeIndicatorTimeoutRef.current = setTimeout(() => setShowModeIndicator(false), 1500);
  }, []);

  // Pause video while vote popup is open, resume when it closes (only if was playing)
  useEffect(() => {
    if (showTooltip) {
      wasPlayingBeforePopupRef.current = isPlaying;
      if (isPlaying) sendCommand('pause');
    } else {
      if (wasPlayingBeforePopupRef.current) {
        sendCommand('play');
        wasPlayingBeforePopupRef.current = false;
      }
    }
  }, [showTooltip]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quick upvote via double-tap — opens vote popup (same as sidebar heart button)
  const quickUpvote = useCallback(() => {
    // The sidebar heart is disabled by CSS during a spot, but double-tap reaches this
    // through the gesture overlay instead, which the ad chrome deliberately lets taps
    // pass through (it is `pointer-events: none` so the player keeps play/pause). So
    // the guard belongs here — the one place both the mouse and touch paths funnel to.
    if (adPlaying) return;
    const video = videos[currentIndex];
    if (!video) return;
    if (video._idea) return; // no Hive post behind an idea, nothing to vote on
    if (video.hivePostMissing) {
      toast.error(t('shorts.errors.votingUnavailable'));
      return;
    }
    // Open the vote tooltip (same as clicking the heart in the sidebar)
    if (!authenticated) {
      toast.error(t('shorts.errors.loginToVote'));
      return;
    }
    setSelectedComment({ author: video.author, permlink: video.hivePermlink });
    setShowTooltip(true);
    setActiveTooltipPermlink(video.hivePermlink);
  }, [videos, currentIndex, authenticated, adPlaying, t]);

  // Desktop mouse handlers: mouseDown starts a long-press timer (mute/unmute), mouseUp cancels it,
  // click fires the single/double-click gesture (play/pause or upvote).
  // Touch devices suppress click via e.preventDefault() in onTouchEnd, so no double-fire.
  const handleOverlayMouseDown = useCallback((e) => {
    if (showComments) return;
    mouseLongPressHandledRef.current = false;
    mouseLongPressRef.current = setTimeout(() => {
      mouseLongPressHandledRef.current = true;
      toggleMute();
    }, 700); // Longer threshold for mouse (700ms vs 500ms touch)
  }, [showComments, toggleMute]);

  const handleOverlayMouseUp = useCallback(() => {
    if (mouseLongPressRef.current) {
      clearTimeout(mouseLongPressRef.current);
      mouseLongPressRef.current = null;
    }
  }, []);

  const handleOverlayClick = useCallback((e) => {
    e.stopPropagation();
    // Skip click if it was synthesized from a recent touch (touch handler already processed it)
    if (recentTouchRef.current) return;
    if (mouseLongPressHandledRef.current) return;

    // When comments panel is open, allow simple play/pause but skip double-tap gestures
    if (showComments) {
      togglePlayPause();
      return;
    }

    tapCountRef.current += 1;
    if (tapCountRef.current === 1) {
      tapTimerRef.current = setTimeout(() => {
        if (tapCountRef.current === 1) {
          togglePlayPause();
        }
        tapCountRef.current = 0;
      }, 300);
    } else if (tapCountRef.current >= 2) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapCountRef.current = 0;
      quickUpvote();
    }
  }, [showComments, togglePlayPause, quickUpvote]);

  /* Seeking is the viewer's control over THEIR short, and during a spot the player is
   * showing the advertiser's. Guarded here rather than at each caller because there are
   * several — two keyboard handlers and the progress bar — and the arrow keys were still
   * scrubbing through an ad after the bar itself was hidden.
   *
   * Ref, not state: these handlers are bound once and would otherwise close over the
   * value as it was when they were attached. */
  const seekTo = useCallback((time) => {
    if (adPlayingRef.current) return;
    sendCommand('seek', { time });
  }, [sendCommand]);

  const handleProgressBarInteraction = useCallback((e) => {
    if (!progressBarRef.current || durationRef.current === 0) return;

    const rect = progressBarRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percentage = Math.max(0, Math.min(1, x / rect.width));
    const newTime = percentage * durationRef.current;

    seekTo(newTime);
    currentTimeRef.current = newTime;
    updateProgressBar();
  }, [seekTo, updateProgressBar]);

  const handleProgressMouseDown = useCallback((e) => {
    e.stopPropagation();
    setIsScrubbing(true);
    isScrubbingRef.current = true;
    handleProgressBarInteraction(e);
  }, [handleProgressBarInteraction]);

  const handleProgressMouseMove = useCallback((e) => {
    if (!isScrubbingRef.current) return;
    handleProgressBarInteraction(e);
  }, [handleProgressBarInteraction]);

  const handleProgressMouseUp = useCallback(() => {
    setIsScrubbing(false);
    isScrubbingRef.current = false;
  }, []);

  // Global mouse listeners for scrubbing
  useEffect(() => {
    if (isScrubbing) {
      window.addEventListener('mouseup', handleProgressMouseUp);
      window.addEventListener('mousemove', handleProgressMouseMove);
      return () => {
        window.removeEventListener('mouseup', handleProgressMouseUp);
        window.removeEventListener('mousemove', handleProgressMouseMove);
      };
    }
  }, [isScrubbing, handleProgressMouseUp, handleProgressMouseMove]);

  // SDK event subscriptions are set up once in the setupVideoElement callback.
  // No global postMessage listener needed — the SDK communicates directly via native events.

  // Pre-fetch vote data once when user is logged in
  const fetchVoteData = useCallback(async () => {
    if (!user) return;
    try {
      const [acctResult, dynProps] = await Promise.all([
        getVotePower(user),
        getDynamicProps(),
      ]);
      const acct = acctResult?.account;
      if (acct) setAccountData(acct);
      if (dynProps) cachedDynamicPropsRef.current = dynProps;
      voteDataReady.current = !!(acct && dynProps);
    } catch (err) {
      console.error('Error pre-fetching vote data:', err);
    }
  }, [user]);

  useEffect(() => {
    fetchVoteData();
  }, [fetchVoteData]);

  // Handle video change - pause previous, play current
  // Only react to actual index changes (not videos enrichment re-renders)
  useEffect(() => {
    const currentVid = videos[currentIndex];
    if (!currentVid) return;

    // Skip if index hasn't actually changed (e.g. videos array updated by enrichment)
    if (prevIndexRef.current === currentIndex && currentVid.id === prevVideoIdRef.current) return;

    const prevIndex = prevIndexRef.current;

    console.log(`[VideoShort] Index changed: ${prevIndex} -> ${currentIndex}, video: ${currentVid.id}`);

    // Always clear pending play from previous navigation
    pendingPlayRef.current = null;

    // Update URL with current video (without page reload)
    updateUrlWithCurrentVideo(currentVid);

    // An idea goes on the Ideas "seen" list (this device, and the account when watch
    // history is on) instead of the watch history: it has no Hive post to record.
    if (currentVid._idea) {
      markIdeaSeen(user, currentVid.ideaId, { sync: !!user && watchHistoryEnabled !== false });
    }

    // Record watch history — use hivePermlink so WatchedView can look it up via Hive API
    const historyUser = user || incubationHandle;
    if (historyUser && watchHistoryEnabled !== false && currentVid.author && (currentVid.hivePermlink || currentVid.permlink)) {
      recordWatch(historyUser, currentVid.author, currentVid.hivePermlink || currentVid.permlink, { short: true });
      // Drop it from the loaded feeds in place, rather than relying on a refetch to
      // rebuild them (see utils/feedWatched.js).
      dropWatchedFromFeeds(queryClient, {
        author: currentVid.author,
        permlink: currentVid.hivePermlink || currentVid.permlink,
      });
    }

    // Remembered for THIS page load whether or not there is an account to record it
    // against, so re-entering /shorts does not hand back the same shorts out of the
    // checker's frozen list. A signed-out viewer gets no server-side filtering at
    // all, so this is the only thing standing between them and a repeat. The
    // viewer's hide-watched preference is honoured where it is read, in
    // dropWatchedShorts().
    rememberWatchedShort({
      author: currentVid.author,
      permlink: currentVid.permlink,
      hivePermlink: currentVid.hivePermlink,
    });

    // A 24h story counts as seen once opened: its cyan ring, notification and the
    // bell's dot clear here (the checker's own seen comes from watch history,
    // which a viewer may have switched off).
    if (storyMode) {
      markStorySeen(currentVid.author, currentVid.permlink, currentVid.hivePermlink);
      invalidateStories();
    }

    // Decrement unseen_count for the current creator in the stories bar cache
    if (isStoriesMode && feedUser && !storyMode) {
      queryClient.setQueryData(['shorts-stories', user], (old) => {
        if (!old?.creators) return old;
        return {
          ...old,
          creators: old.creators.map(c =>
            c.username === feedUser && c.unseen_count > 0
              ? { ...c, unseen_count: c.unseen_count - 1 }
              : c
          ),
        };
      });
    }

    // Reset player state
    setIsPlaying(false);
    setVideoEnded(false);
    autoSwipeTriggeredRef.current = false;
    currentTimeRef.current = 0;
    durationRef.current = 0;
    updateProgressBar();
    setParentCardVisible(localStorage.getItem('3speak-chain-visible') !== '0');
    setCaptionExpanded(false);
    setTranslatedCaption(null);

    // Update tracking refs
    // One short finished. Counted on ADVANCE rather than on open, so a short that was
    // scrolled past without watching does not pay into the cadence.
    let takingSpot = false;
    if (SHORTS_ADS_ENABLED && prevIndex !== currentIndex && prevIndex >= 0) {
      countShortWatched();
      // A spot bought at the PREVIOUS boundary and held until now. Consumed before
      // anything else, and it suppresses this advance's own request — we are about to
      // play an ad, so asking for a second one is pointless.
      if (pendingAdRef.current) {
        const spot = pendingAdRef.current;
        pendingAdRef.current = null;
        takingSpot = true;
        setShortsAd(spot);
        setAdStarted(false);
        adWatchedRef.current = 0;
        setAdSecondsLeft(Math.round(Number(spot.durationSeconds) || 0));
      } else {
        const finished = videos[prevIndex];
        if (!adBusyRef.current && finished) {
          adBusyRef.current = true;
          requestShortsAd({
            owner: finished.author,
            permlink: finished.permlink || finished.hivePermlink,
            viewer: (useAppStore.getState().user || '').toLowerCase() || null,
          }).then((spot) => {
            // 🚨 HELD for the next swipe rather than shown now. The request goes out
            // when a short STARTS, so by the time it answers that short is already
            // playing — and showing the spot here yanked it away mid-play, which is
            // the one thing a feed must not do. Buffered, it lands on the following
            // boundary instead, where an interruption is expected and costs nothing.
            //
            // Holding it owes nobody anything: an impression is recorded when a
            // segment is FETCHED (recordDelivery, checker adServe.js), so a spot that
            // is never reached simply expires with its session.
            //
            // No currentIndex check any more. It used to matter because the spot
            // interrupted a specific short; now it waits for whichever boundary comes
            // next, and the feed having moved on is exactly the case it is for.
            // Held only. Nothing is fetched ahead of time — see the note at the foot
            // of lib/shortsAd.js for why prefetching a spot bills for it.
            if (spot) pendingAdRef.current = spot;
          }).finally(() => { adBusyRef.current = false; });
        }
      }
    }

    prevIndexRef.current = currentIndex;
    prevVideoIdRef.current = currentVid.id;

    // Reset ready state for the new video
    readyPlayers.current.clear();
    setReadyPlayerIds(new Set());

    // The spot taken above is already loading into the shared player. Loading this
    // short on top of it would race two sources through one <video> and the ad would
    // lose — which is the bug where a short flashed up before the ad, seen from the
    // other side. endShortsAd() loads this short when the spot finishes.
    if (takingSpot) {
      return undefined;
    }

    // Load new video into the persistent player (reuses same <video> element + Player instance)
    const player = playerRef.current;
    if (player && !player.destroyed && isExpiredStory(currentVid)) {
      // Nothing to play: the previous short stops and the expired screen shows.
      player.pause();
      return undefined;
    }
    if (player && !player.destroyed) {
      pendingPlayRef.current = currentVid.id;
      console.log(`[VideoShort] Loading new source into persistent player: ${currentVid.id}`);

      // Use prefetched source if available, otherwise fetch from API. An idea short
      // plays its own HLS url: there is nothing for the player API to resolve.
      const cachedSource = currentVid._idea ? { url: currentVid.manifestUrl } : prefetchedSourcesRef.current.get(currentVid.id);
      if (cachedSource) {
        console.log(`[VideoShort] Using prefetched source for ${currentVid.id}`);
        player.load(cachedSource).catch(err => {
          console.error(`[VideoShort] Failed to load ${currentVid.id}:`, err);
        });
      } else {
        player.load(`${currentVid.author}/${currentVid.permlink}`).catch(err => {
          console.error(`[VideoShort] Failed to load ${currentVid.id}:`, err);
        });
      }

      // Fallback retries in case ready event is delayed
      const timeouts = [];
      const playIfReady = (attempt) => {
        if (pendingPlayRef.current !== currentVid.id) return;
        if (readyPlayers.current.has(currentVid.id)) {
          console.log(`[VideoShort] Playing on retry ${attempt}: ${currentVid.id}`);
          pendingPlayRef.current = null;
          playPlayerWithMuteSync(player);
        }
      };

      [500, 1000, 1500, 2000, 3000, 4000, 5000].forEach((delay, idx) => {
        const timeout = setTimeout(() => playIfReady(idx + 1), delay);
        timeouts.push(timeout);
      });

      return () => {
        timeouts.forEach(tid => clearTimeout(tid));
      };
    }
  }, [currentIndex, videos, sendCommandToVideo]);

  // Play the spot through the SAME persistent player the feed uses, then give the
  // short back.
  //
  // 🚨 There is exactly one <video> on this page and there cannot be a second — iOS
  // will not play two. So the spot borrows the feed's player rather than mounting its
  // own, which is why this effect both loads it and is responsible for restoring what
  // was there.
  //
  // The countdown is driven by the SERVER-REPORTED duration rather than by a player
  // `ended` event. Not because the event is wrong, but because it is the one thing
  // here that cannot be checked on this box (no H.264 decoder in any browser), and a
  // missed `ended` would strand a viewer on a finished ad with no way forward. A
  // timer plus a Skip button cannot strand anybody.
  useEffect(() => {
    if (!SHORTS_ADS_ENABLED || !shortsAd) return undefined;
    const player = playerRef.current;
    if (player && !player.destroyed) {
      /* 🚨 A SPOT NEVER LOOPS.
       *
       * The feed's default mode is auto-replay, so the player was set to loop and a
       * creative shorter than the seconds booked simply started again: a 28.5s spot
       * against a 29s booking showed half a second of its own opening at the end. It
       * also meant `ended` never fired, because a looping element does not end, so
       * nothing could notice the creative had finished. */
      player.setLoop(false);
      player.load({ url: shortsAd.manifestUrl }).catch((err) => {
        // A spot that will not load must never cost the viewer their feed.
        console.error('[VideoShort] shorts spot failed to load:', err);
        setShortsAd(null);
      });
    }
    return undefined;
  }, [shortsAd]);

  /* The countdown runs on PLAYBACK, not on arrival.
   *
   * It used to start in the effect above, the moment the spot was taken — so the clock
   * was already running while the manifest was still being fetched and the first
   * segment decoded. An 8 second spot could lose a second or two of that to loading and
   * be pulled off screen before it finished: the advertiser paid for 8 seconds and the
   * viewer saw six.
   *
   * `adStarted` is set from the player's own time, so this begins when a frame has
   * actually played. Deliberately a SEPARATE effect: adding adStarted to the deps above
   * would re-run player.load() and restart the spot the instant it began.
   *
   * Kept as a timer rather than moved to the player's `ended` event for the reason
   * above: a missed `ended` strands a viewer on a finished ad, and a timer plus Skip
   * cannot strand anybody. */
  useEffect(() => {
    if (!SHORTS_ADS_ENABLED || !shortsAd || !adStarted) return undefined;
    // Paused means paused. The spacebar still works during a spot, and a countdown that
    // kept running through a paused ad would just be the Skip button with extra steps:
    // hold space, watch nothing, get your feed back. Stopping the clock instead means an
    // advertiser is paid for seconds that were actually on screen, and the viewer keeps
    // an ordinary control.
    if (!isPlaying) return undefined;
    const tick = setInterval(() => {
      /* Seconds of the spot that were really ON SCREEN, counted on the same clock as
       * the countdown so the two can never disagree. This is what bills the advertiser
       * and pays the creator: see reportShortsWatched, and AD_COUNT_AFTER_SECONDS on
       * the checker for where the line sits.
       *
       * Gated on adStarted and isPlaying by the effect this lives in, which is the
       * whole point — loading time is not watch time, and a paused ad is not playing. */
      adWatchedRef.current += 1;
      // One beat at the billing threshold so a viewer who leaves straight after still
      // counts, and the rest is carried by the final beat when the spot ends.
      if (adWatchedRef.current === AD_BILLABLE_SECONDS) {
        reportShortsWatched(shortsAd.manifestUrl, adWatchedRef.current);
      }
      setAdSecondsLeft((n) => (n > 0 ? n - 1 : 0));
    }, 1000);
    return () => clearInterval(tick);
  }, [shortsAd, adStarted, isPlaying]);

  // When the spot is done — its time is up, or the viewer skipped — put the short back.
  const endShortsAd = useCallback(() => {
    /* The closing beat, carrying the full figure. Sent from here rather than from the
     * countdown because this is the one path every ending goes through — time up, Skip
     * pressed, or the feed moving on — and a spot watched for nine seconds of twenty-
     * nine should be on record as nine, not frozen at the three that billed it. */
    if (shortsAd && adWatchedRef.current > 0) {
      reportShortsWatched(shortsAd.manifestUrl, adWatchedRef.current);
    }
    adWatchedRef.current = 0;
    setShortsAd(null);
    setAdStarted(false);
    setAdSecondsLeft(0);
    const player = playerRef.current;
    const vid = videos[currentIndexRef.current];
    if (player && !player.destroyed) {
      // Back to whatever the viewer chose, which the spot borrowed the player from.
      player.setLoop(playbackModeRef.current === 'auto-replay');
    }
    if (player && !player.destroyed && vid && !isExpiredStory(vid)) {
      const cached = vid._idea ? { url: vid.manifestUrl } : prefetchedSourcesRef.current.get(vid.id);
      player.load(cached || `${vid.author}/${vid.permlink}`)
        .then(() => playPlayerWithMuteSync(player))
        .catch((err) => console.error('[VideoShort] could not resume after the spot:', err));
    }
  }, [videos, shortsAd]);

  /* The `ended` listener is registered once, on mount, so it cannot close over this
   * callback — it reads the latest one through a ref instead. */
  const endShortsAdRef = useRef(null);
  endShortsAdRef.current = endShortsAd;

  /* Leaving the feed in the middle of a spot.
   *
   * Every ordinary ending goes through endShortsAd, which beats the full figure and
   * zeroes the counter — so by the time this cleanup runs on those paths there is
   * nothing left to send and it does nothing. Navigating away is the one exit that
   * never reaches endShortsAd, and without this the spot's watched seconds would stop
   * at whatever the threshold beat happened to carry. `keepalive` inside
   * reportShortsWatched is what lets that last request outlive the page. */
  const liveSpotRef = useRef(null);
  liveSpotRef.current = shortsAd;
  useEffect(() => () => {
    if (liveSpotRef.current && adWatchedRef.current > 0) {
      reportShortsWatched(liveSpotRef.current.manifestUrl, adWatchedRef.current);
    }
  }, []);

  useEffect(() => {
    if (!shortsAd || adSecondsLeft > 0) return;
    endShortsAd();
  }, [shortsAd, adSecondsLeft, endShortsAd]);

  // The floor under the playback-driven countdown: a spot that never starts gives the
  // feed back rather than holding a viewer on a still frame with only Skip for a way out.
  useEffect(() => {
    if (!shortsAd || adStarted) return undefined;
    // Not while the viewer has paused before a frame ever played: that is a choice, not
    // the stall this exists to catch, and ending the spot would be punishing them for it.
    if (!isPlaying) return undefined;
    const bail = setTimeout(() => {
      console.warn('[VideoShort] shorts spot never started playing; returning to the feed');
      endShortsAd();
    }, SHORTS_AD_START_TIMEOUT_MS);
    return () => clearTimeout(bail);
  }, [shortsAd, adStarted, isPlaying, endShortsAd]);

  // Force-show fallback: if the player hasn't fired ready after 6s, show it anyway and try playing
  useEffect(() => {
    // Not while a spot is on. The short deliberately was NOT loaded — the ad has the
    // player — so this would always find it un-ready and start calling play() against
    // the ad. Harmless in itself, but it also marks the short ready before it has
    // loaded a frame. Dropping adPlaying re-runs this, which is exactly right: the
    // 6-second clock should start when the short actually gets the player back.
    if (adPlaying) return;
    const currentVid = videos[currentIndex];
    if (!currentVid || readyPlayers.current.has(currentVid.id)) return;

    const timer = setTimeout(() => {
      if (!readyPlayers.current.has(currentVid.id)) {
        console.log(`[VideoShort] Force-showing player after timeout: ${currentVid.id}`);
        readyPlayers.current.add(currentVid.id);
        setReadyPlayerIds(prev => {
          const next = new Set(prev);
          next.add(currentVid.id);
          return next;
        });
        setFirstPlayerReady(true);
        const player = playerRef.current;
        if (player && !player.destroyed) playPlayerWithMuteSync(player);
      }
    }, 6000);

    return () => clearTimeout(timer);
  }, [currentIndex, videos, adPlaying]);

  // Lazy enrichment: when a short becomes visible and hasn't been enriched yet,
  // fetch full Hive data (vote status, reaction chain, child reactions) in background
  useEffect(() => {
    const currentVid = videos[currentIndex];
    if (!currentVid || currentVid._enriched !== false) return;

    // Mark as enriching to prevent duplicate calls
    setVideos(prev => prev.map((v, i) => i === currentIndex ? { ...v, _enriched: 'loading' } : v));

    const videoId = currentVid.id;
    (async () => {
      try {
        // On a deep-link the short arrives without embed_url/hivePermlink, so the
        // Hive post can't be resolved (embed_url would be "@author/undefined").
        // Fetch the real embed link from the checker first.
        let embedUrl = currentVid.embedUrl;
        let hivePermlink = currentVid.hivePermlink;
        if (!embedUrl) {
          try {
            const d = await fetch(`${import.meta.env.VITE_CHECKER_URL}/videodetails/${currentVid.author}/${currentVid.permlink}`).then(r => (r.ok ? r.json() : {}));
            if (d?.embed_url) embedUrl = d.embed_url;
            if (d?.hive_permlink) hivePermlink = d.hive_permlink;
          } catch { /* ignore */ }
        }
        const shortItem = {
          owner: currentVid.author,
          permlink: currentVid.permlink,
          embed_url: embedUrl || `@${currentVid.author}/${hivePermlink}`,
          thumbnail_url: currentVid.thumbnailUrl || '',
          views: currentVid.stats?.views || currentVid.views || 0,
          createdAt: currentVid.createdAt || '',
          embed_title: currentVid.caption || '',
        };
        const enriched = await hiveApi.fetchCompleteShortData(shortItem, user);

        setVideos(prev => prev.map(v => {
          if (v.id !== videoId) return v;
          return {
            ...v,
            isLiked: enriched.isLiked || false,
            isDisliked: enriched.isDisliked || false,
            parentVideo: enriched.parentVideo || null,
            parentTimestamp: enriched.parentTimestamp || null,
            parentComment: enriched.parentComment || null,
            parentShort: enriched.parentShort || null,
            replyTo: enriched.replyTo || null,
            reactionChain: enriched.reactionChain || null,
            childReactions: enriched.childReactions || null,
            reusable: enriched.reusable,
            // Carry the resolved Hive permlink/embed link so the edit button and
            // its modal work on deep-linked shorts, not just from the profile.
            hivePermlink: enriched.hivePermlink || hivePermlink,
            embedUrl: enriched.embedUrl || embedUrl,
            hivePostMissing: enriched.hivePostMissing,
            // made from an audiogram: the episode (its card above the caption)
            audiogramOf: enriched.audiogramOf || null,
            madeFrom: enriched.madeFrom || null, // made from another post (lib/derived.js)
            tags: v.tags?.length ? v.tags : (enriched.tags || []), // (the challenge pill reads these)
            _enriched: true,
          };
        }));
      } catch (err) {
        console.warn('Failed to enrich short:', err);
        setVideos(prev => prev.map(v => v.id === videoId ? { ...v, _enriched: true } : v));
      }
    })();
  }, [currentIndex, videos, user]);

  // Fetch extended video details (mantecurated etc.) from checker API
  const detailsVideoIdRef = useRef(null);
  useEffect(() => {
    const currentVid = videos[currentIndex];
    if (!currentVid) return;
    if (detailsVideoIdRef.current === currentVid.id) return;
    detailsVideoIdRef.current = currentVid.id;
    if (currentVid._idea) return; // no video record behind an idea short
    const videoId = currentVid.id;

    fetch(`${import.meta.env.VITE_CHECKER_URL}/videodetails/${currentVid.author}/${currentVid.permlink}`)
      .then(r => r.ok ? r.json() : {})
      .then(details => {
        setVideos(prev => prev.map(v =>
          v.id === videoId ? {
            ...v,
            mantecurated: details.mantecurated === true,
            // Comments the creator pinned (routes/commentPins.js on the checker).
            pinnedComments: Array.isArray(details.pinned_comments) ? details.pinned_comments : [],
          } : v
        ));
      })
      .catch(() => {});
  }, [currentIndex, videos]);

  // Fetch reshare data when current video changes
  // Use video id to avoid re-fetching on videos array enrichment (which causes avatar flashing)
  const reshareVideoIdRef = useRef(null);
  useEffect(() => {
    const currentVid = videos[currentIndex];
    if (!currentVid) return;
    // Skip if the video identity hasn't changed (e.g. enrichment updated the videos array)
    if (reshareVideoIdRef.current === currentVid.id) return;
    reshareVideoIdRef.current = currentVid.id;

    const author = currentVid.author;
    const permlink = currentVid.hivePermlink || currentVid.permlink;
    if (!author || !permlink) return;

    // Reset state for new video
    setReshareCount(0);
    setHasReshared(false);
    setReshareUsers([]);

    (async () => {
      try {
        const { reshares, count } = await getResharesForVideo(author, permlink);
        setReshareCount(count);
        setReshareUsers(reshares);
        if (user) {
          setHasReshared(reshares.some(r => r.username === user));
        }
      } catch (err) {
        console.warn('Failed to fetch reshares:', err);
      }
    })();
  }, [currentIndex, videos, user]);

  // Cleanup on unmount — destroy player and preload fresh shorts for the next visit
  useEffect(() => {
    return () => {
      if (playPauseTimeoutRef.current) {
        clearTimeout(playPauseTimeoutRef.current);
      }
      if (playerRef.current && !playerRef.current.destroyed) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
      preloadShorts(SHORTS_PAGE_SIZE, user);
    };
  }, []);

  /* ---------- FETCH SHORTS DATA ---------- */
  useEffect(() => {
    // A tab switch is on its way (a shared idea opening the Ideas tab, above):
    // this run still has the old tab, the one after the switch loads the feed.
    if (useAppStore.getState().shortsFeedMode !== shortsFeedMode) return;
    /**
     * Warm-up shorts, in the shape the shorts feed already speaks.
     *
     * Two things make these different from a Hive short, and both are handled
     * here rather than by special cases further down:
     *
     *  - `_enriched: true`. The lazy enrichment below calls Hive for vote state
     *    and the reaction chain. There is no Hive post behind one of these, so
     *    that call has nothing to find; saying it is already enriched is what
     *    keeps it from being made at all.
     *  - An UNPLAYABLE row is dropped, not rendered. A short with no source is a
     *    card that spins forever, which is worse in a feed you swipe than one
     *    card fewer. The source is read the same way the watch page reads it.
     */
    const formatIncubationShorts = (items) => (items || []).map((it) => {
      const meta = it.jsonMetadata || {};
      const info = meta?.video?.info || {};
      let play = info.video_v2 || info.file || null;
      if (!play && Array.isArray(info.sourceMap)) {
        const v = info.sourceMap.find((x) => x && x.type === 'video');
        if (v) play = v.url;
      }
      if (!play) return null;
      const handle = it.author?.handle || it.handle;
      if (!handle) return null;
      const avatar = handleAvatar(handle);
      // Shorts are captioned from the description when they have no title --
      // the same rule the backlog list uses, so one short is named the same way
      // wherever it appears.
      const caption = it.title
        || String(it.body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
      return {
        id: `inc-${handle}-${it.permlink}`,
        author: handle,
        permlink: it.permlink,
        hivePermlink: null,
        embedUrl: play,
        thumbnailUrl: it.thumbnail || null,
        user: {
          username: handle,
          avatar,
          isSubscribed: false,
          followersCount: null,
          reputation: null,
        },
        caption,
        tags: meta.tags || [],
        audio: soundLabel(meta?.video?.sound, handle),
        sound: meta?.video?.sound || null, // for the sound chip's page (lib/sounds.js)
        albumArt: avatar,
        // Zeroes, not fabrications: an off-chain short has no payout and its
        // likes live in a different store. Better an honest nought than a
        // number that means something else here than it does on every other card.
        stats: { likes: 0, dislikes: 0, comments: 0, shares: 0, remixes: 0, views: 0, payout: 0 },
        isLiked: false,
        isDisliked: false,
        comments: [],
        commentsLoaded: false,
        timeAgo: timeAgo(it.created),
        createdAt: it.created,
        _enriched: true,
        _incubation: true,
      };
    }).filter(Boolean);

    /**
     * Drop the warm-up shorts in at every Nth slot.
     *
     * Not appended, because nobody reaches the end of a shorts feed, and not
     * shuffled in randomly, because the same swipe should not be a different
     * feed each reload. Every Nth is the compromise the home rail is not making:
     * there is no header here to say what these are, so they must not arrive in
     * a run.
     */
    const interleaveWarmup = (main, extra, every = 5) => {
      if (!extra.length) return main;
      const out = [];
      let e = 0;
      for (let i = 0; i < main.length; i += 1) {
        out.push(main[i]);
        if ((i + 1) % every === 0 && e < extra.length) { out.push(extra[e]); e += 1; }
      }
      // Anything that did not fit goes on the end rather than being thrown away.
      while (e < extra.length) { out.push(extra[e]); e += 1; }
      return out;
    };

    /**
     * Gated to the warm-up testers, like the home rail. Off-chain shorts have
     * not been through the same gates as ranked content, so putting them in the
     * main swipe feed is a decision to take once and deliberately.
     *
     * Failure is silent and non-blocking: the shorts feed is the product, and a
     * warm-up feed that is slow or down must never keep it from painting.
     *
     * So the request starts with the load (startWarmupShorts, from fetchShorts) and
     * gets WARMUP_SHORTS_WAIT_MS from then: late or failed, the feed goes without
     * it. Awaited after the main feed it held every refresh for as long as the
     * checker took, seconds at times, up to its own 8 s timeout.
     */
    let warmupPending = null;
    const startWarmupShorts = () => {
      if (!warmupRailEnabledFor(user || incubationHandle)) return Promise.resolve([]);
      // "Hide warm-up users" (Settings): read at load time, like hideAi below.
      if (useAppStore.getState().hideWarmup) return Promise.resolve([]);
      return settleWithin(fetchIncubationShorts(10).then((data) => data?.items || []), WARMUP_SHORTS_WAIT_MS, []);
    };
    const withWarmupShorts = async (formatted) => {
      const items = await (warmupPending || startWarmupShorts());
      return withLinkedIdea(await withIdeas(interleaveWarmup(formatted, formatIncubationShorts(items), 5)));
    };

    // A shared idea (3speak.tv/shorts?idea=<id>, the link every "Share your take"
    // post carries) plays first, seen or not. Asked for with the feed, not after it.
    const linkedIdeaId = !feedUser && !isStoriesMode ? new URLSearchParams(window.location.search).get('idea') : null;
    const linkedIdeaPending = linkedIdeaId ? fetchIdea(linkedIdeaId).catch(() => null) : null;
    const withLinkedIdea = async (list) => {
      const it = linkedIdeaPending ? await linkedIdeaPending : null;
      return it ? [it, ...list.filter((v) => v.id !== it.id)] : list;
    };

    /**
     * Ideas mixed into the regular feed (lib/ideaShorts.js): one after every
     * IDEA_EVERY shorts, ideas matching the viewer's interests first, none already
     * seen on this device. They are not AI-flagged content, so "Hide AI-generated"
     * leaves them in (owner, 2026-12-27). Like the warm-up shorts the request starts
     * with the load and gets the same wait: late or failed, the feed goes without.
     * "Hide ideas in the Shorts feed" (Settings) is read at load time, like
     * hideWarmup: no ideas fetched, so none on later pages either.
     */
    let ideasPending = null;
    const startIdeasToMix = () => {
      if (!mixIdeasInFeed({ feedUser, storiesMode: isStoriesMode, hideIdeasInFeed: useAppStore.getState().hideIdeasInFeed })) return Promise.resolve([]);
      return settleWithin(fetchIdeasToMix({ interests: useAppStore.getState().interests || [] }), WARMUP_SHORTS_WAIT_MS, []);
    };
    async function withIdeas(formatted) {
      const ideas = await (ideasPending || startIdeasToMix());
      const { list, used } = mixIdeas(formatted, ideas);
      ideasPoolRef.current = ideas.slice(used);
      return list;
    }

    const formatShorts = (shorts) => shorts.map(short => ({
      id: short.id,
      author: short.author,
      permlink: short.permlink,
      hivePermlink: short.hivePermlink,
      embedUrl: short.embedUrl || null,
      thumbnailUrl: short.thumbnailUrl || null,
      user: {
        username: short.user.username,
        avatar: short.user.avatar,
        isSubscribed: false,
        followersCount: short.user.followersCount ?? null,
        reputation: short.user.reputation ?? null,
      },
      caption: short.caption || short.title || '',
      heading: short.heading || '', // `## Title` (utils/shortTitle.js)
      audiogramOf: short.audiogramOf || null, // made from an audiogram (utils/audiogramLink.js)
      madeFrom: short.madeFrom || null, // made from another post (lib/derived.js)
      storyExpiresAt: short.storyExpiresAt || null, // 24h story
      tags: short.tags || [],
      audio: soundLabel(short.sound, short.user.username),
      sound: short.sound || null, // for the sound chip's page (lib/sounds.js)
      albumArt: short.user.avatar,
      stats: {
        likes: short.stats.likes,
        dislikes: short.stats.dislikes,
        comments: short.stats.comments,
        shares: short.stats.shares,
        remixes: short.stats.remixes,
        views: short.views || short.stats.views || 0,
        payout: short.stats.payout
      },
      isLiked: short.isLiked || false,
      isDisliked: short.isDisliked || false,
      comments: [],
      commentsLoaded: false,
      timeAgo: short.timeAgo,
      createdAt: short.createdAt,
      parentVideo: short.parentVideo || null,
      parentTimestamp: short.parentTimestamp || null,
      parentComment: short.parentComment || null,
      parentShort: short.parentShort || null,
      replyTo: short.replyTo || null,
      reactionChain: short.reactionChain || null,
      childReactions: short.childReactions || null,
      _enriched: short._enriched != null ? short._enriched : true,
    }));

    /**
     * The Short a link (?v=author/permlink) points at, ready for the feed. Started
     * with the load (startSharedLookup, from fetchShorts) rather than after the
     * feed answered: it is needed whenever that Short is not on the feed's first
     * page, which with a shuffled feed is nearly always, and every refresh has a
     * ?v= in the URL.
     */
    const resolveSharedShort = async (sharedVideo) => {
      // One lookup for either kind of permlink (asset id or Hive permlink, as
      // shares use). `actualShort.permlink` is the embed asset id, what the
      // player and the /api/view endpoint need (the Hive permlink 404s both).
      const actualShort = await hiveApi.findShortForLink(sharedVideo.author, sharedVideo.permlink);
      const shortItem = actualShort || {
        owner: sharedVideo.author,
        permlink: sharedVideo.permlink,
        embed_url: `@${sharedVideo.author}/${sharedVideo.permlink}`,
        thumbnail_url: '',
        views: 0,
        createdAt: new Date().toISOString(),
        embed_title: ''
      };

      const sharedVideoData = await hiveApi.fetchCompleteShortData(shortItem, user);
      const formattedSharedVideo = {
        id: sharedVideoData.id,
        author: sharedVideoData.author,
        permlink: sharedVideoData.permlink,
        hivePermlink: sharedVideoData.hivePermlink,
        hivePostMissing: sharedVideoData.hivePostMissing,
        embedUrl: sharedVideoData.embedUrl,
        user: sharedVideoData.user,
        caption: sharedVideoData.caption || sharedVideoData.title || '',
        heading: sharedVideoData.heading || '', // `## Title` (utils/shortTitle.js)
        audiogramOf: sharedVideoData.audiogramOf || null, // made from an audiogram (utils/audiogramLink.js)
        madeFrom: sharedVideoData.madeFrom || null, // made from another post (lib/derived.js)
        tags: sharedVideoData.tags || [], // the post's tags (the challenge pill reads these)
        storyExpiresAt: sharedVideoData.storyExpiresAt || null, // 24h story
        audio: soundLabel(sharedVideoData.sound, sharedVideoData.user.username),
        sound: sharedVideoData.sound || null, // for the sound chip's page (lib/sounds.js)
        albumArt: sharedVideoData.user.avatar,
        stats: sharedVideoData.stats,
        isLiked: sharedVideoData.isLiked || false,
        isDisliked: sharedVideoData.isDisliked || false,
        comments: [],
        commentsLoaded: false,
        timeAgo: sharedVideoData.timeAgo,
        createdAt: sharedVideoData.createdAt,
        parentVideo: sharedVideoData.parentVideo || null,
        parentTimestamp: sharedVideoData.parentTimestamp || null,
        parentComment: sharedVideoData.parentComment || null,
        parentShort: sharedVideoData.parentShort || null,
        replyTo: sharedVideoData.replyTo || null,
        reactionChain: sharedVideoData.reactionChain || null,
        childReactions: sharedVideoData.childReactions || null,
        // Gates the Remix button; without it a directly opened short never shows Remix
        reusable: sharedVideoData.reusable,
      };
      return formattedSharedVideo;
    };
    let sharedPending = null;
    const startSharedLookup = () => {
      const sharedVideo = getSharedVideoFromUrl();
      if (!sharedVideo) return;
      sharedPending = resolveSharedShort(sharedVideo);
      sharedPending.catch(() => {}); // handled where it is awaited, below
    };

    const applySharedVideoLogic = async (formattedVideos, data) => {
      const sharedVideo = getSharedVideoFromUrl();

      if (sharedVideo) {
        // The URL `permlink` may be the embed asset id OR the Hive permlink
        // (shares / chain links use the Hive permlink). Match either.
        const sharedIndex = formattedVideos.findIndex(
          v => v.author === sharedVideo.author &&
            (v.permlink === sharedVideo.permlink || v.hivePermlink === sharedVideo.permlink)
        );

        if (sharedIndex !== -1) {
          setVideos(formattedVideos);
          setCurrentIndex(sharedIndex);
        } else {
          try {
            const formattedSharedVideo = await (sharedPending || resolveSharedShort(sharedVideo));
            setVideos([formattedSharedVideo, ...formattedVideos]);
            setCurrentIndex(0);
          } catch (err) {
            console.warn('Could not fetch shared video, showing feed from start:', err);
            setVideos(formattedVideos);
            if (formattedVideos.length > 0) {
              updateUrlWithCurrentVideo(formattedVideos[0]);
            }
          }
        }
      } else {
        setVideos(formattedVideos);
        if (formattedVideos.length > 0) {
          updateUrlWithCurrentVideo(formattedVideos[0]);
        }
      }

      setHasMore(1 < data.totalPages);
    };

    const fetchShorts = async () => {
      try {
        setError(null);
        // Both run while the feed loads (see startWarmupShorts / resolveSharedShort).
        startSharedLookup();
        if (!feedUser) warmupPending = startWarmupShorts();
        if (!feedUser && !ideasMode) ideasPending = startIdeasToMix();

        // User-specific feed mode: skip preloading, fetch directly from user endpoint
        if (feedUser) {
          setLoading(true);
          const data = await fetchUserShortsWithDetails(feedUser, 1, 20, false, { story: storyMode });
          if (data.success) {
            const formattedVideos = await dropAiShorts(formatShorts(data.shorts), { hide: useAppStore.getState().hideAi, viewer: useAppStore.getState().user });
            await applySharedVideoLogic(formattedVideos, data);
          }
        } else if (ideasMode) {
          // The Ideas tab: ideas this viewer has not seen yet, interest matches first.
          setLoading(true);
          const st = useAppStore.getState();
          // A checker without the idea routes, or a failed call, shows the tab's
          // empty state (with its way back to Discover), not the feed's error.
          const topic = activeIdeasTopic(st.ideasTopic, st.interests);
          const { ideas, more } = await fetchUnseenIdeas(user, {
            interests: ideaTopicInterests(topic, st.interests),
            only: topic !== 'all',
            sync: !!user && st.watchHistoryEnabled !== false,
          }).catch((err) => {
            console.warn('[VideoShort] ideas unavailable:', err);
            return { ideas: [], more: false };
          });
          ideasPoolRef.current = [];
          const list = await withLinkedIdea(ideas);
          setVideos(list);
          setHasMore(more);
          if (list[0]) updateUrlWithCurrentVideo(list[0]);
        } else {
          // Default global feed
          // Only use preloaded data for guests — logged-in users need
          // currentuser filtering to exclude already-watched shorts. The preload is
          // always built in Discover mode, so it must never be served in "My
          // interests" mode (it isn't filtered to the user's topics).
          if (!user && !interestsMode) {
            if (!hasShortsPreloaded()) {
              setLoading(true);
            }

            const preloaded = await consumePreloadedShorts();
            if (preloaded?.success) {
              const formattedVideos = await withWarmupShorts(await dropAiShorts(dropWatchedShorts(formatShorts(preloaded.shorts)), { hide: useAppStore.getState().hideAi, viewer: useAppStore.getState().user }));
              await applySharedVideoLogic(formattedVideos, preloaded);
              setLoading(false);
              return;
            }
          } else {
            // Discard any stale preloaded data that lacks currentuser filtering
            consumePreloadedShorts();
          }

          // Fetch with currentuser parameter so watched shorts are filtered out.
          // NOTE: the seed is deliberately NOT regenerated here. It's one seed per
          // page load (utils/feedSeed), so navigating away and back keeps the same
          // order — only a real refresh reshuffles. Regenerating on mount also minted
          // a fresh sortedShortsCache entry on the checker every single visit.
          setLoading(true);
          const data = await hiveApi.fetchShortsWithDetails(1, SHORTS_PAGE_SIZE, user);

          if (data.success) {
            // Global feed only. A user-specific feed (`feedUser`, above) is
            // "this person's shorts", so mixing somebody else's into it would
            // be answering a different question than the one asked.
            const formattedVideos = await withWarmupShorts(await dropAiShorts(dropWatchedShorts(formatShorts(data.shorts)), { hide: useAppStore.getState().hideAi, viewer: useAppStore.getState().user }));
            await applySharedVideoLogic(formattedVideos, data);
          }
        }
      } catch (err) {
        console.error('Error fetching shorts:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchShorts();
    // `shortsFeedMode` is a dep so flipping Discover ⇄ My interests refetches page 1;
    // `ideasTopicInUse` so a topic picked on an idea does too.
  }, [user, incubationHandle, feedUser, storyMode, shortsFeedMode, ideasTopicInUse, getSharedVideoFromUrl, updateUrlWithCurrentVideo]);

  /* ---------- HANDLE IN-PAGE NAVIGATION TO A SHORT ---------- */
  // When location.search changes (e.g. clicking "View parent reaction"),
  // jump to or load the target short without re-fetching the entire feed.
  const prevSearchRef = useRef(location.search);
  useEffect(() => {
    if (location.search === prevSearchRef.current) return;
    prevSearchRef.current = location.search;

    // Only act if we already have videos loaded
    if (videos.length === 0) return;

    const params = new URLSearchParams(location.search);
    const videoParam = params.get('v');
    if (!videoParam) return;

    const [targetAuthor, targetPermlink] = videoParam.split('/');
    if (!targetAuthor || !targetPermlink) return;

    // Save current short to history stack for back navigation (skip when navigating back)
    if (isNavigatingBackRef.current) {
      isNavigatingBackRef.current = false;
    } else {
      const currentVid = videos[currentIndex];
      if (currentVid) {
        shortHistoryRef.current = [...shortHistoryRef.current, { author: currentVid.author, permlink: currentVid.permlink }];
      }
    }

    // Check if it's already in the feed
    const existingIdx = videos.findIndex(
      v => v.author === targetAuthor && v.permlink === targetPermlink
    );

    if (existingIdx !== -1) {
      setCurrentIndex(existingIdx);
      return;
    }

    // Check chain preload data for instant switch (player already warm)
    const preloadKey = `${targetAuthor}-${targetPermlink}`;
    const chainData = chainPreloadDataRef.current.get(preloadKey);

    if (chainData) {
      // Instant switch — create minimal entry, player is already loaded
      const formatted = {
        id: preloadKey,
        author: chainData.author,
        permlink: chainData.permlink,
        hivePermlink: chainData.hivePermlink,
        user: {
          username: `@${chainData.author}`,
          avatar: `/img/u/${chainData.author}/avatar/small`,
          isSubscribed: false,
        },
        caption: chainData.title || '',
        audio: soundLabel(chainData.sound, `@${chainData.author}`),
        sound: chainData.sound || null, // for the sound chip's page (lib/sounds.js)
        albumArt: `/img/u/${chainData.author}/avatar/small`,
        stats: { likes: 0, dislikes: 0, comments: 0, shares: 0, remixes: 0, views: 0, payout: '0.00' },
        isLiked: false,
        isDisliked: false,
        comments: [],
        commentsLoaded: false,
        timeAgo: '',
        createdAt: '',
        parentVideo: null,
        parentTimestamp: null,
        parentComment: null,
        parentShort: null,
        replyTo: null,
        reactionChain: null,
        childReactions: null,
      };

      setVideos(prev => [formatted, ...prev]);
      setCurrentIndex(0);

      // Enrich with full data in background
      (async () => {
        try {
          const shortItem = {
            owner: chainData.author,
            permlink: chainData.permlink,
            embed_url: `@${chainData.author}/${chainData.hivePermlink}`,
            thumbnail_url: chainData.thumbnail || '',
            views: 0,
            createdAt: '',
            embed_title: chainData.title || '',
          };
          const shortData = await hiveApi.fetchCompleteShortData(shortItem, user);
          setVideos(prev => prev.map(v => {
            if (v.id !== preloadKey) return v;
            return {
              id: shortData.id,
              author: shortData.author,
              permlink: shortData.permlink,
              hivePermlink: shortData.hivePermlink,
              user: shortData.user,
              caption: shortData.caption || shortData.title || '',
              heading: shortData.heading || '', // `## Title` (utils/shortTitle.js)
              audiogramOf: shortData.audiogramOf || null, // made from an audiogram (utils/audiogramLink.js)
              madeFrom: shortData.madeFrom || null, // made from another post (lib/derived.js)
              tags: shortData.tags || [], // the post's tags (the challenge pill reads these)
              storyExpiresAt: shortData.storyExpiresAt || null, // 24h story
              audio: soundLabel(shortData.sound, shortData.user.username),
              sound: shortData.sound || null, // for the sound chip's page (lib/sounds.js)
              albumArt: shortData.user.avatar,
              stats: shortData.stats,
              isLiked: shortData.isLiked || false,
              isDisliked: shortData.isDisliked || false,
              comments: v.comments,
              commentsLoaded: v.commentsLoaded,
              timeAgo: shortData.timeAgo,
              createdAt: shortData.createdAt,
              parentVideo: shortData.parentVideo || null,
              parentTimestamp: shortData.parentTimestamp || null,
              parentComment: shortData.parentComment || null,
              parentShort: shortData.parentShort || null,
              replyTo: shortData.replyTo || null,
              reactionChain: shortData.reactionChain || null,
              childReactions: shortData.childReactions || null,
              reusable: shortData.reusable,
              hivePostMissing: shortData.hivePostMissing,
            };
          }));
        } catch (err) {
          console.warn('Failed to enrich chain preload:', err);
        }
      })();
      return;
    }

    // Not in feed — fetch and prepend it
    setShortNavLoading(true);
    (async () => {
      try {
        const shortEntry = await hiveApi.findShortForLink(targetAuthor, targetPermlink);
        const shortItem = shortEntry || {
          owner: targetAuthor,
          permlink: targetPermlink,
          embed_url: `@${targetAuthor}/${targetPermlink}`,
          thumbnail_url: '',
          views: 0,
          createdAt: new Date().toISOString(),
          embed_title: '',
        };

        const shortData = await hiveApi.fetchCompleteShortData(shortItem, user);

        const formatted = {
          id: shortData.id,
          author: shortData.author,
          permlink: shortData.permlink,
          hivePermlink: shortData.hivePermlink,
          user: shortData.user,
          caption: shortData.caption || shortData.title || '',
          heading: shortData.heading || '', // `## Title` (utils/shortTitle.js)
          audiogramOf: shortData.audiogramOf || null, // made from an audiogram (utils/audiogramLink.js)
          madeFrom: shortData.madeFrom || null, // made from another post (lib/derived.js)
          tags: shortData.tags || [], // the post's tags (the challenge pill reads these)
          storyExpiresAt: shortData.storyExpiresAt || null, // 24h story
          audio: soundLabel(shortData.sound, shortData.user.username),
          sound: shortData.sound || null, // for the sound chip's page (lib/sounds.js)
          albumArt: shortData.user.avatar,
          stats: shortData.stats,
          isLiked: shortData.isLiked || false,
          isDisliked: shortData.isDisliked || false,
          comments: [],
          commentsLoaded: false,
          timeAgo: shortData.timeAgo,
          createdAt: shortData.createdAt,
          parentVideo: shortData.parentVideo || null,
          parentTimestamp: shortData.parentTimestamp || null,
          parentComment: shortData.parentComment || null,
          parentShort: shortData.parentShort || null,
          replyTo: shortData.replyTo || null,
          reactionChain: shortData.reactionChain || null,
          childReactions: shortData.childReactions || null,
          reusable: shortData.reusable,
          hivePostMissing: shortData.hivePostMissing,
        };

        setVideos(prev => [formatted, ...prev]);
        setCurrentIndex(0);
      } catch (err) {
        console.warn('Could not navigate to parent short:', err);
      } finally {
        setShortNavLoading(false);
      }
    })();
  }, [location.search, videos, user]);

  /* ---------- LOAD MORE VIDEOS ---------- */
  const loadMoreVideos = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;

    const nextPage = page + 1;
    setPage(nextPage);

    try {
      if (!feedUserRef.current && useAppStore.getState().shortsFeedMode === 'ideas' && !location.pathname.includes('/shorts/stories')) {
        // The Ideas tab: the next unseen ones, leaving out every idea already listed.
        const st = useAppStore.getState();
        const topic = activeIdeasTopic(st.ideasTopic, st.interests);
        const { ideas, more } = await fetchUnseenIdeas(st.user, {
          exclude: videosRef.current.filter((v) => v._idea).map((v) => v.ideaId),
          interests: ideaTopicInterests(topic, st.interests),
          only: topic !== 'all',
          sync: !!st.user && st.watchHistoryEnabled !== false,
        });
        setVideos((prev) => {
          const have = new Set(prev.map((v) => v.id));
          const fresh = ideas.filter((v) => !have.has(v.id));
          return fresh.length ? [...prev, ...fresh] : prev;
        });
        setHasMore(more && ideas.length > 0);
        return;
      }
      const data = feedUserRef.current
        ? await fetchUserShortsWithDetails(feedUserRef.current, nextPage, SHORTS_PAGE_SIZE, false, { story: storyModeRef.current })
        : await hiveApi.fetchShortsWithDetails(nextPage, SHORTS_PAGE_SIZE, user);

      if (data.success) {
        const formattedVideos = data.shorts.map(short => ({
          id: short.id,
          author: short.author,
          permlink: short.permlink,
          hivePermlink: short.hivePermlink,
          embedUrl: short.embedUrl || null,
          thumbnailUrl: short.thumbnailUrl || null,
          user: {
            username: short.user.username,
            avatar: short.user.avatar,
            isSubscribed: false,
            followersCount: short.user.followersCount ?? null,
            reputation: short.user.reputation ?? null,
          },
          caption: short.caption || short.title || '',
          heading: short.heading || '', // `## Title` (utils/shortTitle.js)
          audiogramOf: short.audiogramOf || null, // made from an audiogram (utils/audiogramLink.js)
          madeFrom: short.madeFrom || null, // made from another post (lib/derived.js)
          storyExpiresAt: short.storyExpiresAt || null, // 24h story
          tags: short.tags || [],
          audio: soundLabel(short.sound, short.user.username),
          sound: short.sound || null, // for the sound chip's page (lib/sounds.js)
          albumArt: short.user.avatar,
          stats: {
            likes: short.stats.likes,
            dislikes: short.stats.dislikes,
            comments: short.stats.comments,
            shares: short.stats.shares,
            remixes: short.stats.remixes,
            views: short.views || short.stats.views || 0,
            payout: short.stats.payout
          },
          isLiked: short.isLiked || false,
          isDisliked: short.isDisliked || false,
          comments: [],
          commentsLoaded: false,
          timeAgo: short.timeAgo,
          createdAt: short.createdAt,
          parentVideo: short.parentVideo || null,
          parentTimestamp: short.parentTimestamp || null,
          parentComment: short.parentComment || null,
          parentShort: short.parentShort || null,
          replyTo: short.replyTo || null,
          reactionChain: short.reactionChain || null,
          childReactions: short.childReactions || null,
          _enriched: short._enriched != null ? short._enriched : true,
        }));

        // "Hide AI-generated": resolved before the append, because a short cannot
        // disappear from an index-addressed list once it is in.
        const aiFiltered = await dropAiShorts(formattedVideos, { allowEmpty: true, hide: useAppStore.getState().hideAi, viewer: useAppStore.getState().user });
        // Ideas that did not fit on page 1 go in here, at the same spacing.
        const pool = feedUserRef.current ? [] : ideasPoolRef.current;
        const { list: pageWithIdeas, used: ideasUsed } = mixIdeas(aiFiltered, pool);
        if (ideasUsed) ideasPoolRef.current = pool.slice(ideasUsed);

        // Dedup on append: if the server's list ever shifts under us, a page can
        // overlap what we already hold. Appending blindly would show the same short
        // twice and throw the swipe index off.
        setVideos(prev => {
          const seen = new Set(prev.map(v => v.id));
          // Watched-this-load shorts are dropped here too: after re-entering /shorts
          // the checker's frozen list still carries them on every page, not just the
          // first. `allowEmpty` because an empty append simply means the next page
          // gets fetched, which is not the same problem as an empty feed.
          const fresh = dropWatchedShorts(pageWithIdeas, { allowEmpty: true })
            .filter(v => !seen.has(v.id));
          return fresh.length ? [...prev, ...fresh] : prev;
        });
        setHasMore(nextPage < data.totalPages);
      }
    } catch (err) {
      console.error('Error loading more shorts:', err);
    } finally {
      loadingMoreRef.current = false;
    }
  }, [hasMore, page]);

  /* ---------- FETCH COMMENTS ---------- */
  const fetchComments = useCallback(async () => {
    const video = videos[currentIndex];
    // hivePermlink OR permlink: a short posted by someone still in the warm-up
    // has no Hive post at all, so requiring hivePermlink meant its comment panel
    // loaded nothing -- not even the off-chain replies written on it.
    const rootPermlink = video?.hivePermlink || video?.permlink;
    if (!video || !rootPermlink || !video.author) return;

    if (commentsFetchedRef.current.has(video.id)) return;

    setCommentsLoading(true);
    commentsFetchedRef.current.add(video.id);

    try {
      // Its own try: condenser_api THROWS for a post that is not on chain
      // rather than returning an empty list, and letting that escape would
      // abandon the off-chain replies below with it.
      let rawComments = [];
      if (video.hivePermlink) {
        try {
          rawComments = await hiveApi.fetchPostComments(video.author, video.hivePermlink, user);
        } catch (e) {
          console.warn('[shorts] hive replies unavailable:', e?.message);
        }
      }
      // Marked BEFORE the merge, like the watch page does it: reputation and
      // hidden-creator marking are Hive lookups, and an off-chain handle is not
      // a Hive account to look up. Bots on the comment mutelist go entirely,
      // with the replies under them (never the viewer's own comments).
      const marked = await markAndDropMuted(await markByReputation(rawComments), { viewer: user || incubationHandle });
      const merged = await mergeOffChainReplies(rootPermlink, marked);
      // Off-chain likes on those comments, in one request for the whole thread.
      const comments = await applyOffChainLikes(merged, user || incubationHandle);

      // Pre-render comment bodies as HTML
      try {
        const render = await getHiveRenderer();
        const rendered = {};
        const renderComment = (c) => {
          if (c?.body) {
            try { rendered[c.permlink] = render(hardBreakMd(c.body)); } catch (_) { rendered[c.permlink] = plainTextToHtml(c.body); }
          }
          if (c.children) c.children.forEach(renderComment);
        };
        comments.forEach(renderComment);
        setRenderedBodies(prev => ({ ...prev, ...rendered }));
      } catch (_) {}

      setVideos(prev =>
        prev.map((v, idx) =>
          idx === currentIndex
            ? { ...v, comments, commentsLoaded: true }
            : v
        )
      );
    } catch (err) {
      console.error('Error fetching comments:', err);
    } finally {
      setCommentsLoading(false);
    }
  }, [currentIndex, videos]);

  // Fetch comments when panel opens
  useEffect(() => {
    if (showComments && videos[currentIndex] && !videos[currentIndex].commentsLoaded) {
      fetchComments();
    }
  }, [showComments, currentIndex, videos, fetchComments]);

  const currentVideo = videos[currentIndex];
  // The way its creator turned it. Not while an ad between two shorts plays in the same player.
  usePictureTurn({
    elRef: videoElRef,
    attached: !!currentVideo,
    author: currentVideo?.author,
    permlink: currentVideo?.permlink,
    off: !!shortsAd,
  });
  // Which loaded Shorts carry a poll: one polls API request per feed batch.
  const pollItems = useMemo(() => videos.map((v) => ({ author: v.author, permlink: v.hivePermlink || v.permlink })), [videos]);
  const shortPolls = useShortPolls(pollItems);
  const currentPoll = currentVideo ? shortPolls.get(`${currentVideo.author}/${currentVideo.hivePermlink || currentVideo.permlink}`) : null;
  // The caption shows ONE status card (lib/shortsOverlay.js pickShortStatus).
  // The challenge pill and the series bars load their own data; the same
  // queries here (shared cache, no second request) say whether they will show,
  // so the next card in line can take the slot meanwhile.
  const challengeWeek = challengeWeekOfTags(currentVideo?.tags);
  const { data: currentChallenge } = useShortsChallenge(challengeWeek, { enabled: !!challengeWeek });
  const seriesPermlink = currentVideo ? (currentVideo.hivePermlink || currentVideo.permlink) : null;
  const { data: seriesPlaylists, isLoading: seriesLoading } = useVideoPlaylists(currentVideo?.author, seriesPermlink);
  const ownSeries = seriesOf(seriesPlaylists, currentVideo?.author);
  const inOwnSeries = !!(ownSeries && seriesPosition(ownSeries, currentVideo?.author, seriesPermlink));
  const seriesSource = currentVideo?.madeFrom || (currentVideo?.audiogramOf ? { kind: 'audiogram', ...currentVideo.audiogramOf } : null);
  // Only asked once the Short is known to be in no series of its own, as ShortSeriesBar does.
  const sourceSeriesAt = useSourceSeriesPosition(currentVideo?.author, seriesPermlink, inOwnSeries || seriesLoading ? null : seriesSource);
  // Share & earn: an active pool on this short (the shared list, no request of its own).
  const shareBountyHive = useShareBounty(currentVideo?.author, currentVideo?.hivePermlink);
  const shareBountyOwn = useShareBounty(currentVideo?.author, currentVideo?.permlink);
  const shareBounty = shareBountyHive || shareBountyOwn;
  // 24h story: hours left for the badge, or expired (the screen instead of the video).
  const storyMsLeft = currentVideo?.storyExpiresAt ? new Date(currentVideo.storyExpiresAt).getTime() - storyNow : null;
  const storyExpired = storyMsLeft != null && storyMsLeft <= 0;
  const storyHoursLeft = storyMsLeft > 0 ? Math.max(1, Math.ceil(storyMsLeft / 3600000)) : 0;
  // A story that runs out while it is on screen stops playing.
  useEffect(() => {
    if (storyExpired && playerRef.current && !playerRef.current.destroyed) playerRef.current.pause();
  }, [storyExpired]);

  // Warm the v2-tag lookup for the visible short so the vote dialog knows which
  // tag picker to draw the moment it opens (otherwise the wrong one flashes).
  useEffect(() => {
    prefetchVideoTagsV2(currentVideo?.author, currentVideo?.hivePermlink);
  }, [currentVideo?.author, currentVideo?.hivePermlink]);

  // The Hive reblog tile of the dock (18a), the same two-tap button as the watch
  // page's dock (hooks/useReblog.js). Not the 3Speak hype, which keeps its tile.
  const reblog = useReblog(
    currentVideo?.author,
    currentVideo && !currentVideo.hivePostMissing ? currentVideo.hivePermlink : null,
    toast,
  );

  // Desktop (18a) draws the creator as a chip on the player and the feed switch
  // in the strip above it; phones keep both on the video. Same 768 split as the
  // rest of this page.
  const isDeskLayout = useLayoutMediaQuery('(min-width: 769px)');
  // The side panel's tabs (18a): the discussion, or the shorts coming up next.
  const [sideTab, setSideTab] = useState('discussion');
  // A note on the video for a moment (45b): "That's all the shorts for your
  // interests. Showing Discover.", or why this short can't be remixed.
  // { text, icon?, tone?: 'accent' | 'cyan' }
  const [feedNote, setFeedNote] = useState(null);
  useEffect(() => {
    if (!feedNote) return undefined;
    const id = setTimeout(() => setFeedNote(null), 6000);
    return () => clearTimeout(id);
  }, [feedNote]);
  // Phones (18a): with the sheet closed, a bar at the foot of the short shows its
  // newest comment, so the discussion stays in view. Not with the optional quick
  // comment bar (Settings), which takes that spot.
  const showPeek = !isDeskLayout && !showComments && !shortsCommentBar && !storyMode;
  // Watching a 24h story on a phone (30a, 24d): segments and the creator across
  // the top with pause and close, and a reply bar (or, on your own story, its
  // tools) at the foot instead of the dock.
  const isStoryView = storyMode && !isDeskLayout;
  useEffect(() => {
    if (showPeek && videos[currentIndex] && !videos[currentIndex].commentsLoaded) {
      fetchComments();
    }
  }, [showPeek, currentIndex, videos, fetchComments]);

  /* ---------- COMMENT SORT, PINS, IMAGES (shared with the watch page) ---------- */
  const [commentSort, setCommentSort] = useState(readCommentSort);
  const changeCommentSort = (v) => { setCommentSort(v); saveCommentSort(v); };
  const sortedComments = useMemo(
    () => pinnedFirst(sortComments(currentVideo?.comments || [], commentSort), currentVideo?.pinnedComments),
    [currentVideo?.comments, currentVideo?.pinnedComments, commentSort],
  );
  // Only the short's creator, signed in with a Hive account, and only on a short
  // that has a Hive post: without one there are no on-chain comments to pin.
  const canPinComments = !!user && !incubationHandle && user === currentVideo?.author
    && !!currentVideo?.hivePermlink && !currentVideo?.hivePostMissing && !currentVideo?._incubation;
  const [pinBusy, setPinBusy] = useState(null);
  const handleTogglePin = useCallback(async (comment) => {
    const video = videos[currentIndex];
    if (!video || pinBusy) return;
    const isPinned = (video.pinnedComments || []).includes(comment.permlink);
    setPinBusy(comment.permlink);
    try {
      // The row is the embed asset ({owner, permlink}), which every short has,
      // whether or not the checker has linked its Hive post yet.
      const next = await setCommentPinned({ author: video.author, permlink: video.permlink, comment: comment.permlink, pinned: !isPinned });
      setVideos((prev) => prev.map((v) => (v.id === video.id ? { ...v, pinnedComments: next } : v)));
      toast.success(isPinned ? t('comments.section.unpinned') : t('comments.section.pinned'));
    } catch (err) {
      console.error('Comment pin failed:', err);
      toast.error(err?.message || t('comments.section.pinFailed'));
    } finally {
      setPinBusy(null);
    }
  }, [videos, currentIndex, pinBusy, t]);

  /* ---------- SUBTITLES ---------- */
  // An idea short has no author or permlink (nothing creator-side may find it):
  // its captions sit under the generator's own key (lib/ideaShorts.js), and they
  // come on by themselves unless the viewer turned them off on an idea.
  const isIdeaVideo = !!currentVideo?._idea;
  const [ideaCcOff, setIdeaCcOff] = useState(ideaCaptionsOff);
  const {
    availableLanguages: subtitleLanguages,
    selectedLang: selectedSubtitleLang,
    selectLanguage: selectViewerSubtitleLang,
    cues: subtitleCues,
    loading: subtitleLoading,
    subtitleStyle,
  } = useSubtitles(
    isIdeaVideo ? currentVideo.subtitleRef?.author : currentVideo?.author,
    isIdeaVideo ? currentVideo.subtitleRef?.permlink : currentVideo?.permlink,
    { autoSelect: isIdeaVideo && !ideaCcOff },
  );
  const selectSubtitleLang = useCallback((lang) => {
    selectViewerSubtitleLang(lang);
    if (isIdeaVideo) {
      setIdeaCaptionsOff(!lang);
      setIdeaCcOff(!lang);
    }
  }, [selectViewerSubtitleLang, isIdeaVideo]);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);
  const [subtitleMenuPos, setSubtitleMenuPos] = useState(null);
  const subtitleMenuRef = useRef(null);
  const subtitleDropdownRef = useRef(null);

  // Close subtitle menu on outside click
  useEffect(() => {
    if (!subtitleMenuOpen) return;
    const handler = (e) => {
      if (
        subtitleMenuRef.current && !subtitleMenuRef.current.contains(e.target) &&
        (!subtitleDropdownRef.current || !subtitleDropdownRef.current.contains(e.target))
      ) {
        setSubtitleMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [subtitleMenuOpen]);

  const openSubtitleMenu = useCallback(() => {
    setSubtitleMenuOpen(prev => {
      if (!prev && subtitleMenuRef.current) {
        const rect = subtitleMenuRef.current.getBoundingClientRect();
        setSubtitleMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
      }
      return !prev;
    });
  }, []);

  // Playback options menu (playback mode + ambient light), same mechanics as the
  // subtitle menu: a portal under its button, closed by a tap outside or Escape.
  const [tuneMenuOpen, setTuneMenuOpen] = useState(false);
  const [tuneMenuPos, setTuneMenuPos] = useState(null);
  const tuneBtnRef = useRef(null);
  const tuneMenuRef = useRef(null);
  useEffect(() => {
    if (!tuneMenuOpen) return;
    const handler = (e) => {
      if (
        tuneBtnRef.current && !tuneBtnRef.current.contains(e.target) &&
        (!tuneMenuRef.current || !tuneMenuRef.current.contains(e.target))
      ) {
        setTuneMenuOpen(false);
      }
    };
    const onKey = (e) => { if (e.key === 'Escape') setTuneMenuOpen(false); };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
      document.removeEventListener('keydown', onKey);
    };
  }, [tuneMenuOpen]);
  const openTuneMenu = useCallback(() => {
    setTuneMenuOpen(prev => {
      if (!prev && tuneBtnRef.current) {
        const rect = tuneBtnRef.current.getBoundingClientRect();
        setTuneMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
      }
      return !prev;
    });
  }, []);

  /* ---------- CAPTION TRANSLATE ---------- */
  const handleCaptionTranslate = useCallback(async (langCode) => {
    if (!currentVideo) return;
    const result = await onTranslate(currentVideo.permlink, currentVideo.caption, langCode);
    if (result) setTranslatedCaption(result);
  }, [currentVideo, onTranslate]);

  /* ---------- VOTE TOOLTIP ---------- */
  const toggleVoteTooltip = (author, permlink) => {
    // Require authentication before opening the vote tooltip
    if (!authenticated) {
      toast.error(t('shorts.errors.loginToComplete'));
      return;
    }

    setSelectedComment({ author, permlink });
    setShowTooltip(prev => !prev || activeTooltipPermlink !== permlink);
    setActiveTooltipPermlink(prev => (prev === permlink ? null : permlink));
  };

  /* ---------- POST COMMENT ---------- */
  // `offChainParent`: the parent is a warm-up short or an off-chain reply. Hive
  // rejects a comment whose parent does not exist, so such a reply is stored
  // off-chain whoever writes it, as the watch page's CommentSection does.
  // `extraMeta`: what the editor adds to json_metadata (a poll's fields).
  // Resolves false when nothing was posted, so the editor keeps its poll.
  const handlePostComment = async (parentAuthor, parentPermlink, commentText, isReply = false, offChainParent = false, extraMeta = {}) => {
    if (!commentText.trim()) {
      toast.error(t('shorts.comments.enterComment'));
      return false;
    }

    if (!parentAuthor || !parentPermlink) {
      toast.error(t('shorts.comments.unavailable'));
      return false;
    }

    // A warm-up user has a handle rather than a `user`; commentWithAioha
    // already stores their comment off-chain. Gating on `user` alone shut them
    // out of every comment box on shorts.
    const commenter = user || incubationHandle;
    if (!commenter || (user && !isLoggedIn())) {
      toast.error(t('shorts.comments.loginToComment'));
      return false;
    }

    setPostingComment(true);
    let newPermlink = `re-${parentPermlink}-${Date.now()}`;

    const newCommentObj = {
      id: `${commenter}-${newPermlink}`,
      author: commenter,
      permlink: newPermlink,
      body: commentText,
      jsonMetadata: extraMeta,
      createdAt: new Date().toISOString(),
      timeAgo: t('shorts.comments.justNow'),
      netVotes: 0,
      children: [],
      stats: {
        num_likes: 0,
        total_hive_reward: 0
      },
      user: {
        username: `@${commenter}`,
        // images.hive.blog has nothing for a warm-up handle.
        avatar: user ? `/img/u/${user}/avatar/small` : handleAvatar(commenter)
      },
      onChain: !offChainParent && !!user,
      has_voted: false
    };

    // Pre-render the body (markdown + line breaks) for instant display.
    try {
      const render = await getHiveRenderer();
      const html = render(hardBreakMd(commentText));
      setRenderedBodies(prev => ({ ...prev, [newPermlink]: html }));
    } catch (_) { /* falls back to raw body */ }

    // Optimistically add the comment + bump the count NOW — signing happens in
    // the background, so the UI shouldn't wait for it (and the result shape of
    // the background broadcast must not gate the count).
    setVideos(prev =>
      prev.map((v, idx) => {
        if (idx !== currentIndex) return v;
        return {
          ...v,
          comments: isReply
            ? addReplyToComment(v.comments, parentPermlink, newCommentObj)
            : [newCommentObj, ...v.comments],
          stats: { ...v.stats, comments: (v.stats.comments || 0) + 1 }
        };
      })
    );
    if (isReply) { setReplyText(''); setActiveReply(null); } else { setNewComment(''); }

    try {
      if (offChainParent) {
        const stored = await postIncubationContent({
          body: commentText,
          parentAuthor,
          parentPermlink,
          jsonMetadata: { app: '3speak/new-version' },
        });
        // The store picks its own permlink; adopt it so a reply to this
        // comment points at the stored one.
        if (stored?.permlink && stored.permlink !== newPermlink) {
          const tmp = newPermlink;
          newPermlink = stored.permlink;
          const swap = (list) => list.map((c) => c.permlink === tmp
            ? { ...c, permlink: stored.permlink }
            : (c.children?.length ? { ...c, children: swap(c.children) } : c));
          setVideos(prev => prev.map((v, idx) => idx === currentIndex ? { ...v, comments: swap(v.comments) } : v));
          setRenderedBodies(prev => ({ ...prev, [stored.permlink]: prev[tmp] }));
        }
      } else {
        await commentWithAioha(
          parentAuthor,
          parentPermlink,
          newPermlink,
          '', // title (empty for comments)
          commentText,
          { app: '3speak/new-version', ...extraMeta }
        );
      }
      toast.success(t('shorts.comments.posted'));
      return true;
    } catch (err) {
      console.error('Comment failed:', err);
      toast.error(t('shorts.comments.failed', { message: err.message || t('shorts.pleaseTryAgain') }));
      // Roll back the optimistic comment + count.
      setVideos(prev =>
        prev.map((v, idx) => {
          if (idx !== currentIndex) return v;
          return {
            ...v,
            comments: removeCommentByPermlink(v.comments, newPermlink),
            stats: { ...v.stats, comments: Math.max(0, (v.stats.comments || 1) - 1) }
          };
        })
      );
      return false;
    } finally {
      setPostingComment(false);
    }
  };

  // Remove a comment (top-level or nested) by permlink — used to roll back an
  // optimistic comment if the background broadcast fails.
  const removeCommentByPermlink = (comments, permlink) =>
    comments
      .filter(c => c.permlink !== permlink)
      .map(c => (c.children && c.children.length
        ? { ...c, children: removeCommentByPermlink(c.children, permlink) }
        : c));

  // Helper to add reply to nested comments
  const addReplyToComment = (comments, parentPermlink, newComment) => {
    return comments.map(comment => {
      if (comment.permlink === parentPermlink) {
        return {
          ...comment,
          children: [...(comment.children || []), newComment]
        };
      }
      if (comment.children && comment.children.length > 0) {
        return {
          ...comment,
          children: addReplyToComment(comment.children, parentPermlink, newComment)
        };
      }
      return comment;
    });
  };

  // Update comment list after vote (passed to CommentVoteTooltip)
  const setCommentList = (updateFn) => {
    setVideos(prev =>
      prev.map((v, idx) => {
        if (idx !== currentIndex) return v;
        return {
          ...v,
          comments: typeof updateFn === 'function' ? updateFn(v.comments) : updateFn
        };
      })
    );
  };

  // Update post (video) state after a vote on the main post
  const handlePostVoteSuccess = (author, permlink, isNewVote, voteWeight) => {
    // Show heart animation on confirmed vote
    setShowHeartAnimation(true);
    if (heartAnimTimeoutRef.current) clearTimeout(heartAnimTimeoutRef.current);
    heartAnimTimeoutRef.current = setTimeout(() => setShowHeartAnimation(false), 800);

    setVideos(prev => prev.map(v => {
      if (v.author === author && v.hivePermlink === permlink) {
        const newLikes = isNewVote
          ? (v.stats?.likes || 0) + 1
          : v.stats?.likes || 0;
        return {
          ...v,
          isLiked: true,
          stats: { ...v.stats, likes: newLikes }
        };
      }
      return v;
    }));
  };

  /* ---------- BACK NAVIGATION ---------- */
  const handleShortBack = useCallback(() => {
    const history = shortHistoryRef.current;
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    shortHistoryRef.current = history.slice(0, -1);
    isNavigatingBackRef.current = true;
    navigate(`/shorts?v=${prev.author}/${prev.permlink}`, { replace: true });
  }, [navigate]);

  /* ---------- SHARE FUNCTIONALITY ---------- */
  const handleShare = async () => {
    if (!currentVideo) return;

    // Use shorts route with video parameter (and the sharer's name with a Share & earn pool)
    const shareUrl = shareBounty && user
      ? shareLink('short', currentVideo.author, currentVideo.permlink, user)
      : `${window.location.origin}/shorts?v=${currentVideo.author}/${currentVideo.permlink}`;
    const shareData = {
      title: currentVideo.heading || currentVideo.caption || t('shorts.share.defaultTitle'),
      text: t('shorts.share.text', { user: currentVideo.user.username }),
      url: shareUrl
    };
    rememberShareJoined(shareUrl); // a personal link (&s=) joins its Share & earn pool

    try {
      // Check if Web Share API is supported (mainly mobile)
      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData);
        toast.success(t('shorts.share.shared'));
      } else {
        // Fallback: Copy to clipboard
        await navigator.clipboard.writeText(shareUrl);
        toast.success(t('shorts.share.linkCopied'));
      }
    } catch (err) {
      // User cancelled share or error occurred
      if (err.name !== 'AbortError') {
        // Try clipboard as fallback
        try {
          await navigator.clipboard.writeText(shareUrl);
          toast.success(t('shorts.share.linkCopied'));
        } catch (clipboardErr) {
          console.error('Share failed:', err);
          toast.error(t('shorts.share.failed'));
        }
      }
    }
  };

  /* ---------- RESHARE FUNCTIONALITY ("Hype" in the UI; not a Hive reblog) ---------- */
  const handleReshare = async () => {
    if (!currentVideo || !user) {
      toast.error(t('common.hype.loginRequired'));
      return;
    }
    if (currentVideo.hivePostMissing) {
      toast.error(t('common.hype.unavailable'));
      return;
    }
    if (hasReshared) return;

    const author = currentVideo.author;
    const permlink = currentVideo.hivePermlink || currentVideo.permlink;

    const result = await recordReshare(user, author, permlink);
    if (result) {
      setHasReshared(true);
      setReshareCount(prev => prev + 1);
      setReshareUsers(prev => [...prev, { username: user, reshared_at: Math.floor(Date.now() / 1000) }]);
      toast.success(t('common.hype.success'));
    } else {
      toast.error(t('common.hype.failed'));
    }
  };

  const handleRemix = useCallback(async (mediaType = 'video') => {
    const currentVid = videos[currentIndex];
    if (!currentVid) return;

    // Pause current video
    if (playerRef.current) {
      playerRef.current.pause();
    }

    try {
      // A remix of a remix pays every earlier creator: refuse a chain with no room left
      const { chain, blocked } = await checkRemix(
        { author: currentVid.author, permlink: currentVid.hivePermlink || currentVid.permlink, short: currentVid.permlink },
        { user, isPremium },
      );
      if (blocked) {
        // Said on the video (45b): no room left in the chain, or no room for
        // one more creator to be paid.
        setFeedNote({
          text: remixBlockedMessage(blocked, t),
          icon: blocked === 'full' ? 'link_off' : 'workspace_premium',
          tone: blocked === 'full' ? 'accent' : 'cyan',
        });
        return;
      }

      const source = await sdkApiRef.current.fetchSource(currentVid.author, currentVid.permlink);
      const directUrl = source?.url;

      if (directUrl) {
        setEditorReplacing(false);
        editorResultRef.current = null;
        setEditorRemixChain(chain);
        setEditorVideoUrl(directUrl);
        setEditorVideoName(`${currentVid.author} - ${currentVid.caption || currentVid.permlink}`);
        setEditorOriginalAuthor(currentVid.author);
        setEditorOriginalPermlink(currentVid.hivePermlink || currentVid.permlink);
        setEditorOriginalShortPermlink(currentVid.permlink);
        setEditorVideoType(mediaType);
        setShowEditorModal(true);
      } else {
        toast.error(t('shorts.remix.noUrl'));
      }
    } catch (err) {
      console.error('[VideoShort] Remix URL resolve failed:', err);
      toast.error(t('shorts.remix.loadFailed'));
    }
  }, [videos, currentIndex, t, user, isPremium]);

  // "Share your take" on an idea short: the uploader as a Short. The post it makes
  // ends with a link back to this idea (ideaOf in context/EmbedUploadContext.jsx).
  const handleShareTake = useCallback(() => {
    const vid = videos[currentIndex];
    if (!vid?._idea) return;
    try { playerRef.current?.pause?.(); } catch { /* not fatal */ }
    navigate(shareTakeUrl(vid.ideaId));
  }, [videos, currentIndex, navigate]);

  // A window from the rail's More sheet (tip, promote, edit) pauses the short first.
  const openOverPlayer = useCallback((open) => {
    try { playerRef.current?.pause?.(); } catch { /* not fatal */ }
    open(true);
  }, []);

  // "Shorts editor" in an own Short's Edit dialog: the editor opens with this
  // Short's own video (no remix, nobody to credit) and its render comes back to
  // the dialog through `onFile`, which replaces the video file of this Short.
  const handleEditInEditor = useCallback(async (onFile) => {
    const currentVid = videos[currentIndex];
    if (!currentVid) return;
    try { playerRef.current?.pause?.(); } catch { /* not fatal */ }
    try {
      const source = await sdkApiRef.current.fetchSource(currentVid.author, currentVid.permlink);
      if (!source?.url) {
        toast.error(t('shorts.remix.noUrl'));
        return;
      }
      editorResultRef.current = onFile;
      setEditorReplacing(true);
      setEditorRemixChain(null);
      setEditorVideoUrl(source.url);
      setEditorVideoName(currentVid.caption || currentVid.permlink);
      setEditorOriginalAuthor(null);
      setEditorOriginalPermlink(null);
      setEditorOriginalShortPermlink(null);
      setEditorVideoType('video');
      setShowEditorModal(true);
    } catch (err) {
      console.error('[VideoShort] Shorts editor source resolve failed:', err);
      toast.error(t('shorts.remix.loadFailed'));
    }
  }, [videos, currentIndex, t]);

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

  /* ---------- INTERACTIONS ---------- */

  // Remembered on desktop only: there the panel is a layout choice, on a phone it is
  // a sheet somebody opens to read one short's comments.
  const handleToggleComments = () => setShowComments((prev) => {
    if (window.innerWidth > 768) {
      try { localStorage.setItem('3speak-shorts-comments', prev ? '0' : '1'); } catch { /* storage off */ }
    }
    return !prev;
  });

  // Mobile comments panel drag-to-close
  const handleCommentsDragStart = useCallback((e) => {
    commentsDragStartY.current = e.touches[0].clientY;
    const panel = commentsPanelRef.current;
    if (panel) panel.style.transition = 'none';
  }, []);

  const handleCommentsDragMove = useCallback((e) => {
    if (commentsDragStartY.current == null) return;
    const dy = e.touches[0].clientY - commentsDragStartY.current;
    const offset = Math.max(0, dy); // only allow dragging down
    const panel = commentsPanelRef.current;
    if (panel) panel.style.transform = `translateY(${offset}px)`;
  }, []);

  const handleCommentsDragEnd = useCallback((e) => {
    if (commentsDragStartY.current == null) return;
    const dy = e.changedTouches[0].clientY - commentsDragStartY.current;
    commentsDragStartY.current = null;
    const panel = commentsPanelRef.current;
    if (panel) panel.style.transition = '';
    if (dy > 80) {
      // Dragged down far enough — close
      setShowComments(false);
      if (panel) panel.style.transform = '';
    } else {
      // Snap back
      if (panel) panel.style.transform = '';
    }
  }, []);

  /* ---------- NAVIGATION ---------- */

  const triggerSwipeAnimation = (direction) => {
    if (swipeAnimRef.current) clearTimeout(swipeAnimRef.current);
    setSwipeDragY(0);
    setSwipeDirection(direction);
    swipeAnimRef.current = setTimeout(() => {
      setSwipeDirection(null);
      swipeAnimRef.current = null;
    }, 350);
  };

  // ── Watch Later (bookmark button) ──
  // Same playlist the watch page uses: a private playlist literally named
  // "Watch Later", created on first use.
  const { data: myPlaylists = [], refetch: refetchPlaylists } = useMyPlaylists({ enabled: !!user });
  const watchLaterPlaylist = useMemo(
    () => myPlaylists.find((p) => p.name === WATCH_LATER_NAME),
    [myPlaylists],
  );
  const isInWatchLater = useMemo(
    () => (watchLaterPlaylist && currentVideo
      ? isVideoInPlaylist(watchLaterPlaylist, currentVideo.author, currentVideo.hivePermlink)
      : false),
    [watchLaterPlaylist, currentVideo],
  );
  const [watchLaterBusy, setWatchLaterBusy] = useState(false);

  const toggleWatchLater = useCallback(async () => {
    if (!user) { toast.error(t('shorts.watchLater.loginRequired')); return; }
    if (!currentVideo || watchLaterBusy) return;
    if (currentVideo.hivePostMissing) { toast.error(t('shorts.watchLater.cantSave')); return; }
    const { author, hivePermlink } = currentVideo;
    setWatchLaterBusy(true);
    try {
      if (isInWatchLater) {
        await removeFromPlaylist(watchLaterPlaylist.id, author, hivePermlink);
        toast.success(t('shorts.watchLater.removed'));
      } else if (watchLaterPlaylist) {
        await addToPlaylist(watchLaterPlaylist.id, author, hivePermlink, 0);
        toast.success(t('shorts.watchLater.saved'));
      } else {
        // First ever save — create the playlist and add in one go.
        await createPlaylistAndAdd(WATCH_LATER_NAME, 'private', generatePlaylistId(), author, hivePermlink);
        toast.success(t('shorts.watchLater.saved'));
      }
      // The playlist API is eventually consistent (it writes to Hive), so give it a
      // moment before refetching — same delay the watch page uses.
      setTimeout(() => {
        refetchPlaylists();
        queryClient.invalidateQueries({ queryKey: ['myPlaylists'] });
      }, 2000);
    } catch (err) {
      toast.error(t('shorts.watchLater.failed', { message: err.message || t('shorts.pleaseTryAgain') }));
    } finally {
      setWatchLaterBusy(false);
    }
  }, [user, currentVideo, watchLaterBusy, isInWatchLater, watchLaterPlaylist, refetchPlaylists, queryClient, t]);

  // ── Save an idea (its own dock) ──
  // An idea is no Hive post: it goes into playlists through the Save sheet and
  // is kept in the playlist's json_metadata (lib/playlistIdeas.js). The sheet
  // holds the idea it was opened for, whatever the feed does meanwhile.
  const [ideaToSave, setIdeaToSave] = useState(null);
  const ideaIdShown = currentVideo?._idea ? currentVideo.ideaId : null;
  const isIdeaSaved = useMemo(
    () => !!ideaIdShown && myPlaylists.some((p) => playlistHasIdea(p, ideaIdShown)),
    [myPlaylists, ideaIdShown],
  );
  const openIdeaSave = useCallback(() => {
    if (!user) { toast.error(t('playlists.loginToAdd')); return; }
    const vid = videos[currentIndex];
    if (!vid?._idea) return;
    try { playerRef.current?.pause?.(); } catch { /* not fatal */ }
    setIdeaToSave(vid);
  }, [user, videos, currentIndex, t, setIdeaToSave]);

  // Switch the shorts feed mode. Clears the ?v= param first: we replaceState it to
  // the short in view as you swipe, and the refetch would otherwise treat it as a
  // "shared video", prepend it and jump back to it — i.e. you'd land on the exact
  // short you just finished instead of the top of the new feed.
  const switchFeedMode = useCallback((mode) => {
    window.history.replaceState({}, '', window.location.pathname);
    setCurrentIndex(0);
    setPage(1);
    setHasMore(true);
    // A topic narrows the Ideas tab only; leaving it lets go of the topic.
    if (mode !== 'ideas') setIdeasTopic(null);
    setShortsFeedMode(mode);
  }, [setShortsFeedMode, setIdeasTopic]);

  // A topic picked from an idea's chip: the Ideas tab narrowed to it (a topic,
  // 'mine' for the viewer's interests, 'all' for all ideas), from its top.
  const pickIdeaTopic = useCallback((topic) => {
    const st = useAppStore.getState();
    if (st.shortsFeedMode === 'ideas' && activeIdeasTopic(st.ideasTopic, st.interests) === topic) return;
    switchFeedMode('ideas');
    setIdeasTopic(topic);
  }, [switchFeedMode, setIdeasTopic]);
  // What the Ideas tab says when the topic in use has nothing (left).
  const ideasTopicNone = ideasTopic === 'mine'
    ? t('shorts.ideas.noneForMine')
    : t('shorts.ideas.noneForTopic', { topic: t(`tags.labels.${ideasTopic}`, { defaultValue: ideasTopic }) });

  // The top bar's Shorts menu picks a tab while this feed is open (Nav.jsx).
  useEffect(() => {
    if (feedUser || isStoriesMode) return undefined;
    const onPick = (e) => {
      const mode = feedToSwitchTo(e.detail, useAppStore.getState().shortsFeedMode);
      if (mode) switchFeedMode(mode);
    };
    window.addEventListener(SHORTS_FEED_EVENT, onPick);
    return () => window.removeEventListener(SHORTS_FEED_EVENT, onPick);
  }, [feedUser, isStoriesMode, switchFeedMode]);

  // Find the nearest ready player index in a given direction, skipping up to `maxSkip` non-ready videos
  // 🚨 Both nav functions bail while a spot is on screen, and this is the ONLY place
  // that needs to say so: the wheel handler, the arrow keys, the on-screen arrows and
  // the touch swipe all funnel through these two. Guarding here rather than at each
  // call site is what stops the next surface that learns to navigate from quietly
  // reopening the hole.
  /* Swiping past a spot ENDS it. It does not queue behind it.
   *
   * A shorts feed is a swipe, and a card that refuses to move does not read as an ad
   * you have to watch, it reads as a broken feed: people swipe again, harder, and then
   * leave. Every other shorts product lets you flick past the ad, so anyone arriving
   * here already knows the gesture and expects it to work.
   *
   * The advertiser is not cheated by it. An impression completes only once enough of
   * the spot has actually played, so a spot swiped away after a second was never
   * billed. What they buy is attention; this only stops them buying the absence of an
   * alternative.
   */
  const endAdForNavigation = () => {
    if (!adPlaying) return;
    setShortsAd(null);
    setAdStarted(false);
    setAdSecondsLeft(0);
    // Deliberately NOT endShortsAd(): that reloads the short the spot interrupted,
    // which is the one being navigated away from. Clearing the spot lets the effect
    // that follows `currentIndex` load the short being moved TO instead.
  };

  const handlePrevious = () => {
    endAdForNavigation();
    if (currentIndex === 0) return;
    shortHistoryRef.current = [];
    triggerSwipeAnimation('down');
    setCurrentIndex(currentIndex - 1);
  };

  const handleNext = async () => {
    endAdForNavigation();
    if (currentIndex >= videos.length - 1) {
      if (hasMore && !loadingMoreRef.current) {
        await loadMoreVideos();
        triggerSwipeAnimation('up');
        setCurrentIndex(prev => prev + 1);
        return;
      }
      // End of the "My interests" feed. It's often short — a given topic just doesn't
      // have many recent shorts — so drop back to Discover instead of dead-ending on
      // the last one. Guarded on interestsMode, which flips false the moment we
      // switch, so this can't fire twice.
      if (interestsMode && !feedUser && !hasMore && !loadingMoreRef.current) {
        setFeedNote({ text: t('shorts.feed.interestsExhausted') });
        switchFeedMode('discover');
      }
      // Same for the Ideas tab once every unseen idea has been shown. Narrowed
      // to a topic (or the viewer's interests), it goes on with all ideas instead.
      if (ideasMode && !hasMore && !loadingMoreRef.current) {
        if (ideasTopic !== 'all') {
          setFeedNote({ text: ideasTopicNone });
          pickIdeaTopic('all');
        } else {
          setFeedNote({ text: t('shorts.ideas.exhausted') });
          switchFeedMode('discover');
        }
      }
      return;
    }
    shortHistoryRef.current = [];
    triggerSwipeAnimation('up');
    const nextIdx = currentIndex + 1;
    setCurrentIndex(nextIdx);

    // Prefetch more items before the end of the current page
    if (nextIdx >= videos.length - 7 && hasMore) {
      loadMoreVideos();
    }
  };
  handleNextRef.current = handleNext;

  // Straight to a short further down the feed (the side panel's Up next list).
  const jumpTo = (idx) => {
    if (idx === currentIndex || idx < 0 || idx >= videos.length) return;
    endAdForNavigation();
    shortHistoryRef.current = [];
    triggerSwipeAnimation(idx > currentIndex ? 'up' : 'down');
    setCurrentIndex(idx);
    if (idx >= videos.length - 7 && hasMore) loadMoreVideos();
  };

  // Keyboard navigation: ArrowUp = previous, ArrowDown = next
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore when typing in inputs or when comments panel is open or transitioning
      const active = document.activeElement;
      const tag = active?.tagName;
      const isEditable = active?.isContentEditable;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || isEditable) return;
      // Desktop keeps the comments open as a side panel — keyboard nav still works;
      // only block while the full-screen comments overlay is up (mobile).
      if ((showComments && window.innerWidth <= 768) || isTransitioning) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevious();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(Math.max(0, currentTimeRef.current - 5));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(Math.min(durationRef.current, currentTimeRef.current + 5));
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrevious, seekTo, togglePlayPause, toggleMute, showComments, isTransitioning]);

  /* Desktop: the scroll wheel navigates shorts, exactly like the Up/Down arrows
   * (scroll down = next, scroll up = previous). Attached to the video container only,
   * so scrolling the comments side-panel still scrolls the comments.
   *
   * A cooldown stops one wheel gesture from skipping several shorts. One flick of a
   * wheel, and every moment of a trackpad swipe, is dozens of events.
   *
   * 🚨 THE COOLDOWN LIVES IN A REF, and has to.
   *
   * It was a local inside this effect, and the effect depends on handleNext and
   * handlePrevious, which are rebuilt on every render. So advancing re-rendered,
   * re-ran the effect, and the replacement started with lock = false again — the
   * cooldown was thrown away between the events it existed to swallow, and one gesture
   * walked through five or ten shorts. A ref is the same value across every re-run,
   * which is the only thing that makes a cooldown mean anything here. */
  useEffect(() => {
    if (typeof window === 'undefined' || window.innerWidth <= 768) return;
    const el = videoContainerRef.current;
    if (!el) return;
    const onWheel = (e) => {
      if (Math.abs(e.deltaY) < 8) return; // ignore tiny trackpad jitter
      // A list open over the video (an idea's topic list) scrolls itself.
      if (e.target?.closest?.('[data-own-wheel]')) return;
      e.preventDefault();
      if (wheelLockRef.current || isTransitioning) return;
      wheelLockRef.current = true;
      if (e.deltaY > 0) handleNext();
      else handlePrevious();
      setTimeout(() => { wheelLockRef.current = false; }, 700);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [handleNext, handlePrevious, isTransitioning]);

  // Local handler for the hidden focusable element (helps capture on mobile)
  const handleKeyDownCapture = (e) => {
    const active = document.activeElement;
    const tag = active?.tagName;
    const isEditable = active?.isContentEditable;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || isEditable) return;
    if (showComments || isTransitioning) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleNext();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      handlePrevious();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekTo(Math.max(0, currentTimeRef.current - 5));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekTo(Math.min(durationRef.current, currentTimeRef.current + 5));
    } else if (e.key === ' ') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === 'm' || e.key === 'M') {
      toggleMute();
    }
  };

  /* ---------- TOUCH/SWIPE HANDLERS FOR MOBILE ---------- */

  const onTouchStart = (e) => {
    // Don't handle swipe if comments panel is open
    if (showComments) return;
    setTouchEnd(null);
    const startY = e.targetTouches[0].clientY;
    setTouchStart(startY);
    touchStartYRef.current = startY; // Synchronous mirror for reliable gesture detection
    gestureHandledRef.current = false;
    // Start long-press timer (500ms)
    longPressTimerRef.current = setTimeout(() => {
      gestureHandledRef.current = true;
      toggleMute();
    }, 500);
    // attempt to focus the hidden keyboard capture so mobile hardware keyboards send events
    try {
      keyboardRef.current?.focus?.();
    } catch (err) {
      // ignore
    }
  };

  const onTouchMove = (e) => {
    // A spot no longer blocks the gesture, so the card tracks the finger during one
    // exactly as it does anywhere else. Only the comment sheet still swallows it,
    // because there the vertical drag belongs to the sheet.
    if (showComments) return;
    const y = e.targetTouches[0].clientY;
    setTouchEnd(y);
    // Live drag: clamp to ±120px for visual feedback
    if (touchStart != null) {
      const delta = y - touchStart;
      setSwipeDragY(Math.max(-120, Math.min(120, delta)));
    }
    // Cancel long press if finger is moving
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const onTouchEnd = async (e) => {
    // Prevent browser from synthesizing a click event after touch
    if (e?.preventDefault) e.preventDefault();
    // Guard: mark recent touch so handleOverlayClick skips any synthetic click
    recentTouchRef.current = true;
    setTimeout(() => { recentTouchRef.current = false; }, 400);
    setSwipeDragY(0);
    // Cancel long-press timer
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    // Compute swipe distance from refs/event (not state, which may be stale on fast swipes)
    const startY = touchStartYRef.current;
    const endY = e.changedTouches?.[0]?.clientY;
    const distance = startY != null && endY != null ? startY - endY : 0;
    const wasSwipe = Math.abs(distance) > minSwipeDistance;

    if (startY != null && endY != null && !showComments && !isTransitioning) {
      // `|| interestsMode` so a swipe at the END of the interests feed still reaches
      // handleNext, which is what triggers the automatic fall-back to Discover.
      // The Ideas tab falls back the same way.
      if (distance > minSwipeDistance && (currentIndex < videos.length - 1 || hasMore || interestsMode || ideasMode)) {
        setIsTransitioning(true);
        await handleNext();
        setTimeout(() => setIsTransitioning(false), 350);
      } else if (distance < -minSwipeDistance && currentIndex > 0) {
        setIsTransitioning(true);
        handlePrevious();
        setTimeout(() => setIsTransitioning(false), 350);
      }
    }

    // Reset touch state
    setTouchStart(null);
    setTouchEnd(null);
    touchStartYRef.current = null;

    // Gesture tap detection — only if it wasn't a swipe or long press
    if (wasSwipe || gestureHandledRef.current) return;

    // When comments panel is open, allow simple play/pause but skip double-tap gestures
    if (showComments) {
      togglePlayPause();
      return;
    }

    tapCountRef.current += 1;
    if (tapCountRef.current === 1) {
      tapTimerRef.current = setTimeout(() => {
        if (tapCountRef.current === 1) {
          togglePlayPause();
        }
        tapCountRef.current = 0;
      }, 300);
    } else if (tapCountRef.current >= 2) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      tapCountRef.current = 0;
      quickUpvote();
    }
  };

  const formatNumber = (num) =>
    num >= 1000 ? (num / 1000).toFixed(1) + 'K' : num?.toString() || '0';

  // Payouts are HBD (dollar) values; guests and warm-up accounts see HIVE.
  const { label: rewardLabel } = useRewardDisplay();
  const formatPayout = (payout) => {
    const num = parseFloat(payout);
    return rewardLabel(Number.isFinite(num) ? num : 0);
  };

  // Calculate which videos to preload — memoized to prevent cleanup effect from running on every render
  const preloadedIndices = useMemo(() => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
    const preloadRange = { before: 1, after: isMobile ? 4 : 4 };
    const indices = [];
    for (let i = Math.max(0, currentIndex - preloadRange.before); i <= Math.min(videos.length - 1, currentIndex + preloadRange.after); i++) {
      indices.push(i);
    }
    return indices;
  }, [currentIndex, videos.length]);

  // Prefetch API metadata + HLS manifest for upcoming videos (lightweight fetch, no <video> needed)
  // iOS only allows one active <video> — so we prefetch to warm the browser cache instead.
  const prefetchVideo = useCallback((videoId, videoAuthor, videoPermlink) => {
    if (prefetchedSourcesRef.current.has(videoId) || prefetchingRef.current.has(videoId)) return;
    if (!videoAuthor || !videoPermlink) return; // nothing the player API could resolve
    prefetchingRef.current.add(videoId);
    const api = sdkApiRef.current;
    api.fetchSource(videoAuthor, videoPermlink).then(source => {
      prefetchedSourcesRef.current.set(videoId, source);
      prefetchingRef.current.delete(videoId);
      // Also prefetch the HLS manifest itself to warm CDN + browser cache
      api.prefetchManifest(source.url).catch(() => {});
      console.log(`[VideoShort] Prefetched source for ${videoId}`);
    }).catch(err => {
      prefetchingRef.current.delete(videoId);
      console.error(`[VideoShort] Prefetch failed for ${videoId}:`, err);
    });
  }, []);

  // One-time setup: attach a persistent Player to the <video> element when it mounts.
  // The Player is reused across all videos — only load() is called on each swipe.
  const setupVideoElement = useCallback((element) => {
    if (!element || videoElRef.current === element) return;
    videoElRef.current = element;

    // Destroy old player if switching elements (shouldn't happen with stable key)
    if (playerRef.current && !playerRef.current.destroyed) {
      playerRef.current.destroy();
    }

    const player = new Player({
      apiBase: getPlayerUrl(),
      muted: true,
      loop: playbackModeRef.current === 'auto-replay',
      poster: false,
      debug: false,
      // Don't keep the whole played short in memory (see page/Watch.jsx).
      hlsConfig: withGatewayFallback({ backBufferLength: 30 }),
    });

    player.attach(element);
    playerRef.current = player;

    // Subscribe to SDK events — these persist for the lifetime of the player.
    // All handlers use refs (videosRef, currentIndexRef) to get current state.
    player.on('ready', ({ isVertical, width, height }) => {
      const currentVid = videosRef.current[currentIndexRef.current];
      const videoId = currentVid?.id;
      console.log(`[VideoShort SDK] Player ready: ${videoId}, ${width}x${height}, vertical=${isVertical}`);

      // Apply orientation styles to the video element
      if (isVertical) {
        element.style.position = 'absolute';
        element.style.top = '0';
        element.style.left = '50%';
        element.style.transform = 'translateX(-50%)';
        element.style.width = 'auto';
        element.style.height = '100%';
        element.style.aspectRatio = '9 / 16';
      } else {
        element.style.position = 'absolute';
        element.style.top = '50%';
        element.style.left = '0';
        element.style.transform = 'translateY(-50%)';
        element.style.width = '100%';
        element.style.height = 'auto';
        element.style.aspectRatio = '16 / 9';
      }

      // Mark this player as ready
      if (videoId) {
        readyPlayers.current.add(videoId);
        setReadyPlayerIds(prev => {
          if (prev.has(videoId)) return prev;
          const next = new Set(prev);
          next.add(videoId);
          return next;
        });
      }
      setFirstPlayerReady(true);

      // If this is the pending video, play it now
      if (videoId && pendingPlayRef.current === videoId) {
        console.log(`[VideoShort SDK] Player ready - now playing: ${videoId}`);
        pendingPlayRef.current = null;
        playPlayerWithMuteSync(player);
      }
    });

    player.on('timeupdate', ({ currentTime, duration, paused }) => {
      if (isScrubbingRef.current || duration <= 0) return;

      currentTimeRef.current = currentTime || 0;
      durationRef.current = duration;
      updateProgressBar();
      setIsPlaying(!paused);

      // A spot has painted its first frame — the cover can come off. Read through a
      // ref because this listener is registered once at player setup and would
      // otherwise close over the state as it was then.
      if (adPlayingRef.current && currentTime > 0) setAdStarted(true);

      // Watch-duration heartbeat while genuinely playing (throttled to beatMs;
      // the server measures the real wall-clock gap between beats + which part
      // of the timeline was watched, for the heatmap).
      // The player keeps firing these while the tab is hidden, so visibility is
      // checked here rather than inferred from playback.
      const W = shortWatchRef.current;
      if (!paused && shortVisibleRef.current && W.sid && Date.now() - W.lastBeatAt >= W.beatMs) {
        shortWatchBeat(shortWatchRef, currentTime);
      }

      // Auto-swipe: trigger swipe when near end of video
      if (playbackModeRef.current === 'auto-swipe' && !autoSwipeTriggeredRef.current) {
        const remaining = duration - currentTime;
        if (remaining <= 0.25) {
          autoSwipeTriggeredRef.current = true;
          handleNextRef.current();
        }
      }
      // None mode: pause video near end and show replay button
      if (playbackModeRef.current === 'none' && !autoSwipeTriggeredRef.current) {
        const remaining = duration - currentTime;
        if (remaining <= 0.3 && remaining >= 0) {
          autoSwipeTriggeredRef.current = true;
          player.pause();
          setVideoEnded(true);
          setIsPlaying(false);
        }
      }
    });

    player.on('play', () => {
      setIsPlaying(true);
      setAutoplayBlocked(false);
      // Open a watch-duration session the moment the active short starts playing
      // (non-polluting — tracks duration without incrementing the view counter).
      startShortWatch(videosRef.current[currentIndexRef.current], shortWatchRef, durationRef.current, currentTimeRef.current);
    });

    player.on('pause', () => {
      setIsPlaying(false);
      // Final measured beat up to the pause point.
      shortWatchBeat(shortWatchRef, currentTimeRef.current);
    });

    player.on('ended', () => {
      /* 🚨 A SPOT THAT REACHES ITS END IS OVER, whatever the clock still says.
       *
       * Checked BEFORE the watch beat, because these seconds are an ad and must not be
       * credited as time spent on the short underneath it.
       *
       * The countdown deliberately stays as the floor rather than being replaced by
       * this: a missed `ended` would strand a viewer on a finished spot, and that risk
       * is why the timer exists. This only ever ends a spot EARLY, when the creative
       * is shorter than the seconds booked — which is the normal case, since an
       * advertiser books whole seconds and an encoder produces what it produces. */
      if (adPlayingRef.current) {
        endShortsAdRef.current?.();
        return;
      }
      // Capture the tail of the watched short.
      shortWatchBeat(shortWatchRef, currentTimeRef.current);
      if (playbackModeRef.current === 'none') {
        setVideoEnded(true);
        setIsPlaying(false);
      }
    });

    player.on('error', ({ message, fatal }) => {
      // Only log fatal errors — non-fatal ones (like bufferStalledError) are recovered automatically by hls.js
      if (fatal) {
        console.error(`[VideoShort SDK] Fatal error: ${message}`);
      }
    });

    // Load the first video (not an expired story: its screen stands in for it)
    const currentVid = videosRef.current[currentIndexRef.current];
    if (currentVid && !isExpiredStory(currentVid)) {
      pendingPlayRef.current = currentVid.id;
      const cachedSource = currentVid._idea ? { url: currentVid.manifestUrl } : prefetchedSourcesRef.current.get(currentVid.id);
      if (cachedSource) {
        player.load(cachedSource).catch(err => {
          console.error(`[VideoShort SDK] Failed to load initial video:`, err);
        });
      } else {
        player.load(`${currentVid.author}/${currentVid.permlink}`).catch(err => {
          console.error(`[VideoShort SDK] Failed to load initial video:`, err);
        });
      }
    }
  }, []);

  // (Prefetch effect is below, after chainPreloadEntries declaration)

  // Populate chain preload data for instant navigation
  useEffect(() => {
    const cv = videos[currentIndex];
    if (cv?.reactionChain) {
      for (const step of cv.reactionChain) {
        if (step.shortPermlink && !step.isRoot) {
          chainPreloadDataRef.current.set(`${step.author}-${step.shortPermlink}`, {
            author: step.author,
            permlink: step.shortPermlink,
            hivePermlink: step.permlink,
            title: step.title || '',
            thumbnail: step.thumbnail || null,
          });
        }
      }
    }
    if (cv?.childReactions) {
      for (const child of cv.childReactions) {
        if (child.shortPermlink) {
          chainPreloadDataRef.current.set(`${child.author}-${child.shortPermlink}`, {
            author: child.author,
            permlink: child.shortPermlink,
            hivePermlink: child.permlink,
            title: child.title || '',
            thumbnail: child.thumbnail || null,
          });
        }
      }
    }
  }, [videos, currentIndex]);

  // Compute chain preload entries for player pre-warming
  const chainPreloadEntries = useMemo(() => {
    const cv = videos[currentIndex];
    const entries = [];
    const seen = new Set(videos.map(v => v.id));

    if (cv?.reactionChain) {
      for (const step of cv.reactionChain) {
        if (step.shortPermlink && !step.isRoot) {
          const id = `${step.author}-${step.shortPermlink}`;
          if (!seen.has(id)) {
            seen.add(id);
            entries.push({ id, author: step.author, permlink: step.shortPermlink });
          }
        }
      }
    }
    if (cv?.childReactions) {
      for (const child of cv.childReactions) {
        if (child.shortPermlink) {
          const id = `${child.author}-${child.shortPermlink}`;
          if (!seen.has(id)) {
            seen.add(id);
            entries.push({ id, author: child.author, permlink: child.shortPermlink });
          }
        }
      }
    }

    return entries;
  }, [videos, currentIndex]);

  // Prefetch upcoming videos when currentIndex changes
  useEffect(() => {
    const prefetchIdx = (idx) => {
      if (idx === currentIndex) return; // Current video gets a real player, not just prefetch
      const video = videos[idx];
      if (video?._idea) {
        // Its source is a plain url; warming the playlist is all there is to do.
        if (!prefetchedSourcesRef.current.has(video.id)) {
          prefetchedSourcesRef.current.set(video.id, { url: video.manifestUrl });
          sdkApiRef.current.prefetchManifest(video.manifestUrl).catch(() => {});
        }
        return;
      }
      if (video) prefetchVideo(video.id, video.author, video.permlink);
    };

    // The very next video is never held back. It is the one a viewer can reach with
    // a single swipe, sometimes before the current one has even started, so it is
    // worth the one extra request it costs alongside the current video.
    prefetchIdx(currentIndex + 1);

    const run = () => {
      preloadedIndices.forEach(prefetchIdx);
      // Also prefetch chain entries
      chainPreloadEntries.forEach(entry => {
        prefetchVideo(entry.id, entry.author, entry.permlink);
      });
    };

    // The REST of the window waits for the first player. On a cold load all of it
    // fired at once and put five more /api/embed + manifest fetches on the wire
    // beside the one video the viewer is actually waiting for, all against the same
    // two hosts. Nothing is dropped, it just stops competing with the video on
    // screen. prefetchVideo() de-dupes, so the next video is not fetched twice.
    if (firstPlayerReady) {
      run();
      return undefined;
    }
    // ...but only for so long. A first video that never reports ready must not
    // suppress prefetching for the rest of the session, so start anyway once the
    // page has had its grace period. Measured from first mount, not from this
    // effect: `videos` changes identity as the feed enriches, and a timer keyed to
    // that would be cancelled and restarted forever without ever firing.
    if (prefetchGraceStartRef.current == null) prefetchGraceStartRef.current = Date.now();
    const waited = Date.now() - prefetchGraceStartRef.current;
    const timer = setTimeout(run, Math.max(0, PREFETCH_GRACE_MS - waited));
    return () => clearTimeout(timer);
  }, [currentIndex, preloadedIndices, videos, chainPreloadEntries, prefetchVideo, firstPlayerReady]);

  // Clean up stale prefetch caches for videos far out of range
  useEffect(() => {
    const keepIds = new Set(preloadedIndices.map(idx => videos[idx]?.id).filter(Boolean));
    chainPreloadEntries.forEach(e => keepIds.add(e.id));
    for (const id of prefetchedSourcesRef.current.keys()) {
      if (!keepIds.has(id)) {
        prefetchedSourcesRef.current.delete(id);
      }
    }
  }, [preloadedIndices, videos, chainPreloadEntries]);

  const handleProfileNavigation = (username) => {
    navigate(`/@${username}`);
  };

  /* ---------- RENDER ---------- */

  if (loading && videos.length === 0) {
    return (
      <div className="short-main no-bottom-bar">
        <ShortsLoadingScreen />
      </div>
    );
  }

  // Show "Loading shorts..." overlay until the first player is ready
  const showInitialLoadingOverlay = !firstPlayerReady && videos.length > 0;

  if (error && videos.length === 0) {
    return (
      <div className="short-main no-bottom-bar">
        <div className="errorState">
          <EmptyState
            icon="error"
            title={t('shorts.feed.loadError', { error })}
            action={(
              <Button variant="inverse" icon="refresh" onClick={() => window.location.reload()}>
                {t('common.actions.retry')}
              </Button>
            )}
          />
        </div>
      </div>
    );
  }

  if (!currentVideo) {
    // The Ideas tab is empty once every idea has been seen: say so, and the way back.
    if (ideasMode) {
      return (
        <div className="short-main no-bottom-bar">
          <div className="emptyState shortsInterestsEmpty">
            <EmptyState
              icon="lightbulb"
              title={ideasTopic !== 'all' ? ideasTopicNone : t('shorts.ideas.allSeen')}
              action={ideasTopic !== 'all' ? (
                <Button variant="inverse" next onClick={() => pickIdeaTopic('all')}>
                  {t('shorts.ideas.allTopics')}
                </Button>
              ) : (
                <Button variant="inverse" next onClick={() => switchFeedMode('discover')}>
                  {t('shorts.feed.switchToDiscover')}
                </Button>
              )}
            />
          </div>
        </div>
      );
    }
    // "My interests" can legitimately come back empty (nothing recent matches the
    // user's topics), so say so and offer a way back, rather than a bare dead end.
    if (interestsMode && !feedUser) {
      return (
        <div className="short-main no-bottom-bar">
          <div className="emptyState shortsInterestsEmpty">
            <EmptyState
              icon="interests"
              title={t('shorts.feed.noInterestMatches')}
              action={(
                <Button variant="inverse" next onClick={() => switchFeedMode('discover')}>
                  {t('shorts.feed.switchToDiscover')}
                </Button>
              )}
            />
          </div>
        </div>
      );
    }
    return (
      <div className="short-main no-bottom-bar">
        <div className="emptyState">
          <EmptyState icon="smart_display" title={t('shorts.feed.empty')} />
        </div>
      </div>
    );
  }

  const isOwnShort = !!(user && currentVideo.author && user.toLowerCase() === currentVideo.author.toLowerCase());
  // An idea has no discussion: the desktop panel shows Up next while one is on.
  const sideTabShown = currentVideo._idea ? 'next' : sideTab;
  const prevVideo = currentIndex > 0 ? videos[currentIndex - 1] : null;
  const isReportedShort = isReported('short', `${currentVideo.author}/${currentVideo.permlink}`);
  const openReport = (e) => {
    e.stopPropagation();
    setReportTarget({ type: 'short', author: currentVideo.author, permlink: currentVideo.permlink });
    setIsReportOpen(true);
  };
  const playbackModeIcon = playbackMode === 'auto-replay' ? 'replay' : playbackMode === 'auto-swipe' ? 'swipe_up' : 'touch_app';
  const formatDuration = (sec) => `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, '0')}`;

  // Discover / My interests. Touch events are stopped so tapping it never
  // registers as a swipe.
  const feedSwitch = !feedUser && !isStoriesMode ? (
    <div
      className="shortsFeedSwitch"
      role="tablist"
      aria-label={t('shorts.feed.ariaLabel')}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        role="tab"
        aria-selected={shortsFeedMode !== 'interests' && shortsFeedMode !== 'ideas'}
        className={shortsFeedMode !== 'interests' && shortsFeedMode !== 'ideas' ? 'active' : ''}
        onClick={(e) => { e.stopPropagation(); switchFeedMode('discover'); }}
      >
        {t('shorts.feed.discover')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={shortsFeedMode === 'interests'}
        className={shortsFeedMode === 'interests' ? 'active' : ''}
        onClick={(e) => {
          e.stopPropagation();
          if (!hasInterests) {
            toast.error(t('shorts.feed.noInterests'), {
              // Straight to the Feed tab of Settings, where the interests are.
              action: { label: t('common.nav.settings'), onClick: () => { if (!openSettings('feed')) navigate(settingsPath('feed')); } },
            });
            return;
          }
          switchFeedMode('interests');
        }}
        title={hasInterests ? t('shorts.feed.interestsTitle') : t('shorts.feed.pickInterestsFirst')}
      >
        {t('shorts.feed.myInterests')}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={shortsFeedMode === 'ideas'}
        className={shortsFeedMode === 'ideas' ? 'active' : ''}
        onClick={(e) => { e.stopPropagation(); switchFeedMode('ideas'); }}
        title={t('shorts.feed.ideasTitle')}
      >
        {t('shorts.feed.ideas')}
      </button>
    </div>
  ) : null;

  // The scrubbable progress line (refs: updated straight from the player).
  const progressBar = (
    <div
      className="videoProgressBar"
      ref={progressBarRef}
      onMouseDown={handleProgressMouseDown}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => { e.stopPropagation(); setIsScrubbing(true); isScrubbingRef.current = true; handleProgressBarInteraction(e.touches[0]); }}
      onTouchMove={(e) => { e.stopPropagation(); if (isScrubbingRef.current) handleProgressBarInteraction(e.touches[0]); }}
      onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); setIsScrubbing(false); isScrubbingRef.current = false; }}
    >
      <div className="videoProgressFill" ref={progressFillRef} style={{ width: '0%' }} />
      <div className="videoProgressHandle" ref={progressHandleRef} style={{ left: '0%' }} />
    </div>
  );

  return (
    <>
    <FocusBackdropProvider value={currentVideo?.thumbnailUrl || null}>
    <div className={`short-main${shortsCommentBar ? '' : ' no-bottom-bar'}${adPlaying ? ' ad-playing' : ''}${commentsVisible ? ' with-comments' : ''}${showPeek ? ' has-peek' : ''}${isStoryView ? ' is-story-view' : ''}${currentVideo._idea ? ' is-idea' : ''}`}>
      <div className="landscape-block"
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onTouchStart={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
      >
        <Icon name="screen_rotation" size={28} />
        <p>{t('shorts.rotateDevice')}</p>
      </div>
      <AmbientGlow getVideoEl={() => videoElRef.current} glowMode={simple ? 'off' : glowMode} />

      {/* Browser-tab title for the short currently in view (RouteTitle skips
          /shorts so it doesn't fight us for the <title> tag). */}
      <Helmet>
        <title>
          {(currentVideo?.heading || currentVideo?.title)
            ? `3S | ${currentVideo.heading || currentVideo.title}`
            : currentVideo?.author
              ? t('shorts.pageTitle.byAuthor', { author: currentVideo.author })
              : t('shorts.pageTitle.default')}
        </title>
      </Helmet>

      <div
        tabIndex={-1}
        ref={keyboardRef}
        onKeyDown={handleKeyDownCapture}
        className="keyboard-capture"
        aria-hidden="true"
      />
      <h1 className="v2-sr">{t('common.nav.shorts')}</h1>
      {/* Desktop row over the player (18a): no bar of its own any more (owner
          2026-11-12), just whose shorts these are (a creator's feed) and the
          feed switch on the right. The stories view has its own bar instead. */}
      {isDeskLayout && !isStoriesMode && (
        <div className="shortsStrip">
          {feedUser && (
            <Link to={`/@${feedUser}`} className="shortsStrip__who">
              <HiveAvatar username={feedUser} size={null} alt="" imgClassName="shortsStrip__avatar" />
              <span><b>@{feedUser}</b> <span className="shortsStrip__muted">· {t('common.nav.shorts')}</span></span>
            </Link>
          )}
          <span className="shortsStrip__space" />
          {feedSwitch}
        </div>
      )}
      <div className={`videoWrapper ${commentsVisible ? 'with-comments' : ''}`}>

        {/* NAVIGATION (desktop): the previous short as a small tile, then up / down.
            Left of the player, as in the v2 Shorts layout (18a). Hidden on phones,
            where you swipe. */}
        <div className="navigationArrows">
          {prevVideo && (
            <button type="button" className="shortsPrevTile" onClick={handlePrevious} aria-label={t('player.playlist.previous')}>
              <span className="shortsPrevTile__thumb">
                {prevVideo.thumbnailUrl && <img src={prevVideo.thumbnailUrl} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              </span>
              <span className="shortsPrevTile__label">{t('player.reactions.previous')}</span>
            </button>
          )}
          <IconButton
            className="navButton"
            icon="keyboard_arrow_up"
            label={t('player.playlist.previous')}
            size={44}
            round
            onClick={handlePrevious}
            disabled={currentIndex === 0}
          />
          <IconButton
            className="navButton"
            icon={loading && currentIndex === videos.length - 1
              ? <Icon name="progress_activity" size={20} className="v2-spin" />
              : 'keyboard_arrow_down'}
            label={t('player.playlist.next')}
            size={44}
            round
            onClick={handleNext}
            disabled={currentIndex === videos.length - 1 && !hasMore}
          />
        </div>

        {/* VIDEO */}
        <div
          className={`videoContainer${swipeDirection ? ` swipe-${swipeDirection}` : ''}`}
          ref={videoContainerRef}
          style={swipeDragY && !swipeDirection ? { transform: `translateY(${swipeDragY * 0.6}px)`, transition: 'none' } : undefined}
        >
          {/* Single SDK video player: only the current video gets a <video> element.
              Upcoming videos are prefetched (API + manifest) so they load fast on swipe.
              iOS only allows one active <video> at a time. */}
          {SHORTS_ADS_ENABLED && shortsAd && (
            <ShortsAdOverlay
              brand={shortsAd.brand}
              secondsLeft={adSecondsLeft}
              loading={!adStarted}
            />
          )}
          {currentVideo && (
            <video
              key="shorts-player"
              id="shorts-player"
              ref={setupVideoElement}
              // The feed already handed us this short's thumbnail, so paint it while
              // the manifest and first segments are still in flight. Before this the
              // wait was a black screen with "Loading shorts..." on it, twice: once
              // for the feed, then again for the player.
              //
              // FIRST LOAD ONLY. Once a player has been ready once, the element keeps
              // showing the previous short until the next one decodes, and a poster
              // turns that into a visible thumbnail flash on every swipe: a change
              // to the swipe feel that this was never meant to make.
              poster={!firstPlayerReady ? (currentVideo.thumbnailUrl || undefined) : undefined}
              autoPlay
              playsInline
              webkit-playsinline=""
              muted
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                pointerEvents: 'none',
                zIndex: 2,
                background: 'var(--media-black)',
              }}
            />
          )}

          {/* Tap-to-play fallback when iOS blocks autoplay (Low Power Mode, etc.) */}
          {autoplayBlocked && currentVideo && (
            <div
              className="autoplayBlocked"
              onClick={(e) => {
                e.stopPropagation();
                const player = playerRef.current;
                if (player && !player.destroyed) {
                  player.setMuted(true);
                  player.play().then(() => {
                    if (!player.destroyed) player.setMuted(isMutedRef.current);
                    setAutoplayBlocked(false);
                    setIsPlaying(true);
                  }).catch(() => {});
                }
              }}
            >
              <span className="autoplayBlocked__btn">
                <Icon name="play_arrow" size={40} fill />
              </span>
            </div>
          )}

          {/* Full "Loading shorts..." overlay for the very first video until its player is ready */}
          {/* Only when there is nothing else to look at. With the short's own
              thumbnail painted underneath (see the poster above), a second
              "Loading shorts..." over it is just the same wait announced twice. */}
          {showInitialLoadingOverlay && !currentVideo?.thumbnailUrl && !storyExpired && (
            <ShortsLoadingScreen overlay />
          )}

          {/* A 24h story past its time: said here instead of playing it. Above the
              gesture layer, but click-through except for its button, so swiping on
              to the next short still works. */}
          {storyExpired && (
            <div className="storyExpiredScreen">
              <div className="storyExpiredCard">
                <Icon name="hourglass_bottom" size={28} className="storyExpiredIcon" />
                <p className="storyExpiredTitle">{t('shorts.storyExpired.title')}</p>
                <p className="storyExpiredBody">{t('shorts.storyExpired.body')}</p>
                {(currentIndex < videos.length - 1 || hasMore) && (
                  <button type="button" className="storyExpiredNext" onClick={(e) => { e.stopPropagation(); handleNext(); }}>
                    <span>{t('shorts.storyExpired.next')}</span>
                    <Icon name="arrow_forward" size={16} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Chain preload videos are prefetched via API + manifest only (no <video> elements) */}

          {/* Transparent overlay for gestures */}
          <div
            className="videoOverlay"
            onClick={handleOverlayClick}
            onMouseDown={handleOverlayMouseDown}
            onMouseUp={handleOverlayMouseUp}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            {/* Play/Pause icon (long press feedback) */}
            <div className={`playPauseIcon ${showPlayPauseIcon ? 'visible' : ''}`}>
              <Icon name={isPlaying ? 'pause' : 'play_arrow'} size={44} fill />
            </div>
            {/* Mute/Unmute icon (single tap feedback) */}
            <div className={`playPauseIcon ${showMuteIcon ? 'visible' : ''}`}>
              <Icon name={(isMuted || unmutePending) ? 'volume_off' : 'volume_up'} size={44} fill />
            </div>
            {/* Heart animation (double tap feedback) */}
            <div className={`heartAnimation ${showHeartAnimation ? 'visible' : ''}`}>
              <Icon name="favorite" size={80} fill />
            </div>

            {/* Feed switcher (Discover / My interests): on the video on phones; on
                desktop it sits in the strip above the player (18a). Main feed only:
                a creator's shorts (?user=…) and the stories view keep their own feeds. */}
            {!isDeskLayout && feedSwitch}
            {feedNote && (
              <div className={`shortsFeedNote${feedNote.icon ? ` has-icon is-${feedNote.tone || 'muted'}` : ''}`} role="status">
                {feedNote.icon && <Icon name={feedNote.icon} size={18} />}
                <span>{feedNote.text}</span>
              </div>
            )}

            {/* An idea short: the interest it was made for, under the controls
                on the right; a tap lists the topics to narrow the Ideas tab. */}
            {currentVideo._idea && (
              <IdeaInterestChip
                interests={currentVideo.interests}
                prefer={ideasMode && ideasTopic !== 'mine' && ideasTopic !== 'all' ? [ideasTopic] : (myInterests || [])}
                active={ideasMode ? ideasTopic : undefined}
                mine={hasInterests}
                onPick={pickIdeaTopic}
                sheet={!isDeskLayout}
              />
            )}

            {/* Top-right controls on the video: subtitles, playback options
                (playback mode and ambient light, 45b), mute. Touch events stop here so
                a tap never registers as a swipe; touchend opens/toggles directly
                (and preventDefault stops the click that would follow). */}
            {!isStoryView && (
              <div className={`shortsTopControls${isStoriesMode ? ' stories-mode' : ''}`}>
                {subtitleLanguages && subtitleLanguages.length > 0 && (
                  <button
                    type="button"
                    className={`shortsTopBtn subtitleIndicator${selectedSubtitleLang ? ' active' : ''}`}
                    ref={subtitleMenuRef}
                    aria-label={t('player.subtitles.title')}
                    title={t('player.subtitles.title')}
                    aria-haspopup="menu"
                    aria-expanded={subtitleMenuOpen}
                    onClick={(e) => { e.stopPropagation(); openSubtitleMenu(); }}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); openSubtitleMenu(); }}
                  >
                    <Icon name={selectedSubtitleLang ? 'closed_caption' : 'closed_caption_disabled'} size={20} fill={!!selectedSubtitleLang} />
                  </button>
                )}
                <button
                  type="button"
                  className={`shortsTopBtn playbackModeIndicator${tuneMenuOpen ? ' active' : ''}`}
                  ref={tuneBtnRef}
                  aria-label={t('shorts.playbackMode.options')}
                  title={t('shorts.playbackMode.options')}
                  aria-haspopup="menu"
                  aria-expanded={tuneMenuOpen}
                  onClick={(e) => { e.stopPropagation(); openTuneMenu(); }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); openTuneMenu(); }}
                >
                  <Icon name={playbackModeIcon} size={20} />
                </button>
                <button
                  type="button"
                  className="shortsTopBtn muteIndicator"
                  aria-label={(isMuted || unmutePending) ? t('player.controls.unmute') : t('player.controls.mute')}
                  title={(isMuted || unmutePending) ? t('player.controls.unmute') : t('player.controls.mute')}
                  onClick={(e) => { e.stopPropagation(); toggleMute(); }}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => { e.stopPropagation(); e.preventDefault(); toggleMute(); }}
                >
                  <Icon name={(isMuted || unmutePending) ? 'volume_off' : 'volume_up'} size={20} />
                </button>
              </div>
            )}
            {/* Playback mode fading text indicator */}
            <div className={`modeIndicatorText ${showModeIndicator ? 'visible' : ''}`}>
              <Icon name={playbackModeIcon} size={16} />
              {playbackMode === 'auto-replay' ? t('shorts.playbackMode.autoReplay') :
               playbackMode === 'auto-swipe' ? t('shorts.playbackMode.autoSwipe') :
               t('shorts.playbackMode.manual')}
            </div>
            {/* Replay button for 'none' mode when video ends */}
            {videoEnded && playbackMode === 'none' && (
              <div className="replayOverlay"
                onClick={(e) => {
                  e.stopPropagation();
                  setVideoEnded(false);
                  sendCommand('seek', { time: 0 });
                  setTimeout(() => sendCommand('play'), 100);
                }}
                onTouchEnd={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setVideoEnded(false);
                  sendCommand('seek', { time: 0 });
                  setTimeout(() => sendCommand('play'), 100);
                }}
              >
                <span className="replayOverlay__btn"><Icon name="replay" size={36} /></span>
              </div>
            )}
          </div>

          {/* Phones (18a): the discussion at the foot of the short, its newest
              comment and the count. Tap for the sheet. */}
          {showPeek && (() => {
            const latest = sortedComments[0];
            const latestAuthor = latest ? (typeof latest.author === 'string' ? latest.author : latest.author?.username || '') : '';
            const latestText = latest ? plainCommentText(latest.body) : '';
            return (
              <button
                type="button"
                className="shortsPeek"
                onClick={(e) => { e.stopPropagation(); handleToggleComments(); }}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                aria-label={t('shorts.comments.title')}
              >
                <Icon name="chat_bubble" size={20} />
                <span className="shortsPeek__text">
                  {latest && latestText ? (
                    <>
                      <span className="shortsPeek__meta">{latestAuthor.replace(/^@/, '')}{latest.timeAgo ? ` · ${latest.timeAgo}` : ''}</span>
                      <span className="shortsPeek__line">{latestText}</span>
                    </>
                  ) : (
                    <span className="shortsPeek__line">
                      {currentVideo.hivePostMissing ? t('shorts.comments.unavailable') : t('shorts.comments.addPlaceholder')}
                    </span>
                  )}
                </span>
                <span className="shortsPeek__count">{formatNumber(currentVideo.stats.comments || 0)}</span>
              </button>
            );
          })()}

          {/* Progress bar. Watching a story on a phone (30a), it is the current one of
              the story segments across the top, under the creator. */}
          {isStoryView ? (
            <div
              className="storyHead"
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
            >
              <div className="storyHead__segs">
                {videos.map((v, i) => (i === currentIndex
                  ? <div key={v.id || i} className="storyHead__seg is-current">{progressBar}</div>
                  : <span key={v.id || i} className={`storyHead__seg${i < currentIndex ? ' is-done' : ''}`} />))}
              </div>
              <div className="storyHead__row">
                <Link to={`/@${currentVideo.author}`} className="storyHead__who">
                  <HiveAvatar username={currentVideo.author} size={null} alt="" imgClassName="storyHead__avatar" />
                  <span className="storyHead__names">
                    <b>{isOwnShort ? t('shorts.stories.you') : currentVideo.author}</b>
                    {currentVideo.timeAgo && !String(currentVideo.timeAgo).includes('NaN') && <span>{currentVideo.timeAgo}</span>}
                  </span>
                </Link>
                <button type="button" className="storyHead__btn" onClick={togglePlayPause} aria-label={isPlaying ? t('common.actions.pause') : t('common.actions.play')}>
                  <Icon name={isPlaying ? 'pause' : 'play_arrow'} size={20} fill />
                </button>
                <button type="button" className="storyHead__btn" onClick={() => navigate(-1)} aria-label={t('common.actions.close')}>
                  <Icon name="close" size={20} />
                </button>
              </div>
            </div>
          ) : progressBar}

          {/* Loading overlay for short navigation */}
          {shortNavLoading && (
            <div className="shortNavLoadingOverlay" onClick={(e) => e.stopPropagation()}>
              <Icon name="progress_activity" size={28} className="v2-spin" />
            </div>
          )}

          {/* Mobile back button (left of the feed switch) */}
          {shortHistoryRef.current.length === 0 && !isStoryView && (
            <button
              type="button"
              className="shortBackBtn mobileOnly"
              aria-label={t('common.actions.back')}
              onClick={(e) => { e.stopPropagation(); navigate(-1); }}
            >
              <Icon name="arrow_back" size={20} />
            </button>
          )}

          {/* Stories mode button (next to back button on mobile): only in stories mode */}
          {isStoriesMode && !isStoryView && (
            <button
              type="button"
              className="shortStoriesBtn mobileOnly"
              aria-label={t('nav.search.types.shorts')}
              onClick={(e) => { e.stopPropagation(); navigate('/shorts'); }}
            >
              <Icon name="smart_display" size={20} />
            </button>
          )}

          {/* Subtitle menu (portal: escapes the video's stacking context) */}
          {subtitleMenuOpen && subtitleMenuPos && createPortal(
            <div className="v2-menu shortsSubtitleMenu"
              role="menu"
              ref={subtitleDropdownRef}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              style={{ position: 'fixed', top: subtitleMenuPos.top, right: subtitleMenuPos.right, zIndex: 99999 }}
            >
              <div className="v2-menu__label">{t('player.subtitles.title')}</div>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={!selectedSubtitleLang}
                className={`v2-menu__row shortsSubtitleItem${!selectedSubtitleLang ? ' is-on active' : ''}`}
                onClick={() => { selectSubtitleLang(null); setSubtitleMenuOpen(false); }}
              >
                <Icon name="closed_caption_disabled" size={18} />
                <span>{t('shorts.subtitles.off')}</span>
              </button>
              {subtitleLanguages.map((sub) => {
                const langInfo = SUPPORTED_LANGUAGES.find(l => l.code === sub.lang);
                const label = langInfo ? langInfo.native : sub.lang;
                const on = selectedSubtitleLang === sub.lang;
                return (
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    key={sub.lang}
                    className={`v2-menu__row shortsSubtitleItem${on ? ' is-on active' : ''}`}
                    onClick={() => { selectSubtitleLang(sub.lang); setSubtitleMenuOpen(false); }}
                  >
                    <Icon name={subtitleLoading && on ? 'progress_activity' : 'language'} size={18} className={subtitleLoading && on ? 'v2-spin' : ''} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>,
            document.body
          )}

          {/* Playback options menu: playback mode, and ambient light on desktop (45b). */}
          {tuneMenuOpen && tuneMenuPos && createPortal(
            <div className="v2-menu shortsTuneMenu"
              role="menu"
              aria-label={t('shorts.playbackMode.options')}
              ref={tuneMenuRef}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              style={{ position: 'fixed', top: tuneMenuPos.top, right: tuneMenuPos.right, zIndex: 99999 }}
            >
              <div className="v2-menu__label">{t('shorts.playbackMode.label')}</div>
              {[
                ['auto-replay', 'replay', 'autoReplay'],
                ['auto-swipe', 'swipe_up', 'autoSwipe'],
                ['none', 'touch_app', 'manual'],
              ].map(([mode, icon, key]) => (
                <MenuRow
                  key={mode}
                  role="menuitemradio"
                  aria-checked={playbackMode === mode}
                  icon={icon}
                  on={playbackMode === mode}
                  onClick={() => applyPlaybackMode(mode)}
                >
                  {t(`shorts.playbackMode.${key}`)}
                </MenuRow>
              ))}
              <div className="shortsTuneMenu__glow">
                <div className="v2-menu__label">{t('shorts.glow.label')}</div>
                <Segmented
                  size={28}
                  label={t('shorts.glow.label')}
                  value={glowMode}
                  onChange={setGlowTo}
                  options={[
                    { value: 'off', label: t('shorts.glow.offShort') },
                    { value: 'page', label: t('shorts.glow.subtleShort') },
                    { value: 'vivid', label: t('shorts.glow.vividShort') },
                  ]}
                />
              </div>
            </div>,
            document.body
          )}

          {/* Back button (visible after navigating to a parent short). On desktop it
              leads the creator chip in the top-left group below. */}
          {shortHistoryRef.current.length > 0 && !isDeskLayout && (
            <button type="button" className="shortBackBtn" onClick={(e) => { e.stopPropagation(); handleShortBack(); }}>
              <Icon name="arrow_back" size={18} />
              <span>{t('common.actions.back')}</span>
            </button>
          )}

          {/* Desktop (18a): the creator as a chip at the top-left of the player,
              avatar, name and Follow on the media scrim. Phones keep the creator
              above the caption (.userRow). */}
          {isDeskLayout && (
            <div className="shortsTopLeft" onClick={(e) => e.stopPropagation()}>
              {shortHistoryRef.current.length > 0 && (
                <button type="button" className="shortBackBtn is-inline" onClick={(e) => { e.stopPropagation(); handleShortBack(); }}>
                  <Icon name="arrow_back" size={18} />
                  <span>{t('common.actions.back')}</span>
                </button>
              )}
              <div className="shortsCreatorChip">
                <AuthorBadge
                  author={currentVideo.author}
                  showFollow
                  color="var(--on-media)"
                />
                <AiBadge
                  key={`${currentVideo.author}/${currentVideo.permlink}`}
                  author={currentVideo.author}
                  permlink={currentVideo.permlink}
                  className="ai-badge--on-video"
                />
              </div>
            </div>
          )}

          {/* Reaction chain overlay (for reactions and remixes) */}
          {((currentVideo.reactionChain && currentVideo.reactionChain.length > 0) || (currentVideo.childReactions && currentVideo.childReactions.length > 0)) && (() => {
            const chain = currentVideo.reactionChain || [];
            const rootStep = chain.find(s => s.isRoot);
            const childSteps = chain.filter(s => !s.isRoot);
            /* The origin is not always a full video any more: a reaction to a SNAP
               starts at that snap, because the container above it was dropped as
               plumbing (see isSnapsContainer in hiveApi). So the card's link and icon
               follow what the origin IS: a short opens in shorts, a snap opens as a
               post, a video plays at its timestamp. */
            const rootIsVideo = !rootStep || rootStep.type === 'video';
            const rootUrl = !rootStep
              ? null
              : (rootStep.shortPermlink
                ? `/shorts?v=${rootStep.shortAuthor || rootStep.author}/${rootStep.shortPermlink}`
                : (rootIsVideo
                  ? `/@${rootStep.author}/${rootStep.permlink}${currentVideo.parentTimestamp != null ? `?t=${currentVideo.parentTimestamp}` : ''}`
                  : `/post/${rootStep.author}/${rootStep.permlink}`));
            const chainCount = childSteps.length + (rootStep ? 1 : 0) + 1 + (currentVideo.childReactions?.length || 0);
            return (
              <div className={`reactionChainOverlay${parentCardVisible ? '' : ' collapsed'}${shortHistoryRef.current.length > 0 ? ' has-back' : ''}`} onClick={(e) => e.stopPropagation()}>
                {parentCardVisible && (
                  <div className="reactionChainBreadcrumb">
                    {/* Root / origin card: thumb left + info right */}
                    {rootStep && (
                      <div className="chainRoot">
                        {rootStep.thumbnail && (
                          <img className="chainRootThumb" src={fixVideoThumbnail({ thumbnail: rootStep.thumbnail })} alt="" onError={(e) => (e.currentTarget.src = fallbackImg)} />
                        )}
                        <div className="chainRootInfo">
                          {/* A snap has no title of its own, so what it SAYS is the
                              only thing that identifies it. The generic labels are
                              the last resort, not the second choice. */}
                          <span className="chainRootTitle">
                            {rootStep.title || rootStep.body
                              || (rootIsVideo ? t('shorts.chain.originalVideo') : t('shorts.chain.snap'))}
                          </span>
                          <div className="chainRootMeta">
                            <AuthorBadge author={rootStep.author} compact noLink />
                            {currentVideo.parentTimestamp != null && (
                              <span className="chainRootTimestamp">
                                {Math.floor(currentVideo.parentTimestamp / 60)}:{(currentVideo.parentTimestamp % 60).toString().padStart(2, '0')}
                              </span>
                            )}
                          </div>
                        </div>
                        <Link
                          to={rootUrl}
                          className="chainActionBtn"
                          onClick={(e) => e.stopPropagation()}
                          title={rootStep.shortPermlink ? t('shorts.chain.openShort') : (rootIsVideo ? t('shorts.chain.watch') : t('shorts.chain.openSnap'))}
                          aria-label={rootStep.shortPermlink ? t('shorts.chain.openShort') : (rootIsVideo ? t('shorts.chain.watch') : t('shorts.chain.openSnap'))}
                        >
                          <Icon name={rootStep.shortPermlink ? 'smart_display' : (rootIsVideo ? 'play_arrow' : 'chat_bubble')} size={16} fill={!rootStep.shortPermlink && rootIsVideo} />
                        </Link>
                      </div>
                    )}

                    {/* Child steps: horizontal scroll row */}
                    {/* `rootStep` is in the condition because the row also holds the
                        CURRENT card. Without it a two-step chain (an origin and this
                        short, nothing in between) drew the origin alone and left the
                        viewer out of their own chain, which is what promoting the
                        snap to origin turned every snap reaction into. */}
                    {(childSteps.length > 0 || currentVideo.childReactions?.length > 0 || rootStep) && (
                      <div
                        className="chainChildRow"
                        ref={chainRowRef}
                        onMouseDown={(e) => {
                          const el = chainRowRef.current;
                          if (!el) return;
                          chainDragRef.current = { isDown: true, startX: e.pageX - el.offsetLeft, scrollLeft: el.scrollLeft };
                          el.style.cursor = 'grabbing';
                        }}
                        onMouseLeave={() => { chainDragRef.current.isDown = false; if (chainRowRef.current) chainRowRef.current.style.cursor = ''; }}
                        onMouseUp={() => { chainDragRef.current.isDown = false; if (chainRowRef.current) chainRowRef.current.style.cursor = ''; }}
                        onMouseMove={(e) => {
                          if (!chainDragRef.current.isDown) return;
                          e.preventDefault();
                          const el = chainRowRef.current;
                          const x = e.pageX - el.offsetLeft;
                          el.scrollLeft = chainDragRef.current.scrollLeft - (x - chainDragRef.current.startX);
                        }}
                      >
                        {childSteps.map((step, i) => {
                          const isExpanded = expandedChainCard === i;
                          return (
                            <React.Fragment key={i}>
                              {i > 0 && <span className="chainDash" aria-hidden="true" />}
                              <div
                                className={`chainChild${isExpanded ? ' chainChild--expanded' : ''}${step.type === 'video' ? ' chainChild--video' : ' chainChild--comment'}`}
                                onClick={() => setExpandedChainCard(isExpanded ? null : i)}
                              >
                                <div className="chainChildHeader">
                                  <AuthorBadge author={step.author} compact noLink />
                                  {step.type === 'video' && (
                                    step.shortPermlink ? (
                                      <Link to={`/shorts?v=${step.author}/${step.shortPermlink}`} className="chainActionBtn chainActionBtn--sm" onClick={(e) => e.stopPropagation()} title={t('shorts.chain.openShort')} aria-label={t('shorts.chain.openShort')}>
                                        <Icon name="smart_display" size={14} />
                                      </Link>
                                    ) : (
                                      <Link to={`/@${step.author}/${step.permlink}`} className="chainActionBtn chainActionBtn--sm" onClick={(e) => e.stopPropagation()} title={t('shorts.chain.watch')} aria-label={t('shorts.chain.watch')}>
                                        <Icon name="play_arrow" size={14} fill />
                                      </Link>
                                    )
                                  )}
                                </div>
                                <span className={`chainChildTitle${isExpanded ? ' chainChildTitle--full' : ''}`}>
                                  {step.title || (step.type === 'comment' ? t('shorts.chain.comment') : t('shorts.chain.reaction'))}
                                </span>
                                {isExpanded && step.body && (
                                  <p className="chainChildText">{step.body}</p>
                                )}
                                {step.duration > 0 && (
                                  <span className="chainChildDuration">{formatDuration(step.duration)}</span>
                                )}
                              </div>
                            </React.Fragment>
                          );
                        })}
                        {childSteps.length > 0 && <span className="chainDash" aria-hidden="true" />}
                        {(() => {
                          const currentIdx = childSteps.length;
                          const isCurExpanded = expandedChainCard === currentIdx;
                          return (
                            <div
                              className={`chainChild chainChild--current${isCurExpanded ? ' chainChild--expanded' : ''}`}
                              onClick={() => setExpandedChainCard(isCurExpanded ? null : currentIdx)}
                            >
                              <div className="chainChildHeader">
                                <AuthorBadge author={currentVideo.author} compact noLink />
                              </div>
                              <span className={`chainChildTitle${isCurExpanded ? ' chainChildTitle--full' : ''}`}>
                                {currentVideo.caption || t('shorts.chain.thisVideo')}
                              </span>
                            </div>
                          );
                        })()}
                        {/* Child reactions (downstream from current short) */}
                        {currentVideo.childReactions?.map((child, ci) => (
                          <React.Fragment key={`child-${ci}`}>
                            <span className="chainDash" aria-hidden="true" />
                            <div className="chainChild chainChild--video chainChild--downstream">
                              <div className="chainChildHeader">
                                <AuthorBadge author={child.author} compact noLink />
                                <Link to={`/shorts?v=${child.shortAuthor || child.author}/${child.shortPermlink}`} className="chainActionBtn chainActionBtn--sm" onClick={(e) => e.stopPropagation()} title={t('shorts.chain.openShort')} aria-label={t('shorts.chain.openShort')}>
                                  <Icon name="smart_display" size={14} />
                                </Link>
                              </div>
                              <span className="chainChildTitle">
                                {child.title || t('shorts.chain.remix')}
                              </span>
                              {child.duration > 0 && (
                                <span className="chainChildDuration">{formatDuration(child.duration)}</span>
                              )}
                            </div>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="chainToggleBtn"
                  aria-expanded={parentCardVisible}
                  aria-label={t('shorts.chain.show')}
                  onClick={(e) => { e.stopPropagation(); setParentCardVisible(prev => { const next = !prev; localStorage.setItem('3speak-chain-visible', next ? '1' : '0'); return next; }); }}
                >
                  <Icon name="link" size={16} />
                  {!parentCardVisible && <span className="chainToggleLabel">{t('shorts.chain.show')}</span>}
                  {!parentCardVisible && <span className="chainToggleCount">{chainCount}</span>}
                  <Icon name={parentCardVisible ? 'expand_less' : 'expand_more'} size={16} />
                </button>
              </div>
            );
          })()}

          {/* An idea short: its own foot instead of a creator's byline, caption and
              dock, which .is-idea hides (Short.scss). */}
          {currentVideo._idea && (
            <IdeaShortOverlay
              video={currentVideo}
              onMoreIdeas={ideasMode ? null : () => switchFeedMode('ideas')}
              captions={subtitleCues.length > 0
                ? <ShortsSubtitleOverlay timeRef={currentTimeRef} cues={subtitleCues} style={subtitleStyle} />
                : null}
            />
          )}
          <div className="bottomOverlay">
            {/* Subtitle overlay: anchored above user badge, moves with bottomOverlay */}
            {subtitleCues.length > 0 && (
              <ShortsSubtitleOverlay timeRef={currentTimeRef} cues={subtitleCues} style={subtitleStyle} />
            )}
            {/* Reshare avatars: users who reshared (except ourselves) */}
            {reshareUsers.filter(r => r.username !== user).length > 0 && (
              <div className="reshareAvatars" onClick={(e) => e.stopPropagation()}>
                {reshareUsers
                  .filter(r => r.username !== user)
                  .slice(0, 5)
                  .map(r => (
                    <div
                      key={r.username}
                      className="reshareAvatarWrap"
                      title={`@${r.username}`}
                      onClick={(e) => { e.stopPropagation(); handleProfileNavigation(r.username); }}
                    >
                      <HiveAvatar
                        username={r.username}
                        size={null}
                        alt={r.username}
                        imgClassName="reshareAvatar"
                        badgeSize={9}
                      />
                      <span className="reshareBadge"><Icon name="local_fire_department" size={12} fill /></span>
                    </div>
                  ))}
                {reshareUsers.filter(r => r.username !== user).length > 5 && (
                  <span className="reshareMore">+{reshareUsers.filter(r => r.username !== user).length - 5}</span>
                )}
              </div>
            )}
            {!isDeskLayout && !isStoryView && (
              <div className="userRow" onClick={(e) => e.stopPropagation()}>
                <AuthorBadge
                  author={currentVideo.author}
                  showFollow
                  color="var(--on-media)"
                />
                {/* Sits here rather than in the caption row because the caption
                    collapses and this should not depend on it being open.
                    The ASSET permlink, not the hive one: subtitles-tags is keyed by
                    owner + asset id, so this is the direct hit, and it still works
                    for a short that has no Hive post to resolve through. */}
                <AiBadge
                  key={`${currentVideo.author}/${currentVideo.permlink}`}
                  author={currentVideo.author}
                  permlink={currentVideo.permlink}
                  className="ai-badge--on-video"
                />
              </div>
            )}
            <div className={`caption${captionExpanded ? ' caption--expanded' : ''}`} onClick={(e) => { e.stopPropagation(); setCaptionExpanded(prev => !prev); }}>
              {/* ONE status card over the caption, the first that applies in
                  lib/shortsOverlay.js: story, challenge, poll, series, reply-to,
                  source, curated. */}
              {(() => {
                const sourceCard = currentVideo.audiogramOf || (currentVideo.madeFrom && SOURCE_LINK_KINDS.has(currentVideo.madeFrom.kind));
                const status = pickShortStatus({
                  story: storyHoursLeft > 0,
                  challenge: !!(challengeWeek && currentChallenge),
                  poll: !!currentPoll,
                  series: !!seriesPermlink && (inOwnSeries || (!seriesLoading && !!sourceSeriesAt)),
                  replyTo: !!(currentVideo.replyTo?.author && currentVideo.replyTo.href),
                  source: !!sourceCard,
                  curated: !!currentVideo.mantecurated,
                });
                switch (status) {
                  case 'story':
                    // A live 24h story: what it is and how long it stays, and on
                    // the poster's own (outside the story viewer, whose foot has
                    // them) who saw it and keeping it as a short.
                    return (
                      <>
                        <span className="shortsStoryBadge">
                          <span className="shortsStoryBadge__dot" aria-hidden="true" />
                          {t('nav.notifications.stories.type')} · {t('nav.notifications.stories.hoursLeft', { count: storyHoursLeft })}
                        </span>
                        {user && currentVideo.author === user && currentVideo.hivePermlink && !isStoryView && (
                          <StoryOwnerTools
                            author={currentVideo.author}
                            hivePermlink={currentVideo.hivePermlink}
                            onKept={() => {
                              // Now an ordinary short: the badge and these tools go, it stays.
                              const kept = currentVideo;
                              setVideos((list) => list.map((v) => (v === kept ? { ...v, storyExpiresAt: null } : v)));
                            }}
                          />
                        )}
                      </>
                    );
                  case 'challenge':
                    // Posted for a weekly Shorts challenge (its week's tag): the theme, to that week's page
                    return <ChallengeShortPill tags={currentVideo.tags} />;
                  case 'poll':
                    // A poll on the Short (ours, or one made on PeakD or Ecency): a pill that opens it
                    return <ShortPollPill author={currentVideo.author} permlink={seriesPermlink} poll={currentPoll.poll} question={currentPoll.question} />;
                  case 'series':
                    // A part of its creator's series ("Part 3 of 7 · title", Next part;
                    // lib/series.js), else of the virtual series of its source
                    return (
                      <ShortSeriesBar
                        author={currentVideo.author}
                        permlink={seriesPermlink}
                        fallback={seriesSource ? (
                          <SourceSeriesBar author={currentVideo.author} permlink={seriesPermlink} source={seriesSource} />
                        ) : null}
                      />
                    );
                  case 'replyTo':
                    // A video reaction: the comment it answers (a quote that opens it), or the
                    // Short or video it answers (a link pill). hiveApi.replyTargetOf
                    return <ShortReplyTo replyTo={currentVideo.replyTo} />;
                  case 'source':
                    // Made from an audiogram: the episode it is a piece of, as a card
                    // (from its metadata, so it holds whatever the text says); else the full video
                    return currentVideo.audiogramOf
                      ? <AudiogramEpisodeLink author={currentVideo.audiogramOf.author} permlink={currentVideo.audiogramOf.permlink} />
                      : <SourceLink source={currentVideo.madeFrom} />;
                  case 'curated':
                    return (
                      <span className="shortsCuratedBadge" title={t('shorts.caption.curatedBy')} onClick={(e) => { e.stopPropagation(); navigate('/t/mantecurated'); }}>
                        <img src={mantequillaLogo} alt="" />
                        {t('shorts.caption.curated')}
                      </span>
                    );
                  default:
                    return null;
                }
              })()}
              {/* The creator's `## Title` (utils/shortTitle.js), above the caption. */}
              {currentVideo.heading && <p className="captionTitle">{currentVideo.heading}</p>}
              <p className="captionText">
                {/* A short with a title and no description falls back to the title as
                    its caption; don't say it twice. */}
                {/* without the "🎧 Full episode" line of a Short made from an audiogram: the card above shows it */}
                {renderCaption(stripEpisodeLine(translatedCaption || (currentVideo.caption !== currentVideo.heading ? currentVideo.caption : '')))}
              </p>
              {/* Date + payout: the payout is info, not an action, so it reads better
                  here than as a button in the action rail. */}
              {((currentVideo.timeAgo && !currentVideo.timeAgo.includes('NaN')) || currentVideo.stats?.payout != null) && (
                <span className="captionDate">
                  {currentVideo.timeAgo && !currentVideo.timeAgo.includes('NaN') && currentVideo.timeAgo}
                  {currentVideo.stats?.payout != null && (
                    <span className="captionPayout">
                      <HiveIcon size={12} />
                      {formatPayout(currentVideo.stats.payout)}
                    </span>
                  )}
                </span>
              )}
              {/* Report lives in the rail's More sheet; the phone story viewer has
                  no rail, so there it stays here, always in reach. */}
              {(captionExpanded || isStoryView) && (
                <div className="captionActions" onClick={(e) => e.stopPropagation()}>
                  {isStoryView && (
                    <button
                      type="button"
                      className={`captionReportBtn${isReportedShort ? ' reported' : ''}`}
                      onClick={openReport}
                      title={t('common.actions.report')}
                      aria-label={t('common.actions.report')}
                    >
                      <Icon name="flag" size={14} fill={isReportedShort} />
                    </button>
                  )}
                  {captionExpanded && (translatedCaption ? (
                    <button type="button" className="captionDismissTranslation" onClick={() => setTranslatedCaption(null)}>
                      <Icon name="undo" size={14} />
                      <span>{t('shorts.caption.showOriginal')}</span>
                    </button>
                  ) : (
                    <TranslateButton
                      compact
                      onTranslate={handleCaptionTranslate}
                      isTranslating={!!translating?.[currentVideo.permlink]}
                    />
                  ))}
                </div>
              )}
              {captionExpanded && currentVideo.tags?.length > 0 && (
                <div className="captionTags">
                  {currentVideo.tags.map((tag, i) => (
                    <Link key={i} to={`/t/${tag}`} className="captionTag" onClick={(e) => e.stopPropagation()}>#{tag}</Link>
                  ))}
                </div>
              )}
              {!captionExpanded && currentVideo.caption?.length > 60 && (
                <span className="captionMore">{t('shorts.caption.more')}</span>
              )}
            </div>
            {/* Chips under the caption (18a): the first tags, then the sound. With the
                caption open, every tag is listed in it instead. */}
            <div className="shortsChips">
              {!captionExpanded && (currentVideo.tags || []).slice(0, 2).map((tag) => (
                <Link key={tag} to={`/t/${tag}`} className="shortsChip" onClick={(e) => e.stopPropagation()}>#{tag}</Link>
              ))}
              {(() => {
                // The sound's page (/sound/:id): the Shorts using it, "Use this sound".
                const soundHref = soundPathOf({ sound: currentVideo.sound, author: currentVideo.author || currentVideo.user?.username, hivePermlink: currentVideo.hivePermlink });
                const inner = (
                  <>
                    <Icon name="music_note" size={14} />
                    <span className="audioText">{currentVideo.audio}</span>
                  </>
                );
                return soundHref
                  ? <Link to={soundHref} className="shortsChip audioMarquee" title={t('sounds.openSound')} onClick={(e) => e.stopPropagation()}>{inner}</Link>
                  : <span className="shortsChip audioMarquee">{inner}</span>;
              })()}
            </div>
          </div>
        </div>

        {/* An idea short's own dock: Save (into a playlist) and "Share your take".
            The regular dock below is hidden for it (.short-main.is-idea in Short.scss). */}
        {currentVideo._idea && (
          <div className="actionSidebar actionSidebar--idea" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`actionItem actionItem--save${isIdeaSaved ? ' saved' : ''}`}
              aria-haspopup="dialog"
              title={t('playlists.addToPlaylist')}
              onClick={(e) => { e.stopPropagation(); openIdeaSave(); }}
            >
              <Icon name="bookmark" size={24} fill={isIdeaSaved} />
              <span className="actionLabel">{isIdeaSaved ? t('common.actions.saved') : t('common.actions.save')}</span>
            </button>
            <button
              type="button"
              className="actionItem actionItem--take"
              title={t('shorts.ideas.shareTakeTitle')}
              onClick={(e) => { e.stopPropagation(); handleShareTake(); }}
            >
              <Icon name="videocam" size={24} fill />
              <span className="actionLabel">{t('shorts.ideas.shareTake')}</span>
            </button>
          </div>
        )}
        {ideaToSave && (
          <React.Suspense fallback={null}>
            <AddToPlaylistModal
              isOpen
              onClose={() => setIdeaToSave(null)}
              ideaId={ideaToSave.ideaId}
              videoTitle={ideaToSave.title}
              thumbnail={ideaToSave.thumbnailUrl || undefined}
            />
          </React.Suspense>
        )}

        {/* DOCK: the v2 action tiles (18a). A column beside the player on desktop,
            on the video itself on phones. */}
        <div className="actionSidebar" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={`actionItem actionItem--vote${currentVideo.isLiked ? ' liked' : ''}${isOwnShort ? ' disabled' : ''}`}
            aria-disabled={isOwnShort || undefined}
            aria-pressed={!!currentVideo.isLiked}
            aria-label={`${t('watch.actions.vote')} (${formatNumber(currentVideo.stats.likes)})`}
            onClick={(e) => {
              e.stopPropagation();
              if (isOwnShort) return;
              if (currentVideo.hivePostMissing) { toast.error(t('shorts.errors.votingUnavailable')); return; }
              toggleVoteTooltip(currentVideo.author, currentVideo.hivePermlink);
            }}
          >
            <Icon name="arrow_upward" size={24} fill />
            <span className="actionLabel">{formatNumber(currentVideo.stats.likes)}</span>
          </button>
          {/* The vote popup is a portal; rendered beside the tile, not inside it,
              so a click in its backdrop never reaches the tile again. */}
          <CommentVoteTooltip
            voteKind="short"
            author={currentVideo.author}
            permlink={currentVideo.hivePermlink}
            showTooltip={showTooltip && activeTooltipPermlink === currentVideo.hivePermlink}
            setShowTooltip={setShowTooltip}
            setCommentList={setCommentList}
            setActiveTooltipPermlink={setActiveTooltipPermlink}
            weight={weight}
            setWeight={setWeight}
            voteValue={voteValue}
            setVoteValue={setVoteValue}
            accountData={accountData}
            setAccountData={setAccountData}
            onVoteSuccess={handlePostVoteSuccess}
            cachedDynamicProps={cachedDynamicPropsRef.current}
            onVoteDataRefresh={fetchVoteData}
            compact
            enableViewerTag
            postCreatedAt={currentVideo.createdAt || currentVideo.created}
          />

          {/* Phones show the discussion in the bar at the foot of the short instead. */}
          {!showPeek && (
          <button
            type="button"
            className={`actionItem${showComments ? ' active' : ''}`}
            aria-pressed={!!showComments}
            aria-label={`${t('shorts.comments.title')} (${currentVideo.stats.comments || 0})`}
            onClick={(e) => { e.stopPropagation(); handleToggleComments(); }}
          >
            <Icon name="chat_bubble" size={24} fill={!!showComments} />
            <span className="actionLabel">{currentVideo.stats.comments}</span>
          </button>
          )}

          {/* Reblog onto the viewer's Hive blog: two taps, like the watch page's
              dock (hooks/useReblog.js). Not for a signed-out viewer or their own short. */}
          {reblog.canReblog && !simple && (
            <button
              type="button"
              className={`actionItem${reblog.reblogged ? ' reshared' : ''}${reblog.armed ? ' armed' : ''}`}
              aria-pressed={!!reblog.reblogged}
              disabled={reblog.busy}
              title={reblog.reblogged ? t('common.reblog.reblogged') : t('common.reblog.title')}
              onClick={(e) => { e.stopPropagation(); reblog.press(); }}
            >
              <Icon name="repeat" size={24} />
              <span className="actionLabel">{reblog.label}</span>
            </button>
          )}

          {/* Hype (3Speak only, not a Hive reblog) */}
          {!simple && <button
            type="button"
            className={`actionItem${hasReshared ? ' reshared' : ''}`}
            aria-pressed={!!hasReshared}
            title={hasReshared ? t('common.hype.hyped') : t('common.hype.title')}
            aria-label={`${hasReshared ? t('common.hype.hyped') : t('common.hype.title')} (${reshareCount || 0})`}
            onClick={(e) => { e.stopPropagation(); handleReshare(); }}
          >
            <Icon name="local_fire_department" size={24} fill={!!hasReshared} />
            <span className="actionLabel">{reshareCount || 0}</span>
          </button>}

          <button
            type="button"
            className="actionItem"
            onClick={(e) => { e.stopPropagation(); setShareChooserOpen(true); }}
          >
            <Icon name="ios_share" size={24} />
            <span className="actionLabel">{t('common.actions.share')}</span>
          </button>

          {/* Watch Later: one tap adds/removes this short from the playlist. */}
          <button
            type="button"
            className={`actionItem${isInWatchLater ? ' saved' : ''}`}
            aria-pressed={!!isInWatchLater}
            onClick={(e) => { e.stopPropagation(); toggleWatchLater(); }}
          >
            <Icon name="bookmark" size={24} fill={!!isInWatchLater} />
            <span className="actionLabel">{isInWatchLater ? t('common.actions.saved') : t('common.actions.save')}</span>
          </button>

          {/* More: Tip, Remix, Promote, Edit and Report, in the watch page's
              More sheet (WatchMoreMenu), each with the rule it had on the rail
              (lib/shortsOverlay.js). The sheet is a portal; its clicks still
              bubble to this rail, which stops them. */}
          {(() => {
            const { tiles, rows } = shortMoreActions({
              t,
              user,
              author: currentVideo.author,
              authenticated,
              hivePostMissing: currentVideo.hivePostMissing,
              canRemix: showRemixButton({ editor: FEATURE_EDITOR, signedIn: authenticated, ownShort: isOwnShort, reusable: currentVideo.reusable }),
              reported: isReportedShort,
              onShare: () => setShareChooserOpen(true),
              onTip: () => openOverPlayer(setIsTipOpen),
              onRemix: () => handleRemix('video'),
              onPromote: () => openOverPlayer(setIsPromoteOpen),
              onEdit: () => openOverPlayer(setIsEditShortOpen),
              onReport: openReport,
            });
            // Simple layout: reblog and hype are in here instead of on the rail.
            if (simple) {
              tiles.unshift({ id: 'hype', icon: 'local_fire_department', label: t('common.hype.hype'), active: !!hasReshared, onClick: () => handleReshare() });
              if (reblog.canReblog) tiles.unshift({ id: 'reblog', icon: 'repeat', label: reblog.label, active: reblog.reblogged || reblog.armed, disabled: reblog.busy, keepOpen: true, onClick: () => reblog.press() });
            }
            return (
              <>
                <button
                  type="button"
                  className={`actionItem actionItem--more${moreOpen ? ' active' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  onClick={(e) => { e.stopPropagation(); setMoreOpen(true); }}
                >
                  <Icon name="more_horiz" size={24} />
                  <span className="actionLabel">{t('spotlight.icons.plus')}</span>
                </button>
                <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t('spotlight.icons.plus')} closeLabel={t('common.actions.close')} className="wv2-more-sheet">
                  <WatchMoreMenu tiles={tiles} rows={rows} close={() => setMoreOpen(false)} />
                </Dialog>
              </>
            );
          })()}

        </div>

        {/* The foot of a story on a phone. Your own live story: who saw it, keep
            it, share it (24d). Somebody else's: reply, vote, send (30a). */}
        {isStoryView && !adPlaying && (
          isOwnShort ? (
            storyHoursLeft > 0 && currentVideo.hivePermlink && (
              <div className="storyFoot" onClick={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
                <StoryOwnerTools
                  variant="panel"
                  author={currentVideo.author}
                  hivePermlink={currentVideo.hivePermlink}
                  onShare={() => setShareChooserOpen(true)}
                  onKept={() => {
                    const kept = currentVideo;
                    setVideos((list) => list.map((v) => (v === kept ? { ...v, storyExpiresAt: null } : v)));
                  }}
                />
              </div>
            )
          ) : (
            <Composer
              layout="inline"
              rowClassName="storyFoot storyReply"
              rowProps={{ onClick: (e) => e.stopPropagation(), onTouchStart: (e) => e.stopPropagation(), onTouchEnd: (e) => e.stopPropagation() }}
              dropClassName="storyReply__box"
              inputRef={bottomCommentRef}
              rows={1}
              value={newComment}
              onChange={setNewComment}
              placeholder={
                currentVideo.hivePostMissing
                  ? t('shorts.comments.unavailable')
                  : (user || incubationHandle) ? t('shorts.stories.replyTo', { user: currentVideo.author }) : t('shorts.comments.loginPlaceholder')
              }
              disabled={!(user || incubationHandle) || currentVideo.hivePostMissing}
              // A reply to a story: the box, the heart and send, nothing more.
              tools={false}
              expandable={false}
              toHtml={null}
              beforeSubmit={
              <button
                type="button"
                className={`storyReply__btn is-heart${currentVideo.isLiked ? ' is-on' : ''}`}
                aria-pressed={!!currentVideo.isLiked}
                aria-label={t('watch.actions.vote')}
                disabled={currentVideo.hivePostMissing}
                onClick={() => toggleVoteTooltip(currentVideo.author, currentVideo.hivePermlink)}
              >
                <Icon name="favorite" size={24} fill />
              </button>
              }
              onSubmit={({ meta }) => handlePostComment(currentVideo.author, currentVideo.hivePermlink || currentVideo.permlink, newComment, false, !!currentVideo._incubation, meta)}
              submitting={postingComment}
              submitClassName="storyReply__btn"
              submitLabel={t('shorts.comments.send')}
              submitIconSize={24}
            />
          )
        )}

        <ShareChooserModal
          open={shareChooserOpen}
          /* With a Share & earn pool, a signed-in viewer's link carries their name (&s=). */
          url={shareBounty && user
            ? shareLink('short', currentVideo.author, currentVideo.permlink, user)
            : `${window.location.origin}/shorts?v=${currentVideo.author}/${currentVideo.permlink}`}
          note={shareBounty ? <ShareEarnNote bounty={shareBounty} signedIn={!!user} onNavigate={() => setShareChooserOpen(false)} /> : null}
          title={currentVideo.title}
          /* The 3Speak permlink, not hivePermlink: that is the id the player and
             Hive frontends resolve a short by (and a warm-up short has no Hive post). */
          hivePost={{ author: currentVideo.author, permlink: currentVideo.permlink }}
          onClose={() => setShareChooserOpen(false)}
          onGeneralShare={handleShare}
        />

        {isTipOpen && (
          <TipModal
            boost
            recipient={currentVideo.author}
            permlink={currentVideo.permlink}
            memoLink={`https://3speak.tv/shorts?v=${currentVideo.author}/${currentVideo.permlink}`}
            isOpen={isTipOpen}
            onClose={() => setIsTipOpen(false)}
          />
        )}

        <PromoteModal
          open={isPromoteOpen}
          onClose={() => setIsPromoteOpen(false)}
          author={currentVideo.author}
          /* The HIVE permlink: both the boost memo and the ad booking are about the
             post, not the asset. */
          permlink={currentVideo.hivePermlink || currentVideo.permlink}
        />

        <EditVideoModal
          isOpen={isEditShortOpen}
          onClose={() => setIsEditShortOpen(false)}
          author={currentVideo.author}
          permlink={currentVideo.hivePermlink}
          isShort
          onSaved={() => setIsEditShortOpen(false)}
          onOpenEditor={FEATURE_EDITOR ? handleEditInEditor : null}
        />

      </div>

      {/* Discussion: a fixed side panel on desktop (open by default, 18a), a bottom
          sheet on phones. Portaled to body so it renders above the nav. */}
      {createPortal(
      <div className="shorts-comments-portal">
      <div
        className={`commentsOverlay ${commentsVisible ? 'visible' : ''}`}
        onClick={handleToggleComments}
      />

      {/* COMMENTS PANEL */}
      <div className={`commentsPanel ${commentsVisible ? 'open' : ''}`} ref={commentsPanelRef} role="complementary" aria-label={t('shorts.comments.title')} inert={!commentsVisible && !isDeskLayout}>
        {/* Mobile drag handle */}
        <div
          className="commentsPanelHandle"
          onTouchStart={handleCommentsDragStart}
          onTouchMove={handleCommentsDragMove}
          onTouchEnd={handleCommentsDragEnd}
        />

        {/* Phones: a sheet with its title bar (27d style); you swipe to the next
            short there, so no Up next. Desktop's panel is always there (18a): no
            title or close, only its tabs. */}
        {isDeskLayout ? (
          <Segmented
            className="shortsSideTabs"
            size={36}
            label={t('shorts.comments.title')}
            value={sideTabShown}
            onChange={setSideTab}
            options={currentVideo._idea ? [
              { value: 'next', label: t('shorts.panel.upNext') },
            ] : [
              { value: 'discussion', label: t('shorts.panel.discussion'), count: currentVideo.stats.comments || undefined },
              { value: 'next', label: t('shorts.panel.upNext') },
            ]}
          />
        ) : (
          <ModalHeader className="commentsHeader" tone="cyan" title={t('shorts.comments.title')} onClose={handleToggleComments}>
            <span className="commentsCount">{currentVideo.stats.comments}</span>
          </ModalHeader>
        )}

        {sideTabShown === 'next' && isDeskLayout ? (
          <div className="shortsUpNext">
            {videos.slice(currentIndex + 1, currentIndex + 13).map((v, k) => (
              <button
                key={v.id || `${v.author}/${v.permlink}`}
                type="button"
                className="shortsUpNext__row"
                onClick={() => jumpTo(currentIndex + 1 + k)}
              >
                <span className="shortsUpNext__thumb">
                  {v.thumbnailUrl && <img src={v.thumbnailUrl} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                </span>
                <span className="shortsUpNext__text">
                  <b>{v.heading || v.caption || v.title || t('shorts.chain.thisVideo')}</b>
                  <span>{v._idea ? t('shorts.ideas.badge') : `@${v.author}`}{v.timeAgo && !String(v.timeAgo).includes('NaN') ? ` · ${v.timeAgo}` : ''}</span>
                </span>
              </button>
            ))}
            {/* More are on the way: rows of the same size (thumb and two
                lines) that utils/ditherSkeleton.js animates. */}
            {videos.length - 1 <= currentIndex && (hasMore ? (
              <div className="shortsUpNext__skels" aria-busy="true" aria-label={t('common.status.loading')}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="shortsUpNext__row is-skel">
                    <span className="shortsUpNext__thumb" />
                    <span className="shortsUpNext__text">
                      <span className="v2-skeleton is-line" />
                      <span className="v2-skeleton is-line is-short" />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="shortsUpNext__empty">{t('shorts.feed.empty')}</p>
            ))}
          </div>
        ) : (
        <>
        <div className="commentsList">
          {currentVideo.comments?.length > 1 && (
            <div className="commentsListHead">
              <select
                className="commentsSort v2-input is-select h32"
                value={commentSort}
                onChange={(e) => changeCommentSort(e.target.value)}
                aria-label={t('comments.section.sortBy')}
              >
                <option value="newest">{t('comments.section.sortNewest')}</option>
                <option value="oldest">{t('comments.section.sortOldest')}</option>
                <option value="popular">{t('comments.section.sortPopular')}</option>
              </select>
            </div>
          )}
          {commentsLoading ? (
            // Comment rows (avatar and two lines) while they load.
            <div className="commentsLoading commentsSkel" aria-busy="true" aria-label={t('shorts.comments.loading')}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="commentsSkel__row">
                  <span className="commentsSkel__avatar" />
                  <span className="commentsSkel__lines">
                    <span className="v2-skeleton is-line commentsSkel__who" />
                    <span className="v2-skeleton is-line" />
                  </span>
                </div>
              ))}
            </div>
          ) : currentVideo.comments?.length === 0 ? (
            <div className="noComments">
              <Icon name={currentVideo.hivePostMissing ? 'comments_disabled' : 'chat_bubble'} size={28} />
              <p>{currentVideo.hivePostMissing ? t('shorts.comments.closed') : t('shorts.comments.none')}</p>
              <span>
                {currentVideo.hivePostMissing
                  ? t('shorts.comments.postRemoved')
                  : t('shorts.comments.beFirst')}
              </span>
            </div>
          ) : (
            sortedComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                depth={0}
                isPinned={(currentVideo.pinnedComments || []).includes(comment.permlink)}
                onTogglePin={canPinComments && comment.onChain !== false ? handleTogglePin : null}
                pinBusy={pinBusy === comment.permlink}
                formatNumber={formatNumber}
                toggleVoteTooltip={toggleVoteTooltip}
                showTooltip={showTooltip}
                activeTooltipPermlink={activeTooltipPermlink}
                setShowTooltip={setShowTooltip}
                setActiveTooltipPermlink={setActiveTooltipPermlink}
                setCommentList={setCommentList}
                weight={weight}
                setWeight={setWeight}
                voteValue={voteValue}
                setVoteValue={setVoteValue}
                accountData={accountData}
                setAccountData={setAccountData}
                cachedDynamicProps={cachedDynamicPropsRef.current}
                onVoteDataRefresh={fetchVoteData}
                activeReply={activeReply}
                setActiveReply={setActiveReply}
                replyText={replyText}
                setReplyText={setReplyText}
                handlePostComment={handlePostComment}
                postingComment={postingComment}
                user={user}
                renderedBodies={renderedBodies}
                onTranslate={onTranslate}
                getTranslation={getTranslation}
                clearTranslation={clearTranslation}
                translating={translating}
              />
            ))
          )}
        </div>

        {/* Comment Input */}
        {/* One row (18a): the box, then send. Write / Preview only once there is
            something to preview. */}
        <Composer
          layout="inline"
          rowClassName="commentInput"
          dropClassName="commentInputBox"
          inputRef={mainCommentRef}
          rows={1}
          value={newComment}
          onChange={setNewComment}
          placeholder={
            // A short whose Hive post was deleted has no parent to comment on,
            // so the box is disabled. Without this it still read "Add a
            // comment..." and simply refused to focus, which reads as broken.
            currentVideo.hivePostMissing
              ? t('shorts.comments.unavailable')
              : (user || incubationHandle) ? t('shorts.comments.addPlaceholder') : t('shorts.comments.loginPlaceholder')
          }
          disabled={!(user || incubationHandle) || postingComment || currentVideo.hivePostMissing}
          toHtml={shortsCommentPreviewHtml}
          previewMarkdownClass="commentText"
          toolsClassName={`commentInputTools${newComment ? ' is-shown' : ''}`}
          pickerProps={{ align: 'left', openDirection: 'up', portal: true }}
          // A poll goes on Hive: not on a warm-up Short.
          polls={!currentVideo._incubation}
          onSubmit={({ meta }) => handlePostComment(currentVideo.author, currentVideo.hivePermlink || currentVideo.permlink, newComment, false, !!currentVideo._incubation, meta)}
          submitting={postingComment}
          submitClassName="sendCommentBtn"
          submitLabel={t('shorts.comments.send')}
        />
        </>
        )}
      </div>
      </div>,
      document.body
      )}
      {/* Editor Modal */}
      <EditorModal
        isOpen={showEditorModal}
        onClose={() => { setShowEditorModal(false); setEditorReplacing(false); }}
        videoUrl={editorVideoUrl}
        videoName={editorVideoName}
        videoType={editorVideoType}
        originalAuthor={editorOriginalAuthor}
        originalPermlink={editorOriginalPermlink}
        originalShortPermlink={editorOriginalShortPermlink}
        remixChain={editorRemixChain}
        onVideoResult={editorReplacing ? handleEditorVideoResult : null}
      />

      {/* Mobile-only quick comment bar at the bottom (replaces the app nav bar
          on the shorts view). Hidden while the full comments panel is open, and
          OFF by default: enable it in Settings ("Comment bar on shorts"). */}
      {!showComments && shortsCommentBar && !isStoryView && (
        <Composer
          layout="inline"
          rowClassName="shortsBottomComment"
          dropClassName="commentInputBox"
          inputRef={bottomCommentRef}
          rows={1}
          value={newComment}
          onChange={setNewComment}
          placeholder={
            currentVideo.hivePostMissing
              ? t('shorts.comments.unavailable')
              : (user || incubationHandle) ? t('shorts.comments.addPlaceholderBar') : t('shorts.comments.loginPlaceholder')
          }
          disabled={!(user || incubationHandle) || currentVideo.hivePostMissing}
          // A one-line bar: no poll or full editor here (the comments panel has them).
          expandable={false}
          toHtml={null}
          pickerProps={{ align: 'right', openDirection: 'up', portal: true }}
          onSubmit={({ meta }) => handlePostComment(currentVideo.author, currentVideo.hivePermlink || currentVideo.permlink, newComment, false, !!currentVideo._incubation, meta)}
          submitting={postingComment}
          submitClassName="sendCommentBtn"
          submitLabel={t('shorts.comments.send')}
        />
      )}
    </div>
    </FocusBackdropProvider>
  {isReportOpen && (
    <ReportModal
      isOpen={isReportOpen}
      onClose={() => setIsReportOpen(false)}
      type={reportTarget.type}
      target={{ author: reportTarget.author, permlink: reportTarget.permlink }}
    />
  )}
  </>
  );
};

/* ================= COMMENT ITEM COMPONENT ================= */
export const CommentItem = ({
  comment,
  depth,
  formatNumber,
  toggleVoteTooltip,
  showTooltip,
  activeTooltipPermlink,
  setShowTooltip,
  setActiveTooltipPermlink,
  setCommentList,
  weight,
  setWeight,
  voteValue,
  setVoteValue,
  accountData,
  setAccountData,
  cachedDynamicProps,
  onVoteDataRefresh,
  activeReply,
  setActiveReply,
  replyText,
  setReplyText,
  handlePostComment,
  postingComment,
  user,
  renderedBodies,
  onTranslate,
  getTranslation,
  clearTranslation,
  translating,
  isPinned = false,
  onTogglePin = null,
  pinBusy = false,
}) => {
  const { t } = useI18n();
  const { label: rewardLabel } = useRewardDisplay();
  const [showReplies, setShowReplies] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [translatedText, setTranslatedText] = useState(null);
  const [translatedOptions, setTranslatedOptions] = useState(null);
  const [translateError, setTranslateError] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const replyInputRef = useRef(null);
  const maxDepth = 3;

  const handleTranslate = async (langCode) => {
    if (!comment?.body) return;
    setTranslateError(false);
    try {
      const result = await onTranslate?.(comment.permlink, comment.body, langCode);
      if (result) setTranslatedText(result);
      // A poll's answers go with the text.
      const poll = pollFromMeta(comment.jsonMetadata);
      if (poll) setTranslatedOptions(await translatePollOptions(onTranslate, comment.permlink, poll.options, langCode).catch(() => null));
    } catch { setTranslateError(true); }
  };

  const isReplying = activeReply === comment.permlink;

  // Hive replies carry `author` as a plain string and a `user` block; the
  // off-chain ones merged in by mergeOffChainReplies carry an author OBJECT and
  // no `user` at all. Read both, so every comment here can point at its author's
  // profile and show their avatar.
  const authorName = (typeof comment.author === 'string'
    ? comment.author
    : comment.author?.username || comment.user?.username || '').replace(/^@/, '');
  const authorAvatar = comment.user?.avatar || comment.author?.profile?.images?.avatar;

  // Use pre-rendered HTML if available, strip "replied to" metadata
  const getCommentHtml = () => {
    // Not rendered (yet): plain text, never the raw (unsanitized) body.
    let html = renderedBodies?.[comment.permlink] || plainTextToHtml(comment.body);
    return html
      .replace(/<p>\s*<sup>\s*replied to\s*<a[^>]*>.*?<\/a>\s*<\/sup>\s*<\/p>/gi, '')
      .replace(/<sup>\s*replied to\s*<a[^>]*>.*?<\/a>\s*<\/sup>/gi, '')
      .replace(/\n?<sup>replied to \[.*?\]\([^)]*\)<\/sup>/g, '');
  };

  if (comment.isLowReputation || comment.isHidden || comment.isMuted) return null;

  if (collapsed) {
    return (
      <div className="commentItem">
        <div className="comment-collapsed-bar" {...pressable(() => setCollapsed(false))} aria-expanded={false}>
          <img className="comment-collapsed-avatar" src={authorAvatar} alt="" />
          <span className="comment-collapsed-name">@{authorName}<PremiumBadge username={authorName} size={11} /></span>
          <Icon name="expand_more" size={18} className="comment-collapsed-chevron" />
        </div>
      </div>
    );
  }

  const hasChildren = comment.children && comment.children.length > 0;

  return (
    <div className={`commentWrapper ${depth > 0 ? 'nested' : ''}`}>
      {/* Main comment row */}
      <div className="commentItem">
        {authorName ? (
          <Link to={`/@${authorName}`} className="commentAvatar" aria-label={`@${authorName}`} onClick={(e) => e.stopPropagation()}>
            <img src={authorAvatar} alt="" />
          </Link>
        ) : (
          <div className="commentAvatar">
            <img src={authorAvatar} alt="" />
          </div>
        )}
        <div className="commentContent">
          <div className="commentMeta">
            {authorName ? (
              <Link to={`/@${authorName}`} className="commentUsername" onClick={(e) => e.stopPropagation()}>{authorName}</Link>
            ) : (
              <span className="commentUsername">{comment.user?.username}</span>
            )}
            {/* The commenter's badge or Pro mark, after the name. */}
            <PremiumBadge username={authorName || comment.user?.username} size={11} />
            {comment.timeAgo && <span className="commentTime">· {comment.timeAgo}</span>}
            {isPinned && (
              <span className="commentPinned"><Icon name="push_pin" size={12} fill />{t('comments.section.pinnedByCreator')}</span>
            )}
            <button type="button" className="comment-collapse-chevron" onClick={() => setCollapsed(true)} aria-label={t('common.actions.showLess')}><Icon name="expand_less" size={18} /></button>
          </div>
          <RawHtml className="commentText markdown-view" html={getCommentHtml()} />
          {comment.onChain !== false && pollFromMeta(comment.jsonMetadata) && (
            <PollCard snap={{ owner: comment.author, permlink: comment.permlink, poll: pollFromMeta(comment.jsonMetadata) }} labels={translatedOptions} />
          )}
          {translatedText && (
            <div className="comment-translation">
              <div className="comment-translation-header">
                <Icon name="translate" size={14} />
                <span>{t('shorts.comments.translation')}</span>
                <button type="button" className="comment-translation-dismiss" aria-label={t('common.actions.close')} onClick={() => { setTranslatedText(null); setTranslatedOptions(null); clearTranslation?.(comment.permlink); clearTranslation?.(`${comment.permlink}#poll`); }}><Icon name="close" size={14} /></button>
              </div>
              <p>{translatedText}</p>
            </div>
          )}
          {translateError && <div className="comment-translation comment-translation--error"><p>{t('shorts.comments.translationFailed')}</p></div>}
          <div className="commentActions">
            <button
              type="button"
              className={`comment-report-btn${isReported('comment', `${comment.author}/${comment.permlink}`) ? ' reported' : ''}`}
              onClick={() => setIsReportOpen(true)}
              title={t('shorts.comments.reportComment')}
              aria-label={t('shorts.comments.reportComment')}
            >
              <Icon name="flag" size={16} fill={isReported('comment', `${comment.author}/${comment.permlink}`)} />
            </button>
            <TranslateButton onTranslate={handleTranslate} isTranslating={!!translating?.[comment.permlink]} compact />
            <span className="commentReward">{rewardLabel(comment.stats?.total_hive_reward ?? 0)}</span>
            <button
              type="button"
              className="replyBtn"
              onClick={() => {
                setActiveReply(comment.permlink);
                setReplyText('');
              }}
            >
              {t('common.actions.reply')}
            </button>
            {onTogglePin && depth === 0 && (
              <button type="button" className="replyBtn" onClick={() => onTogglePin(comment)} disabled={pinBusy}>
                {isPinned ? t('comments.section.unpin') : t('comments.section.pin')}
              </button>
            )}
            <CommentVoteTooltip
              voteKind="comment"
              author={comment.author}
              permlink={comment.permlink}
              showTooltip={showTooltip && activeTooltipPermlink === comment.permlink}
              setShowTooltip={setShowTooltip}
              setCommentList={setCommentList}
              setActiveTooltipPermlink={setActiveTooltipPermlink}
              weight={weight}
              setWeight={setWeight}
              voteValue={voteValue}
              setVoteValue={setVoteValue}
              accountData={accountData}
              setAccountData={setAccountData}
              cachedDynamicProps={cachedDynamicProps}
              onVoteDataRefresh={onVoteDataRefresh}
              compact
            />
          </div>

          {/* Reply Input */}
          {isReplying && (
            <div className="replyInputWrapper">
              <Composer
                inputRef={replyInputRef}
                rows={1}
                value={replyText}
                onChange={setReplyText}
                placeholder={t('shorts.comments.replyPlaceholder')}
                disabled={postingComment}
                autoFocus
                toHtml={shortsCommentPreviewHtml}
                previewMarkdownClass="commentText"
                pickerProps={{ align: 'left', openDirection: 'up', portal: true }}
                // A poll goes on Hive: not under an off-chain comment.
                polls={comment.onChain !== false}
                onCancel={() => setActiveReply(null)}
                onSubmit={({ meta }) => handlePostComment(authorName, comment.permlink, replyText, true, comment.onChain === false, meta)}
                submitting={postingComment}
                submitIcon={null}
                submitLabel={t('common.actions.reply')}
              />
            </div>
          )}

          {/* Show replies toggle */}
          {hasChildren && (
            <button
              type="button"
              className="viewRepliesBtn"
              onClick={() => setShowReplies(!showReplies)}
              aria-expanded={showReplies}
            >
              {showReplies ? t('shorts.comments.hideReplies', { count: comment.children.length }) : t('shorts.comments.viewReplies', { count: comment.children.length })}
              <Icon name={showReplies ? 'expand_less' : 'expand_more'} size={16} />
            </button>
          )}
        </div>
        {/* The vote, in its own column on the right (18a) */}
        <button
          type="button"
          className={`commentVote${comment.has_voted ? ' liked' : ''}`}
          onClick={() => toggleVoteTooltip(comment.author, comment.permlink)}
          aria-pressed={!!comment.has_voted}
          aria-label={t('watch.actions.vote')}
        >
          <Icon name="arrow_upward" size={18} fill={!!comment.has_voted} />
          <span>{comment.stats?.num_likes ?? 0}</span>
        </button>
      </div>

      {/* Nested replies — outside the flex row, with thread line */}
      {showReplies && hasChildren && depth < maxDepth && (
        <div className="commentThreadArea">
          <div className="nestedComments">
            {comment.children.map((child) => (
              <CommentItem
                key={child.id}
                comment={child}
                depth={depth + 1}
                formatNumber={formatNumber}
                toggleVoteTooltip={toggleVoteTooltip}
                showTooltip={showTooltip}
                activeTooltipPermlink={activeTooltipPermlink}
                setShowTooltip={setShowTooltip}
                setActiveTooltipPermlink={setActiveTooltipPermlink}
                setCommentList={setCommentList}
                weight={weight}
                setWeight={setWeight}
                voteValue={voteValue}
                setVoteValue={setVoteValue}
                accountData={accountData}
                setAccountData={setAccountData}
                cachedDynamicProps={cachedDynamicProps}
                onVoteDataRefresh={onVoteDataRefresh}
                activeReply={activeReply}
                setActiveReply={setActiveReply}
                replyText={replyText}
                setReplyText={setReplyText}
                handlePostComment={handlePostComment}
                postingComment={postingComment}
                user={user}
                renderedBodies={renderedBodies}
                onTranslate={onTranslate}
                getTranslation={getTranslation}
                clearTranslation={clearTranslation}
                translating={translating}
              />
            ))}
          </div>
        </div>
      )}
      {isReportOpen && (
        <ReportModal
          isOpen={isReportOpen}
          onClose={() => setIsReportOpen(false)}
          type="comment"
          target={{ author: comment.author, permlink: comment.permlink }}
        />
      )}
    </div>
  );
};

export default VideoShort;