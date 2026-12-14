import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HangoutsProvider, HangoutsRoom, PHONE_SCREEN_LABEL_KEYS } from '@snapie/hangouts-react';
import { useShopLabels } from '../openpods/shopLabels';
import { useGpuRelayLabels } from '../openpods/gpuRelayLabels';
import '@snapie/hangouts-react/src/styles/hangouts.css';
import logoDark from '../../assets/image/3S_logodark.png';
import { useAppStore } from '../../lib/store';
import { useReviewModal } from '../../lib/reviewStore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { getCreatorSettings, isUploadBlocked } from '../../utils/creatorSettings';
import { useSupportBlock } from '../../lib/supportBlockStore';
import { firePendingAnnouncement, getAnnounceConfig } from '../../utils/openpodAnnounce';
import { publishStreamVod } from '../../utils/streamVod';
import { podcastChapters } from '../../utils/podcastChapters';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { defaultEndpoint, findRoomEndpoint } from '../../utils/hangoutsEndpoints';
import { storiesEnabledFor } from '../../utils/config';
import StreamStoryPrompt from '../openpods/StreamStoryPrompt';
import AnnounceOptions from '../openpods/AnnounceOptions';
import { useStudioCaptionsOptions, saveStreamCaptions } from '../openpods/studioCaptions';
import StreamHighlightsPanel from '../openpods/StreamHighlightsPanel';
import { Button, Icon } from '../v2/ui';
import './OpenPodModal.scss';

// Strip any trailing slash — useHangoutsRoom builds `${apiBaseUrl}/rooms` with a
// raw fetch, so a trailing slash yields `//rooms` and a 404 from the API.
const API_URL = (import.meta.env.VITE_HANGOUTS_API_URL || '').replace(/\/$/, '');
const LK_URL  = import.meta.env.VITE_LIVEKIT_URL || 'wss://livekit.3speak.tv';
const IMAGE_KEY = import.meta.env.VITE_IMAGE_SERVER_API_KEY;

// Hostnames whose rooms should be shared via the 3speak.tv deep link
// (where 3speak users land back inside their existing session). Anything
// else falls back to the standalone hangout site.
const THREE_SPEAK_HOSTS = new Set(['3speak.tv', 'preview.3speak.tv', '3speak.okinoko.io']);

