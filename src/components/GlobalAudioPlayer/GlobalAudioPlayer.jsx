import { pressable } from '../../lib/pressable';
import { useEffect, useRef, useState, useCallback, useMemo, useSyncExternalStore } from 'react';
import { getHiveUrl } from '../../utils/hiveNode';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { persistAudioPosition } from '../../lib/slices/createAudioPlayerSlice';
import { CHECKER_URL, LISTEN_BEAT_KEY } from '../../utils/config';
import { isLoggedIn } from '../../hive-api/aioha';
import { getUersContent } from '../../utils/hiveUtils';
import PayoutAmount from '../PayoutAmount/PayoutAmount';
import UpvoteCount from '../UpvoteCount/UpvoteCount';
import CommentVoteTooltip from '../tooltip/CommentVoteTooltip';
import AddToPlaylistModal from '../AddToPlaylistModal/AddToPlaylistModal';
import TipModal from '../tip-reward/TipModal';
import StreamSatsModal from '../boosts/StreamSatsModal';
import useSatStream from '../../hooks/useSatStream';
import BlogContent from '../playVideo/BlogContent';
import Waveform from './Waveform';
import ReportModal from '../modal/ReportModal';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import { Button, IconButton, Segmented, DockTile, Progress } from '../v2/ui';
import { fixVideoThumbnail, fallbackImg } from '../../utils/fixThumbnails';
import PodcastTipModal from '../Podcasts/PodcastTipModal';
import { canTipEpisode } from '../../lib/podcastTips';
import { recordProgress, flushProgress, resumePosition } from '../../lib/podcastProgress';
import { podcastPath, episodePath, artUrl, PODCAST_PLACEHOLDER } from '../../lib/podcasts';
// The namespace too, for privateAudioUrl: the podcast library adds it, and a
// build without it must still load (the player then plays track.src).
import * as podcastsLib from '../../lib/podcasts';
import { fetchChapters, fetchTranscript, chapterAt } from '../../lib/podcastMedia';
import { chaptersOfPost } from '../../utils/postChapters';
import { isDownloaded, localAudioUrl, downloadTrack, useDownloads } from '../../lib/podcastDownloads';
import { setAudioSrc } from '../../lib/audioCorsMode';
import { pageAway, onPageAwayChange } from '../../utils/pageAway';
import { toastIn } from '../../utils/toast';
import useReblog from '../../hooks/useReblog';
import AudioCommentPanel from './AudioCommentPanel';
import { FocusBackdropProvider } from '../common/FocusWriter/focusBackdrop';
import AudioHypeButton from './AudioHypeButton';
import FollowChip from './FollowChip';
import useAudioComments from './useAudioComments';
import { noteListen } from '../../lib/listenHistory';
import {
  fmt, SPEEDS, SPEED_KEY, normalizeSpeed, formatSpeed, SKIP_BACK, SKIP_FORWARD, skipTarget,
  SWIPE_SKIP, barSwipe, fullSwipeCollapses,
  SLEEP_OPTIONS, startSleepTimer, sleepRemainingMs, sleepFadeFactor,
  chapterMarkers, chapterJumps, corsKnown, hlsPlayback, nextTrackOf, sourceBroken,
  createSilenceDetector, skipRate, levelDb, savedMs, fmtSaved,
} from './playerMath';
import { attach, detach, canRoute, markNoCors, webAudioSupported, warmUp } from './audioEffects';
import PlayerMenu from './PlayerMenu';
import { openAudioPip, watchAudioPip, useAudioPipWindow } from './AudioPip';
import { PortalDocContext } from '../../utils/portalDocument';
import { ClipForm, CopyAtOption, EpisodeShareOptions, ShareTile, AppShareTiles } from './PlayerShare';
import { QRCodeSVG } from 'qrcode.react';
import { openEmbedCode } from '../Embed/EmbedCodeModal';
import { notifyMediaPlay, onMediaPlay } from '../../utils/mediaCoordinator';
import { trackArtist } from '../../utils/audioTrack';
import useListenTime from '../../hooks/useListenTime';
import useAudioAd from '../../hooks/useAudioAd';
import { traceEnded, traceStep, traceBad, tracePlaying, traceBack, traceDrop, traceOpen, traceTick } from './queueTrace';
import TickerCrawl from '../ads/TickerCrawl';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import AvatarBadge from '../HiveAvatar/AvatarBadge';
import { audioItemPath } from '../AudioItem/AudioItemView';
import { mseAvailable, isVideoTrack } from '../../lib/videoAsAudio';
import { watchPath } from '../../utils/urls';
import mantequillaLogo from '../../assets/mantequilla-logo.png';
import { seekKeyTarget, timelineSliderProps } from '../../lib/sliderKeys';
import useTimelineScrub, { scrubYieldedSince } from '../../hooks/useTimelineScrub';
import useKeyboardInset from '../../hooks/useKeyboardInset';
import ScrubOverlay from './ScrubOverlay';
import '../../page/Audio.scss';
import './GlobalAudioPlayer.scss';

const TRANSCRIPT_ON_KEY = '3speak-audio-transcript';
const TRANSCRIPT_LANG_KEY = '3speak-audio-transcript-lang';
// Voice boost and skip silence, as last chosen: { boost, skip }.
const EFFECTS_KEY = '3speak-audio-effects';

const toast = toastIn('Podcasts');

// <audio> elements the player has swapped out (plain vs routed through Web
// Audio). Their late events (the pause from being taken out of the page) are
// ignored, so they can't touch the state of the element that took over.
const retiredEls = new WeakSet();

function readEffects() {
  try {
    const v = JSON.parse(localStorage.getItem(EFFECTS_KEY) || '{}');
    return { boost: !!v?.boost, skip: !!v?.skip };
  } catch { return { boost: false, skip: false }; }
}
function readSpeed() {
  try { return normalizeSpeed(localStorage.getItem(SPEED_KEY) ?? 1); } catch { return 1; }
}
const lsStorage = () => { try { return window.localStorage; } catch { return null; } };
// downloadTrack's err.code → its message under audio.podcasts.downloads.errors.
const DOWNLOAD_ERRORS = { too_large: 'tooLarge', rate_limited: 'rateLimited', storage: 'storage', failed: 'failed', no_source: 'noSource' };
// Safari: AirPlay through its own picker instead of the Remote Playback API.
const HAS_AIRPLAY = typeof window !== 'undefined' && typeof window.WebKitPlaybackTargetAvailabilityEvent !== 'undefined';

// ipfs-audio serves every embed-audio CID with CORS + Range. The hotipfs zone
// can't pull from its origin (500 "block was not found locally") and took the
// whole audio tab down; the main Bunny zone is the fallback on a media error.
const AUDIO_GATEWAYS = ['https://ipfs-audio.3speak.tv/ipfs', 'https://ipfs-3speak.b-cdn.net/ipfs'];
const AUDIO_CDN = AUDIO_GATEWAYS[0];
// With the screen off, the next track starts this close to the end (seconds).
const EARLY_HANDOVER_S = 1.2;

// Optional heartbeat obfuscation — AES-256-GCM with a key derived from the
// shared LISTEN_BEAT_KEY (must match the checker's). Output is
// base64(iv|ciphertext|tag), the layout the backend expects. Best-effort:
// any failure → null so the caller falls back to a plaintext beat.
let _beatKeyPromise = null;
function getBeatKey() {
  if (!LISTEN_BEAT_KEY || !globalThis.crypto?.subtle) return null;
  if (!_beatKeyPromise) {
    _beatKeyPromise = (async () => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(LISTEN_BEAT_KEY));
      return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt']);
    })().catch(() => null);
  }
  return _beatKeyPromise;
}
async function encryptBeat(obj) {
  try {
    const key = await getBeatKey();
    if (!key) return null;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)))
    );
    const out = new Uint8Array(iv.length + ct.length);
    out.set(iv); out.set(ct, iv.length);
    let bin = '';
    for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
    return btoa(bin);
  } catch { return null; }
}

// The page a track's title opens: an outside episode's page, or a 3Speak audio's
// own page on the audio page (AudioItemView). None for a live stream.
function pageOf(track) {
  if (!track || track.live) return '';
  if (track.external) return episodePath(track._id);
  // A video heard as audio: its watch page.
  if (isVideoTrack(track)) return track.owner && track.post_permlink ? watchPath(track.owner, track.post_permlink) : '';
  return track.owner && track.permlink ? audioItemPath(track) : '';
}

// 1.2K, the way the watch page's Vote tile counts (playVideo/WatchPanels compactNumber).
const compactNumber = (n) => {
  const v = Number(n) || 0;
  try { return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v); } catch { return String(v); }
};

function audioThumb(item) {
  if (!item) return fallbackImg;
  // An outside podcast episode (components/Podcasts): the show's or episode's art.
  if (item.external) return item.art ? artUrl(item.art, 128) : PODCAST_PLACEHOLDER;
  const fixed = fixVideoThumbnail({ thumbnail_url: item.thumbnail_url, thumbnail: item.thumbnail_url });
  if (!fixed || fixed === fallbackImg || fixed === '/images/speak.jpg') {
    return `/img/u/${item.owner}/avatar/small`;
  }
  return fixed;
}

// The big cover of the full player: the larger size of an outside show's art.
function heroArt(item) {
  if (item?.external) return item.art ? artUrl(item.art, 512) : PODCAST_PLACEHOLDER;
  return audioThumb(item);
}

// The cover the phone's media notification and lock screen show (Media
// Session): larger than the player's own thumbnail, and absolute so the system
// can fetch it.
function sessionArtwork(item) {
  let src;
  if (item.external) src = item.art ? artUrl(item.art, 512) : '';
  else {
    const fixed = fixVideoThumbnail({ thumbnail_url: item.thumbnail_url, thumbnail: item.thumbnail_url });
    src = !fixed || fixed === fallbackImg || fixed === '/images/speak.jpg' ? `/img/u/${item.owner}/avatar/large` : fixed;
  }
  if (!src) return [];
  try { return [{ src: new URL(src, window.location.href).href }]; } catch { return []; }
}

function parseSRT(srt) {
  if (!srt || typeof srt !== 'string') return [];
  const cues = [];
  for (const b of srt.trim().split(/\n\s*\n/)) {
    const l = b.trim().split('\n');
    const t = l.find(x => x.includes('-->'));
    if (!t) continue;
    const [s, e] = t.split('-->').map(x => x.trim());
    const st = srtT(s), en = srtT(e);
    const tx = l.slice(l.indexOf(t) + 1).join(' ').trim();
    if (tx) cues.push({ start: st, end: en, text: tx });
  }
  return cues;
}
function srtT(t) {
  const m = t.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : 0;
}

const PHONE_QUERY = '(max-width: 767px)';
const subscribePhone = (cb) => {
  const m = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null;
  m?.addEventListener?.('change', cb);
  return () => m?.removeEventListener?.('change', cb);
};
const isPhone = () => !!(typeof window !== 'undefined' && window.matchMedia?.(PHONE_QUERY)?.matches);

// A small tool button of the full player (speed, sleep timer, effects, cast,
// offline copy): an icon, and a short value when there is one.
function ToolChip({ icon, text, className, ...rest }) {
  return (
    <button type="button" {...rest} className={cx('gap-chip', className)}>
      {icon && <Icon name={icon} size={18} />}
      {text != null && <span>{text}</span>}
    </button>
  );
}

// A row of the Player menu (design 27b): icon well, label, chevron.
function PmRow({ icon, label, sub, onClick, danger, disabled }) {
  return (
    <button type="button" className={cx('audio-pm-row', danger && 'is-danger')} onClick={onClick} disabled={disabled}>
      <span className="audio-pm-row__icon"><Icon name={icon} size={20} /></span>
      <span className="audio-pm-row__text">
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </span>
      <Icon name="chevron_right" size={18} className="audio-pm-row__go" />
    </button>
  );
}

