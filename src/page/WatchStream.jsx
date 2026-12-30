import { pressable } from '../lib/pressable';
import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Navigate, Link } from 'react-router-dom';
import axios from 'axios';
import {
  HangoutsProvider, StandaloneWatch, StreamVideo, StreamViewerCount, StreamQualityControl, ChatPanel, CollabRequest, useChat, useBoostStore, useRoomBoost, BoostOverlay,
} from '@snapie/hangouts-react';
import '@snapie/hangouts-react/src/styles/hangouts.css';
import StreamBoostButton from '../components/openpods/StreamBoostButton';
import StreamPointsButton from '../components/openpods/StreamPointsButton';
import StreamMoreMenu from '../components/openpods/StreamMoreMenu';
import StreamVoteButton from '../components/openpods/StreamVoteButton';
import { StreamRewindPlayer } from '../components/openpods/StreamRewind';
import { useStreamRewind } from '../hooks/useStreamRewind';
import CroppableStreamVideo from '../components/openpods/CroppableStreamVideo';
import LiveAdLayer from '../components/openpods/LiveAdLayer';
import StreamFullscreenButton from '../components/openpods/StreamFullscreenButton';
import StreamWatermark from '../components/openpods/StreamWatermark';
import StreamSignInButton from '../components/openpods/StreamSignInButton';
import StreamBoostGoalBar from '../components/openpods/StreamBoostGoalBar';
import StreamVolumeControl, { useStreamVolume } from '../components/openpods/StreamVolume';
import { LiveCaptionsOverlay, useCaptionsPref } from '../components/openpods/LiveCaptions';
import { useBoostLabels } from '../components/openpods/boostLabels';
import { useBattleLabels } from '../components/openpods/battleLabels';
import { useLiveLabels, raidPath } from '../components/openpods/liveLabels';
import FloatingStreamPoll from '../components/openpods/FloatingStreamPoll';
import { toggleStreamFullscreen, releaseStreamOrientation } from '../utils/streamFullscreen';
import useLayoutMediaQuery from '../hooks/useLayoutMediaQuery';
import useReleaseOnKeyboardClose from '../hooks/useReleaseOnKeyboardClose';
import { isBlacklisted } from '../utils/hiveBlacklist';
import { useStreamSession } from '../hooks/useStreamSession';
import { useLiveStreamPager } from '../hooks/useLiveStreamPager';
import { useStreamChatMirror } from '../hooks/useStreamChatMirror';
import { fetchVideoDetails } from '../lib/videoData';
import { defaultEndpoint, findRoomEndpoint } from '../utils/hangoutsEndpoints';
// The mobile layout reuses the shorts page's classes — load its styles too.
import './Short.scss';
import SEOHead from '../components/SEOHead';
import BarLoader from '../components/Loader/BarLoader';
import Card3 from '../components/Cards/Card3';
import AuthorBadge from '../components/AuthorBadge/AuthorBadge';
import PremiumBadge from '../components/PremiumBadge/PremiumBadge';
import { Button, DockTile, EmptyState, Icon, Segmented, StatusPill } from '../components/v2/ui';
import { useAvatarUrl } from '../utils/avatarCache';
import { formatTimeAgo } from '../i18n';

import { TAG_FEED_URL } from '../utils/config';
import { useTranslation } from 'react-i18next';
import './WatchStream.scss';

// A room lives on exactly ONE hangouts deployment (VITE_HANGOUTS_API_URLS), e.g.
// a stream started from OBS is created on the server that has the templates.
// So the page looks the room up across all of them, like LiveStreamPlayer, and
// connects to that server's API + LiveKit pair.
const IMAGE_KEY = import.meta.env.VITE_IMAGE_SERVER_API_KEY;
// The viewer's last vertical/full choice on phones. A per-device convenience,
// so plain localStorage; vertical is the default when nothing is stored.
const VERTICAL_PREF_KEY = 'ws-vertical-view';
function readVerticalPref() {
  try { return localStorage.getItem(VERTICAL_PREF_KEY) !== '0'; } catch { return true; }
}
// Chat over the picture, on or off. Same kind of convenience; on unless turned off.
const CHAT_OVERLAY_KEY = 'ws-chat-overlay';
function readChatOverlayPref() {
  try { return localStorage.getItem(CHAT_OVERLAY_KEY) !== '0'; } catch { return true; }
}

/**
 * The chat composer, docked to the bottom of the screen like the shorts
 * comment bar — separate from the chat overlay, which shows messages only.
 * Must live inside <StandaloneWatch> to reach the LiveKit room context.
 */