// The studio persists its post composer to localStorage under this key; we
// reuse it to title/describe/thumbnail the published VOD.
const POST_DRAFT_KEY = 'hh-studio-post-draft';
function readPostDraft() {
  try {
    const raw = window.localStorage.getItem(POST_DRAFT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function buildOpenPodShareUrl(roomName, origin, mode) {
  // Where the link should DROP the recipient depends on what kind of session
  // it is. A standalone stream has a spectator-facing watch page; a conference
  // room has no such thing — you either join it or you see nothing — so its
  // link has to be the room route itself. Sharing /watch for a conference sent
  // people to a page with no stream on it.
  //
  // Built from the CURRENT host so a preview session shares a preview link
  // instead of a prod one that doesn't exist yet.
  if (origin && THREE_SPEAK_HOSTS.has(origin)) {
    return mode === 'standalone'
      ? `https://${origin}/watch/${roomName}`
      : `https://${origin}/openpods/${roomName}`;
  }
  return `https://hangout.3speak.tv/room/${roomName}`;
}

// Text of the studio's "Phone or tablet screen" source (SDK
// PhoneScreenSourceLabels). Built with a dynamic t() like the create form.
// The SDK's own list; copy, copied and close come from common.actions.
const PHONE_SOURCE_KEYS = PHONE_SCREEN_LABEL_KEYS.filter((k) => !['copy', 'copied', 'close'].includes(k));

export default function OpenPodModal({ isOpen, onClose, roomName, sessionToken, username, isAuthenticated }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // The studio's points shop text (suggested polls, rewards, bounties, bought time).
  const shopLabels = useShopLabels();
  // The GPU relay line in the studio's OBS dialog.
  const gpuRelayLabels = useGpuRelayLabels();
  const phoneSourceLabels = useMemo(() => ({
    ...Object.fromEntries(PHONE_SOURCE_KEYS.map((k) => [k, t(`live.phoneSource.${k}`)])),
    copy: t('common.actions.copy'),
    copied: t('common.actions.copied'),
    close: t('common.actions.close'),
  }), [t]);
  useWakeLock(isOpen);
  // Follow the 3speak-selected theme (light/dark/system) instead of
  // forcing the SDK widgets dark.
  const hhTheme = useAppStore((s) => s.getEffectiveTheme());
  const premiumStatus = usePremiumStatus(username);
  const isPremium = !!premiumStatus?.premium;
  // H11: what the studio needs to offer live captions (undefined = not offered).
  const studioCaptions = useStudioCaptionsOptions(username, isOpen);
  // Owned here so the studio can react: with no announcement there's no post
  // for a VOD to replace, so that option is hidden and inert.
  const [announceEnabled, setAnnounceEnabled] = useState(() => getAnnounceConfig().announceEnabled !== false);
  // A room lives on exactly ONE hangouts deployment — resolve which before
  // connecting, otherwise we'd join the wrong server and 404.
  const [endpoint, setEndpoint] = useState(() => defaultEndpoint());
  // An UNLISTED session is link-only, so announcing it on Hive is a
  // contradiction — the create dialog already hides the option, and this keeps
  // the studio's own toggle consistent (which also hides the VOD option, since
  // there'd be no post to replace).
  const [isUnlisted, setIsUnlisted] = useState(false);
  // Decides which share link the room hands out — see buildOpenPodShareUrl.
  const [roomMode, setRoomMode] = useState(null);
  // The host ended their stream — show a confirmation instead of dropping them
  // straight back to the lobby. Reset each time a session opens.
  const [streamEnded, setStreamEnded] = useState(false);
  // Room existence: 'checking' | 'exists' | 'gone'. A stream that ended leaves a
  // deleted room; refreshing on /openpods/:roomName must NOT try to connect to
  // it forever (the "connecting…" hang) — we detect the 404 and show the ended
  // state instead.
  const [roomStatus, setRoomStatus] = useState('checking');
  // Start Stream was pressed: the "announce it with a story" prompt in the post
  // tab is for BEFORE going live, so it goes away then.
  const [streamStarted, setStreamStarted] = useState(false);
  useEffect(() => { if (isOpen) { setStreamEnded(false); setStreamStarted(false); } }, [isOpen, roomName]);
  const openReview = useReviewModal((s) => s.openReview);
  useEffect(() => {
    if (!roomName) return;
    let alive = true;
    setRoomStatus('checking');
    findRoomEndpoint(roomName).then(async (ep) => {
      if (!alive) return;
      setEndpoint(ep);
      try {
        const res = await fetch(`${ep.api}/rooms/${encodeURIComponent(roomName)}`);
        if (!alive) return;
        if (res.status === 404) { setRoomStatus('gone'); return; }
        const room = res.ok ? await res.json() : null;
        setRoomStatus('exists');
        // Set explicitly both ways: only ever setting `true` meant the flag
        // stuck after opening an unlisted room and then a public one.
        const unlisted = room?.visibility === 'unlisted';
        setIsUnlisted(unlisted);
        setRoomMode(room?.mode || null);
        if (unlisted) setAnnounceEnabled(false);
      } catch { if (alive) setRoomStatus('exists'); /* transient error → fail open */ }
    }).catch(() => { if (alive) setRoomStatus('exists'); });
    return () => { alive = false; };
  }, [roomName]);

  // React fires child effects before parent effects. Without this flag,
  // HangoutsRoom.useEffect (join) fires before HangoutsProvider.useEffect
  // (setSessionToken on apiClient) — causing a 401 on every first join attempt.
  // By deferring HangoutsRoom's mount to the render AFTER HangoutsProvider's
  // effects have run, the token is guaranteed to be set before join() is called.
  // Guests don't need a session token, so they're ready as soon as the
  // modal opens.
  const [roomReady, setRoomReady] = useState(false);
  useEffect(() => {
    if (!isOpen || !roomName) {
      setRoomReady(false);
      return;
    }
    // Authenticated user → wait for the hangouts session token first.
    // Unauthenticated visitor → guest path; nothing to wait for.
    setRoomReady(isAuthenticated ? !!sessionToken : true);
  }, [sessionToken, isOpen, roomName, isAuthenticated]);

  const getShareUrl = useCallback(
    (name, origin) => buildOpenPodShareUrl(name, origin, roomMode),
    [roomMode],
  );

  if (!isOpen || !roomName) return null;

  // Audio recordings: close the OpenPods modal and forward the blob to
  // the AudioUploadModal at App level, pre-typed as a podcast. App.jsx
  // listens for the custom event and seeds the modal's first track.
  const handleAudioHandoff = async (file) => {
    if (isUploadBlocked(await getCreatorSettings(username))) {
      onClose();
      useSupportBlock.getState().showSupportBlock('upload');
      return;
    }
    onClose();
    window.dispatchEvent(new CustomEvent('open-audio-upload', {
      detail: {
        blob: file.blob,
        filename: file.filename,
        type: 'podcast',
        // Record as podcast (H23): chapters from stage changes and the host's marks.
        ...(Array.isArray(file.chapters) ? { chapters: podcastChapters(file.chapters, file.title, t) } : {}),
        ...(file.title ? { prefill: { title: file.title } } : {}),
      },
    }));
  };

  // Video recordings: park the MP4 in the share-target Cache that the
  // legacy /studio PWA-share pickup reads from, then navigate. Same
  // mechanic the SDK previously hardcoded — now provided by the
  // integrator so the SDK stays generic.
  const handleVideoHandoff = async (file) => {
    if (isUploadBlocked(await getCreatorSettings(username))) {
      onClose();
      useSupportBlock.getState().showSupportBlock('upload');
      return;
    }
    try {
      const cache = await caches.open('share-target-cache');
      await cache.put('/shared-video', new Response(file.blob, {
        headers: {
          'Content-Type': file.blob.type || 'video/mp4',
          'X-File-Name': file.filename,
        },
      }));
      onClose();
      window.location.href = '/embed-studio?shared=true';
    } catch (err) {
      console.error('OpenPod video handoff failed:', err);
    }
  };

  return (
    <div
      className="openpod-modal-overlay"
      onClick={(e) => {
        // Only count clicks that landed on the overlay itself, not
        // bubbled clicks from inside the modal. Confirm before
        // leaving so the host doesn't accidentally drop the room
        // by missing the modal edge.
        if (e.target !== e.currentTarget) return;
        // Already ended — no room to drop, so just close.
        if (streamEnded) { onClose(); return; }
        if (window.confirm(t('live.modal.leaveConfirm'))) {
          onClose();
        }
      }}
    >
      <div className="openpod-modal" data-hh-theme={hhTheme}>
        <HangoutsProvider
          apiBaseUrl={endpoint.api}
          livekitServerUrl={endpoint.lk}
          imageServerApiKey={IMAGE_KEY || undefined}
          sessionToken={sessionToken}
          username={username || undefined}
        >
          {(streamEnded || roomStatus === 'gone') ? (
            <div className="openpod-ended">
              <div className="v2-success is-accent openpod-ended__card">
                {/* 39c: the host's own stream ends on a thank-you, with a line on
                    the recording when there is a post for it to land on. */}
                <h2 className="openpod-ended__title">
                  {streamEnded ? t('live.modal.thanksForLive') : t('live.modal.thisStreamEnded')}
                </h2>
                {(!streamEnded || (announceEnabled && !isUnlisted)) && (
                  <p className="openpod-ended__text">
                    {streamEnded ? t('live.modal.recordingProcessing') : t('live.modal.noLongerLive')}
                  </p>
                )}
                {/* H13: the best moments of the stream, ready to post as Shorts. */}
                {streamEnded && roomMode === 'standalone' && (
                  <StreamHighlightsPanel api={endpoint.api} room={roomName} token={sessionToken || null} compact />
                )}
                <Button
                  variant="secondary"
                  size={44}
                  block
                  icon="star"
                  className="openpod-ended__feedback"
                  onClick={() => openReview({ area: 'stream', username: username || null, permlink: roomName || null })}
                >
                  {t('live.modal.howWasStream')}
                </Button>
                {/* Home, not the OpenPods lobby: a finished stream is done with
                    OpenPods. navigate('/') BEFORE onClose: OpenPods' URL-cleanup
                    effect fires on room-close and only rewrites to /openpods
                    while the browser is still on an /openpods address. */}
                <Button variant="primary" size={44} block icon="home" className="openpod-ended__home" onClick={() => { navigate('/'); onClose(); }}>{t('live.modal.backHome')}</Button>
              </div>
            </div>
          ) : (roomReady && roomStatus === 'exists') ? (
            <HangoutsRoom
              roomName={roomName}
              onLeave={onClose}
              onEnded={() => setStreamEnded(true)}
              onVideoHandoff={handleVideoHandoff}
              onAudioHandoff={handleAudioHandoff}
              onStreamStart={(post) => { setStreamStarted(true); firePendingAnnouncement(roomName, post); }}
              // Pro auto-VOD: publish the finished recording as this session's
              // video. Fire-and-forget into a module-level publisher so the
              // upload survives this modal unmounting when the room ends.
              onStreamVod={(file) => {
                // H11: the live captions become the replay's subtitles.
                void saveStreamCaptions({ author: username, permlink: file.roomName || roomName, captions: file.captions });
                // Normal path: the server publishes the VOD itself, even after
                // the host closes the tab, so there's nothing to show here.
                if (file.publishStatusUrl) return;
                // Legacy fallback: an older server handed us the blob to upload.
                const draft = readPostDraft();
                void publishStreamVod({
                  blob: file.blob,
                  filename: file.filename,
                  duration: file.duration,
                  roomName: file.roomName || roomName,
                  owner: username,
                  title: draft.title,
                  description: draft.description,
                  tags: draft.tags,
                  thumbnailUrl: draft.thumbnail,
                });
              }}
              canPublishVod={announceEnabled && !isUnlisted}
              phoneSourceLabels={phoneSourceLabels}
              shopLabels={shopLabels}
              gpuRelayLabels={gpuRelayLabels}
              isUnlisted={isUnlisted}
              // H11 live captions: host opt-in, off by default (studio Settings tab).
              captions={studioCaptions}
              renderPostExtras={(
                <>
                {/* Announce upfront (owner 2026-11-13): a story before going
                    live, not after. Unlisted streams are link-only, so none. */}
                {!streamStarted && !isUnlisted && storiesEnabledFor(username) && <StreamStoryPrompt />}
                <AnnounceOptions
                  announceType="post"
                  isPremium={isPremium}
                  showAnnounceToggle={!isUnlisted}
                  announceEnabled={announceEnabled}
                  onAnnounceEnabledChange={setAnnounceEnabled}
                />
                </>
              )}
              video
              embedded
              guestFallback
              getShareUrl={getShareUrl}
              watermarkLogoUrl={new URL(logoDark, window.location.origin).href}
              // Serve the OBS Browser Source overlay from OUR origin (/obs route,
              // current SDK, multi-endpoint aware) instead of the stale shared
              // hangout.3speak.tv/obs page.
              obsBaseUrl={window.location.origin}
            />
          ) : (
            <div className="openpod-connecting" role="status">
              <div className="openpod-connecting__card">
                <Icon name="progress_activity" size={20} className="v2-spin openpod-connecting__spin" />
                <span>{sessionToken ? t('live.modal.connecting') : t('live.modal.authenticating')}</span>
              </div>
            </div>
          )}
        </HangoutsProvider>
      </div>
    </div>
  );
}