function GlobalAudioPlayer() {
  const { t } = useTranslation();
  const {
    audioCurrent, audioQueue, audioAutoplayList,
    audioIsPlaying, audioCurrentTime, audioDuration,
    audioExpanded, audioShowQueue, audioPlayNonce,
    audioDock, audioDockOpener, audioLast, audioResumeLast,
    audioToggleNonce, audioSeekNonce, audioPendingSeek,
    audioClipEnd, audioClearClip,
    audioPlay, audioStop,
    audioSetIsPlaying, audioSetCurrentTime, audioSetDuration,
    audioSetExpanded, audioSetShowQueue,
    audioRemoveFromQueue, audioMoveInQueue, audioClearQueue,
    authenticated, user,
  } = useAppStore();
  const loggedIn = authenticated && isLoggedIn();
  const navigate = useNavigate();
  // From inside the full player on a phone, its Back entry (see the Back effect)
  // is replaced by the page it goes to, so one Back returns from there.
  const navigateFromPlayer = useCallback((to) => {
    navigate(to, { replace: window.history.state?.audioSheet != null });
  }, [navigate]);
  const isLive = !!audioCurrent?.live;

  const audioRef = useRef(null);

  // Two kinds of <audio> element: a plain one, and one routed through Web Audio
  // for voice boost and skip silence (audioEffects.js). Only a source that
  // allows CORS can be routed, and an element can never be un-routed, so the
  // player swaps the element itself (its React key) and hands over the position.
  // Every effect below that binds to audioRef.current re-runs on elKey.
  const [routed, setRouted] = useState(false);
  const elKey = routed ? 'fx' : 'plain';
  const routedRef = useRef(false);
  // What the element is playing: { id, src, local } (local = a saved copy).
  const srcRef = useRef({ id: null, src: null, local: false });
  // The next track, started on this element from the end of the last one
  // (startNextInPlace): { id, src, el }. The load effect then keeps that load.
  const preStartRef = useRef(null);
  // This track was handed over early, with the screen off (see timeupdate).
  const handedOverRef = useRef(false);
  // The track reloadCurrent loads again (not a new one: its transcript stays).
  const reloadedIdRef = useRef(null);
  // The saved copy's object URL for the current track, kept across a swap.
  const localUrlRef = useRef({ id: null, url: null });
  // Position and play state carried over to the next element.
  const handoverRef = useRef(null);
  // A seek waiting for the metadata (the element can't seek before it).
  const pendingStartRef = useRef(null);
  // hls.js for a live HLS stream in a browser that can't play HLS itself.
  const hlsRef = useRef(null);
  const dropHls = () => { if (hlsRef.current) { try { hlsRef.current.destroy(); } catch { /* gone */ } hlsRef.current = null; } };
  const [playingLocal, setPlayingLocal] = useState(false);
  // The source last loaded, so the effects can look at it once it's known.
  const [loadedSrc, setLoadedSrc] = useState(null);

  // Listening time for every track, 3Speak audio and outside episodes alike
  // (anonymous, like video watch time). Separate from pay-per-listen below.
  useListenTime(audioRef, audioCurrent, elKey);
  // Spoken ticker spots on 3Speak audio (the checker decides which tracks).
  const audioAd = useAudioAd(audioRef, audioCurrent, elKey);
  // For handlers bound once: a spot playing owns the track's element.
  const audioAdActiveRef = useRef(false);
  audioAdActiveRef.current = audioAd.active;
  const { toggle: toggleAudioAd, control: controlAudioAd } = audioAd;

  const switchElement = useCallback((toRouted) => {
    if (routedRef.current === toRouted) return;
    const el = audioRef.current;
    const id = srcRef.current.id;
    if (el && id) {
      const pos = el.readyState >= 1 ? el.currentTime : (pendingStartRef.current ?? el.currentTime);
      handoverRef.current = { id, t: pos || 0, playing: !el.paused };
    }
    if (el) {
      retiredEls.add(el);
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* already gone */ }
    }
    routedRef.current = toRouted;
    setRouted(toRouted);
  }, []);

  // Pay-per-listen accounting. The server measures real elapsed playback:
  // we open a session on track start (only when logged in — anonymous plays
  // never earn) and send a heartbeat while the audio is actually advancing.
  // The backend credits the wall-clock time it observes between beats, so a
  // listen can't be forged with a single request.
  const listenRef = useRef({ permlink: null, sid: null, token: null, beatMs: 10000, lastBeatAt: 0, credited: false, encrypted: false });
  const beatOnce = useCallback(async () => {
    const L = listenRef.current;
    if (!L.sid || L.credited) return;
    L.lastBeatAt = Date.now();
    try {
      let body = { sid: L.sid, token: L.token };
      if (L.encrypted) {
        const enc = await encryptBeat(body);
        if (!enc) return; // server requires encryption but we couldn't — skip
        body = { enc };
      }
      const { data } = await axios.post(`${CHECKER_URL}/audio/play-beat`, body);
      if (data?.done || data?.credited) L.credited = true;
    } catch { /* best-effort — never disrupt playback */ }
  }, []);

  // Vote / share / playlist for the now-playing track
  const [showVoteTooltip, setShowVoteTooltip] = useState(false);
  const [voteTarget, setVoteTarget] = useState(null);
  const [weight, setWeight] = useState(100);
  const [voteValue, setVoteValue] = useState(0);
  const [accountData, setAccountData] = useState(null);
  const [playlistTarget, setPlaylistTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const [tipTarget, setTipTarget] = useState(null);
  // Streaming sats to the creator while a native 3Speak track plays (lib/boosts.js):
  // never for outside podcasts, live audio or your own track.
  const streamTo = audioCurrent && !audioCurrent.external && !isLive && audioCurrent.post_permlink && user !== audioCurrent.owner
    ? audioCurrent.owner : null;
  const satStream = useSatStream({
    to: streamTo,
    permlink: streamTo ? audioCurrent.post_permlink : null,
    playing: audioIsPlaying,
    // The page the checker files the sats under (its memo parser reads /audio/,
    // /@ and /watch?v= links): a video's watch page, an audio's post page.
    link: streamTo ? `https://3speak.tv${isVideoTrack(audioCurrent) ? pageOf(audioCurrent) : `/audio/${audioCurrent.owner}/${audioCurrent.post_permlink}`}` : '',
  });
  const [streamOpen, setStreamOpen] = useState(false);
  const [podcastTip, setPodcastTip] = useState(null);
  // The comment box at the top of the player: { author, permlink, title, at }.
  const [commentTarget, setCommentTarget] = useState(null);
  // Closing the player stops the track, never the queue: while the queue holds
  // something, a small "Up next" bar stays. Its own X clears the queue.
  const idleBar = !audioCurrent && audioQueue.length > 0;

  // Post enrichment
  const [npIsVoted, setNpIsVoted] = useState(false);
  const [npVoteCount, setNpVoteCount] = useState(0);
  const [npPayout, setNpPayout] = useState(0);
  const [npComments, setNpComments] = useState(0);
  const [npBody, setNpBody] = useState('');
  // A 3Speak track's own post (body + json_metadata), for its chapters.
  const [npPost, setNpPost] = useState(null);
  const [npTags, setNpTags] = useState([]);
  const [npMantecurated, setNpMantecurated] = useState(false);

  // Volume (persisted across sessions; player is a singleton so local state is fine)
  const [volume, setVolume] = useState(() => {
    const v = parseFloat(localStorage.getItem('audio-volume'));
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
  });
  const [muted, setMuted] = useState(() => localStorage.getItem('audio-muted') === '1');
  const volumeRef = useRef(volume);
  const [volOpen, setVolOpen] = useState(false);
  const [volRect, setVolRect] = useState(null); // button rect for the portal popover
  const volPopRef = useRef(null);

  // Two volume buttons (the bar's, and the expanded area's on narrow screens):
  // the popover opens over whichever was pressed.
  const openVol = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r) setVolRect({ cx: r.left + r.width / 2, top: r.top });
    setVolOpen(o => !o);
  };

  // The player's small menus (speed, sleep timer, effects, share): { name, anchor }.
  const [menu, setMenu] = useState(null);
  const toggleMenu = (name) => (e) => {
    const anchor = e.currentTarget.getBoundingClientRect();
    setMenu(m => (m?.name === name ? null : { name, anchor }));
  };
  const closeMenu = useCallback(() => setMenu(null), []);

  // Playback speed, kept for every track and the next visit.
  const [speed, setSpeed] = useState(readSpeed);
  const speedRef = useRef(speed);

  // Voice boost / skip silence.
  const [fx, setFx] = useState(readEffects);
  const fxOn = fx.boost || fx.skip;
  const fxRef = useRef(fx);
  // Whether the current source can go through Web Audio: true, false, or null
  // while that's being found out.
  const [routeOk, setRouteOk] = useState(null);
  // The browser wouldn't start Web Audio (no gesture yet): effects wait for the next click.
  const [fxBlocked, setFxBlocked] = useState(false);
  const fxBlockedRef = useRef(false);
  const graphRef = useRef(null);
  const skippingRef = useRef(false);
  const [timeSaved, setTimeSaved] = useState(0);

  // Sleep timer: null, { mode: 'minutes', endsAt } or { mode: 'end' }.
  const [sleep, setSleep] = useState(null);
  const sleepRef = useRef(null);
  const [sleepLeft, setSleepLeft] = useState(null); // whole seconds, for the button

  // Chapters of an outside episode.
  const [chapters, setChapters] = useState([]);

  // Casting (Remote Playback API, AirPlay on Safari).
  const [castAvailable, setCastAvailable] = useState(false);

  // The player popped out into its own window (AudioPip.jsx): { win, root },
  // root being where the controls are drawn. Menus, modals and the volume
  // popover go to that window's document too (PortalDocContext).
  const [pip, setPip] = useState(null);
  const hostDoc = pip ? pip.win.document : document;
  useEffect(() => {
    if (!pip) return undefined;
    const stop = watchAudioPip(pip.win, () => setPip(null));
    return () => { stop(); try { pip.win.close(); } catch { /* gone */ } };
  }, [pip]);
  // Closing the player closes its window too.
  useEffect(() => { if (!audioCurrent) setPip(null); }, [audioCurrent]);
  const togglePip = async () => {
    if (pip) { setPip(null); return; }
    setMenu(null);
    setVolOpen(false);
    const opened = await openAudioPip();
    if (opened) setPip(opened);
  };
  const focusPip = () => { try { pip?.win.focus(); } catch { /* gone */ } };

  // Saving for offline.
  const downloads = useDownloads();
  const [dlStarting, setDlStarting] = useState(null);

  useEffect(() => { volumeRef.current = volume; }, [volume]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { fxRef.current = fx; }, [fx]);
  useEffect(() => { fxBlockedRef.current = fxBlocked; }, [fxBlocked]);
  useEffect(() => { sleepRef.current = sleep; }, [sleep]);

  // Subtitles
  // Transcript on/off and its language, as last chosen. Kept apart from the watch
  // page's caption language on purpose: that key also switches captions ON there.
  const readTranscriptOn = () => { try { return localStorage.getItem(TRANSCRIPT_ON_KEY) === '1'; } catch { return false; } };
  const readTranscriptLang = () => { try { return localStorage.getItem(TRANSCRIPT_LANG_KEY); } catch { return null; } };
  const [showSubtitles, setShowSubtitlesState] = useState(readTranscriptOn);
  const setShowSubtitles = (on) => {
    setShowSubtitlesState(on);
    try { localStorage.setItem(TRANSCRIPT_ON_KEY, on ? '1' : '0'); } catch { /* storage off */ }
  };
  const [subtitleData, setSubtitleData] = useState(null);
  const [selectedLang, setSelectedLangState] = useState(() => readTranscriptLang() || 'en');
  const setSelectedLang = (lang) => {
    setSelectedLangState(lang);
    try { localStorage.setItem(TRANSCRIPT_LANG_KEY, lang); } catch { /* storage off */ }
  };
  const [subtitleCues, setSubtitleCues] = useState([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  // Languages an outside episode's transcript comes in, as the checker reports them.
  const [extTranscriptLangs, setExtTranscriptLangs] = useState(null);
  const activeCueRef = useRef(null);

  // Apply + persist volume/mute. Re-applied on track change since a new src
  // is loaded on the same element (volume sticks, but stay safe), and on a new element.
  useEffect(() => {
    const el = audioRef.current;
    if (el) { el.volume = volume; el.muted = muted; }
    try {
      localStorage.setItem('audio-volume', String(volume));
      localStorage.setItem('audio-muted', muted ? '1' : '0');
    } catch { /* storage may be unavailable */ }
  }, [volume, muted, audioCurrent?._id, audioPlayNonce, elKey]);

  // Close the volume popover on outside click / Escape
  useEffect(() => {
    if (!volOpen) return;
    const onDown = (e) => {
      if (!e.target.closest?.('.audio-np-vol-btn') && !volPopRef.current?.contains(e.target)) setVolOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setVolOpen(false); };
    hostDoc.addEventListener('mousedown', onDown);
    hostDoc.addEventListener('keydown', onKey);
    return () => { hostDoc.removeEventListener('mousedown', onDown); hostDoc.removeEventListener('keydown', onKey); };
  }, [volOpen, hostDoc]);

  // Ends the sleep timer: the volume the fade took down comes back.
  const endSleep = useCallback(() => {
    const el = audioRef.current;
    if (el) el.volume = volumeRef.current;
    sleepRef.current = null;
    setSleep(null);
    setSleepLeft(null);
  }, []);

  // The next track, started on THIS element inside the last one's `ended` event.
  // A phone with the screen off only lets audio go on in an element that is
  // already playing, and only from within that moment: by the time React has
  // rendered the next track and its load effect runs, Android may have let the
  // audio go, and that play() never starts (the queue stopped after a track).
  // Only what can start at once: no saved copy or private feed to open first, no
  // HLS, no swap to or from the Web Audio element. The rest waits for the load
  // effect, as before.
  // Each way out is noted for the hand-over trace (queueTrace.js).
  const startNextInPlace = (el) => {
    const next = nextTrackOf(useAppStore.getState())?.track;
    const skip = (why) => { traceStep('inplace-skip', why); };
    if (!next) { traceDrop(); return false; }
    if (next.live || isVideoTrack(next)) { skip(next.live ? 'live' : 'video'); return false; }
    if (!(next.audio_cid || next.external) || (next.external && next.private)) { skip('private or no source'); return false; }
    if (isDownloaded(next._id)) { skip('downloaded'); return false; }
    const src = next.external ? next.src : `${AUDIO_CDN}/${next.audio_cid}`;
    if (!src) { skip('no src'); return false; }
    const f = fxRef.current;
    let want = (f.boost || f.skip) && !fxBlockedRef.current && webAudioSupported()
      && corsKnown(src, { storage: lsStorage(), origin: window.location.origin }) === true;
    if (want && !routedRef.current && pageAway()) want = false;
    if (want !== routedRef.current) { skip(want ? 'needs Web Audio element' : 'needs plain element'); return false; }
    traceStep('inplace', { next: next.permlink || next._id, routed: routedRef.current, ctx: graphRef.current?.state || null });
    preStartRef.current = { id: next._id, src, el };
    setAudioSrc(el, src, routedRef.current);
    el.defaultPlaybackRate = speedRef.current;
    el.playbackRate = speedRef.current;
    const startAt = next.external ? resumePosition(useAppStore.getState().user, next._id) : 0;
    // Only while it is still this track: skipped on before its metadata came in,
    // the next one would start at this one's spot.
    if (startAt) el.addEventListener('loadedmetadata', () => { if (srcRef.current.id === next._id || preStartRef.current?.id === next._id) el.currentTime = startAt; }, { once: true });
    if (routedRef.current) graphRef.current?.resume();
    el.play().then(() => traceStep('inplace-play-ok'), (err) => traceBad('inplace-play-refused', err));
    return true;
  };

  // Wire <audio> element events to slice
  useEffect(() => {
    const el = audioRef.current; if (!el) return;
    // Duration is sourced from the embed-audio Mongo doc (set in the slice
    // when the track is selected) — we deliberately ignore <audio>.duration
    // because VBR MP3s without Xing headers report it incorrectly.
    // Every track remembers how far the listener got (lib/podcastProgress.js):
    // outside episodes resume from it, and a playlist cover leaves out the
    // 3Speak tracks already listened to.
    const live = !!audioCurrent?.live;
    handedOverRef.current = false;
    const saveProgress = (pos) => {
      if (!audioCurrent?._id || live) return;
      recordProgress(useAppStore.getState().user, audioCurrent._id, pos, audioCurrent.duration || el.duration);
    };
    // Remembers the spot for the next visit (slice: audioRestoredAt). Not before
    // the metadata is in, or a fresh load at 0 would overwrite the saved spot.
    let posSavedAt = 0;
    const savePosition = (t = el.currentTime) => {
      if (el.readyState < 1 || live) return;
      posSavedAt = Date.now();
      persistAudioPosition(audioCurrent?._id, t);
    };
    const onPageHide = () => savePosition();
    window.addEventListener('pagehide', onPageHide);
    // The track joins the watch history (/watched, Audio tab) once it was really
    // listened to, once a day: 3Speak audio and outside episodes (lib/listenHistory.js).
    const saveHistory = (pos) => noteListen(audioCurrent, pos, Number(audioCurrent?.duration) || el.duration || 0);
    const h = {
      timeupdate: () => {
        // The next track already plays here (started from `ended`) while this
        // binding still belongs to the last one: its times are not this track's.
        if (preStartRef.current && preStartRef.current.id !== audioCurrent?._id) return;
        if (!el.paused) traceTick();
        // Screen off and the track about to end: hand over now. `ended` can come
        // through only when the phone wakes up (the owner's phone 2026-11-22: the
        // next track began the moment the screen came on), while a tick like this
        // one proves the page is awake and still playing. Costs at most the last
        // EARLY_HANDOVER_S of the track, which listeners with the screen off
        // don't see, and which is mostly the closing silence.
        // Not with Repeat on: the track starts over, the queue waits.
        if (!live && !el.paused && !el.loop && !handedOverRef.current && sleepRef.current?.mode !== 'end'
          && useAppStore.getState().audioClipEnd == null && pageAway()) {
          const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : Number(audioCurrent?.duration) || 0;
          if (d > EARLY_HANDOVER_S * 4 && d - el.currentTime <= EARLY_HANDOVER_S) {
            handedOverRef.current = true;
            savePosition(0);
            saveProgress(d);
            flushProgress();
            traceEnded({
              track: audioCurrent?.permlink || audioCurrent?._id || null,
              early: Math.round((d - el.currentTime) * 10) / 10,
              at: [Math.round(el.currentTime), Math.round(d)],
              away: true,
              routed: routedRef.current,
              fx: { boost: !!fxRef.current.boost, skip: !!fxRef.current.skip, blocked: !!fxBlockedRef.current },
              ctx: graphRef.current?.state || null,
            });
            // Only when the next one could start on this element; otherwise the
            // track plays out and `ended` goes on the usual way.
            if (startNextInPlace(el)) { playNext(); return; }
            handedOverRef.current = 'skipped';
          }
        }
        audioSetCurrentTime(el.currentTime);
        saveProgress(el.currentTime);
        saveHistory(el.currentTime);
        if (Date.now() - posSavedAt >= 5000) savePosition();
        // A clip (audioPlayAt with an end) stops where it ends.
        const clipEnd = useAppStore.getState().audioClipEnd;
        if (clipEnd != null && el.currentTime >= clipEnd) {
          el.pause();
          useAppStore.getState().audioClearClip();
        }
        // timeupdate only fires while audio is genuinely advancing (not when
        // paused), so it doubles as our "still listening" signal. Beat at
        // most once per interval; the server measures the real gap.
        const L = listenRef.current;
        if (L.sid && !L.credited && Date.now() - L.lastBeatAt >= L.beatMs) {
          beatOnce();
        }
      },
      play: () => {
        audioSetIsPlaying(true);
        notifyMediaPlay('audio');
        if (useAppStore.getState().audioRestoredAt != null) useAppStore.getState().audioClearRestored();
      },
      pause: () => {
        if (traceOpen()) traceStep('pause', { t: Math.round(el.currentTime), ended: el.ended });
        audioSetIsPlaying(false); savePosition(); if (!live) flushProgress();
      },
      seeked: () => {
        savePosition();
        // Jumping past the end of a clip means listening on: the clip is over.
        const clipEnd = useAppStore.getState().audioClipEnd;
        if (clipEnd != null && el.currentTime > clipEnd + 0.5) useAppStore.getState().audioClearClip();
      },
      ended: () => {
        // Already handed over a moment before the end (timeupdate above).
        if (handedOverRef.current === true) return;
        savePosition(0);
        if (!live) { saveProgress(audioCurrent?.duration || el.duration); flushProgress(); }
        audioSetIsPlaying(false);
        traceEnded({
          track: audioCurrent?.permlink || audioCurrent?._id || null,
          at: [Math.round(el.currentTime), Math.round(el.duration)],
          away: pageAway(),
          routed: routedRef.current,
          fx: { boost: !!fxRef.current.boost, skip: !!fxRef.current.skip, blocked: !!fxBlockedRef.current },
          ctx: graphRef.current?.state || null,
        });
        // "Sleep at the end of this episode": stop here, don't start the next one.
        if (sleepRef.current?.mode === 'end') { traceDrop(); endSleep(); return; }
        startNextInPlace(el);
        playNext();
      },
      // The hand-over trace (queueTrace.js): what the element did until the next
      // track played.
      playing: () => { if (traceOpen()) tracePlaying({ track: useAppStore.getState().audioCurrent?.permlink || null, t: Math.round(el.currentTime) }); },
      error: () => { if (traceOpen()) traceBad('element-error', { name: `code ${el.error?.code}`, message: el.error?.message || '' }); },
      stalled: () => { if (traceOpen()) traceStep('stalled', { net: el.networkState, ready: el.readyState }); },
      waiting: () => { if (traceOpen()) traceStep('waiting', { net: el.networkState, ready: el.readyState }); },
      emptied: () => { if (traceOpen()) traceStep('emptied'); },
      // Outside podcast feeds don't always say how long an episode is; only then
      // does the element's own figure stand in for the stored one.
      loadedmetadata: () => {
        if (audioCurrent?.external && !live && !audioCurrent.duration && Number.isFinite(el.duration) && el.duration > 0) audioSetDuration(el.duration);
      },
    };
    // A swapped-out element's last events are not ours any more.
    const wrapped = Object.fromEntries(Object.entries(h).map(([e, fn]) => [e, (ev) => { if (!retiredEls.has(el)) fn(ev); }]));
    for (const [e, fn] of Object.entries(wrapped)) el.addEventListener(e, fn);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      for (const [e, fn] of Object.entries(wrapped)) el.removeEventListener(e, fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?._id, audioQueue, audioAutoplayList, elKey]);

  // Pause when another media player (video/short) takes over. An ad spot too
  // (it played on over the video, then the track came back and paused the video).
  useEffect(() => {
    return onMediaPlay('audio', () => {
      controlAudioAd('pause');
      const el = audioRef.current;
      if (el && !el.paused) el.pause();
    });
  }, [controlAudioAd]);

  // External toggle requests (e.g. AudioPost detail page, the Home feed's rows):
  // the same as the player's own button (a spot playing, a broken source).
  useEffect(() => {
    if (audioToggleNonce === 0) return;
    togglePlayRef.current?.();
  }, [audioToggleNonce]);

  // External seek requests
  useEffect(() => {
    if (audioSeekNonce === 0) return;
    const el = audioRef.current; if (!el || !Number.isFinite(audioPendingSeek)) return;
    el.currentTime = audioPendingSeek;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioSeekNonce]);

  // The chosen speed on the element. defaultPlaybackRate too, because loading a
  // new src resets the rate to it. A live stream always plays at 1×.
  useEffect(() => {
    const el = audioRef.current;
    const r = isLive ? 1 : speed;
    if (el) {
      el.defaultPlaybackRate = r;
      if (!skippingRef.current) el.playbackRate = r;
    }
    try { localStorage.setItem(SPEED_KEY, String(speed)); } catch { /* storage off */ }
  }, [speed, isLive, elKey, audioCurrent?._id]);

  // A live HLS stream through hls.js. A browser that can't do either gets a
  // short note instead of a player that silently does nothing.
  // A video heard as audio (lib/videoAsAudio.js) is a VOD: no low-latency mode,
  // and it starts at `startAt`.
  const attachHls = (el, src, id, play, { live = true, startAt = 0 } = {}) => {
    const unsupported = () => toast.error(live ? t('audio.player.liveUnsupported') : t('videoAudio.unsupported'));
    import('hls.js').then(({ default: Hls }) => {
      if (audioRef.current !== el || srcRef.current.id !== id) return;
      if (!Hls?.isSupported?.()) { unsupported(); return; }
      const hls = new Hls(live ? { lowLatencyMode: true } : { startPosition: startAt > 0 ? startAt : -1, maxBufferLength: 30 });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data?.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else { dropHls(); unsupported(); }
      });
      hls.loadSource(src);
      hls.attachMedia(el);
      if (play) el.play().catch(() => {});
    }).catch(unsupported);
  };

  // Load src and play when current track changes (or play nonce bumps), and
  // into a new element after a swap. A saved copy plays instead of the network
  // when there is one, which takes a moment to open: the track may change meanwhile.
  useEffect(() => {
    const el = audioRef.current;
    const track = audioCurrent;
    if (!track) { srcRef.current = { id: null, src: null, local: false }; dropHls(); return undefined; }
    if (!el || !(track.audio_cid || track.external || isVideoTrack(track))) return undefined;
    let cancelled = false;
    // Outside podcast episodes play straight from the podcast's own host, a video
    // heard as audio from its HLS rendition.
    const networkSrc = track.external || isVideoTrack(track) ? track.src : `${AUDIO_CDN}/${track.audio_cid}`;
    const fresh = srcRef.current.id !== track._id;

    // A saved copy of an episode no longer playing: let its memory go.
    const lu = localUrlRef.current;
    if (lu.url && lu.id !== track._id) {
      try { URL.revokeObjectURL(lu.url); } catch { /* not ours */ }
      localUrlRef.current = { id: null, url: null };
    }

    const run = (src, local) => {
      if (cancelled || audioRef.current !== el) return;
      if (traceOpen()) traceStep('load', { track: track.permlink || track._id, fresh, local, routed: routedRef.current, away: pageAway() });
      // A new track: decide first whether it goes through Web Audio, and swap the
      // element before anything loads (the next run, on the new element, loads it).
      if (fresh) {
        const f = fxRef.current;
        const wantFx = (f.boost || f.skip) && !track.live && !fxBlockedRef.current && webAudioSupported();
        // hls.js feeds the element from memory (MSE), which Web Audio can always read.
        const viaMse = isVideoTrack(track) && mseAvailable();
        let want = wantFx && (isVideoTrack(track) ? viaMse : corsKnown(src, { storage: lsStorage(), origin: window.location.origin }) === true);
        // Away (the next track with the screen locked): no swap to the Web Audio
        // element, which would have to start on its own in the background. The
        // plain one plays the track; the effects come back with the listener.
        if (want && !routedRef.current && pageAway()) want = false;
        if (want !== routedRef.current) {
          traceStep('load-swap', { toRouted: want });
          handoverRef.current = null;
          retiredEls.add(el);
          try { el.pause(); } catch { /* gone */ }
          routedRef.current = want;
          setRouted(want);
          return;
        }
      }
      // Back from the last visit: load it paused at the saved spot, the listener
      // presses play. The flag stays until real playback starts (play handler), so
      // a second run of this effect (StrictMode, re-render) can't start it either.
      const { audioRestoredAt, audioStartAt } = useAppStore.getState();
      const restoring = audioRestoredAt != null;
      let play = !restoring;
      // Started from the end of the last track (startNextInPlace): the element
      // already loads and plays it; loading it again would cut that off.
      const pre = preStartRef.current;
      const preStarted = fresh && !local && !!pre && pre.id === track._id && pre.src === src && pre.el === el;
      if (pre && (preStarted || pre.id !== track._id || pre.el !== el)) preStartRef.current = null;
      if (fresh || !el.getAttribute('src')) {
        const ho = handoverRef.current;
        handoverRef.current = null;
        let startAt = 0;
        if (!fresh && ho && ho.id === track._id) {
          // The same track on a new element: on from where the old one was.
          startAt = ho.t;
          play = ho.playing;
        } else {
          // A link to a moment (audioPlayAt), else back from the last visit, else an
          // outside episode started before picks up where it was left.
          startAt = audioStartAt != null ? audioStartAt
            : restoring && audioRestoredAt > 0 ? audioRestoredAt
              : track.external && !track.live ? resumePosition(useAppStore.getState().user, track._id) : 0;
        }
        // Reloaded (reloadCurrent) is the same track again: its transcript stays
        // (the effects that fetch it don't run again for the same track).
        const reloaded = reloadedIdRef.current === track._id;
        reloadedIdRef.current = null;
        if (fresh && !reloaded) {
          // The next track opens the way the viewer left the transcript. It only shows
          // once that track's subtitles have loaded, so a track without any is unaffected.
          setShowSubtitlesState(readTranscriptOn());
          setSubtitleData(null);
          setSubtitleCues([]);
          setExtTranscriptLangs(null);
        }
        srcRef.current = { id: track._id, src, local };
        setPlayingLocal(local);
        setLoadedSrc(src);
        dropHls();
        const hlsWay = local ? null : hlsPlayback(track, { canPlayNative: !!el.canPlayType('application/vnd.apple.mpegurl'), mse: mseAvailable() });
        if (hlsWay === 'hlsjs') {
          // Safari plays HLS in <audio> natively; elsewhere hls.js does (the app
          // already ships it for the video players), loaded only when needed.
          el.defaultPlaybackRate = track.live ? 1 : speedRef.current;
          el.playbackRate = el.defaultPlaybackRate;
          attachHls(el, src, track._id, play, { live: !!track.live, startAt });
          if (audioStartAt != null) useAppStore.setState({ audioStartAt: null });
          return;
        }
        if (!preStarted) setAudioSrc(el, src, routedRef.current);
        el.defaultPlaybackRate = track.live ? 1 : speedRef.current;
        el.playbackRate = el.defaultPlaybackRate;
        pendingStartRef.current = preStarted ? null : startAt || null;
        if (startAt && !preStarted) {
          // A listener left from a track skipped before its metadata came in must
          // not move the next one: only while this source is still the one loaded.
          el.addEventListener('loadedmetadata', () => {
            if (srcRef.current.id !== track._id || srcRef.current.src !== src) return;
            el.currentTime = startAt;
            pendingStartRef.current = null;
          }, { once: true });
        }
      } else if (audioStartAt != null) {
        // Already loaded (a link to a moment of the track that's playing): just go there.
        if (el.readyState >= 1) el.currentTime = audioStartAt;
        else el.addEventListener('loadedmetadata', () => { if (srcRef.current.id === track._id) el.currentTime = audioStartAt; }, { once: true });
      }
      if (audioStartAt != null) useAppStore.setState({ audioStartAt: null });
      if (traceOpen()) traceStep('load-play', { play, preStarted, paused: el.paused });
      if (play) el.play().catch((err) => { if (traceOpen()) traceBad('load-play-refused', err); });
    };

    // A private feed's episode comes through the checker, which holds its password.
    const privateUrl = track.external && track.private && !track.live && typeof podcastsLib.privateAudioUrl === 'function'
      ? () => Promise.resolve().then(() => podcastsLib.privateAudioUrl(track._id)).catch(() => null)
      : null;
    const stillCurrent = () => !cancelled && useAppStore.getState().audioCurrent?._id === track._id;

    const lu2 = localUrlRef.current;
    if (lu2.id === track._id && lu2.url) run(lu2.url, true);
    else if (!fresh && srcRef.current.id === track._id && srcRef.current.src && privateUrl) {
      // Same private episode on a new element: the URL already fetched still works.
      run(srcRef.current.src, false);
    }
    else if (!track.live && isDownloaded(track._id)) {
      localAudioUrl(track._id)
        .catch(() => null)
        .then((url) => {
          if (cancelled || useAppStore.getState().audioCurrent?._id !== track._id) {
            if (url && localUrlRef.current.url !== url) { try { URL.revokeObjectURL(url); } catch { /* not ours */ } }
            return;
          }
          if (url) { localUrlRef.current = { id: track._id, url }; run(url, true); return; }
          if (privateUrl) privateUrl().then((u) => { if (stillCurrent()) run(u || networkSrc, false); });
          else run(networkSrc, false);
        });
    } else if (privateUrl) {
      privateUrl().then((u) => { if (stillCurrent()) run(u || networkSrc, false); });
    } else run(networkSrc, false);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?._id, audioPlayNonce, elKey]);

  // Gateway failover: on a media error, retry the same CID on the next host.
  // A saved copy that won't play falls back to the network, and an outside
  // host that broke on the routed element goes back to a plain one.
  useEffect(() => {
    const el = audioRef.current; const track = audioCurrent;
    if (!el || !track) return;
    const cid = track.audio_cid;
    const onError = () => {
      if (retiredEls.has(el)) return;
      const pos = el.currentTime;
      const wasPlaying = !el.paused;
      const cur = srcRef.current;
      // Nothing left to try. A media error neither pauses the element nor fires
      // `pause`, so the player said "playing" in silence and a queue stopped
      // there for good. With the screen locked the queue goes on to the next
      // track; otherwise the player shows paused and says so (Play tries again,
      // playOrReload). hls.js has its own error handling.
      const giveUp = () => {
        if (!wasPlaying || hlsRef.current) return;
        if (traceOpen()) traceBad('source-failed', { name: `code ${el.error?.code}`, message: el.error?.message || '' });
        if (pageAway() && nextTrackOf(useAppStore.getState())) { sessionActionsRef.current.playNext(); return; }
        try { el.pause(); } catch { /* gone */ }
        audioSetIsPlaying(false);
        toast.error(t('audio.player.playFailed'));
      };
      if (cur.id === track._id && cur.local) {
        const net = track.external ? track.src : `${AUDIO_GATEWAYS[0]}/${cid}`;
        srcRef.current = { id: track._id, src: net, local: false };
        try { URL.revokeObjectURL(cur.src); } catch { /* not ours */ }
        localUrlRef.current = { id: null, url: null };
        setPlayingLocal(false);
        setAudioSrc(el, net, routedRef.current);
        if (pos) el.addEventListener('loadedmetadata', () => { if (srcRef.current.id === track._id) el.currentTime = pos; }, { once: true });
        el.play().catch(() => {});
        return;
      }
      if (track.external && routedRef.current) {
        markNoCors(cur.src || track.src);
        setRouteOk(false);
        handoverRef.current = { id: track._id, t: pos || pendingStartRef.current || 0, playing: wasPlaying };
        retiredEls.add(el);
        routedRef.current = false;
        setRouted(false);
        return;
      }
      if (!cid) { giveUp(); return; }
      const i = AUDIO_GATEWAYS.findIndex(g => el.src === `${g}/${cid}`);
      if (i < 0 || i + 1 >= AUDIO_GATEWAYS.length) { giveUp(); return; }
      setAudioSrc(el, `${AUDIO_GATEWAYS[i + 1]}/${cid}`, routedRef.current);
      if (pos) el.currentTime = pos;
      if (wasPlaying) el.play().catch(() => {});
    };
    el.addEventListener('error', onError);
    return () => el.removeEventListener('error', onError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?._id, audioCurrent?.audio_cid, elKey]);

  // Whether the listener is away (utils/pageAway.js): the swap below waits
  // for them to come back.
  const [away, setAway] = useState(pageAway);
  useEffect(() => onPageAwayChange(() => {
    setAway(pageAway());
    if (pageAway()) return;
    // Back with the next track still not playing: the trace goes out now, and
    // the track starts (the listener never paused it: it was handed over and
    // never got going with the screen off).
    if (traceOpen()) {
      traceBack();
      const el = audioRef.current;
      if (el && el.paused && !audioAdActiveRef.current) sessionActionsRef.current.playOrReload(el);
    }
  }), []);

  // Effects switched on (or a new track) while the plain element plays: find
  // out whether the source allows CORS, and swap to a routed element if so.
  // Never while the listener is away: the new element would have to start on
  // its own in the background, and a phone lets only the playing one go on.
  useEffect(() => {
    const track = audioCurrent;
    if (!fxOn || !track) { setRouteOk(null); return undefined; }
    if (track.live || fxBlocked || !webAudioSupported() || (isVideoTrack(track) && !mseAvailable())) { setRouteOk(false); return undefined; }
    if (routed) { setRouteOk(true); return undefined; }
    // A video heard as audio plays through hls.js (MSE): always readable.
    if (isVideoTrack(track)) { setRouteOk(true); if (!away) switchElement(true); return undefined; }
    const src = srcRef.current.id === track._id ? srcRef.current.src : null;
    if (!src) return undefined; // the load effect hasn't picked the source yet
    const known = corsKnown(src, { storage: lsStorage(), origin: window.location.origin });
    setRouteOk(known);
    if (known === true) { if (!away) switchElement(true); return undefined; }
    if (known === false) return undefined;
    let gone = false;
    canRoute(src).then((ok) => {
      if (gone || srcRef.current.src !== src) return;
      setRouteOk(ok);
      if (ok && (fxRef.current.boost || fxRef.current.skip) && !pageAway()) switchElement(true);
    });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fxOn, fxBlocked, routed, audioCurrent?._id, loadedSrc, away]);

  // The routed element joins the Web Audio graph. The browser only lets audio
  // start after a click: if the context still isn't running shortly after play,
  // the routed element would be silent, so playback goes back to a plain one.
  useEffect(() => {
    if (!routed) { graphRef.current = null; return undefined; }
    const el = audioRef.current;
    if (!el) return undefined;
    const g = attach(el);
    graphRef.current = g;
    if (!g) { setFxBlocked(true); return undefined; }
    g.setBoost(fxRef.current.boost);
    let check = null;
    const onPlay = () => {
      g.resume();
      clearTimeout(check);
      check = setTimeout(() => {
        if (audioRef.current === el && !el.paused && g.state !== 'running') {
          if (traceOpen()) traceBad('webaudio-not-running', { name: g.state, message: 'back to a plain element' });
          fxBlockedRef.current = true;
          setFxBlocked(true);
          switchElement(false);
        }
      }, 1500);
    };
    el.addEventListener('play', onPlay);
    if (!el.paused) onPlay();
    return () => {
      el.removeEventListener('play', onPlay);
      clearTimeout(check);
      detach(el);
      if (graphRef.current === g) graphRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routed, elKey]);

  useEffect(() => { graphRef.current?.setBoost(fx.boost); }, [fx.boost, elKey]);

  // Skip silence: the analyser watches the level; through a pause the element
  // runs faster (playerMath.js createSilenceDetector), then back to the chosen speed.
  useEffect(() => {
    if (!fx.skip || !routed || !audioIsPlaying || isLive) return undefined;
    const g = graphRef.current;
    const el = audioRef.current;
    if (!g || !el) return undefined;
    const det = createSilenceDetector();
    let last = performance.now();
    let saved = 0;
    let shownAt = last;
    const flush = () => { if (saved) { const add = saved; saved = 0; setTimeSaved(v => v + add); } };
    const setRushing = (on) => {
      skippingRef.current = on;
      el.playbackRate = on ? skipRate(speedRef.current) : speedRef.current;
    };
    const id = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (el.paused || retiredEls.has(el)) return;
      if (skippingRef.current) saved += savedMs(dt, el.playbackRate, speedRef.current);
      // Too quiet to tell (muted, or the sleep timer fading out): play normally.
      const vol = el.muted ? 0 : el.volume;
      const rush = vol < 0.05 ? false : det.update(levelDb(g.samples(), vol), now);
      if (rush !== skippingRef.current) { setRushing(rush); if (!rush) flush(); }
      if (now - shownAt > 1000) { shownAt = now; flush(); }
    }, 50);
    return () => {
      clearInterval(id);
      if (skippingRef.current) setRushing(false);
      flush();
    };
  }, [fx.skip, routed, audioIsPlaying, isLive, elKey]);

  // Sleep timer: counts down, fades the volume out over the last seconds, then
  // pauses and gives the volume back. "End of episode" ends in the ended handler.
  useEffect(() => {
    if (!sleep) return undefined;
    const tick = () => {
      const el = audioRef.current;
      if (!el) return;
      const left = sleepRemainingMs(sleep, {
        now: Date.now(),
        currentTime: el.currentTime,
        duration: useAppStore.getState().audioDuration || el.duration,
        rate: el.playbackRate,
      });
      setSleepLeft(left == null ? null : Math.ceil(left / 1000));
      if (left == null) return;
      if (!el.paused) el.volume = volumeRef.current * sleepFadeFactor(left);
      // A spot playing then stops too (the track would come back after it).
      if (sleep.mode === 'minutes' && left <= 0) { controlAudioAd('pause'); el.pause(); endSleep(); }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [sleep, endSleep, elKey, controlAudioAd]);

  // Chapters of an outside episode (the checker reads the feed's chapters file).
  useEffect(() => {
    setChapters([]);
    if (!audioCurrent?.external || audioCurrent.live || audioCurrent.chapters !== true) return undefined;
    let cancelled = false;
    fetchChapters(audioCurrent._id, { private: !!audioCurrent.private }).then((list) => { if (!cancelled) setChapters(list); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?._id, audioCurrent?.chapters, audioCurrent?.external, audioCurrent?.live]);

  // Chapters of a 3Speak track, from its own post: the timeline's chapters in
  // its metadata, else the "0:00 Intro" list the audio editor writes into the
  // text (utils/postChapters.js). The same chapter tab, ticks and skip buttons as
  // an outside episode's.
  useEffect(() => {
    if (audioCurrent?.external || !npPost) return;
    if (npPost.key !== `${audioCurrent?.owner}/${audioCurrent?.post_permlink}`) return;
    const duration = audioDuration || Number(audioCurrent?.duration) || 0;
    setChapters(chaptersOfPost({ body: npPost.body, json_metadata: npPost.json_metadata, duration }));
  }, [npPost, audioDuration, audioCurrent?.external, audioCurrent?.owner, audioCurrent?.post_permlink, audioCurrent?.duration]);

  // Casting: a button only while the browser sees a device. Safari has its own
  // AirPlay picker; the others the Remote Playback API.
  useEffect(() => {
    const el = audioRef.current;
    setCastAvailable(false);
    if (!el) return undefined;
    if (HAS_AIRPLAY && el.webkitShowPlaybackTargetPicker) {
      const on = (e) => setCastAvailable(e.availability === 'available');
      el.addEventListener('webkitplaybacktargetavailabilitychanged', on);
      return () => el.removeEventListener('webkitplaybacktargetavailabilitychanged', on);
    }
    if (!el.remote?.watchAvailability) return undefined;
    let watchId = null;
    let gone = false;
    try {
      el.remote.watchAvailability((a) => { if (!gone) setCastAvailable(!!a); })
        .then((wid) => { if (gone) el.remote.cancelWatchAvailability(wid).catch(() => {}); else watchId = wid; })
        .catch(() => setCastAvailable(false));
    } catch { /* not supported here */ }
    return () => {
      gone = true;
      if (watchId != null) el.remote.cancelWatchAvailability(watchId).catch(() => {});
    };
  }, [elKey, audioCurrent?._id]);

  const castNow = () => {
    const el = audioRef.current; if (!el) return;
    if (el.webkitShowPlaybackTargetPicker) { try { el.webkitShowPlaybackTargetPicker(); } catch { /* closed */ } return; }
    el.remote?.prompt?.().catch(() => {});
  };

  // Open a measured listen session on track change/replay. Only logged-in
  // listeners earn the author a pay-per-listen credit; anonymous playback
  // still works, it just doesn't open a session.
  useEffect(() => {
    const perm = audioCurrent?.permlink;
    listenRef.current = { permlink: perm || null, sid: null, token: null, beatMs: 10000, lastBeatAt: 0, credited: false, encrypted: false };
    // Only pay-per-listen tracks need a session — skip the call entirely
    // for everything else (no play-start, no heartbeats).
    if (!perm || !loggedIn || !user || audioCurrent?.ppl !== true) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.post(`${CHECKER_URL}/audio/play-start`, { permlink: perm, username: user });
        const L = listenRef.current;
        if (cancelled || !data?.sid || !data?.payable || L.permlink !== perm) return;
        L.sid = data.sid;
        L.token = data.token;
        L.encrypted = !!data.encrypted;
        L.beatMs = (data.beatSeconds || 10) * 1000;
        L.lastBeatAt = Date.now(); // first beat one interval from now
      } catch { /* best-effort — never disrupt playback */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?.permlink, audioPlayNonce, loggedIn, user]);

  // Fetch Hive post enrichment
  useEffect(() => {
    if (!audioCurrent?.post_permlink) {
      setNpIsVoted(false); setNpVoteCount(0); setNpPayout(0); setNpComments(0);
      setNpBody(''); setNpTags([]); setNpMantecurated(false); setNpPost(null);
      return;
    }
    let cancelled = false;
    setNpPost(null);
    getUersContent(audioCurrent.owner, audioCurrent.post_permlink).then(data => {
      if (cancelled || !data) return;
      setNpPost({ key: `${audioCurrent.owner}/${audioCurrent.post_permlink}`, body: data.body || '', json_metadata: data.json_metadata });
      setNpVoteCount(data.active_votes?.length || 0);
      setNpComments(Number(data.children) || 0);
      setNpIsVoted(data.active_votes?.some(v => v.voter === user) || false);
      const payout = parseFloat(data.pending_payout_value || 0) > 0
        ? parseFloat(data.pending_payout_value)
        : parseFloat(data.total_payout_value || 0) + parseFloat(data.curator_payout_value || 0);
      setNpPayout(payout);

      let body = data.body || '';
      body = body.replace(/https?:\/\/audio\.3speak\.tv\/play\?a=[^\s)]+/g, '').trim();
      body = body.replace(/\[Play on 3Speak\]\([^)]*\)/g, '').trim();
      body = body.replace(/<center>\[3Speak\].*<\/center>/gs, '').trim();
      body = body.replace(/---\s*$/gm, '').trim();
      setNpBody(body);

      try {
        const meta = JSON.parse(data.json_metadata || '{}');
        setNpTags(Array.isArray(meta.tags) ? meta.tags.filter(tag => tag && typeof tag === 'string') : []);
        setNpMantecurated(meta.tags?.includes('mantecurated') || false);
      } catch {
        setNpTags([]); setNpMantecurated(false);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [audioCurrent?.post_permlink, audioCurrent?.owner, user]);

  // Subtitles fetch
  useEffect(() => {
    if (!audioCurrent?.permlink) { setSubtitleData(null); setSubtitleCues([]); return; }
    if (audioCurrent.subtitle_languages?.length > 0) {
      axios.get(`${CHECKER_URL}/audio/${audioCurrent.permlink}/subtitles`)
        .then(({ data }) => {
          if (data?.found) {
            setSubtitleData(data.subtitles);
            // The language last picked, if this track has it; otherwise as before. Not
            // saved from here: falling back is not the viewer choosing.
            const langs = Object.keys(data.subtitles?.subtitles || {});
            const want = readTranscriptLang();
            setSelectedLangState((p) => (want && langs.includes(want)
              ? want
              : (langs.includes(p) ? p : langs[0] || 'en')));
          } else setSubtitleData(null);
        })
        .catch(() => setSubtitleData(null));
    } else setSubtitleData(null);
  }, [audioCurrent?.permlink, audioCurrent?.subtitle_languages]);

  useEffect(() => {
    if (!showSubtitles || !subtitleData?.subtitles) return;
    const cid = subtitleData.subtitles[selectedLang];
    if (!cid) { setSubtitleCues([]); return; }
    setLoadingSubs(true);
    axios.get(`${AUDIO_CDN}/${cid}`, { responseType: 'text' })
      .then(({ data }) => setSubtitleCues(parseSRT(data)))
      .catch(() => setSubtitleCues([]))
      .finally(() => setLoadingSubs(false));
  }, [showSubtitles, subtitleData, selectedLang]);

  // Outside episodes: the transcript the feed links, through the checker, in
  // the language picked last when the episode has it.
  const hasExtTranscript = !!audioCurrent?.external && !isLive
    && Array.isArray(audioCurrent.transcripts) && audioCurrent.transcripts.length > 0;
  const extLangsFromTrack = hasExtTranscript
    ? [...new Set(audioCurrent.transcripts.map(x => x?.lang).filter(Boolean))] : [];
  const transcriptLangs = subtitleData?.subtitles ? Object.keys(subtitleData.subtitles)
    : hasExtTranscript ? (extTranscriptLangs?.length ? extTranscriptLangs : extLangsFromTrack) : [];
  const extLang = hasExtTranscript
    ? (transcriptLangs.includes(selectedLang) ? selectedLang : transcriptLangs[0] || '') : '';
  const shownLang = subtitleData?.subtitles ? selectedLang : extLang;
  const hasTranscript = !!subtitleData || hasExtTranscript;

  useEffect(() => {
    if (!showSubtitles || !hasExtTranscript) return undefined;
    let cancelled = false;
    setLoadingSubs(true);
    fetchTranscript(audioCurrent._id, extLang || undefined, { private: !!audioCurrent.private })
      .then((data) => {
        if (cancelled) return;
        setSubtitleCues(Array.isArray(data?.cues) ? data.cues : []);
        if (Array.isArray(data?.languages) && data.languages.length) setExtTranscriptLangs(data.languages);
      })
      .catch(() => { if (!cancelled) setSubtitleCues([]); })
      .finally(() => { if (!cancelled) setLoadingSubs(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSubtitles, hasExtTranscript, audioCurrent?._id, extLang]);

  // Cues of a plain-text transcript (start and end 0) are paragraphs: never the active one.
  const activeCueIdx = subtitleCues.findIndex(c => audioCurrentTime >= c.start && audioCurrentTime < c.end);
  useEffect(() => {
    if (activeCueIdx >= 0 && activeCueRef.current) {
      activeCueRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeCueIdx]);

  // Play, or load the track again when its source is broken (a load that failed
  // with the screen off left the element unable to play: Play did nothing until
  // the listener picked another track and came back).
  // Picks up where it was, when it got anywhere.
  const reloadCurrent = useCallback((at = 0) => {
    reloadedIdRef.current = srcRef.current.id;
    srcRef.current = { id: null, src: null, local: false };
    useAppStore.setState((st) => ({
      audioPlayNonce: st.audioPlayNonce + 1,
      audioRestoredAt: null,
      audioStartAt: at > 0 ? at : null,
    }));
  }, []);
  const playOrReload = useCallback((el) => {
    // Pressed Play (button, lock screen, headphones) while the next track hadn't started.
    if (traceOpen()) traceStep('user-play', { broken: sourceBroken(el), net: el.networkState, ready: el.readyState });
    if (sourceBroken(el)) { reloadCurrent(el.currentTime); return; }
    el.play().catch((err) => {
      // Cut off by a pause or a new load: nothing broken.
      if (err?.name !== 'AbortError' && sourceBroken(el)) reloadCurrent(el.currentTime);
    });
  }, [reloadCurrent]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current; if (!el) return;
    // While a spot plays, the button is the spot's.
    if (toggleAudioAd()) return;
    if (!el.paused) { el.pause(); return; }
    // From the click itself: some browsers only start Web Audio inside one.
    graphRef.current?.resume();
    playOrReload(el);
  }, [toggleAudioAd]);

  const togglePlayRef = useRef(null);
  togglePlayRef.current = togglePlay;

  const seekTo = useCallback((sec) => {
    const el = audioRef.current;
    if (el && Number.isFinite(sec)) el.currentTime = Math.max(0, sec);
  }, []);

  const skipBy = useCallback((delta) => {
    const el = audioRef.current; if (!el) return;
    const d = useAppStore.getState().audioDuration || el.duration;
    el.currentTime = skipTarget(el.currentTime, delta, d);
  }, []);

  const playNext = useCallback(() => {
    // From the store, not this render: the end of a track, the lock screen's
    // Next and the queue all act on what the queue is at that moment.
    // The page's list goes along (nextTrackOf): audioPlay without it would make
    // the next track a list of one, and the album or page would stop after it.
    const next = nextTrackOf(useAppStore.getState());
    if (!next) return;
    if (next.list) audioPlay(next.track, next.list);
    else audioPlay(next.track);
  }, [audioPlay]);

  const playPrev = useCallback(() => {
    // From the store, like playNext.
    const { audioCurrent, audioQueue, audioAutoplayList } = useAppStore.getState();
    const el = audioRef.current;
    if (el && el.currentTime > 3 && !audioCurrent?.live) { el.currentTime = 0; return; }
    if (!audioCurrent) return;
    // The queue holds the playing track too: go back in it when there is
    // something before, else in the page's list.
    const qi = audioQueue.findIndex(x => x._id === audioCurrent._id);
    if (qi > 0) { audioPlay(audioQueue[qi - 1]); return; }
    const i = audioAutoplayList.findIndex(x => x._id === audioCurrent._id);
    if (i > 0) audioPlay(audioAutoplayList[i - 1], audioAutoplayList);
  }, [audioPlay]);

  // What the phone's media notification, lock screen, headphones and car show
  // and control (Media Session). Without it Android shows the tab's title and
  // the site icon instead of the track.
  const sessionTitle = audioCurrent ? audioCurrent.title || t('audio.untitled') : '';
  const applySessionMetadata = useCallback(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms || typeof window.MediaMetadata !== 'function') return;
    const cur = useAppStore.getState().audioCurrent;
    if (!cur) { ms.metadata = null; return; }
    ms.metadata = new window.MediaMetadata({
      title: cur.title || t('audio.untitled'),
      artist: trackArtist(cur),
      album: cur.external ? '' : '3Speak',
      artwork: sessionArtwork(cur),
    });
  }, [t]);
  useEffect(() => {
    applySessionMetadata();
  }, [audioCurrent?._id, sessionTitle, applySessionMetadata]);

  // Told again once the new source really plays. A new source makes iOS (and a
  // swapped element makes Android) drop what the lock screen showed, so a track
  // that started from the queue with the screen off kept the last one, or showed
  // nothing playing at all. Once per source, not on every resume after buffering.
  useEffect(() => {
    const el = audioRef.current;
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!el || !ms) return undefined;
    let toldFor = null;
    const onPlaying = () => {
      if (el.currentSrc !== toldFor) { toldFor = el.currentSrc; applySessionMetadata(); }
      ms.playbackState = 'playing';
    };
    el.addEventListener('playing', onPlaying);
    return () => el.removeEventListener('playing', onPlaying);
  }, [elKey, applySessionMetadata]);

  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (ms) ms.playbackState = audioIsPlaying ? 'playing' : 'paused';
  }, [audioIsPlaying]);

  // The buttons are told once and call the latest Next / Previous through a
  // ref. They used to be taken away and set again on every track change, which
  // left the lock screen without them for a moment each time a track began.
  const sessionActionsRef = useRef({ playNext, playPrev, playOrReload, controlAudioAd });
  sessionActionsRef.current = { playNext, playPrev, playOrReload, controlAudioAd };
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms?.setActionHandler) return undefined;
    const el = () => audioRef.current;
    // An action a browser does not know throws; it just goes without that button.
    const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* unsupported */ } };
    // While an ad spot plays, Play and Pause are the spot's (useAudioAd).
    const handlers = {
      play: () => {
        if (sessionActionsRef.current.controlAudioAd('play')) return;
        const a = el(); if (a) sessionActionsRef.current.playOrReload(a);
      },
      pause: () => {
        if (sessionActionsRef.current.controlAudioAd('pause')) return;
        el()?.pause();
      },
      previoustrack: () => sessionActionsRef.current.playPrev(),
      nexttrack: () => sessionActionsRef.current.playNext(),
    };
    for (const [action, fn] of Object.entries(handlers)) set(action, fn);
    return () => { for (const action of Object.keys(handlers)) set(action, null); };
  }, []);
  // The same 15 s back / 15 s forward as the player's own buttons. A live
  // stream can't be skipped through.
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!ms?.setActionHandler) return undefined;
    const el = () => audioRef.current;
    const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* unsupported */ } };
    const handlers = {
      seekto: isLive ? null : (d) => { const a = el(); if (a && Number.isFinite(d.seekTime)) a.currentTime = d.seekTime; },
      seekbackward: isLive ? null : () => skipBy(-SKIP_BACK),
      seekforward: isLive ? null : () => skipBy(SKIP_FORWARD),
    };
    for (const [action, fn] of Object.entries(handlers)) set(action, fn);
    return () => { for (const action of Object.keys(handlers)) set(action, null); };
  }, [skipBy, isLive]);

  // The lock screen's timeline: duration, position and the real rate, told
  // again whenever one of them jumps (the system runs the clock in between).
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    const el = audioRef.current;
    if (!ms?.setPositionState || !el || !audioCurrent) return undefined;
    if (isLive) { try { ms.setPositionState(); } catch { /* unsupported */ } return undefined; }
    const update = () => {
      const d = useAppStore.getState().audioDuration || el.duration;
      if (!(Number.isFinite(d) && d > 0)) return;
      try {
        ms.setPositionState({ duration: d, position: Math.min(d, Math.max(0, el.currentTime || 0)), playbackRate: el.playbackRate || 1 });
      } catch { /* a value the browser didn't like */ }
    };
    const events = ['loadedmetadata', 'durationchange', 'ratechange', 'seeked', 'play', 'playing', 'pause'];
    for (const e of events) el.addEventListener(e, update);
    update();
    return () => { for (const e of events) el.removeEventListener(e, update); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioCurrent?._id, audioDuration, isLive, elKey]);

  useAudioPipWindow(pip?.win, {
    title: sessionTitle || t('audio.untitled'),
    onToggle: togglePlay,
    onSkip: skipBy,
    canSkip: !isLive,
    back: SKIP_BACK,
    forward: SKIP_FORWARD,
  });

  // Publish how far the player's top edge sits above the viewport bottom as
  // --audio-np-clearance, so fixed elements (Feedback FAB) can stay above it.
  // ResizeObserver catches expand/collapse; the var is removed when it closes.
  const npRef = useRef(null);
  const hasNowPlaying = !!audioCurrent || idleBar;
  // On a phone's audio page the player can sit in its own tab (page/Audio.jsx,
  // the Player tab hands us `audioDock`): the same controls, drawn into the page
  // instead of the bar. Only the controls move; the <audio> element stays here,
  // so playback carries on when the tab or the page changes.
  // The pop-out window takes the player the same way: everything in there.
  const inPip = !!pip;
  const dockTarget = pip?.root || audioDock;
  const docked = !!dockTarget;
  useEffect(() => {
    const el = npRef.current;
    const root = document.documentElement;
    // Docked, nothing floats over the page, so there is nothing to clear.
    // In the pop-out window the small bar left in the page (npRef) is what floats.
    if (!hasNowPlaying || !el || (docked && !inPip)) return;
    const update = () => {
      const top = el.getBoundingClientRect().top;
      root.style.setProperty('--audio-np-clearance', `${Math.max(0, Math.round(window.innerHeight - top))}px`);
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--audio-np-clearance');
    };
  }, [hasNowPlaying, docked, inPip, audioExpanded]);

  // Same for the open queue, which on desktop sits above the player: its top
  // edge goes into --audio-queue-clearance so the Feedback FAB clears it too
  // (and the profile FAB on a phone). offsetHeight, not the rect, so the pop-up
  // animation's offset isn't counted. On desktop the panel is fixed with its own
  // `bottom`; on a phone/tablet it is a sheet at the foot of the overlay, lifted
  // by the overlay's padding (the BottomNav), so that padding is what's below it.
  const queuePanelRef = useRef(null);
  useEffect(() => {
    const panel = queuePanelRef.current;
    const root = document.documentElement;
    if (!audioShowQueue || !panel) return;
    const update = () => {
      const cs = getComputedStyle(panel);
      const below = cs.position === 'fixed'
        ? parseFloat(cs.bottom) || 0
        : parseFloat(getComputedStyle(panel.parentElement).paddingBottom) || 0;
      root.style.setProperty('--audio-queue-clearance', `${Math.round(below + panel.offsetHeight)}px`);
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(panel);
    if (npRef.current) ro?.observe(npRef.current);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty('--audio-queue-clearance');
    };
  }, [audioShowQueue, hasNowPlaying, docked]);

  // The full player: the overlay over the page (expanded), the phone's Player
  // tab (docked) or the pop-out window. Otherwise the bar.
  const showExpanded = audioExpanded || docked;
  const overlay = showExpanded && !docked;
  // Phones: the full player ends above the on-screen keyboard, so the comment
  // box at its foot is never typed under the keys.
  const keyboardGap = useKeyboardInset(overlay);

  // The full player's side panel: Queue, Comments, Chapters, Transcript or
  // Description (design 27a). `null` picks one from what the track has.
  const [sideTab, setSideTab] = useState(null);
  const [commentScope, setCommentScope] = useState(null);
  const [commentsRefresh, setCommentsRefresh] = useState(0);
  const comments = useAudioComments(audioCurrent?.owner, audioCurrent?.post_permlink, showExpanded && !!audioCurrent?.post_permlink, commentsRefresh);
  const [reportOpen, setReportOpen] = useState(false);
  // Swipes on the phone player (playerMath barSwipe / fullSwipeCollapses): where
  // a touch started, on the bar and on the full player.
  const swipeRef = useRef(null);
  const fullSwipeRef = useRef(null);
  // "−15 s" / "+15 s" shown on the bar for a moment after a sideways swipe.
  const [swipeFlash, setSwipeFlash] = useState(null);
  const flashTimer = useRef(null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  // The queue always holds the playing track (the audio slice, queueWith), so
  // a queue that runs empty (Clear, or its last item removed) means nothing is
  // left to play: the player closes, on phones and desktops alike (owner
  // 2026-11-12). Only on the change to empty, never on a first render.
  // closePlayer is defined further down (after the idle bar's early return),
  // hence the ref.
  const closePlayerRef = useRef(null);
  const queueLenRef = useRef(audioQueue.length);
  useEffect(() => {
    const before = queueLenRef.current;
    queueLenRef.current = audioQueue.length;
    if (before > 0 && audioQueue.length === 0 && audioCurrent) {
      audioSetShowQueue(false);
      closePlayerRef.current?.();
    }
  }, [audioQueue.length, audioCurrent, audioSetShowQueue]);
  // The full player's Repeat button (27a): the track starts over at its end.
  const [repeat, setRepeat] = useState(false);
  // A phone (< 768): the menus are bottom sheets of rows (27d).
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);

  // Phones: the system Back (button or gesture) closes the full player, like any
  // full-screen sheet on Android. Before, Back went to the page underneath with
  // the player still open over it, and in the installed app the first Back could
  // close the app (and the sound with it). Opening it adds a history entry (same
  // address, marked); Back pops it. Closed another way (the arrow, a swipe), the
  // entry is taken off again, unless a link in the player already went on to
  // another page.
  useEffect(() => {
    if (!overlay || !phone) return undefined;
    const mark = Date.now();
    try { window.history.pushState({ ...(window.history.state || {}), audioSheet: mark }, ''); } catch { return undefined; }
    const onPop = () => audioSetExpanded(false);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.audioSheet === mark) window.history.back();
    };
  }, [overlay, phone, audioSetExpanded]);

  // The overlay takes the focus when it opens, and gives it back to the bar's
  // open button when it closes; the page under it doesn't scroll meanwhile.
  const fullRef = useRef(null);
  const expandBtnRef = useRef(null);
  const wasOverlay = useRef(false);
  useEffect(() => {
    if (overlay && audioCurrent) {
      wasOverlay.current = true;
      fullRef.current?.focus({ preventScroll: true });
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = prev; };
    }
    if (wasOverlay.current) {
      wasOverlay.current = false;
      expandBtnRef.current?.focus({ preventScroll: true });
    }
    return undefined;
    // On opening only: not on every new track (the next one starting while a
    // comment was being typed took the focus away and shut the phone's keyboard).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay, !!audioCurrent]);

  // The queue window takes the focus too, so Escape and Tab start in it.
  useEffect(() => {
    if (audioShowQueue && !docked) queuePanelRef.current?.focus({ preventScroll: true });
  }, [audioShowQueue, docked]);

  const audioEl = (
    <audio
      key={elKey}
      ref={audioRef}
      preload="metadata"
      // The routed element always asks for CORS: a host without it then still plays on
      // the plain one. On the plain one setAudioSrc decides per source.
      crossOrigin={routed ? 'anonymous' : undefined}
      // "Sleep at the end of this episode" wins over Repeat: without the loop the
      // track ends, and the ended handler stops there (with it, it faded out and
      // started over at full volume, all night).
      loop={repeat && sleep?.mode !== 'end'}
      style={audioCurrent ? undefined : { display: 'none' }}
    />
  );

  // Shuffle what is up next (27a): the playing track keeps its place, the rest
  // get a new order, made of the usual moves so the queue is saved as always.
  const shuffleable = audioQueue.filter(i => i._id !== audioCurrent?._id).length > 1;
  const shuffleQueue = () => {
    const { audioQueue: q, audioCurrent: cur } = useAppStore.getState();
    const keep = q.findIndex(i => i._id === cur?._id);
    const rest = q.filter((_, i) => i !== keep);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const order = keep >= 0 ? [...rest.slice(0, keep), q[keep], ...rest.slice(keep)] : rest;
    order.forEach((item, k) => {
      const from = useAppStore.getState().audioQueue.findIndex(i => i._id === item._id);
      if (from >= 0 && from !== k) audioMoveInQueue(from, k);
    });
  };
  const shuffleButton = (
    <Button size={32} icon="shuffle" className="audio-queue-shuffle" onClick={shuffleQueue} disabled={!shuffleable} title={t('audio.player.shuffle')}>
      {t('audio.player.shuffle')}
    </Button>
  );

  const titleOf = (item) => item?.title || t('audio.untitled');
  const bylineOf = (item) => (item?.external ? item.show : `@${item?.owner}`);
  const thumbFallback = (item) => (e) => { e.currentTarget.src = item?.external ? PODCAST_PLACEHOLDER : fallbackImg; };

  // The queue's list: in the queue window, and in the full player's Queue panel.
  const queueList = audioQueue.length === 0 ? (
    <p className="audio-queue-empty"><Icon name="queue_music" size={20} />{t('audio.player.queueEmpty')}</p>
  ) : (
    <ul className="audio-queue-list">{audioQueue.map((item, idx) => {
      const current = audioCurrent?._id === item._id;
      return (
        <li key={item._id} className={cx('audio-queue-item', current && 'current')}>
          <span className="audio-queue-drag" aria-hidden="true"><Icon name="drag_indicator" size={18} /></span>
          <span className="audio-queue-thumb">
            <img src={audioThumb(item)} alt="" loading="lazy" onError={thumbFallback(item)} />
            {current && <span className="audio-queue-now" aria-hidden="true"><Icon name="graphic_eq" size={20} /></span>}
          </span>
          <div className="audio-queue-info" {...pressable(() => audioPlay(item))} aria-current={current || undefined}>
            <span className="audio-queue-title">{titleOf(item)}</span>
            <span className="audio-queue-author">{bylineOf(item)}</span>
          </div>
          <span className="audio-queue-dur num">{item.live ? t('audio.player.live') : fmt(item.duration)}</span>
          <div className="audio-queue-actions">
            {idx > 0 && <button type="button" aria-label={t('audio.player.queueMoveUp', { title: titleOf(item) })} title={t('audio.player.queueMoveUp', { title: titleOf(item) })} onClick={() => audioMoveInQueue(idx, idx - 1)}><Icon name="arrow_upward" size={16} /></button>}
            {idx < audioQueue.length - 1 && <button type="button" aria-label={t('audio.player.queueMoveDown', { title: titleOf(item) })} title={t('audio.player.queueMoveDown', { title: titleOf(item) })} onClick={() => audioMoveInQueue(idx, idx + 1)}><Icon name="arrow_downward" size={16} /></button>}
            <button type="button" aria-label={t('audio.player.queueRemove', { title: titleOf(item) })} title={t('audio.player.queueRemove', { title: titleOf(item) })} onClick={() => removeFromQueue(item._id)}><Icon name="close" size={16} /></button>
          </div>
        </li>
      );
    })}</ul>
  );
  // Clearing empties the queue, and with it the player closes (see above).
  const clearQueue = () => audioClearQueue();
  // Removing the playing track moves on to the next one in the queue (the one
  // before it if it was last); removing the only one empties the queue, and
  // the player closes.
  const removeFromQueue = (id) => {
    if (audioCurrent?._id === id && audioQueue.length > 1) {
      const i = audioQueue.findIndex((x) => x._id === id);
      const to = audioQueue[i + 1] || audioQueue[i - 1];
      audioRemoveFromQueue(id);
      if (to) audioPlay(to);
      return;
    }
    audioRemoveFromQueue(id);
  };
  const queueClear = audioQueue.length > 0 && (
    <Button size={32} icon="delete_sweep" className="audio-queue-clear" onClick={clearQueue} title={t('audio.player.clearQueue')}>
      {t('audio.player.clearAll')}
    </Button>
  );

  const queueOverlay = audioShowQueue && !docked ? (
    <div
      className="audio-queue-overlay"
      onClick={() => audioSetShowQueue(false)}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); audioSetShowQueue(false); } }}
    >
      <div ref={queuePanelRef} className="audio-queue-panel" role="dialog" aria-label={t('audio.player.queue')} tabIndex={-1} onClick={e => e.stopPropagation()}>
        <div className="audio-pm-grab" aria-hidden="true" />
        <div className="audio-queue-head">
          <h2 className="audio-pm-title is-accent">{t('audio.player.queue')}</h2>
          <span className="audio-queue-count num">{audioQueue.length}</span>
          {queueClear}
          <IconButton icon="close" label={t('common.actions.close')} size={32} variant="ghost" round onClick={() => audioSetShowQueue(false)} />
        </div>
        <div className="audio-queue-scroll">{queueList}</div>
      </div>
    </div>
  ) : null;

  // Press and drag on the timelines (hooks/useTimelineScrub.js). Before the early
  // returns below: a hook must run on every render.
  // Live seeking while dragging only for a saved copy. Not read from the
  // element's src: hls.js gives it a blob: URL too, while it streams.
  const localSrc = playingLocal;
  const scrub = useTimelineScrub({
    duration: audioDuration,
    local: localSrc,
    disabled: isLive,
    onSeek: (sec) => { const el = audioRef.current; if (el) el.currentTime = sec; },
  });

  // Every return has the same root (the provider) with {audioEl} first, so React
  // keeps ONE <audio> element from the idle bar to playing. With a Fragment here
  // it was remounted on the first play, and effects bound to the element by elKey
  // (the lock-screen re-tell among them) stayed on the detached one.
  if (!audioCurrent) {
    if (!idleBar) return <PortalDocContext.Provider value={inPip ? hostDoc : null}>{audioEl}{queueOverlay}</PortalDocContext.Provider>;
    // What was playing when the player was closed comes first, at its spot;
    // without it, the top of the queue.
    const next = audioLast?.track || audioQueue[0];
    const playIdle = () => (audioLast ? audioResumeLast(true) : audioPlay(next, audioQueue));
    const idleLabel = audioLast ? t('audio.player.continueAt', { time: fmt(audioLast.t) }) : t('audio.player.upNext');
    return (
      <PortalDocContext.Provider value={inPip ? hostDoc : null}>
        {audioEl}
        <div
          ref={npRef}
          className="audio-now-playing gap-bar audio-np-idle"
          // A swipe down does what its X does: clear the queue, the bar goes.
          onTouchStart={(e) => { const p = e.touches[0]; swipeRef.current = p && !e.target.closest?.('[role="slider"]') ? { x: p.clientX, y: p.clientY } : null; }}
          onTouchEnd={(e) => {
            const from = swipeRef.current;
            swipeRef.current = null;
            const p = e.changedTouches[0];
            if (from && p && barSwipe(p.clientX - from.x, p.clientY - from.y) === 'close') { audioClearQueue(); audioSetShowQueue(false); }
          }}
        >
          <div className="audio-np-content gap-bar__row">
            <div className="audio-np-art gap-bar__art" onClick={() => audioSetShowQueue(true)}>
              <img className="audio-np-thumb" src={audioThumb(next)} alt="" onError={thumbFallback(next)} />
            </div>
            <div className="audio-np-info gap-bar__info" onClick={() => audioSetShowQueue(true)}>
              <span className="audio-np-title"><span className="audio-np-title-text">{titleOf(next)}</span></span>
              <span className="audio-np-subline"><span className="audio-np-author">{idleLabel}</span></span>
            </div>
            <button type="button" className="audio-np-play-btn gap-play" onClick={playIdle} aria-label={idleLabel} title={idleLabel}><Icon name="play_arrow" size={28} fill /></button>
            <button type="button" className="audio-np-queue-btn gap-tool" onClick={() => audioSetShowQueue(v => !v)} title={t('audio.player.queue')} aria-label={t('audio.player.queue')}>
              <Icon name="queue_music" size={20} />
              <span className="audio-np-queue-badge num">{audioQueue.length}</span>
            </button>
            <button type="button" className="audio-np-close-btn gap-tool is-ghost" onClick={() => { audioClearQueue(); audioSetShowQueue(false); }} title={t('audio.player.clearQueue')} aria-label={t('audio.player.clearQueue')}><Icon name="close" size={18} /></button>
          </div>
        </div>
        {queueOverlay}
      </PortalDocContext.Provider>
    );
  }

  const nowPlaying = audioCurrent;
  const portalIfDocked = (node) => (docked ? createPortal(node, dockTarget) : node);
  // The player's windows and modals: with the player in the pop-out window, in there.
  const toHost = (node) => (inPip ? createPortal(node, pip.root) : node);

  // Only 3Speak audio has a real waveform. Outside podcast episodes (and live
  // streams) get the plain progress bar instead of a made-up one.
  const npWave = isLive || nowPlaying?.external ? null : nowPlaying?.waveform?.[0]?.length ? nowPlaying.waveform[0] : null;

  const markers = chapterMarkers(chapters, audioDuration);
  const curChapter = chapters.length ? chapterAt(chapters, audioCurrentTime) : null;
  const jumps = chapterJumps(chapters, audioCurrentTime);

  // Offline copy.
  const dlId = nowPlaying._id;
  const dlProgress = downloads?.progress?.[dlId];
  const dlSaved = !!(downloads?.items?.some(i => i.id === dlId) || isDownloaded(dlId));
  const dlBusy = !dlSaved && (dlStarting === dlId || Number.isFinite(dlProgress));
  const dlPct = Math.round((dlProgress || 0) * 100);
  const startDownload = () => {
    if (dlSaved || dlBusy) return;
    const track = nowPlaying;
    setDlStarting(track._id);
    downloadTrack(track)
      .then(() => toast.success(t('audio.player.downloadDone')))
      .catch((err) => {
        // The library's own reasons (lib/podcastDownloads.js err.code); a cancel says nothing.
        if (err?.code === 'cancelled') return;
        if (err?.code === 'cap') { toast.error(t('downloads.errors.cap')); return; }
        const key = DOWNLOAD_ERRORS[err?.code];
        toast.error(key ? t(`audio.podcasts.downloads.errors.${key}`, { defaultValue: t('audio.player.downloadFailed') }) : t('audio.player.downloadFailed'));
      })
      .finally(() => setDlStarting(s => (s === track._id ? null : s)));
  };

  const setEffect = (name, on) => {
    // From the click itself, so the browser lets the audio graph start.
    if (on) warmUp();
    if (on && fxBlocked) { fxBlockedRef.current = false; setFxBlocked(false); }
    setFx((prev) => {
      const next = { ...prev, [name]: on };
      try { localStorage.setItem(EFFECTS_KEY, JSON.stringify(next)); } catch { /* storage off */ }
      return next;
    });
  };
  // A video heard as audio: no audio download (Download on the watch page saves
  // the video), and no effects where Web Audio cannot read it (no MSE).
  const canDownload = !isLive && !isVideoTrack(nowPlaying);
  const canEffects = !isLive && !(isVideoTrack(nowPlaying) && !mseAvailable());
  const fxUnavailable = fxOn && (isLive || fxBlocked || !webAudioSupported() || (!routed && routeOk === false));
  const fxChecking = fxOn && !fxUnavailable && !routed && routeOk == null;

  const sleepLabel = sleep && sleepLeft != null ? fmt(sleepLeft) : null;
  const canShare = !isLive && (nowPlaying.external || nowPlaying.permlink);
  const shareOpen = menu?.name === 'share';

  // What the track offers.
  const post = nowPlaying.post_permlink;
  const canTip = !!(post && user !== nowPlaying.owner) || !!(nowPlaying.external && !post && canTipEpisode(nowPlaying));
  const openTip = () => {
    if (post && user !== nowPlaying.owner) setTipTarget({ author: nowPlaying.owner, permlink: post });
    else setPodcastTip(nowPlaying);
  };
  const canSave = loggedIn && !nowPlaying.external;
  const openPlaylist = () => setPlaylistTarget({ author: nowPlaying.owner, permlink: post || nowPlaying.permlink, title: nowPlaying.title, category: nowPlaying.category || '' });
  const page = pageOf(nowPlaying);
  const openPage = (e) => {
    if (!page) return;
    e?.stopPropagation();
    navigateFromPlayer(page);
    audioSetExpanded(false);
  };
  const goCreator = (e) => {
    e?.stopPropagation();
    navigateFromPlayer(nowPlaying.external ? podcastPath(nowPlaying.show_id) : isVideoTrack(nowPlaying) ? `/@${nowPlaying.owner}` : `/@${nowPlaying.owner}?tab=audio`);
    audioSetExpanded(false);
  };
  const openVote = () => { if (!loggedIn) return; setVoteTarget({ author: nowPlaying.owner, permlink: post }); setShowVoteTooltip(!showVoteTooltip); };
  // The Vote tile and menu row (a 3Speak track is a Hive post): the same vote
  // popup as the count in the title area and the watch page (CommentVoteTooltip,
  // weight slider, voted state). Signed out, or signed in without a Hive key,
  // it says how to vote instead, like the watch page's Vote tile.
  const pressVote = () => {
    if (!loggedIn) { toastIn('Post').error(t('audio.post.signInToVote')); return; }
    openVote();
  };
  const voteLabel = npVoteCount > 0 ? compactNumber(npVoteCount) : npIsVoted ? t('audio.post.voted') : t('audio.post.vote');

  const shareButton = canShare && (
    <button
      type="button"
      className={cx('audio-np-share-btn gap-tool', shareOpen && 'is-on')}
      onClick={toggleMenu('share')}
      title={t('common.actions.share')}
      aria-label={t('common.actions.share')}
      aria-haspopup="dialog"
      aria-expanded={shareOpen}
    ><Icon name="ios_share" size={20} /></button>
  );

  const volumeButton = (extraClass = '') => (
    <button
      type="button"
      className={cx('audio-np-btn audio-np-vol-btn gap-tool', volOpen && 'is-on', extraClass)}
      onClick={openVol}
      onDoubleClick={() => setMuted(m => !m)}
      title={t('audio.player.volume')}
      aria-label={t('audio.player.volume')}
    >
      <Icon name={muted || volume === 0 ? 'volume_off' : 'volume_up'} size={20} />
    </button>
  );

  // Pop-out only where it is a window over the page: Document Picture-in-Picture,
  // or a popup on a desktop. On a phone or tablet the popup was a separate browser
  // tab holding a tiny player, and the app was left behind.
  const canPip = inPip || (!phone && typeof window !== 'undefined'
    && ('documentPictureInPicture' in window || !window.matchMedia?.('(pointer: coarse)')?.matches));
  const pipButton = canPip && (
    <button
      type="button"
      className={cx('audio-np-pip-btn gap-tool', inPip && 'is-on')}
      onClick={togglePip}
      title={inPip ? t('audio.player.pipClose') : t('audio.player.pipOpen')}
      aria-label={inPip ? t('audio.player.pipClose') : t('audio.player.pipOpen')}
      aria-pressed={inPip}
    ><Icon name="picture_in_picture_alt" size={20} /></button>
  );

  const closePlayer = () => {
    const el = audioRef.current;
    if (el) {
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch { /* already empty */ }
    }
    if (sleepRef.current) endSleep();
    audioStop();
  };
  closePlayerRef.current = closePlayer;
  const closeButton = (
    <button
      type="button"
      className="audio-np-close-btn gap-tool is-ghost"
      onClick={closePlayer}
      title={t('audio.player.closePlayer')}
      aria-label={t('audio.player.closePlayer')}
    ><Icon name="close" size={20} /></button>
  );

  // Opening the player on a phone's audio page goes to its Player tab instead of
  // the sheet over the bar.
  const toggleExpanded = () => {
    if (!audioExpanded && audioDockOpener) audioDockOpener();
    else audioSetExpanded(v => !v);
  };

  const playLabel = audioIsPlaying ? t('common.actions.pause') : t('common.actions.play');
  // The bar (27c): previous, play, next. The full player (27a): shuffle, back
  // 10, play, forward 10, repeat; a live stream keeps previous and next there.
  const playButton = (big) => (
    <button type="button" className="audio-np-play-btn gap-play" onClick={togglePlay} aria-label={playLabel}><Icon name={audioIsPlaying ? 'pause' : 'play_arrow'} size={big ? 44 : 28} fill /></button>
  );
  const transport = (big) => (big && !isLive ? (
    <>
      <button type="button" className="audio-np-btn audio-np-shuffle-btn gap-tbtn" onClick={shuffleQueue} disabled={!shuffleable} aria-label={t('audio.player.shuffle')} title={t('audio.player.shuffle')}><Icon name="shuffle" size={24} /></button>
      <button type="button" className="audio-np-btn audio-np-skip-btn gap-tbtn" onClick={() => skipBy(-SKIP_BACK)} aria-label={t('audio.player.skipBack', { seconds: SKIP_BACK })} title={t('audio.player.skipBack', { seconds: SKIP_BACK })}>
        <Icon name={`replay_${SKIP_BACK}`} size={26} />
      </button>
      {playButton(true)}
      <button type="button" className="audio-np-btn audio-np-skip-btn gap-tbtn" onClick={() => skipBy(SKIP_FORWARD)} aria-label={t('audio.player.skipForward', { seconds: SKIP_FORWARD })} title={t('audio.player.skipForward', { seconds: SKIP_FORWARD })}>
        <Icon name={`forward_${SKIP_FORWARD}`} size={26} />
      </button>
      <button type="button" className={cx('audio-np-btn audio-np-repeat-btn gap-tbtn', repeat && 'is-on')} onClick={() => setRepeat(r => !r)} aria-pressed={repeat} aria-label={t('audio.player.repeat')} title={t('audio.player.repeat')}><Icon name={repeat ? 'repeat_one' : 'repeat'} size={24} /></button>
    </>
  ) : (
    <>
      <button type="button" className="audio-np-btn audio-np-track-btn gap-tbtn" onClick={playPrev} aria-label={t('audio.player.previous')} title={t('audio.player.previous')}><Icon name="skip_previous" size={big ? 26 : 24} fill /></button>
      {playButton(big)}
      <button type="button" className="audio-np-btn audio-np-track-btn gap-tbtn" onClick={playNext} aria-label={t('audio.player.next')} title={t('audio.player.next')}><Icon name="skip_next" size={big ? 26 : 24} fill /></button>
    </>
  ));

  // The seek bar where there is no waveform (outside episodes), with chapter ticks.
  // A slider for the keyboard and screen readers too (lib/sliderKeys.js); a live
  // stream has no timeline, so it is a plain bar there.
  const seekKeys = (e) => {
    const el = audioRef.current;
    if (isLive || !el || !(audioDuration > 0) || e.ctrlKey || e.metaKey || e.altKey) return;
    const to = seekKeyTarget(e.key, el.currentTime, audioDuration);
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    el.currentTime = to;
  };
  // Press and drag scrubs (hooks/useTimelineScrub.js): the time shows above a
  // thumb while dragging, the seek lands on release (live for a downloaded file).
  const scrubFill = scrub.dragging ? scrub.fraction : (audioDuration ? audioCurrentTime / audioDuration : 0);
  const progressBar = (
    <div
      className={cx('audio-np-progress', isLive && 'is-live', scrub.dragging && 'is-scrubbing')}
      {...(isLive ? {} : timelineSliderProps({ value: scrub.dragging ? scrub.time : audioCurrentTime, max: audioDuration, label: t('playerKeys.seekLabel'), t }))}
      onKeyDown={seekKeys}
      {...(isLive ? {} : scrub.handlers)}
    >
      {!isLive && <div className="audio-np-progress-fill" style={{ width: `${Math.min(100, scrubFill * 100)}%` }} />}
      {markers.map((f, i) => <span key={i} className="audio-np-progress-marker" style={{ left: `${f * 100}%` }} aria-hidden="true" />)}
      {!isLive && <ScrubOverlay fraction={scrub.fraction} time={scrub.time} />}
    </div>
  );

  const clipChip = audioClipEnd != null && (
    <button
      type="button"
      className="audio-np-clip-chip"
      onClick={(e) => { e.stopPropagation(); audioClearClip(); }}
      title={t('audio.player.clipClear')}
      aria-label={`${t('audio.player.clipEnds', { time: fmt(audioClipEnd) })}. ${t('audio.player.clipClear')}`}
    >
      <Icon name="content_cut" size={14} />
      <span>{t('audio.player.clipEnds', { time: fmt(audioClipEnd) })}</span>
      <Icon name="close" size={14} />
    </button>
  );

  // The spot being heard, written out, with its disclosure and link.
  const adStrip = audioAd.spot && (
    <div className="audio-np-ad">
      <TickerCrawl
        message={audioAd.spot.message}
        label={audioAd.spot.label}
        account={audioAd.spot.account}
        productName={audioAd.spot.productName}
        clickUrl={audioAd.spot.clickUrl}
        durationSeconds={audioAd.spot.durationSeconds}
        paused={!audioAd.playing}
        tickerStyle={audioAd.spot.style}
        compact
      />
      {/* The link the spot's last sentence points at. Counted once per spot, server side. */}
      {audioAd.spot.clickUrl && (
        <a
          className="audio-np-ad-more"
          href={audioAd.spot.clickUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          title={audioAd.spot.productName ? t('ads.ticker.openProduct', { name: audioAd.spot.productName }) : t('ads.ticker.openLink')}
        >
          {t('ads.ticker.findOutMore')} <Icon name="open_in_new" size={14} />
        </a>
      )}
    </div>
  );

  const transcriptPanel = showSubtitles && (subtitleData?.subtitles || hasExtTranscript) && (
    <div className="audio-transcript-panel">
      <div className="audio-transcript-header">
        <span className="audio-transcript-label v2-eyebrow"><Icon name="subtitles" size={14} /> {t('audio.player.transcript')}</span>
        <div className="audio-transcript-langs">
          {transcriptLangs.map(l => (
            <button type="button" key={l} className={cx('audio-lang-btn', shownLang === l && 'active')} onClick={() => setSelectedLang(l)} aria-pressed={shownLang === l}>{l.toUpperCase()}</button>
          ))}
        </div>
      </div>
      {loadingSubs ? (
        <div className="audio-transcript-loading">{t('common.status.loading')}</div>
      ) : subtitleCues.length > 0 ? (
        <div className="audio-transcript-cues">
          {subtitleCues.map((cue, idx) => {
            // A plain-text transcript has no times: a paragraph, not a seek target.
            if (!cue.start && !cue.end) {
              return (
                <p key={idx} className="audio-cue audio-cue--plain">
                  <span className="audio-cue-text">
                    {cue.speaker && <strong className="audio-cue-speaker">{cue.speaker}: </strong>}
                    {cue.text}
                  </span>
                </p>
              );
            }
            return (
              <div key={idx} ref={idx === activeCueIdx ? activeCueRef : null}
                className={cx('audio-cue', idx === activeCueIdx && 'audio-cue-active')}
                onClick={() => { const el = audioRef.current; if (el) { el.currentTime = cue.start; if (el.paused) el.play().catch(() => {}); } }}>
                <span className="audio-cue-time num">{fmt(cue.start)}</span>
                <span className="audio-cue-text">
                  {cue.speaker && <strong className="audio-cue-speaker">{cue.speaker}: </strong>}
                  {cue.text}
                </span>
              </div>
            );
          })}
        </div>
      ) : <div className="audio-transcript-loading">{t('audio.player.noCues')}</div>}
    </div>
  );

  // The transcript folds into the bar, except on a phone: its mini bar has no
  // transcript button (only cover, title, hype, play), so a transcript switched
  // on in the full player sat open over the page with no way to close it there.
  const barTranscript = phone ? null : transcriptPanel;

  // ── The bar: docked at the foot of the page (desktop), the mini bar above the
  // bottom navigation (phones), design 27c. ─────────────────────────────────
  const bar = (
    <div
      ref={npRef}
      className={cx('audio-now-playing gap-bar', isLive && 'is-live', !!barTranscript && 'has-panel')}
      // Phones (27c + owner 2026-11-12): up opens the player, down closes it,
      // left / right go back / forward 15 s (not on a live stream).
      // A touch begun on the timeline belongs to it, unless it went up or down
      // (useTimelineScrub let it go): then it opens or closes, never skips.
      onTouchStart={(e) => {
        const p = e.touches[0];
        // Scrolling the transcript's cues is not a swipe.
        const inPanel = !!e.target.closest?.('.audio-transcript-panel');
        swipeRef.current = p && !inPanel ? { x: p.clientX, y: p.clientY, at: Date.now(), onLine: !!e.target.closest?.('[role="slider"]') } : null;
      }}
      onTouchEnd={(e) => {
        const from = swipeRef.current;
        swipeRef.current = null;
        const p = e.changedTouches[0];
        if (!from || !p) return;
        if (from.onLine && !scrubYieldedSince(from.at)) return;
        let action = barSwipe(p.clientX - from.x, p.clientY - from.y, { live: isLive });
        if (from.onLine && action !== 'open' && action !== 'close') action = null;
        if (action === 'open') toggleExpanded();
        else if (action === 'close') closePlayer();
        else if (action === 'back' || action === 'forward') {
          const delta = action === 'back' ? -SWIPE_SKIP : SWIPE_SKIP;
          skipBy(delta);
          clearTimeout(flashTimer.current);
          setSwipeFlash({ text: `${delta < 0 ? '−' : '+'}${SWIPE_SKIP} s`, key: Date.now() });
          flashTimer.current = setTimeout(() => setSwipeFlash(null), 800);
        }
      }}
    >
      {swipeFlash && <span key={swipeFlash.key} className="gap-swipe-flash num" role="status">{swipeFlash.text}</span>}
      {adStrip}
      {barTranscript}
      <div className="audio-np-content gap-bar__row">
        {/* A small x in the bar's top right corner, every size (owner 2026-11-13). */}
        <button
          type="button"
          className="audio-np-close-btn gap-bar__close"
          onClick={(e) => { e.stopPropagation(); closePlayer(); }}
          title={t('audio.player.closePlayer')}
          aria-label={t('audio.player.closePlayer')}
        ><Icon name="close" size={14} /></button>
        <div className={cx('audio-np-art gap-bar__art', audioIsPlaying && 'is-playing')} onClick={toggleExpanded}>
          <img className="audio-np-thumb" src={audioThumb(nowPlaying)} alt="" onError={thumbFallback(nowPlaying)} />
        </div>
        <div className="audio-np-info gap-bar__info" onClick={toggleExpanded}>
          <span
            className={cx('audio-np-title', page && 'has-post')}
            {...(page ? pressable(openPage) : {})}
            title={page ? (nowPlaying.external ? t('audio.podcasts.openEpisode') : t('audio.player.openPost')) : ''}
          >
            <span className="audio-np-title-text">{titleOf(nowPlaying)}</span>
          </span>
          <span className="audio-np-subline">
            {isLive && <span className="v2-pill is-live">{t('audio.player.live')}</span>}
            <span className="audio-np-author" {...pressable(goCreator)}>{bylineOf(nowPlaying)}</span>
            {curChapter?.title && <span className="audio-np-chapter-now" title={curChapter.title}>{curChapter.title}</span>}
            {/* Where it is and how long it runs, in the bar itself. */}
            {!isLive && <span className="audio-np-subline-time num">{fmt(audioCurrentTime)} / {fmt(audioDuration)}</span>}
            {/* Phones (27c): the bar says how to open the player. */}
            <span className="audio-np-swipe-hint">{t('audio.player.swipeUp')}</span>
          </span>
          {/* Wider screens (20a): the title over a 4px progress line. */}
          <div className="gap-bar__line" onClick={(e) => e.stopPropagation()}>{progressBar}</div>
          {clipChip}
        </div>
        <div className={cx('audio-np-controls gap-bar__transport', !isLive && 'has-skip')}>
          {transport(false)}
        </div>
        <div className={cx('gap-bar__seek', npWave && 'has-wave')}>
          {!isLive && <span className="gap-bar__time num">{fmt(audioCurrentTime)}</span>}
          {npWave && (
            <Waveform
              className="gap-bar__wave"
              barPx={4}
              samples={npWave}
              audioRef={audioRef}
              duration={audioDuration}
              markers={markers}
              currentTime={audioCurrentTime}
              local={localSrc}
              onSeek={(f) => { const el = audioRef.current; if (el && audioDuration > 0) el.currentTime = f * audioDuration; }}
            />
          )}
          {progressBar}
          {!isLive && <span className="gap-bar__time num">{fmt(audioDuration)}</span>}
        </div>
        <div className="gap-bar__tools">
          {post && <AudioHypeButton author={nowPlaying.owner} permlink={post} variant="icon" size={40} className="gap-bar__hype" />}
          {shareButton}
          {hasTranscript && (
            <button type="button" className={cx('audio-np-sub-btn gap-tool', showSubtitles && 'is-on')} onClick={() => setShowSubtitles(!showSubtitles)} title={t('audio.player.transcript')} aria-label={t('audio.player.transcript')} aria-pressed={showSubtitles}>
              <Icon name="subtitles" size={20} />
            </button>
          )}
          {volumeButton()}
          {pipButton}
          <button type="button" className="audio-np-queue-btn gap-tool" onClick={() => audioSetShowQueue(v => !v)} title={t('audio.player.queue')} aria-label={t('audio.player.queue')}>
            <Icon name="queue_music" size={20} />
            {audioQueue.length > 0 && <span className="audio-np-queue-badge num">{audioQueue.length}</span>}
          </button>
          <button
            ref={expandBtnRef}
            type="button"
            className="audio-np-expand-btn gap-tool"
            onClick={toggleExpanded}
            title={t('audio.player.expand')}
            aria-label={t('audio.player.expand')}
            aria-expanded={false}
          ><Icon name="open_in_full" size={20} /></button>
          {/* Wider screens (20a): the bar is cover, title, previous, play and
              next; everything else is in this menu and the full player. */}
          <button
            type="button"
            className={cx('gap-tbtn gap-bar__more', menu?.name === 'bar' && 'is-on')}
            onClick={toggleMenu('bar')}
            title={t('engagement.cardMenu.moreOptions')}
            aria-label={t('engagement.cardMenu.moreOptions')}
            aria-haspopup="dialog"
            aria-expanded={menu?.name === 'bar'}
          ><Icon name="more_horiz" size={24} /></button>
        </div>
      </div>
    </div>
  );

  // ── The full player (design 27a / 27d / 18b) ─────────────────────────────
  const CATEGORY_KEYS = { podcast: 'audio.categories.podcast', voice_message: 'audio.categories.voice', song: 'audio.categories.music', music: 'audio.categories.music', audiobook: 'audio.categories.audiobook', interview: 'audio.categories.interview' };
  const listIdx = audioAutoplayList.findIndex(x => x._id === nowPlaying._id);
  const eyebrow = [
    nowPlaying.external ? t('audio.categories.podcast') : isVideoTrack(nowPlaying) ? t('videoAudio.label') : t(CATEGORY_KEYS[nowPlaying.category] || 'audio.categories.voice'),
    !nowPlaying.external && nowPlaying.genre ? String(nowPlaying.genre) : null,
    listIdx >= 0 && audioAutoplayList.length > 1 ? t('audio.player.position', { current: listIdx + 1, total: audioAutoplayList.length }) : null,
  ].filter(Boolean).join(' · ');

  // Comments tied to a moment: pins on the waveform, and "At this moment".
  const timed = comments.items.filter(c => c.at != null);
  const pins = audioDuration > 0 ? timed.filter(c => c.at <= audioDuration).map(c => ({
    key: c.permlink, f: c.at / audioDuration, at: c.at, label: c.author.slice(0, 1).toUpperCase(),
    title: `@${c.author} ${fmt(c.at)}: ${c.text.slice(0, 80)}`,
  })) : [];
  const nearNow = timed.filter(c => Math.abs(c.at - audioCurrentTime) <= 30);
  // "At this moment" while there are comments near the playhead, else all of them.
  const scope = commentScope || (nearNow.length ? 'moment' : 'all');
  const shownComments = scope === 'moment' ? nearNow : comments.items;
  const commentCount = comments.items.length || npComments;

  const hasAbout = !!(audioAd.heardSpot?.clickUrl || npTags.length || npMantecurated || post || npBody || (nowPlaying.external && nowPlaying.summary));
  const tabs = [
    { value: 'queue', label: t('audio.player.queue'), count: audioQueue.length || undefined },
    post && { value: 'comments', label: t('audio.item.comments'), count: commentCount || undefined },
    chapters.length > 0 && { value: 'chapters', label: t('audio.player.chapters') },
    hasTranscript && { value: 'transcript', label: t('audio.player.transcript') },
    hasAbout && { value: 'about', label: t('audio.item.description') },
  ].filter(Boolean);
  const autoTab = showSubtitles && hasTranscript ? 'transcript' : chapters.length ? 'chapters' : 'queue';
  const activeTab = tabs.some(x => x.value === sideTab) ? sideTab : autoTab;
  const pickTab = (v) => {
    setSideTab(v);
    if (v === 'transcript' && !showSubtitles) setShowSubtitles(true);
  };
  const openComments = () => {
    pickTab('comments');
    fullRef.current?.querySelector('.gap-side')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };
  const panel = (name) => cx('gap-panel', activeTab === name && 'is-on');

  const full = (
    <div
      ref={inPip ? undefined : npRef}
      className={cx('audio-now-playing gap-full audio-np-expanded', docked && 'audio-np-docked is-docked', inPip && 'audio-np-in-pip', overlay && 'is-overlay', isLive && 'is-live')}
      onMouseDown={overlay ? (e) => { if (e.target === e.currentTarget) audioSetExpanded(false); } : undefined}
      onKeyDown={overlay ? (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); audioSetExpanded(false); } } : undefined}
      style={overlay && keyboardGap ? { bottom: keyboardGap } : undefined}
    >
      <div
        ref={fullRef}
        className="gap-full__panel audio-np-expanded-area"
        // Phones: a swipe down collapses the player again, unless the touch
        // began in something scrolled (a list, the transcript) or on a slider.
        onTouchStart={overlay ? (e) => {
          const p = e.touches[0];
          let el = e.target;
          // On a timeline only once it let the touch go (a swipe, not a scrub).
          const onLine = !!el.closest?.('[role="slider"]');
          let free = !el.closest?.('input, textarea');
          for (; free && el && el !== e.currentTarget; el = el.parentElement) if (el.scrollTop > 0) free = false;
          if (e.currentTarget.scrollTop > 0) free = false;
          fullSwipeRef.current = p && free ? { x: p.clientX, y: p.clientY, at: Date.now(), onLine } : null;
        } : undefined}
        onTouchEnd={overlay ? (e) => {
          const from = fullSwipeRef.current;
          fullSwipeRef.current = null;
          const p = e.changedTouches[0];
          if (from?.onLine && !scrubYieldedSince(from.at)) return;
          if (from && p && fullSwipeCollapses(p.clientX - from.x, p.clientY - from.y)) audioSetExpanded(false);
        } : undefined}
        role={overlay ? 'dialog' : undefined}
        aria-modal={overlay || undefined}
        aria-label={overlay ? titleOf(nowPlaying) : undefined}
        tabIndex={-1}
      >
        <div className="gap-full__main">
          <div className="gap-head">
            {!docked && (
              <button type="button" className="audio-np-expand-btn gap-tool is-lg" onClick={() => audioSetExpanded(false)} title={t('audio.player.collapse')} aria-label={t('audio.player.collapse')} aria-expanded>
                <Icon name="keyboard_arrow_down" size={24} />
              </button>
            )}
            {!nowPlaying.external && nowPlaying.playlist_id && nowPlaying.playlist_name && (
              <button type="button" className="gap-from" onClick={() => { navigateFromPlayer(`/playlist/${nowPlaying.playlist_id}`); audioSetExpanded(false); }}>
                <span className="gap-from__mark" aria-hidden="true"><Icon name="album" size={16} /></span>
                <span className="gap-from__text">{t('audio.player.playingFrom', { name: nowPlaying.playlist_name })}</span>
              </button>
            )}
            <span className="gap-head__space" />
            {pipButton}
            <button
              type="button"
              className={cx('gap-tool gap-more', menu?.name === 'player' && 'is-on')}
              onClick={toggleMenu('player')}
              title={t('engagement.cardMenu.moreOptions')}
              aria-label={t('engagement.cardMenu.moreOptions')}
              aria-haspopup="dialog"
              aria-expanded={menu?.name === 'player'}
            ><Icon name="more_horiz" size={24} /></button>
            {docked && closeButton}
          </div>

          {adStrip}

          <div className="gap-hero">
            <div className={cx('gap-hero__art', audioIsPlaying && 'is-playing')}>
              <img src={heroArt(nowPlaying)} alt="" onError={thumbFallback(nowPlaying)} />
            </div>
            <div className="gap-hero__text">
              <div className="v2-eyebrow is-cyan gap-hero__eyebrow">{eyebrow}</div>
              <h2
                className={cx('gap-hero__title audio-np-title', page && 'has-post')}
                onClick={openPage}
                title={page ? (nowPlaying.external ? t('audio.podcasts.openEpisode') : t('audio.player.openPost')) : undefined}
              >
                <span className="audio-np-title-text">{titleOf(nowPlaying)}</span>
              </h2>
              <div className="gap-hero__by">
                <img className="gap-hero__avatar" src={nowPlaying.external ? audioThumb(nowPlaying) : `/img/u/${nowPlaying.owner}/avatar/small`} alt="" onError={thumbFallback(nowPlaying)} />
                <b className="audio-np-author" onClick={goCreator}>{bylineOf(nowPlaying)}</b>
                {/* The creator's badge or Pro mark; an outside show has no Hive account. */}
                {!nowPlaying.external && <PremiumBadge username={nowPlaying.owner} size={12} />}
                {isLive && <span className="v2-pill is-live">{t('audio.player.live')}</span>}
                {nowPlaying.plays > 0 && <span className="gap-hero__meta">· {t('audio.tile.plays', { count: nowPlaying.plays })}</span>}
                {post && <span className="gap-hero__meta gap-hero__money"><PayoutAmount amount={npPayout} size={12} /></span>}
                {post && <span className="gap-hero__meta gap-hero__votes"><UpvoteCount count={npVoteCount} voted={npIsVoted} onClick={openVote} size={12} /></span>}
                {!nowPlaying.external && loggedIn && <FollowChip author={nowPlaying.owner} className="gap-hero__follow" />}
              </div>
              {clipChip}
            </div>
          </div>

          <div className="gap-wave">
            {npWave ? (
              <Waveform
                className="gap-wave__canvas"
                barPx={6}
                samples={npWave}
                audioRef={audioRef}
                duration={audioDuration}
                markers={markers}
                currentTime={audioCurrentTime}
                playhead
                pins={pins}
                onPin={(p) => { seekTo(p.at); setCommentScope('moment'); pickTab('comments'); }}
                local={localSrc}
              onSeek={(f) => { const el = audioRef.current; if (el && audioDuration > 0) el.currentTime = f * audioDuration; }}
              />
            ) : progressBar}
          </div>
          {isLive ? (
            <div className="gap-times"><span className="v2-pill is-live">{t('audio.player.live')}</span></div>
          ) : (
            <div className="audio-np-timeline-times gap-times num">
              <span>{fmt(audioCurrentTime)}</span>
              <span>{fmt(audioDuration)}</span>
            </div>
          )}

          <div className="gap-tools">
            {!isLive && (
              <ToolChip
                className={cx('audio-np-speed-btn', speed !== 1 && 'is-on')}
                onClick={toggleMenu('speed')}
                aria-label={t('audio.player.speedValue', { speed: formatSpeed(speed) })}
                title={t('audio.player.speed')}
                aria-haspopup="dialog"
                aria-expanded={menu?.name === 'speed'}
                icon="speed"
                text={formatSpeed(speed)}
              />
            )}
            <ToolChip
              className={cx(sleep && 'is-on')}
              onClick={toggleMenu('sleep')}
              aria-label={sleepLabel ? t('audio.player.sleepLeft', { time: sleepLabel }) : t('audio.player.sleep')}
              title={t('audio.player.sleep')}
              aria-haspopup="dialog"
              aria-expanded={menu?.name === 'sleep'}
              icon="bedtime"
              text={sleep ? (sleepLabel || t('audio.player.sleepEndShort')) : null}
            />
            {canEffects && (
              <ToolChip
                className={cx(fxOn && 'is-on')}
                onClick={toggleMenu('effects')}
                aria-label={t('audio.player.effects')}
                title={t('audio.player.effects')}
                aria-haspopup="dialog"
                aria-expanded={menu?.name === 'effects'}
                icon="equalizer"
              />
            )}
            {castAvailable && !playingLocal && (
              <ToolChip onClick={castNow} aria-label={t('audio.player.cast')} title={t('audio.player.cast')} icon={HAS_AIRPLAY ? 'airplay' : 'cast'} />
            )}
            {canDownload && (
              <ToolChip
                className={cx(dlSaved && 'is-on')}
                onClick={startDownload}
                disabled={dlBusy}
                aria-label={dlSaved ? t('audio.player.downloaded') : dlBusy ? t('audio.player.downloading', { pct: dlPct }) : t('audio.player.download')}
                title={dlSaved ? t('audio.player.downloaded') : t('audio.player.download')}
                icon={dlSaved ? 'download_done' : 'download'}
                text={dlBusy ? `${dlPct}%` : null}
              />
            )}
            {volumeButton('gap-chip')}
          </div>

          {dlBusy && (
            <div className="gap-dl" role="status">
              <Icon name="download" size={18} />
              <span>{t('audio.player.downloading', { pct: dlPct })}</span>
              <Progress value={dlPct} tone="cyan" thin label={t('audio.player.download')} />
            </div>
          )}

          <div className="gap-controls">
            <div className={cx('gap-transport', !isLive && 'has-skip')}>{transport(true)}</div>
            <div className="gap-docks">
              {post && <AudioHypeButton author={nowPlaying.owner} permlink={post} variant="tile" />}
              {post && (
                <DockTile
                  className="gap-tile"
                  icon="arrow_upward"
                  label={voteLabel}
                  active={npIsVoted}
                  fill
                  onClick={pressVote}
                  title={npIsVoted ? t('audio.post.voted') : t('audio.post.vote')}
                  aria-label={t('audio.post.vote')}
                />
              )}
              {post && <DockTile className="gap-tile" icon="chat_bubble" label={String(commentCount || 0)} active={activeTab === 'comments'} tone="cyan" fill={false} onClick={openComments} aria-label={t('audio.item.comments')} />}
              {canSave && <DockTile className="gap-tile gap-tile--save" icon="playlist_add" label={t('common.actions.save')} onClick={openPlaylist} title={t('audio.player.playlist')} />}
              {canTip && <DockTile className="gap-tile" icon="volunteer_activism" label={t('audio.post.tip')} onClick={openTip} title={nowPlaying.external && !post ? t('audio.podcasts.tip.button') : t('audio.post.tip')} />}
              {satStream.available && (
                <DockTile
                  className="gap-tile"
                  icon="bolt"
                  label={satStream.settings.enabled ? t('boosts.stream.tileOn', { sats: satStream.sessionSats }) : t('boosts.stream.tile')}
                  active={satStream.settings.enabled}
                  onClick={() => setStreamOpen(true)}
                  title={t('boosts.stream.title')}
                />
              )}
              {canShare && <DockTile className="gap-tile" icon="ios_share" label={t('common.actions.share')} active={shareOpen} tone="cyan" fill={false} onClick={toggleMenu('share')} aria-haspopup="dialog" />}
            </div>
          </div>
        </div>

        <aside className="gap-side">
          <Segmented className="gap-side__tabs" options={tabs} value={activeTab} onChange={pickTab} size={36} scroll />
          <div className="gap-side__body">
            <section className={cx(panel('queue'), 'audio-np-queue-inline')} aria-label={t('audio.player.queue')}>
              <div className="gap-panel__head">
                <b>{t('audio.player.upNext')}{audioQueue.length > 0 && ` · ${t('audio.page.tracks', { count: audioQueue.length })}`}</b>
                {audioQueue.length > 1 && shuffleButton}
                {queueClear}
              </div>
              {queueList}
            </section>

            {post && (
              <section className={panel('comments')} aria-label={t('audio.item.comments')}>
                <Segmented
                  options={[
                    { value: 'moment', label: t('audio.player.atThisMoment'), count: nearNow.length || undefined },
                    { value: 'all', label: t('audio.page.all'), count: comments.items.length || undefined },
                  ]}
                  value={scope}
                  onChange={setCommentScope}
                  size={32}
                  label={t('audio.item.comments')}
                />
                {comments.loading && !comments.items.length ? (
                  <p className="gap-panel__note">{t('common.status.loading')}</p>
                ) : shownComments.length ? (
                  <ul className="gap-comments">
                    {shownComments.map(c => (
                      <li key={c.permlink} className="gap-comment">
                        <img className="gap-comment__avatar" src={`/img/u/${c.author}/avatar/small`} alt="" loading="lazy" />
                        <div className="gap-comment__body">
                          <div className="gap-comment__who">
                            <b>{c.author}<PremiumBadge username={c.author} size={11} /></b>
                            {c.at != null && <button type="button" className="gap-time" onClick={() => seekTo(c.at)}>{fmt(c.at)}</button>}
                          </div>
                          <p>{c.text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="gap-panel__note">{t('comments.section.empty')}</p>
                )}
                {loggedIn && (commentTarget ? (
                  <FocusBackdropProvider value={heroArt(nowPlaying) || null}>
                    <AudioCommentPanel {...commentTarget} onClose={() => { setCommentTarget(null); setCommentsRefresh(k => k + 1); }} />
                  </FocusBackdropProvider>
                ) : (
                  <button
                    type="button"
                    className="gap-compose audio-np-comment-btn"
                    onClick={() => setCommentTarget({ author: nowPlaying.owner, permlink: post, title: nowPlaying.title, at: isLive ? 0 : audioRef.current?.currentTime })}
                    aria-label={t('comments.section.commentTab')}
                  >
                    {!isLive && <span className="gap-time">{fmt(audioCurrentTime)}</span>}
                    <span className="gap-compose__ph">{isLive ? t('comments.section.commentPlaceholder') : t('audio.player.commentAt', { time: fmt(audioCurrentTime) })}</span>
                    <span className="gap-compose__send" aria-hidden="true"><Icon name="send" size={20} /></span>
                  </button>
                ))}
              </section>
            )}

            {chapters.length > 0 && (
              <section className={cx(panel('chapters'), 'audio-np-chapters')} aria-label={t('audio.player.chapters')}>
                <div className="audio-np-chapters-head">
                  <button type="button" className="gap-tool" disabled={jumps.prev == null} onClick={() => seekTo(jumps.prev)} aria-label={t('audio.player.prevChapter')} title={t('audio.player.prevChapter')}><Icon name="skip_previous" size={20} fill /></button>
                  <div className="audio-np-chapters-now">
                    {curChapter && <span className="v2-eyebrow">{t('audio.player.position', { current: jumps.index + 1, total: chapters.length })}</span>}
                    <span className="audio-np-chapter-now" title={curChapter?.title || ''}>{curChapter?.title || ''}</span>
                  </div>
                  <button type="button" className="gap-tool" disabled={jumps.next == null} onClick={() => seekTo(jumps.next)} aria-label={t('audio.player.nextChapter')} title={t('audio.player.nextChapter')}><Icon name="skip_next" size={20} fill /></button>
                </div>
                {curChapter?.img && (
                  <img
                    key={curChapter.img}
                    className="audio-np-chapter-art"
                    src={curChapter.img}
                    alt={curChapter.title || ''}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={e => { e.currentTarget.style.display = 'none'; }}
                  />
                )}
                {curChapter?.url && /^https?:\/\//i.test(curChapter.url) && (
                  <a className="audio-np-chapter-link" href={curChapter.url} target="_blank" rel="noopener noreferrer nofollow">
                    <Icon name="link" size={16} /> {t('audio.player.chapterLink')}
                  </a>
                )}
                <div className="audio-np-chapter-list">
                  {chapters.map((c, i) => (
                    <button
                      key={`${c.start}-${i}`}
                      type="button"
                      className={cx('audio-cue', curChapter && i === jumps.index && 'audio-cue-active')}
                      onClick={() => seekTo(c.start)}
                      aria-current={curChapter && i === jumps.index ? 'true' : undefined}
                    >
                      <span className="audio-cue-time num">{fmt(c.start)}</span>
                      <span className="audio-cue-text">{c.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {hasTranscript && (
              <section className={cx(panel('transcript'), 'gap-panel--transcript')} aria-label={t('audio.player.transcript')}>
                {transcriptPanel || <p className="gap-panel__note">{t('common.status.loading')}</p>}
              </section>
            )}

            {hasAbout && (
              <section className={cx(panel('about'), 'gap-about')} aria-label={t('audio.item.description')}>
                {/* The spot that played on this track, still one click away once it is over. */}
                {audioAd.heardSpot?.clickUrl && (
                  <div className="audio-np-ad-card">
                    <span className="v2-pill is-muted audio-np-ad-card-label">{audioAd.heardSpot.label}</span>
                    {audioAd.heardSpot.account && (
                      <span className="avatar-badge-host">
                        <img className="audio-np-ad-card-avatar" src={`/img/u/${audioAd.heardSpot.account}/avatar/small`} alt="" loading="lazy" />
                        <AvatarBadge username={audioAd.heardSpot.account} size={10} />
                      </span>
                    )}
                    <span className="audio-np-ad-card-text">
                      {audioAd.heardSpot.productName && <strong>{audioAd.heardSpot.productName}</strong>}
                      <span>{audioAd.heardSpot.message}</span>
                    </span>
                    <a
                      className="audio-np-ad-more"
                      href={audioAd.heardSpot.clickUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      title={audioAd.heardSpot.productName ? t('ads.ticker.openProduct', { name: audioAd.heardSpot.productName }) : t('ads.ticker.openLink')}
                    >
                      {t('ads.ticker.findOutMore')} <Icon name="open_in_new" size={14} />
                    </a>
                  </div>
                )}
                {(npTags.length > 0 || npMantecurated) && (
                  <div className="audio-np-tags">
                    {npMantecurated && <span className="audio-np-curated-badge"><img src={mantequillaLogo} alt="" /> {t('audio.player.curated')}</span>}
                    {npTags.filter(tag => tag !== 'mantecurated').slice(0, 8).map(tag => (
                      <button type="button" key={tag} className="audio-np-tag" onClick={() => { navigateFromPlayer(`/audio?tag=${encodeURIComponent(tag)}`); audioSetExpanded(false); }}>#{tag}</button>
                    ))}
                  </div>
                )}
                {post && (
                  <div className="audio-np-body">
                    <BlogContent author={nowPlaying.owner} permlink={post} defaultExpanded />
                  </div>
                )}
                {!post && npBody && <div className="audio-np-body">{npBody}</div>}
                {/* The full show notes are on the episode page. A 3Speak episode shows its Hive post above. */}
                {nowPlaying.external && !isLive && !post && nowPlaying.summary && (
                  <button
                    type="button"
                    className="audio-np-body audio-np-body--link"
                    onClick={() => { navigateFromPlayer(episodePath(nowPlaying._id)); audioSetExpanded(false); }}
                    title={t('audio.podcasts.openEpisode')}
                  >
                    {nowPlaying.summary} <span className="audio-np-more">{t('audio.podcasts.showNotes')} →</span>
                  </button>
                )}
              </section>
            )}
          </div>
        </aside>
      </div>
    </div>
  );

  // ── The pop-out window (27c, 24b): cover, title, progress, four buttons ──
  const backToPage = () => { togglePip(); audioSetExpanded(true); };
  const pipCard = (
    <div className={cx('audio-now-playing gap-pip', isLive && 'is-live')}>
      <div className={cx('gap-pip__art', audioIsPlaying && 'is-playing')}>
        <img src={heroArt(nowPlaying)} alt="" onError={thumbFallback(nowPlaying)} />
        <button type="button" className="gap-pip__open" onClick={backToPage} aria-label={t('audio.player.pipClose')} title={t('audio.player.pipClose')}>
          <Icon name="open_in_full" size={18} />
        </button>
      </div>
      <b className="gap-pip__title" title={titleOf(nowPlaying)}>{titleOf(nowPlaying)}</b>
      {progressBar}
      <div className="gap-pip__btns">
        {!isLive && (
          <button type="button" className="gap-pip__btn" onClick={() => skipBy(-SKIP_BACK)} aria-label={t('audio.player.skipBack', { seconds: SKIP_BACK })} title={t('audio.player.skipBack', { seconds: SKIP_BACK })}>
            <Icon name={`replay_${SKIP_BACK}`} size={24} fill />
          </button>
        )}
        <button type="button" className="gap-pip__btn is-play" onClick={togglePlay} aria-label={playLabel}><Icon name={audioIsPlaying ? 'pause' : 'play_arrow'} size={24} fill /></button>
        {!isLive && (
          <button type="button" className="gap-pip__btn" onClick={() => skipBy(SKIP_FORWARD)} aria-label={t('audio.player.skipForward', { seconds: SKIP_FORWARD })} title={t('audio.player.skipForward', { seconds: SKIP_FORWARD })}>
            <Icon name={`forward_${SKIP_FORWARD}`} size={24} fill />
          </button>
        )}
        <button type="button" className="gap-pip__btn" onClick={togglePip} aria-label={t('audio.player.pipClose')} title={t('audio.player.pipClose')}><Icon name="close" size={24} /></button>
      </div>
    </div>
  );

  // The options of the speed and sleep menus, shared with the Player menu.
  const speedOptions = (closeAfter) => (
    <div className="audio-pm-options audio-pm-chips" role="radiogroup" aria-label={t('audio.player.speed')}>
      {SPEEDS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={speed === s}
          className={cx('audio-pm-choice', speed === s && 'is-active')}
          onClick={() => { setSpeed(s); if (closeAfter) closeMenu(); }}
        >{formatSpeed(s)}</button>
      ))}
    </div>
  );
  const sleepOptions = (closeAfter) => (
    <div className="audio-pm-options audio-pm-chips is-cyan" role="radiogroup" aria-label={t('audio.player.sleep')}>
      {SLEEP_OPTIONS.filter(o => !(o === 'end' && isLive)).map((o) => {
        const active = o === 0 ? !sleep : o === 'end' ? sleep?.mode === 'end' : sleep?.mode === 'minutes' && sleep.minutes === o;
        const label = o === 0 ? t('audio.player.sleepOff') : o === 'end' ? t('audio.player.sleepEnd') : t('audio.player.sleepMinutes', { minutes: o });
        // The chips show the short form (27b: "15 min", "End"); the full one is their name.
        const short = o === 0 ? label : o === 'end' ? t('audio.player.sleepEndShort') : t('audio.player.sleepMinutesShort', { minutes: o });
        return (
          <button
            key={String(o)}
            type="button"
            role="radio"
            aria-label={label}
            title={label}
            aria-checked={active}
            className={cx('audio-pm-choice', active && 'is-active')}
            onClick={() => {
              if (sleepRef.current) endSleep();
              const next = startSleepTimer(o, Date.now());
              sleepRef.current = next;
              setSleep(next);
              if (closeAfter) closeMenu();
            }}
          >{short}</button>
        );
      })}
    </div>
  );

  return (
    <PortalDocContext.Provider value={inPip ? hostDoc : null}>
      {audioEl}

      {/* Left in the page while the player is in its pop-out window. */}
      {inPip && (
        <div ref={npRef} className="audio-now-playing gap-bar audio-np-idle audio-np-pip-stub">
          <div className="audio-np-content gap-bar__row">
            <div className="audio-np-art gap-bar__art" onClick={focusPip}>
              <img className="audio-np-thumb" src={audioThumb(nowPlaying)} alt="" onError={thumbFallback(nowPlaying)} />
            </div>
            <div className="audio-np-info gap-bar__info" onClick={focusPip} title={t('audio.player.pipActive')}>
              <span className="audio-np-title"><span className="audio-np-title-text">{titleOf(nowPlaying)}</span></span>
              <span className="audio-np-subline"><span className="audio-np-author">{t('audio.player.pipActive')}</span></span>
            </div>
            <button type="button" className="audio-np-play-btn gap-play" onClick={togglePlay} aria-label={playLabel}><Icon name={audioIsPlaying ? 'pause' : 'play_arrow'} size={28} fill /></button>
            <button type="button" className="audio-np-pip-btn gap-tool is-on" onClick={togglePip} title={t('audio.player.pipClose')} aria-label={t('audio.player.pipClose')} aria-pressed="true"><Icon name="picture_in_picture_alt" size={20} /></button>
          </div>
        </div>
      )}

      {portalIfDocked(inPip ? pipCard : showExpanded ? full : bar)}

      {toHost(<>
      {(menu?.name === 'player' || menu?.name === 'bar') && (
        <PlayerMenu anchor={menu.anchor} title={phone ? titleOf(nowPlaying) : t('audio.page.tabPlayer')} onClose={closeMenu} wide>
          {/* From the bar (20a): what its tiles used to hold comes first. */}
          {menu.name === 'bar' && (
            <div className="audio-pm-rows">
              <PmRow icon="open_in_full" label={t('audio.player.expand')} onClick={() => { closeMenu(); toggleExpanded(); }} />
              <PmRow icon="queue_music" label={t('audio.player.queue')} sub={audioQueue.length ? String(audioQueue.length) : null} onClick={() => { closeMenu(); audioSetShowQueue(true); }} />
              <PmRow
                icon={muted || volume === 0 ? 'volume_off' : 'volume_up'}
                label={t('audio.player.volume')}
                sub={`${Math.round((muted ? 0 : volume) * 100)}%`}
                onClick={() => {
                  const a = menu.anchor;
                  closeMenu();
                  setVolRect({ cx: a.left + a.width / 2, top: a.top });
                  setVolOpen(true);
                }}
              />
              {hasTranscript && <PmRow icon="subtitles" label={t('audio.player.transcript')} onClick={() => { closeMenu(); setShowSubtitles(!showSubtitles); }} />}
            </div>
          )}
          {/* A desktop popover holds the speed and sleep choices; the phone's
              sheet lists them as rows that open their own sheets (27b, 27d). */}
          {!phone && !isLive && (
            <>
              <div className="v2-eyebrow audio-pm-label">{t('audio.player.speed')}</div>
              {speedOptions(false)}
            </>
          )}
          {!phone && (
            <>
              <div className="v2-eyebrow audio-pm-label">{t('audio.player.sleep')}</div>
              {sleepOptions(false)}
            </>
          )}
          <div className="audio-pm-rows">
            {phone && !isLive && <PmRow icon="speed" label={t('audio.player.speed')} sub={formatSpeed(speed)} onClick={() => setMenu({ name: 'speed', anchor: menu.anchor })} />}
            {phone && (
              <PmRow
                icon="bedtime"
                label={t('audio.player.sleep')}
                sub={!sleep ? t('audio.player.sleepOff') : sleep.mode === 'end' ? t('audio.player.sleepEnd') : t('audio.player.sleepMinutesShort', { minutes: sleep.minutes })}
                onClick={() => setMenu({ name: 'sleep', anchor: menu.anchor })}
              />
            )}
            {post && <PmRow icon="arrow_upward" label={npIsVoted ? t('audio.post.voted') : t('audio.post.vote')} sub={npVoteCount > 0 ? compactNumber(npVoteCount) : null} onClick={() => { closeMenu(); pressVote(); }} />}
            {canSave && <PmRow icon="playlist_add" label={t('engagement.cardMenu.addToPlaylist')} onClick={() => { closeMenu(); openPlaylist(); }} />}
            <PmRow icon={nowPlaying.external ? 'podcasts' : 'person'} label={t('audio.player.goTo', { name: bylineOf(nowPlaying) })} onClick={() => { closeMenu(); goCreator(); }} />
            {canDownload && <PmRow icon={dlSaved ? 'download_done' : 'download'} label={dlSaved ? t('audio.player.downloaded') : t('audio.player.download')} onClick={startDownload} disabled={dlSaved || dlBusy} sub={dlBusy ? t('audio.player.downloading', { pct: dlPct }) : null} />}
            {canEffects && <PmRow icon="equalizer" label={t('audio.player.effects')} onClick={() => setMenu({ name: 'effects', anchor: menu.anchor })} />}
            {castAvailable && !playingLocal && <PmRow icon={HAS_AIRPLAY ? 'airplay' : 'cast'} label={t('audio.player.cast')} onClick={() => { closeMenu(); castNow(); }} />}
            {canShare && <PmRow icon="ios_share" label={t('common.actions.share')} onClick={() => setMenu({ name: 'share', anchor: menu.anchor })} />}
            {post && <PmRow icon="flag" label={t('common.actions.report')} onClick={() => { closeMenu(); setReportOpen(true); }} danger />}
            <PmRow icon="close" label={t('audio.player.closePlayer')} onClick={() => { closeMenu(); closePlayer(); }} />
          </div>
        </PlayerMenu>
      )}

      {menu?.name === 'speed' && (
        <PlayerMenu anchor={menu.anchor} title={t('audio.player.speed')} onClose={closeMenu}>
          {speedOptions(true)}
        </PlayerMenu>
      )}

      {menu?.name === 'sleep' && (
        <PlayerMenu anchor={menu.anchor} title={t('audio.player.sleep')} onClose={closeMenu} tone="cyan">
          {sleepLabel && <p className="audio-pm-note">{t('audio.player.sleepLeft', { time: sleepLabel })}</p>}
          {sleepOptions(true)}
        </PlayerMenu>
      )}

      {menu?.name === 'effects' && (
        <PlayerMenu anchor={menu.anchor} title={t('audio.player.effects')} onClose={closeMenu}>
          <div className="audio-pm-options">
            {[
              { name: 'boost', icon: 'record_voice_over', label: t('audio.player.voiceBoost'), hint: t('audio.player.voiceBoostHint') },
              { name: 'skip', icon: 'fast_forward', label: t('audio.player.skipSilence'), hint: t('audio.player.skipSilenceHint') },
            ].map(({ name, icon, label, hint }) => (
              <button
                key={name}
                type="button"
                role="switch"
                aria-checked={fx[name]}
                className={cx('audio-pm-switch', fx[name] && 'is-active')}
                onClick={() => setEffect(name, !fx[name])}
              >
                <span className="audio-pm-row__icon" aria-hidden="true"><Icon name={icon} size={20} /></span>
                <span className="audio-pm-switch-text">
                  <span>{label}</span>
                  <small>{hint}</small>
                </span>
                <span className={cx('v2-toggle', fx[name] && 'is-on')} aria-hidden="true"><span className="v2-toggle__thumb" /></span>
              </button>
            ))}
          </div>
          {fxUnavailable && <p className="audio-pm-note">{t('audio.player.effectsUnavailable')}</p>}
          {fxChecking && <p className="audio-pm-note">{t('audio.player.effectsChecking')}</p>}
          {timeSaved >= 1000 && <p className="audio-pm-note">{t('audio.player.timeSaved', { time: fmtSaved(timeSaved) })}</p>}
        </PlayerMenu>
      )}

      {shareOpen && canShare && (
        <PlayerMenu anchor={menu.anchor} title={t('audio.share.title')} onClose={closeMenu} tone="cyan" wide>
          {nowPlaying.external
            ? <EpisodeShareOptions track={nowPlaying} at={audioCurrentTime} duration={audioDuration} onClose={closeMenu} />
            : <AudioShareDropdown item={nowPlaying} onClose={closeMenu} at={audioCurrentTime} duration={audioDuration} bare />}
        </PlayerMenu>
      )}

      {queueOverlay}

      {shareTarget && shareTarget._id !== audioCurrent?._id && (
        <div className="audio-share-overlay" onClick={() => setShareTarget(null)}>
          <div className="audio-share-popup" onClick={e => e.stopPropagation()}>
            <AudioShareDropdown item={shareTarget} onClose={() => setShareTarget(null)} title={t('audio.share.title')} />
          </div>
        </div>
      )}

      {showVoteTooltip && voteTarget && (
        <CommentVoteTooltip
          author={voteTarget.author} permlink={voteTarget.permlink}
          showTooltip={showVoteTooltip} setShowTooltip={setShowVoteTooltip}
          weight={weight} setWeight={setWeight}
          voteValue={voteValue} setVoteValue={setVoteValue}
          accountData={accountData} setAccountData={setAccountData}
          compact onVoteSuccess={() => { setShowVoteTooltip(false); setNpIsVoted(true); setNpVoteCount(c => c + 1); }}
        />
      )}

      {podcastTip && <PodcastTipModal track={podcastTip} onClose={() => setPodcastTip(null)} />}

      {streamOpen && satStream.available && (
        <StreamSatsModal stream={satStream} to={streamTo} onClose={() => setStreamOpen(false)} />
      )}

      {tipTarget && (
        <TipModal
          boost
          recipient={tipTarget.author}
          permlink={tipTarget.permlink}
          memoLink={`https://3speak.tv/audio/${tipTarget.author}/${tipTarget.permlink}`}
          isOpen={!!tipTarget}
          onClose={() => setTipTarget(null)}
        />
      )}

      {playlistTarget && (
        <AddToPlaylistModal
          isOpen={!!playlistTarget} onClose={() => setPlaylistTarget(null)}
          author={playlistTarget.author} permlink={playlistTarget.permlink}
          videoTitle={playlistTarget.title} audioCategory={playlistTarget.category}
        />
      )}

      {reportOpen && post && (
        <ReportModal isOpen={reportOpen} onClose={() => setReportOpen(false)} type="post" target={{ author: nowPlaying.owner, permlink: post }} />
      )}

      {volOpen && volRect && createPortal(
        <div
          ref={volPopRef}
          className="audio-np-vol-pop"
          style={{ left: volRect.cx, top: volRect.top }}
        >
          <Icon name={muted || volume === 0 ? 'volume_off' : 'volume_up'} size={18} />
          <input
            className="audio-np-vol-slider"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setVolume(v);
              if (v > 0 && muted) setMuted(false);
              if (v === 0) setMuted(true);
            }}
            aria-label={t('audio.player.volume')}
          />
          <b className="num">{Math.round((muted ? 0 : volume) * 100)}</b>
        </div>,
        hostDoc.body
      )}
      </>)}
    </PortalDocContext.Provider>
  );
}

/**
 * Share a 3Speak audio. In the player (`bare`, inside its share menu) it also
 * offers the link at the current time (`at`) and a clip from there.
 */
export function AudioShareDropdown({ item, onClose, title, at, duration, bare }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const author = item?.owner;
  const threeSpeakUrl = `${window.location.origin}/audio?play=${author}/${item?.permlink}`;
  const audioPlayerUrl = `https://audio.3speak.tv/play?a=${item?.permlink}`;
  const [hivePermlink, setHivePermlink] = useState(item?.post_permlink || null);
  const [searching, setSearching] = useState(false);
  const [showQr, setShowQr] = useState(false);
  // Reblog onto the listener's own Hive blog (two taps, hooks/useReblog.js).
  const reblogToast = useMemo(() => toastIn('Audio'), []);
  const reblog = useReblog(author, hivePermlink, reblogToast);

  useEffect(() => {
    if (hivePermlink || !author || !item?.permlink) return;
    let c = false; setSearching(true);
    axios.post(getHiveUrl(), {
      jsonrpc: '2.0', method: 'bridge.get_account_posts',
      params: { sort: 'posts', account: author, limit: 20 }, id: 1
    }).then(({ data }) => {
      if (c) return;
      const m = data?.result?.find(p => p.body?.includes(item.permlink));
      if (m) setHivePermlink(m.permlink);
    }).catch(() => {}).finally(() => { if (!c) setSearching(false); });
    return () => { c = true; };
  }, [author, item?.permlink, hivePermlink]);

  // Inside the player's menu, that menu handles closing.
  useEffect(() => {
    if (bare) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onClose, bare]);

  const copy = (text, successMsg) => {
    navigator.clipboard.writeText(text).then(() => {
      import('sonner').then(({ toast }) => toast.success(successMsg));
    }).catch(() => import('sonner').then(({ toast }) => toast.error(t('audio.share.failed'))));
    onClose();
  };

  return (
    <div className={cx('audio-share-dropdown', bare && 'is-bare')} ref={ref} role={bare ? undefined : 'dialog'} aria-label={bare ? undefined : title}>
      {title && (
        <div className="audio-pm-header audio-share-header">
          <h2 className="audio-pm-title is-cyan">{title}</h2>
          <IconButton icon="close" label={t('common.actions.close')} size={32} variant="ghost" round onClick={onClose} />
        </div>
      )}
      {item && (
        <div className="audio-share-track">
          <img src={audioThumb(item)} alt="" onError={(e) => { e.currentTarget.src = fallbackImg; }} />
          <span className="audio-share-track__text">
            <b>{item.title || t('audio.untitled')}</b>
            <small>@{author}</small>
          </span>
        </div>
      )}
      {at != null && <ClipForm url={threeSpeakUrl} start={Math.floor(at || 0)} duration={duration} onDone={onClose} />}
      {/* Share targets as tiles (27b): Hive first in cyan, then the links and apps. */}
      <div className="audio-share-list">
        {reblog.canReblog && (
          <ShareTile
            icon="repeat"
            tone="cyan"
            className={cx(reblog.armed && 'is-armed')}
            label={reblog.label}
            name={reblog.reblogged ? t('common.reblog.reblogged') : reblog.label}
            onClick={async () => { if (await reblog.press()) onClose(); }}
            disabled={reblog.busy || reblog.reblogged}
          />
        )}
        {at != null && <CopyAtOption url={threeSpeakUrl} at={at} onDone={onClose} />}
        {hivePermlink && <ShareTile icon="content_copy" label={t('audio.share.peakd')} name={t('audio.share.copyPeakd')} onClick={() => copy(`https://peakd.com/@${author}/${hivePermlink}`, t('audio.share.copiedPeakd'))} />}
        <ShareTile icon="headphones" label={t('audio.share.player')} name={t('audio.share.copyAudioPlayer')} onClick={() => copy(audioPlayerUrl, t('audio.share.copiedAudioPlayer'))} />
        {item?.permlink && (
          <ShareTile icon="code" label={t('chat.share.embed')} name={t('chat.share.embedOnWebsite')} onClick={() => { openEmbedCode({ kind: 'audio', id: item.permlink, title: item.title }); onClose(); }} />
        )}
        <AppShareTiles url={threeSpeakUrl} title={item?.title} />
        <ShareTile icon="qr_code_2" label={t('audio.share.qr')} name={t('audio.share.qr')} pressed={showQr} onClick={() => setShowQr(v => !v)} />
      </div>
      {searching && !hivePermlink && <span className="audio-share-loading"><Icon name="progress_activity" size={16} className="v2-spin" />{t('audio.share.searchingHive')}</span>}
      {showQr && (
        <div className="audio-share-qr">
          <QRCodeSVG value={threeSpeakUrl} size={160} bgColor="transparent" fgColor="currentColor" />
        </div>
      )}
      <div className="audio-share-link">
        <span className="audio-share-url num" title={threeSpeakUrl}>{threeSpeakUrl.replace(/^https?:\/\//, '')}</span>
        <Button variant="cyan" size={36} trailing="content_copy" aria-label={t('audio.share.copy3speak')} title={t('audio.share.copy3speak')} onClick={() => copy(threeSpeakUrl, t('audio.share.copied3speak'))}>
          {t('common.actions.copy')}
        </Button>
      </div>
    </div>
  );
}

export default GlobalAudioPlayer;