function StreamChatBar({ canChat, needsSignIn = false, onSignIn, signingIn = false, onSent }) {
  // The SDK's chat hook — ChatPanel renders what THIS publishes. LiveKit's
  // own useChat is a different transport; sending on it meant neither the
  // viewer nor the streamer ever saw the message.
  const { t } = useTranslation();
  const { sendMessage } = useChat();
  const [text, setText] = useState('');
  const fieldRef = useRef(null);
  useReleaseOnKeyboardClose(fieldRef);
  const submit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg || !canChat) return;
    void sendMessage(msg);
    setText('');
    fieldRef.current?.blur(); // phones: sent, so the keyboard closes
    try { onSent?.(msg); } catch { /* mirroring is best-effort */ }
  };
  return (
    <form className="shortsBottomComment ws-shorts__bar" onSubmit={submit}>
      <textarea
        ref={fieldRef}
        rows={1}
        placeholder={canChat ? t('misc.watchStream.saySomething') : (signingIn ? t('misc.watchStream.waitingWallet') : t('misc.watchStream.signInToChat'))}
        value={text}
        // Signed in to 3Speak but not to the room yet: tapping the box is the
        // "I want to chat" moment, so that is when the wallet is asked.
        readOnly={!canChat && needsSignIn}
        onFocus={() => { if (!canChat && needsSignIn && !signingIn) onSignIn?.(); }}
        disabled={!canChat && !needsSignIn}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e); }}
      />
      <button className="sendCommentBtn" type="submit" disabled={!canChat || !text.trim()} aria-label={t('misc.watchStream.sendMessage')}>
        <Icon name="send" size={20} fill />
      </button>
    </form>
  );
}

/** Time on air for the live strip (18c): "1:24:08", from the server's go-live
 *  stamp. Nothing while the host has not pressed Start yet. */
/** How often an open stream page checks that the room still exists. */
const ROOM_CHECK_MS = 15000;

