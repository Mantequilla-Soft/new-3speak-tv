import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HangoutsProvider, StandaloneWatch, StreamVideo, StreamViewerCount, ChatPanel, CollabRequest, useStreamLive } from '@snapie/hangouts-react';
import { defaultEndpoint, findRoomEndpoint } from '../../utils/hangoutsEndpoints';
import { useStreamSession } from '../../hooks/useStreamSession';
import StreamBoostButton from '../openpods/StreamBoostButton';
import StreamSignInButton from '../openpods/StreamSignInButton';
import LiveAdLayer from '../openpods/LiveAdLayer';
import StreamFullscreenButton from '../openpods/StreamFullscreenButton';
import StreamWatermark from '../openpods/StreamWatermark';
import StreamBoosts from '../openpods/StreamBoosts';
import StreamVolumeControl, { useStreamVolume } from '../openpods/StreamVolume';
import { useBoostLabels } from '../openpods/boostLabels';
import { useBattleLabels } from '../openpods/battleLabels';
import { LiveCaptionsOverlay, LiveCaptionsToggle, useCaptionsPref } from '../openpods/LiveCaptions';
import { useLiveLabels, raidPath } from '../openpods/liveLabels';
import '@snapie/hangouts-react/src/styles/hangouts.css';
import './LiveStreamPlayer.scss';
import { Icon } from '../v2/Icon';
import { StreamRewindButton, StreamRewindPlayer } from '../openpods/StreamRewind';
import { useStreamRewind } from '../../hooks/useStreamRewind';

// Strip a trailing slash — the SDK builds `${apiBaseUrl}/rooms/...` with a raw
// fetch, so a trailing slash yields `//rooms` and a 404.
const API_URL = (import.meta.env.VITE_HANGOUTS_API_URL || '').replace(/\/$/, '');
const LK_URL = import.meta.env.VITE_LIVEKIT_URL || 'wss://livekit.3speak.tv';

/**
 * "The recording is on its way" card, shown over the dead player once the host
 * has gone and the encoder still has the VOD. Gated on the host being offline
 * so a stream that's merely mid-reconnect doesn't get an obituary — must live
 * inside <StandaloneWatch> to read the room's live state.
 */
function VodProcessingNotice({ expected }) {
  const { t } = useTranslation();
  const live = useStreamLive();
  if (live || !expected) return null;
  return (
    <div className="live-stream-player__vod">
      <span className="live-stream-player__vod-spinner" aria-hidden="true"><Icon name="progress_activity" size={28} className="v2-spin" /></span>
      <strong>{t('comments.live.vodProcessing')}</strong>
      <span>
        {t('comments.live.vodProcessingHint')}
      </span>
    </div>
  );
}

/**
 * The live OpenPods player, dropped into the watch page's player slot in
 * place of the VOD `<video>` when a post is a live stream (video.live). Fills
 * its positioned parent (`.video-iframe-wrapper`); the surrounding watch page
 * keeps rendering the real post's details, voting and comments.
 *
 * `chatSlot` (a DOM element in the watch page's side panel) gets the live
 * chat PORTALLED into it. A portal rather than a second <StandaloneWatch>
 * because the chat has to sit inside this component's LiveKit room context —
 * mounting the sidebar's own provider would open a second connection to the
 * same room and double the viewer count.
 */
export default function LiveStreamPlayer({ roomName, chatSlot = null, onChatSent = null, vodAssetPending = false, onRoomMeta = null }) {
  const { t } = useTranslation();
  // Resolve which deployment hosts this room BEFORE connecting. With more than
  // one deployment configured, connecting to the default first joins the wrong
  // server, fails, and the SDK never retries the room (StandaloneWatch keeps a
  // per-room "already tried" flag), so the player hung on "Connecting to the
  // stream" for every room that lives on the second server.
  const [endpoint, setEndpoint] = useState(() => defaultEndpoint());
  const [endpointReady, setEndpointReady] = useState(false);
  useEffect(() => {
    if (!roomName) return;
    let alive = true;
    setEndpointReady(false);
    findRoomEndpoint(roomName)
      .then((ep) => { if (alive) setEndpoint(ep); })
      .finally(() => { if (alive) setEndpointReady(true); });
    return () => { alive = false; };
  }, [roomName]);

  // Join as the logged-in Hive user rather than an anonymous guest, so chat
  // carries the viewer's real name and the server lets their messages through.
  // The room carries two facts the Hive post can't: when the host actually hit
  // Start (chat timecodes anchor to it) and whether they asked for a VOD.
  const [roomMeta, setRoomMeta] = useState(null);
  const onRoomMetaRef = useRef(onRoomMeta);
  onRoomMetaRef.current = onRoomMeta;
  useEffect(() => {
    if (!roomName || !endpoint?.api) return undefined;
    let alive = true;
    fetch(`${endpoint.api}/rooms/${encodeURIComponent(roomName)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((room) => { if (alive && room) { setRoomMeta(room); onRoomMetaRef.current?.(room); } })
      .catch(() => { /* falls back to the post's timestamp */ });
    return () => { alive = false; };
  }, [roomName, endpoint?.api]);

  const { aioha, sessionToken, hangoutsUser, connectReady, joinKey, needsSignIn, canInteract, signIn, signingIn } = useStreamSession();
  // The stream's sound stays off while LiveAdLayer plays a pre-roll over it.
  const [prerollHold, setPrerollHold] = useState(false);
  // Rewind (H14) in the Pro DVR's last minutes; the live sound waits meanwhile.
  const rewind = useStreamRewind(endpoint?.api, roomName, sessionToken);
  // The viewer's own level and mute, the same on every stream.
  const vol = useStreamVolume();
  // The goal bar <StreamVideo> draws over the picture, in the site language.
  const boostLabels = useBoostLabels();
  const battleLabels = useBattleLabels();
  // H11: the viewer's live captions switch (shown only while the host captions).
  const [captionsOn, toggleCaptions] = useCaptionsPref();
  // Polls, predictions and raids in the site language; a raid moves the viewer on.
  const liveLabels = useLiveLabels();
  const navigate = useNavigate();
  const onRaid = useCallback((target) => navigate(raidPath(target)), [navigate]);

  if (!roomName) return null;
  return (
    <div className="live-stream-player">
      <HangoutsProvider
        apiBaseUrl={endpoint.api}
        livekitServerUrl={endpoint.lk}
        sessionToken={sessionToken || undefined}
        username={hangoutsUser || undefined}
        aioha={aioha}
      >
        {connectReady && endpointReady && (
          <StandaloneWatch key={`${joinKey}:${endpoint.api}`} roomName={roomName} audioMuted={prerollHold || rewind.active || vol.muted} audioVolume={vol.volume} onRaid={onRaid} liveLabels={liveLabels}>
            <StreamVideo showLiveBadge boostLabels={boostLabels} battleLabels={battleLabels} />
            {/* A free host's stream from OBS: the page draws the 3Speak mark
                the browser studio would have burned into the picture. */}
            <StreamWatermark show={!!(roomMeta?.headless && roomMeta?.watermark)} />
            <StreamBoosts headless={!!roomMeta?.headless} host={roomMeta?.host} viewer={hangoutsUser} volume={vol.volume} muted={prerollHold || rewind.active || vol.muted} />
            {/* Ticker + drawn banner; the host comes from the room lookup above. */}
            {roomMeta?.host && <LiveAdLayer host={roomMeta.host} room={roomName} onPreroll={setPrerollHold} />}
            {/* The host's own choice is the reliable signal; an encoder row
                that exists but isn't published covers rooms that pre-date the
                server recording that choice. */}
            <VodProcessingNotice expected={!!roomMeta?.willPublishVod || vodAssetPending} />
            <StreamViewerCount render={(c) => (
              <span className="live-stream-player__viewers">{t('comments.live.watching', { count: c })}</span>
            )} />
            <StreamRewindPlayer rewind={rewind} />
            <StreamRewindButton rewind={rewind} variant="overlay" />
            <StreamVolumeControl volume={vol.volume} muted={vol.muted} onVolume={vol.setVolume} onToggleMute={vol.toggleMute} />
            <StreamBoostButton variant="overlay" onSignIn={signIn} signingIn={signingIn} />
            <LiveCaptionsOverlay show={captionsOn} />
            <LiveCaptionsToggle variant="overlay" on={captionsOn} onToggle={toggleCaptions} />
            <StreamFullscreenButton />
            <div className="live-stream-player__collab">
              {needsSignIn
                ? <StreamSignInButton variant="overlay" label={t('comments.live.signInRaiseHand')} onSignIn={signIn} busy={signingIn} />
                : <CollabRequest canRequest={canInteract} />}
            </div>
            {chatSlot && createPortal(
              <ChatPanel
                readOnly={!canInteract}
                readOnlyNotice={needsSignIn
                  ? <StreamSignInButton label={t('comments.live.signInChat')} onSignIn={signIn} busy={signingIn} />
                  : t('comments.live.signInJoinChat')}
                onMessageSent={onChatSent || undefined}
                liveLabels={liveLabels}
              />,
              chatSlot,
            )}
          </StandaloneWatch>
        )}
      </HangoutsProvider>
    </div>
  );
}