function LiveClock({ since }) {
  const start = since ? new Date(since).getTime() : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!Number.isFinite(start)) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [start]);
  if (!Number.isFinite(start)) return null;
  const s = Math.max(0, Math.floor((now - start) / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return <span className="ws-clock" role="timer">{h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`}</span>;
}

function SupporterRow({ rank, name, amount }) {
  const avatar = useAvatarUrl(name, 'small');
  return (
    <li className="ws-supporters__row">
      <span className="ws-supporters__rank">{rank}</span>
      <img className="ws-supporters__avatar" src={avatar} alt="" loading="lazy" />
      <Link className="ws-supporters__name" to={`/@${name}`}>@{name}<PremiumBadge username={name} size={12} /></Link>
      <span className="ws-supporters__usd money">{amount}</span>
    </li>
  );
}

/** "Top supporters" beside the chat (18c). The server's tally for the whole
 *  stream (room metadata, hangouts server 0.26.23+), so a viewer who joined
 *  late sees everyone; on an older server, the boosts seen since this page
 *  opened, summed per sender (the SDK's BoostStoreProvider inside
 *  StandaloneWatch keeps that list). Nothing is fetched here. */
function TopSupporters() {
  const { t } = useTranslation();
  const boosts = useBoostStore();
  const { top } = useRoomBoost();
  const rows = useMemo(() => {
    if (top.length > 0) {
      return top.map((s) => ({ name: s.account, amount: t('live.boost.dialog.supporterAmount').replace('{amount}', s.hbd.toFixed(2)) }));
    }
    const bySender = new Map();
    for (const b of boosts || []) {
      if (!b?.sender) continue;
      const row = bySender.get(b.sender) || { name: b.sender, usd: 0 };
      row.usd += Number(b.usdAmount) || 0;
      bySender.set(b.sender, row);
    }
    return [...bySender.values()].sort((a, b) => b.usd - a.usd).map((r) => ({ name: r.name, amount: `$${r.usd.toFixed(2)}` }));
  }, [boosts, top, t]);
  if (!rows.length) {
    return <EmptyState icon="rocket_launch" title={t('misc.watchStream.noSupporters')} className="ws-supporters__empty" />;
  }
  return (
    <ol className="ws-supporters">
      {rows.map((r, i) => <SupporterRow key={r.name} rank={i + 1} name={r.name} amount={r.amount} />)}
    </ol>
  );
}

/**
 * The SDK's ChatPanel keeps its list on the newest message with
 * `bottomRef.scrollIntoView()`, which scrolls every scrollable ancestor too:
 * with the chat beside the player, the PAGE jumped down on load and again on
 * every new message. This ref callback gives that one node a scrollIntoView
 * that only scrolls the message list. The observer re-applies it if the SDK
 * remounts the list.
 */
function keepChatScrollInside(el) {
  if (!el) return undefined;
  const patch = () => {
    el.querySelectorAll('.hh-chat__messages > :last-child').forEach((node) => {
      if (node.dataset.wsPinned) return;
      node.dataset.wsPinned = '1';
      node.scrollIntoView = function scrollListOnly() {
        const list = this.parentElement;
        if (list) list.scrollTop = list.scrollHeight;
      };
    });
  };
  patch();
  const mo = new MutationObserver(patch);
  mo.observe(el, { childList: true, subtree: true });
  return () => mo.disconnect();
}

const PHONE_LAYOUT = '(max-width: 820px), (orientation: landscape) and (max-height: 500px)';

export default function WatchStream() {
  const { t } = useTranslation();
  // The SDK's goal bar text in the site language (live.boost.dialog).
  const boostLabels = useBoostLabels();
  const battleLabels = useBattleLabels();
  // Polls, predictions and raids in the site language (liveInteract.labels).
  const liveLabels = useLiveLabels();
  const { streamId } = useParams();
  const navigate = useNavigate();
  // The host raided another stream: go along to it.
  const onRaid = useCallback((target) => navigate(raidPath(target)), [navigate]);
  const { aioha, sessionToken, hangoutsUser, connectReady, joinKey, needsSignIn, canInteract, signIn, signingIn } = useStreamSession();

  const [state, setState] = useState({ status: 'loading', room: null, hivePost: null });
  const [endpoint, setEndpoint] = useState(() => defaultEndpoint());
  const [copied, setCopied] = useState(false);
  // Desktop side panel: the chat, or who boosted the stream the most (18c).
  const [chatTab, setChatTab] = useState('chat');
  const [recommended, setRecommended] = useState({ loading: false, videos: [] });
  // Phones get a shorts-style full-bleed player rather than the desktop grid.
  // A phone rotated to landscape exceeds the 820px width breakpoint, so a SHORT
  // landscape viewport (phones, not tablets/desktop) counts as mobile too. The
  // choice is frozen while fullscreen: Fullscreen turns the phone, and swapping
  // to the desktop grid mid-turn remounts the player.
  const mobileLayout = useLayoutMediaQuery(PHONE_LAYOUT);
  const [isLandscape, setIsLandscape] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(orientation: landscape)').matches === true,
  );
  const [phoneLandscape, setPhoneLandscape] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(orientation: landscape) and (max-height: 500px)').matches === true,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const land = window.matchMedia('(orientation: landscape)');
    const phone = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
    const update = () => { setIsLandscape(land.matches); setPhoneLandscape(phone.matches); };
    update();
    land.addEventListener('change', update);
    phone.addEventListener('change', update);
    return () => { land.removeEventListener('change', update); phone.removeEventListener('change', update); };
  }, []);

  // Fullscreen (phones, a landscape stream): the whole page goes fullscreen, so
  // the boost and report dialogs still show over it, and the phone turns
  // sideways. Sideways or fullscreen, the page takes the wide layout.
  const [phoneFull, setPhoneFull] = useState(false);
  useEffect(() => {
    const sync = () => {
      const on = !!document.fullscreenElement;
      setPhoneFull(on);
      if (!on) releaseStreamOrientation();
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { /* already left */ });
    };
  }, []);
  const wide = phoneLandscape || phoneFull;
  const toggleFullscreen = () => { toggleStreamFullscreen(); };

  // Landscape only (mobile): the author/info block auto-hides 3s after it last
  // appeared and comes back on a screen tap. Portrait keeps it always visible.
  const [infoVisible, setInfoVisible] = useState(true);
  const hideTimerRef = useRef(null);
  const revealInfo = useCallback(() => {
    setInfoVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (wide) hideTimerRef.current = setTimeout(() => setInfoVisible(false), 3000);
  }, [wide]);
  useEffect(() => {
    revealInfo();
    return () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); };
  }, [revealInfo]);

  const [chatOverlayOn, setChatOverlayOn] = useState(readChatOverlayPref);
  const toggleChat = () => setChatOverlayOn((v) => {
    try { localStorage.setItem(CHAT_OVERLAY_KEY, v ? '0' : '1'); } catch { /* storage off */ }
    return !v;
  });
  // H11: the viewer's live captions switch (shown only while the host captions).
  const [captionsOn, toggleCaptions] = useCaptionsPref();
  // Phones: the viewer's "clean view". Everything over the picture goes (rail,
  // caption, chat, composer, quality, back); one small button in the top-right
  // corner brings it all back.
  const [controlsHidden, setControlsHidden] = useState(false);

  // Dual format: a landscape stream on a phone held upright plays as a vertical,
  // draggable crop by default. The switch only appears when the stream really is
  // landscape (CroppableStreamVideo reads the decoded frame size), and a phone
  // turned sideways always gets the full frame.
  const [streamLandscape, setStreamLandscape] = useState(null);
  const [verticalPref, setVerticalPref] = useState(readVerticalPref);
  const toggleVertical = () => {
    setVerticalPref((v) => {
      const next = !v;
      try { localStorage.setItem(VERTICAL_PREF_KEY, next ? '1' : '0'); } catch { /* private mode */ }
      return next;
    });
  };
  const canCrop = !isLandscape && !phoneFull && streamLandscape === true;
  const verticalOn = !isLandscape && !phoneFull && verticalPref;
  // While LiveAdLayer holds the stream for a pre-roll: the stream's sound is off
  // and, on phones, its chrome (chat, rail, caption) steps out of the ad's way.
  const [prerollHold, setPrerollHold] = useState(false);
  // Rewind (H14): the Pro DVR's last minutes over the live picture; the live
  // sound is held while it plays.
  const rewind = useStreamRewind(endpoint?.api, streamId, sessionToken);
  // The viewer's own level and mute, the same on every stream.
  const vol = useStreamVolume();
  // Swipe/scroll to the next live stream, shorts-style. No-op when nothing else
  // is live.
  const { containerRef: pagerRef, hasNext: hasNextLive } = useLiveStreamPager({
    currentRoom: streamId,
    enabled: mobileLayout && !wide,
  });

  // Detect the live stream via the room lookup (works for unlisted too), then
  // ask Hive whether the host actually ANNOUNCED it.
  //
  // The room's `post` field is seeded from the create-room form and exists
  // whether or not anything was ever broadcast, so it can't answer that — only
  // the chain can. An announced stream publishes under `host/<roomName>`, and
  // when that post exists the ordinary watch page is the better home for the
  // stream: it already carries votes, payout, comments, playlists, and it
  // swaps the live player for the recording once the VOD publishes. See the
  // redirect below.
  useEffect(() => {
    let alive = true;
    setState({ status: 'loading', room: null, hivePost: null });
    if (!streamId || !defaultEndpoint().api) { setState({ status: 'notfound', room: null, hivePost: null }); return undefined; }
    findRoomEndpoint(streamId)
      .then((ep) => {
        if (alive) setEndpoint(ep);
        return fetch(`${ep.api}/rooms/${encodeURIComponent(streamId)}`);
      })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (room) => {
        if (!alive) return;
        if (!room || room.mode !== 'standalone') {
          setState({ status: 'notlive', room: room || null, hivePost: null });
          return;
        }
        let hivePost = null;
        try { hivePost = room.host ? await fetchVideoDetails(room.host, streamId) : null; }
        catch { /* Hive unreachable — treat as unannounced and stay on this page */ }
        if (!alive) return;
        setState({ status: 'live', room, hivePost });
      })
      .catch(() => { if (alive) setState({ status: 'notfound', room: null, hivePost: null }); });
    return () => { alive = false; };
  }, [streamId]);

  // The host ended the stream: its room goes. Without this the page kept the
  // LIVE pill and a running clock over "The streamer is offline".
  useEffect(() => {
    if (state.status !== 'live' || !endpoint?.api) return undefined;
    let alive = true;
    const id = setInterval(async () => {
      try {
        const res = await fetch(`${endpoint.api}/rooms/${encodeURIComponent(streamId)}`);
        if (alive && res.status === 404) setState((s) => (s.status === 'live' ? { ...s, status: 'ended' } : s));
      } catch { /* a moment offline: ask again next time */ }
    }, ROOM_CHECK_MS);
    return () => { alive = false; clearInterval(id); };
  }, [state.status, endpoint?.api, streamId]);

  const post = state.room?.post || {};
  const tags = Array.isArray(post.tags) ? post.tags : [];

  // Recommended videos related to the stream's first tag.
  useEffect(() => {
    let alive = true;
    const tag = tags[0];
    if (state.status !== 'live' || !tag) { setRecommended({ loading: false, videos: [] }); return undefined; }
    setRecommended({ loading: true, videos: [] });
    axios.get(`${TAG_FEED_URL}/videos/tag/${encodeURIComponent(tag)}?page=1&limit=8&type=videos`)
      .then((res) => { if (alive) setRecommended({ loading: false, videos: res.data?.videos || [] }); })
      .catch(() => { if (alive) setRecommended({ loading: false, videos: [] }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, tags[0]]);

  const mirrorChatToHive = useStreamChatMirror({
    author: state.room?.host,
    permlink: streamId,
    // `liveAt` is the server's stamp of the moment the host hit Start, which is
    // also when recording began — so timecodes line up with the VOD's timeline.
    // The post's timestamp is a fallback (the announcement lands seconds after
    // go-live); `createdAt` — when the room was OPENED, possibly long before —
    // is the last resort for rooms that pre-date the stamp.
    startedAt: state.room?.liveAt || state.hivePost?.created_at || state.room?.createdAt,
    hasPost: !!state.hivePost,
  });

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard unavailable */ }
  };

  // The stream page's frame while the room loads: strip, 16:9 player, title
  // and host lines, chat panel. Empty boxes the dither driver animates.
  if (state.status === 'loading') {
    return (
      <div className="ws-page ws-skeleton" aria-busy="true" aria-label={t('common.status.loading')}>
        <div className="ws-skeleton__strip" />
        <div className="ws-grid">
          <div className="ws-col-main">
            <div className="ws-skeleton__player" />
            <div className="ws-head">
              <div className="ws-head__text">
                <div className="ws-skeleton__title" />
                <div className="v2-skeleton is-line ws-skeleton__meta" />
              </div>
            </div>
            <div className="ws-skeleton__author">
              <div className="ws-skeleton__avatar" />
              <div className="v2-skeleton is-line" />
            </div>
          </div>
          <div className="ws-col-side">
            <div className="ws-skeleton__chat" />
          </div>
        </div>
      </div>
    );
  }

  // An announced stream that ended: its post page shows the recording as it
  // processes, then plays it.
  if (state.status === 'ended' && state.hivePost && state.room?.host) {
    return <Navigate to={`/@${state.room.host}/${streamId}`} replace />;
  }

  if (state.status !== 'live') {
    const notLive = state.status === 'notlive';
    const ended = state.status === 'ended';
    return (
      <div className="ws-error">
        <EmptyState
          icon={notLive || ended ? 'live_tv' : 'search_off'}
          title={ended ? t('misc.watchStream.ended') : notLive ? t('misc.watchStream.notLive') : t('misc.watchStream.notFound')}
          action={(
            <div className="ws-error__actions">
              <Button variant="primary" next className="ws-error-btn" onClick={() => navigate('/openpods')}>
                {t('misc.watchStream.browse')}
              </Button>
              {/* The way out a dead link needs, like the live view's back button. */}
              <Button variant="secondary" icon="arrow_back" className="ws-error-back" onClick={() => navigate('/')}>
                {t('misc.watchStream.back')}
              </Button>
            </div>
          )}
        />
      </div>
    );
  }

  const { room } = state;

  // Announced on Hive → hand the viewer to the real watch page, which is the
  // same stream plus everything a post gets: votes, payout, comments, playlists
  // and the VOD once it publishes. It renders the live player in the video slot
  // and puts this chat where the reaction panel goes (see Watch.jsx).
  //
  // Desktop only. On a phone the shorts-style layout below is the better
  // experience and the watch page's sidebar — where the chat would live — is
  // collapsed away anyway.
  if (!mobileLayout && state.hivePost) {
    return <Navigate to={`/@${room.host}/${streamId}`} replace />;
  }
  const host = room.host;
  // A host on @hiveio's blacklist: the stream is not shown (desktop goes through
  // the /@host/... route gate above).
  if (isBlacklisted(host)) {
    return (
      <div className="watch-error">
        <EmptyState icon="visibility_off" title={t('watch.errors.notAvailable')} />
      </div>
    );
  }
  // Set by the hangouts server on a stream started from OBS by a non-Pro host.
  const showWatermark = !!(room.headless && room.watermark);
  const title = post.title || room.title;
  const description = post.description || room.description || '';

  // --- mobile: the shorts layout, rendered exactly as Short.jsx does -------
  // Top level, NOT inside .play-container: `.short-main` is position:fixed at
  // ≤767px and a wrapper with its own layout context was penning it in, which
  // is why the player sat inline with the nav instead of covering the screen.
  if (mobileLayout) {
    return (
      <>
        <SEOHead title={t('misc.watchStream.seoTitle', { title })} author={host} url={window.location.href} />
        <HangoutsProvider
          apiBaseUrl={endpoint.api}
          livekitServerUrl={endpoint.lk}
          imageServerApiKey={IMAGE_KEY || undefined}
          sessionToken={sessionToken || undefined}
          username={hangoutsUser || undefined}
          aioha={aioha}
        >
          {!connectReady ? <BarLoader /> : (
            <StandaloneWatch key={joinKey} roomName={streamId} connecting={<BarLoader />} audioMuted={prerollHold || rewind.active || vol.muted} audioVolume={vol.volume} onRaid={onRaid} liveLabels={liveLabels}>
              <div className={`short-main no-bottom-bar ws-shorts${wide ? ' ws-shorts--landscape' : ''}${!infoVisible ? ' ws-info-hidden' : ''}${prerollHold ? ' ws-preroll-on' : ''}${chatOverlayOn ? '' : ' ws-chat-off'}${controlsHidden ? ' ws-controls-hidden' : ''}`}>
                <div className="videoWrapper">
                  <div className="videoContainer" ref={pagerRef} onClick={revealInfo}>
                    {/* The goal bar goes in the info block below, not over the bottom
                        of the picture, where the caption and chat composer are. */}
                    <CroppableStreamVideo vertical={verticalOn} onOrientation={setStreamLandscape} showBoostGoal={false} />
                    {/* Free host streaming from OBS: draw the 3Speak mark the
                        browser studio would have burned in. Follows the crop. */}
                    <StreamWatermark show={showWatermark} />
                    {/* A browser studio draws boosts into its picture; a stream straight
                        from OBS has no studio, so the page shows them. */}
                    {room.headless && <BoostOverlay />}
                    <LiveCaptionsOverlay show={captionsOn && !controlsHidden} />
                    <StreamRewindPlayer rewind={rewind} />
                    {/* Ticker + drawn banner. The ticker runs along the top edge, over the back button / quality row. */}
                    <LiveAdLayer
                      host={host}
                      room={streamId}
                      fit={verticalOn && streamLandscape ? 'cover' : 'contain'}
                      tickerTop="env(safe-area-inset-top, 0px)"
                      onPreroll={setPrerollHold}
                    />

                    {/* Same back affordance as the shorts feed. */}
                    <button
                      className="shortBackBtn"
                      // Back to where the viewer came from (a profile, a feed), like
                      // the shorts feed; home only when the stream was opened
                      // straight from a link and there is nothing in the app to go back to.
                      onClick={(e) => { e.stopPropagation(); if (window.history.state?.idx > 0) navigate(-1); else navigate('/'); }}
                      title={t('misc.watchStream.back')}
                      aria-label={t('misc.watchStream.back')}
                    >
                      <Icon name="arrow_back" size={20} />
                    </button>

                    {/* Quality lives in the top-right corner, not the rail. */}
                    <div className="ws-shorts__quality" onClick={(e) => e.stopPropagation()}>
                      <StreamQualityControl />
                    </div>

                    {hasNextLive && (
                      <div className="ws-shorts__next-hint" aria-hidden="true">
                        <Icon name="swipe_up" size={16} />
                        {t('misc.watchStream.swipeNext')}
                      </div>
                    )}

                    <div className="bottomOverlay">
                      {/* The host's boost goal, slim, above LIVE and the author. */}
                      <StreamBoostGoalBar className="ws-shorts__goal" />
                      <div className="ws-shorts__live">
                        <StatusPill tone="live" className="ws-live-tag">{t('feeds.live.badge')}</StatusPill>
                        <StreamViewerCount render={(c) => (
                          <span className="ws-shorts__watching">
                            <Icon name="visibility" size={14} /><span className="num">{c}</span>
                          </span>
                        )} />
                      </div>
                      <div className="userRow" onClick={(e) => e.stopPropagation()}>
                        <AuthorBadge author={host} showFollow fetchFollowers color="var(--on-media)" />
                      </div>
                      <div className="caption">
                        <p className="captionText">{title}</p>
                        {description && <p className="captionText ws-shorts__desc">{description}</p>}
                      </div>
                    </div>

                    <div className="actionSidebar" onClick={(e) => e.stopPropagation()}>
                      {/* Announced on Hive: vote on the stream's post (nothing otherwise). */}
                      <StreamVoteButton variant="rail" author={host} permlink={streamId} post={state.hivePost} />
                      <div className="actionItem" {...pressable(toggleChat)} aria-pressed={chatOverlayOn}>
                        <div className={`actionButton${chatOverlayOn ? ' liked' : ''}`}>
                          <Icon name="chat" size={24} fill={chatOverlayOn} />
                        </div>
                        <span className="actionLabel">{t('misc.watchStream.chat')}</span>
                      </div>
                      <CollabRequest variant="rail" canRequest={canInteract} />
                      <StreamBoostButton variant="rail" onSignIn={signIn} signingIn={signingIn} />
                      <StreamPointsButton variant="rail" />
                      <StreamVolumeControl variant="rail" volume={vol.volume} muted={vol.muted} onVolume={vol.setVolume} onToggleMute={vol.toggleMute} />
                      {streamLandscape === true && (
                        <div className="actionItem" {...pressable(toggleFullscreen)} aria-pressed={phoneFull}>
                          <div className="actionButton"><Icon name={phoneFull ? 'fullscreen_exit' : 'fullscreen'} size={24} /></div>
                          <span className="actionLabel">{phoneFull ? t('player.controls.exitFullscreen') : t('player.controls.fullscreen')}</span>
                        </div>
                      )}
                      <div className="actionItem" {...pressable(copyLink)}>
                        <div className="actionButton"><Icon name={copied ? 'check' : 'share'} size={24} /></div>
                        <span className="actionLabel">{copied ? t('common.actions.copied') : t('common.actions.share')}</span>
                      </div>
                      {/* Rewind, clip, captions, the crop switch, "Hide controls"
                          and Report: in More, so the rail keeps the main actions. */}
                      <StreamMoreMenu
                        variant="rail"
                        roomName={streamId}
                        host={host}
                        rewind={rewind}
                        captionsOn={captionsOn}
                        onToggleCaptions={toggleCaptions}
                        extraTiles={[
                          canCrop && {
                            id: 'crop',
                            icon: verticalPref ? 'crop_landscape' : 'crop_portrait',
                            label: verticalPref ? t('misc.watchStream.fullView') : t('misc.watchStream.verticalView'),
                            onClick: toggleVertical,
                          },
                          { id: 'hide-controls', icon: 'visibility_off', label: t('misc.watchStream.hideControls'), onClick: () => setControlsHidden(true) },
                        ]}
                      />
                    </div>

                    {controlsHidden && (
                      <button
                        type="button"
                        className="ws-shorts__show-controls"
                        onClick={(e) => { e.stopPropagation(); setControlsHidden(false); }}
                        aria-label={t('misc.watchStream.showControls')}
                        title={t('misc.watchStream.showControls')}
                      >
                        <Icon name="visibility" size={20} />
                      </button>
                    )}

                    {/* The running poll / prediction: its own layer, chat on or off. */}
                    <FloatingStreamPoll roomName={streamId} labels={liveLabels} />

                    {chatOverlayOn && (
                      <div className="ws-shorts__chat" ref={keepChatScrollInside}>
                        {/* Messages only — the composer lives in the bottom bar. */}
                        <ChatPanel readOnly readOnlyNotice="" liveLabels={liveLabels} />
                      </div>
                    )}
                  </div>
                </div>
                {/* Wide (sideways or fullscreen): the chat is a column on the right
                    that folds away; folded, a tab on the edge opens it again. */}
                {wide && (chatOverlayOn ? (
                  <div className="ws-side" onClick={(e) => e.stopPropagation()}>
                    <div className="ws-side__head">
                      <span>{t('misc.watchStream.chat')}</span>
                      <button type="button" onClick={toggleChat} aria-label={t('misc.watchStream.chatHide')} title={t('misc.watchStream.chatHide')}>
                        <Icon name="chevron_right" size={22} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="ws-side-open" onClick={(e) => { e.stopPropagation(); toggleChat(); }} aria-label={t('misc.watchStream.chatShow')} title={t('misc.watchStream.chatShow')}>
                    <Icon name="chat" size={20} />
                  </button>
                ))}
                {/* Chat switched off on the rail: the composer (and its "sign in to
                    chat" prompt) goes with the messages. */}
                {chatOverlayOn && !controlsHidden && (
                  <StreamChatBar canChat={canInteract} needsSignIn={needsSignIn} onSignIn={signIn} signingIn={signingIn} onSent={mirrorChatToHive} />
                )}
              </div>
            </StandaloneWatch>
          )}
        </HangoutsProvider>
      </>
    );
  }

  const startedAt = room.liveAt || state.hivePost?.created_at || null;

  // Logged out: the chat's composer slot invites a log in (30b). Signed in to
  // 3Speak but still a guest in the room: one tap signs them into the room.
  const chatNotice = needsSignIn
    ? <StreamSignInButton label={t('misc.watchStream.signInToChat')} onSignIn={signIn} busy={signingIn} />
    : (
      <div className="ws-chat-signin">
        <Icon name="lock" size={24} className="ws-chat-signin__icon" />
        <span className="ws-chat-signin__text">{t('misc.watchStream.loginToChat')}</span>
        <Button variant="primary" size={40} trailing="login" onClick={() => navigate('/login')}>{t('common.actions.login')}</Button>
      </div>
    );

  return (
    <div className="ws-page">
      <SEOHead title={t('misc.watchStream.seoTitle', { title })} author={host} url={window.location.href} />
      <HangoutsProvider
        apiBaseUrl={endpoint.api}
        livekitServerUrl={endpoint.lk}
        imageServerApiKey={IMAGE_KEY || undefined}
        sessionToken={sessionToken || undefined}
        username={hangoutsUser || undefined}
        aioha={aioha}
      >
        {!connectReady ? <BarLoader /> : (

        <StandaloneWatch key={joinKey} roomName={streamId} connecting={<BarLoader />} audioMuted={prerollHold || rewind.active || vol.muted} audioVolume={vol.volume} onRaid={onRaid} liveLabels={liveLabels}>
          {/* Live strip (18c): LIVE, time on air, who is watching, playback quality. */}
          <div className="ws-strip">
            <StatusPill tone="live" className="ws-live-tag">{t('feeds.live.badge')}</StatusPill>
            <LiveClock since={room.liveAt} />
            <StreamViewerCount render={(c) => <span className="ws-watching">{t('misc.watchStream.watching', { count: c })}</span>} />
            <span className="ws-strip__spacer" />
            <div className="ws-quality-slot">
              <StreamQualityControl />
            </div>
          </div>

          <div className="ws-grid">
            {/* Main column: the player, then the title with the tile dock beside it. */}
            <div className="ws-col-main">
              <div className="ws-player">
                <StreamVideo showLiveBadge={false} boostLabels={boostLabels} battleLabels={battleLabels} />
                <StreamWatermark show={showWatermark} />
                {/* A browser studio draws boosts into its picture; a stream straight
                    from OBS has no studio, so the page shows them. */}
                {room.headless && <BoostOverlay />}
                <StreamVolumeControl volume={vol.volume} muted={vol.muted} onVolume={vol.setVolume} onToggleMute={vol.toggleMute} />
                <LiveCaptionsOverlay show={captionsOn} />
                <StreamRewindPlayer rewind={rewind} />
                <LiveAdLayer host={host} room={streamId} onPreroll={setPrerollHold} />
                {/* The creator on the player, with Follow (18c). */}
                <div className="ws-creator">
                  <AuthorBadge author={host} showFollow subtitle={title} />
                </div>
                {/* Only shown in fullscreen: the dock's Full tile is out of reach there. */}
                <StreamFullscreenButton />
              </div>

              <div className="ws-head">
                <div className="ws-head__text">
                  <h1 className="ws-title">{title}</h1>
                  <div className="ws-meta">
                    {startedAt && <span>{t('misc.watchStream.startedAgo', { when: formatTimeAgo(startedAt, { style: 'narrow' }) })}</span>}
                    {startedAt && tags.length > 0 && <span aria-hidden="true"> · </span>}
                    {tags.map((tag) => (
                      <Link key={tag} className="ws-meta__tag" to={`/t/${tag}`}>#{tag}</Link>
                    ))}
                  </div>
                </div>

                {/* Tile dock (18c, 30b): vote (announced on Hive only), taking
                    part, boost, points, share, fullscreen, then More (rewind,
                    clip, captions, report). */}
                <div className="ws-dock">
                  <StreamVoteButton author={host} permlink={streamId} post={state.hivePost} />
                  {needsSignIn
                    ? <StreamSignInButton variant="dock" label={t('misc.watchStream.signInRaiseHand')} onSignIn={signIn} busy={signingIn} />
                    : <CollabRequest canRequest={canInteract} />}
                  <StreamBoostButton onSignIn={signIn} signingIn={signingIn} />
                  <StreamPointsButton />
                  <DockTile icon={copied ? 'check' : 'ios_share'} label={copied ? t('common.actions.copied') : t('common.actions.share')} onClick={copyLink} title={t('misc.watchStream.copyLink')} />
                  <StreamFullscreenButton variant="dock" label={t('misc.watchStream.full')} />
                  <StreamMoreMenu roomName={streamId} host={host} rewind={rewind} captionsOn={captionsOn} onToggleCaptions={toggleCaptions} />
                </div>
              </div>
            </div>

            {/* Side column: the chat, always beside the stream (18c). */}
            <aside className="ws-col-side">
              <div className="ws-chat">
                <div className="ws-chat__tabs">
                  <Segmented
                    size={36}
                    label={t('misc.watchStream.liveChat')}
                    value={chatTab}
                    onChange={setChatTab}
                    options={[
                      { value: 'chat', label: t('misc.watchStream.chat') },
                      { value: 'supporters', label: t('misc.watchStream.topSupporters') },
                    ]}
                  />
                </div>
                {/* Stays mounted on the other tab, so the conversation is still there. */}
                <div className="ws-chat__pane" hidden={chatTab !== 'chat'} ref={keepChatScrollInside}>
                  <ChatPanel
                    readOnly={!canInteract}
                    readOnlyNotice={chatNotice}
                    onMessageSent={mirrorChatToHive}
                    liveLabels={liveLabels}
                  />
                </div>
                {chatTab === 'supporters' && (
                  <div className="ws-chat__pane ws-chat__pane--supporters">
                    <TopSupporters />
                  </div>
                )}
              </div>
            </aside>

            <div className="ws-more">
              {description && (
                <div className="ws-desc">{description}</div>
              )}

              {(recommended.loading || recommended.videos.length > 0) && (
                <section className="ws-recommended">
                  <h2 className="ws-recommended-head">{tags[0] ? t('misc.watchStream.moreTag', { tag: tags[0] }) : t('misc.watchStream.moreVideos')}</h2>
                  <Card3 videos={recommended.videos} loading={recommended.loading} />
                </section>
              )}
            </div>
          </div>
        </StandaloneWatch>
        )}
      </HangoutsProvider>
    </div>
  );
}
