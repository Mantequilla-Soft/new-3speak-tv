import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Button, Progress, StepList } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { generateVideoThumbnailsAt } from '../../utils/videoThumbnails';
import { getEditorUrl, STT_WS_URL, sttEnabledFor, storiesEnabledFor, PLAYLISTS_READ_URL } from '../../utils/config';
import { getSttToken } from '../../utils/sttClient';
import { useAppStore } from '../../lib/store';
import { useEmbedUpload } from '../../context/EmbedUploadContext';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { getLockedBeneficiaries } from '../../utils/beneficiaries';
import { remixChainAuthors } from '../../utils/remixChain';
import { sanitizeMusicCredits, soundAuthorsOf, withSoundCredit } from '../../utils/soundCredits';
import { sanitizeChapters } from '../../utils/audioChapters';
import { sanitizeAudiograms, playlistCoversOf } from '../../utils/audiogramShorts';
import { sanitizeEditorSubtitles } from '../../utils/editorSubtitles';
import { editorPostKind, editorAspect, editorTitle, editorChapters, landscapeEditorAllowed } from '../../utils/editorFormat';
import { editorUrlWithLang, useEditorLanguage } from '../../utils/editorLanguage';
import ShortTextModal from './ShortTextModal';

// The original post a remix goes under, as the editor sends it ({ parentAuthor,
// parentPermlink }): { author, permlink } when it is a Hive account and permlink
const remixSourceOf = (src) => {
  const author = String(src?.parentAuthor || '').toLowerCase();
  const permlink = String(src?.parentPermlink || '').toLowerCase();
  return /^[a-z][a-z0-9.-]{2,15}$/.test(author) && /^[a-z0-9-]{1,255}$/.test(permlink) ? { author, permlink } : null;
};
import { useTranslation } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { establishWalletSession, getCurrentProvider, Providers } from '../../hive-api/aioha';
import './EditorModal.scss';

const toast = toastIn('Shorts');
const audioToast = toastIn('Audio');

// mode 'audio' opens the same editor as an audio editor (?mode=audio): `audioFile`
// is loaded into it, and "Use this audio" hands the edited MP3 back to the audio
// upload, either for its track `audioTrackId` or (from the share menu) as a new one.
// `sound` ({ url, name, credit }, a sound page's "Use this sound", lib/sounds.js): the
// audio a new Short starts with, on the editor's music track, credited at publish
// while it is still on the timeline (only an editor that says canLoadSound gets it).
// `aspect` ('16:9', '4:3', '1:1'; utils/editorFormat.js): the video editor opens
// as a project of that shape (?aspect=), not a Short; what it renders in a shape
// other than 9:16 is posted as a normal video, a 9:16 one as a Short.
// `episode` ({ url, title, cover, durationSec }, the audio page's "Video podcast",
// mode 'audio'): opens the editor's video podcast on that published episode.
function EditorModal({ isOpen, onClose, videoUrl, videoName, videoType, clipStart, clipEnd, originalAuthor, originalPermlink, originalShortPermlink, remixChain, videoFile, mode = 'video', audioFile = null, audioTrackId = null, sound = null, aspect = null, episode = null, teaser = null, onVideoResult = null }) {
  const audioMode = mode === 'audio';
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setVideoFile, setPrevVideoFile, setGeneratedThumbnail, setVideoDuration, setOriginalAuthor, setOriginalPermlink, setOriginalShortPermlink, setRemixChain, setSourceRange, setMusicCredits, setEditorSubtitles, setFromStories, setIsStory, setVideoMode, setTitle, setChapters, pickFirstThumbnail, setList, setRemaingPercent, setTeaserOf, resetUploadState, uploading } = useEmbedUpload();
  const iframeRef = useRef(null);
  const mediaLoadedRef = useRef(false);
  const [editorReady, setEditorReady] = useState(false);
  const { theme, getEffectiveTheme, user } = useAppStore();
  const premiumStatus = usePremiumStatus(user);
  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);
  // The editor keeps drafts of signed-in users and asks before closing
  // (editor-ready says canSaveDrafts); older editors get the plain confirm.
  const editorDraftsRef = useRef(false);
  // The sound of "Use this sound": only an editor that says canLoadSound gets it
  // (it keeps the credit on its music clip and plays an HLS sound).
  const soundRef = useRef(sound);
  useEffect(() => { soundRef.current = sound; }, [sound]);
  const isPremium = !!premiumStatus?.premium;
  const [renderStatus, setRenderStatus] = useState(null); // null | 'sending' | 'rendering' | 'complete' | 'error' | 'preparing' | 'choose-target'
  // The editor's "Post to 3Speak" for someone who can post stories: held here
  // while they pick short or story (the editor itself has one Post button).
  const [pendingPost, setPendingPost] = useState(null);
  // The editor asked for a text in our post editor (edit-text): { requestId, value, maxLength }
  const [textEdit, setTextEdit] = useState(null);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState(null);
  const pollIntervalRef = useRef(null);

  // Resolved editor URL (picked from the configured list on each open)
  const [resolvedUrl, setResolvedUrl] = useState(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState(false);
  // The language the iframe was opened in (its URL's lang=, see useEditorLanguage below)
  const [openLang, setOpenLang] = useState(null);
  const langRef = useRef(null);

  // Resolve a working editor URL when the modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setResolving(true);
    setResolveError(false);
    setResolvedUrl(null);
    setEditorReady(false);
    mediaLoadedRef.current = false;

    getEditorUrl().then(url => {
      if (cancelled) return;
      if (url) {
        setOpenLang(langRef.current);
        setResolvedUrl(url);
      } else {
        setResolveError(true);
      }
      setResolving(false);
    });

    return () => { cancelled = true; };
  }, [isOpen]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isOpen]);

  // Send message to editor iframe
  const sendToEditor = useCallback((message) => {
    if (iframeRef.current?.contentWindow && resolvedUrl) {
      iframeRef.current.contentWindow.postMessage(message, new URL(resolvedUrl).origin);
    }
  }, [resolvedUrl]);

  // The viewer's language: on the iframe URL at open (openLang, so a later switch
  // does not reload the editor), then as 'set-language' messages while it is open
  const lang = useEditorLanguage(sendToEditor, editorReady);
  useEffect(() => { langRef.current = lang; }, [lang]);

  // Send theme and desktop flag to editor when ready or when theme changes
  useEffect(() => {
    if (editorReady) {
      sendToEditor({ type: 'set-theme', theme: getEffectiveTheme() });
      sendToEditor({ type: 'set-desktop', isDesktop: window.matchMedia('(min-width: 768px)').matches });
    }
  }, [editorReady, theme, sendToEditor, getEffectiveTheme]);

  // Listen for messages from editor iframe
  useEffect(() => {
    if (!isOpen || !resolvedUrl) return;

    // Audio mode: "Use this audio" -> fetch the edited MP3 and hand it to the audio
    // upload. For one of its tracks (audioTrackId) it replaces that track's audio;
    // from the share menu it opens the upload with it as a new track.
    const handleAudioResult = async ({ outputUrl, fileName, durationSec, musicCredits, chapters, audiograms }) => {
      if (!outputUrl) return;
      try {
        setRenderStatus('preparing');
        const res = await fetch(outputUrl);
        if (!res.ok) throw new Error(`Failed to fetch the edited audio: ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        if (contentType.startsWith('text/')) throw new Error(`Expected audio but got ${contentType}`);
        const blob = await res.blob();
        const name = typeof fileName === 'string' && /\.mp3$/i.test(fileName.trim())
          ? fileName.trim().replace(/[\\/]/g, '_')
          : 'edited-audio.mp3';
        const file = new File([blob], name, { type: 'audio/mpeg' });
        const credits = sanitizeMusicCredits(musicCredits);
        // Chapters marked in the editor: they go into the track's description
        const marks = sanitizeChapters(chapters);
        // Audiograms marked "Post together with the audio": posted as Shorts after the audio post
        const shorts = sanitizeAudiograms(audiograms);
        const trackId = audioTrackId;

        handleClose({ confirmed: true });

        if (trackId) {
          window.dispatchEvent(new CustomEvent('audio-editor-result', {
            detail: {
              trackId,
              file,
              durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
              musicCredits: credits,
              chapters: marks,
              audiograms: shorts,
            },
          }));
        } else {
          window.dispatchEvent(new CustomEvent('open-audio-upload', {
            detail: { blob: file, filename: file.name, type: null, source: 'editor', musicCredits: credits, chapters: marks, audiograms: shorts },
          }));
        }
      } catch (err) {
        console.error('[EditorModal] Audio hand-off failed:', err);
        setRenderStatus('post-error');
      }
    };

    // An own Short opened from its Edit dialog ("Shorts editor"): the render is
    // handed back as a File and replaces that Short's video, nothing is posted.
    const handleVideoResult = async ({ outputUrl }) => {
      if (!outputUrl) return;
      try {
        setRenderStatus('preparing');
        const res = await fetch(outputUrl);
        if (!res.ok) throw new Error(`Failed to fetch the edited video: ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        if (contentType.startsWith('text/')) throw new Error(`Expected video but got ${contentType}`);
        const blob = await res.blob();
        const file = new File([blob], 'edited-short.mp4', { type: blob.type.startsWith('video/') ? blob.type : 'video/mp4' });
        handleClose({ confirmed: true });
        onVideoResult(file);
      } catch (err) {
        console.error('[EditorModal] Video hand-back failed:', err);
        setRenderStatus('post-error');
      }
    };

    const handleMessage = (event) => {
      // Validate origin
      try {
        const editorOrigin = new URL(resolvedUrl).origin;
        if (event.origin !== editorOrigin) return;
      } catch {
        return;
      }

      const { data } = event;
      if (!data || data.source !== '3speak-editor') return;

      switch (data.type) {
        case 'editor-ready':
          // An editor from before the audio mode would open as the shorts editor
          if (audioMode && !data.canEditAudio) {
            audioToast.warning(t('modals.editor.audioNotSupported'));
            handleClose({ confirmed: true });
            break;
          }
          setEditorReady(true);
          editorDraftsRef.current = !!data.canSaveDrafts;
          if (data.canSaveDrafts) sendDraftSession(false);
          if (audioMode) {
            // The audio page's "Video podcast": the published episode, straight
            // into the editor's video podcast (no export first)
            if (episode && !mediaLoadedRef.current) {
              mediaLoadedRef.current = true;
              if (data.canPodcastFromEpisode) {
                sendToEditor({ type: 'open-video-podcast', ...episode });
              } else {
                audioToast.warning(t('modals.editor.videoPodcastNotSupported'));
                handleClose({ confirmed: true });
              }
              break;
            }
            // The track from the audio upload, posted as the File itself (a blob:
            // URL made here cannot be read from the editor's origin)
            if (audioFile && !mediaLoadedRef.current) {
              mediaLoadedRef.current = true;
              sendToEditor({ type: 'load-media', file: audioFile, name: audioFile.name || 'Audio', mediaType: 'audio' });
            }
            break;
          }
          // If we have a video to pre-load (remix mode), send it once
          if (videoUrl && !mediaLoadedRef.current) {
            mediaLoadedRef.current = true;
            // Convert raw IPFS URLs to HLS playlist URLs for the editor
            let editorUrl = videoUrl;
            if (editorUrl.includes('/ipfs/') && !editorUrl.endsWith('.m3u8')) {
              editorUrl = editorUrl.replace(/\/+$/, '') + '/480p/index.m3u8';
            }
            const msg = {
              type: 'load-media',
              url: editorUrl,
              name: videoName || 'Short Video',
              mediaType: videoType || 'video'
            };
            if (clipStart != null) msg.clipStart = clipStart;
            // An own Short to edit, or the creator's own video to make a Short of
            // (the watch page's "Post as Short", `teaser`): the whole video from
            // its start. A range also keeps the editor from asking how to remix
            // it (that picker is for somebody else's video).
            else if (onVideoResult || teaser) msg.clipStart = 0;
            if (clipEnd != null) msg.clipEnd = clipEnd;
            if (originalAuthor) msg.parentAuthor = originalAuthor;
            if (originalPermlink) msg.parentPermlink = originalPermlink;
            sendToEditor(msg);
          } else if (sound?.url && !mediaLoadedRef.current) {
            // "Use this sound": the sound on the music track, with its credit.
            // An editor that does not say canLoadSound would drop the credit (and
            // cannot play a Short's HLS sound): say so instead of loading it.
            mediaLoadedRef.current = true;
            if (data.canLoadSound) {
              sendToEditor({ type: 'load-media', url: sound.url, name: sound.name || 'Sound', mediaType: 'audio', music: true, credit: sound.credit });
            } else {
              toast.warning(t('editorLink.soundNotSupported'));
            }
          } else if (videoFile && !mediaLoadedRef.current) {
            // The creator's own file, from the shorts uploader. Posted as the File
            // itself: a blob: URL made here cannot be read from the editor's origin.
            // An editor that predates this says nothing about `canLoadFile` and would
            // drop the file, so say so instead of opening an empty timeline in silence.
            mediaLoadedRef.current = true;
            if (data.canLoadFile) {
              // "Make a Short from this video" too: the whole video on the track,
              // the creator picks the moment (the editor renders once it fits a Short)
              sendToEditor({ type: 'load-media', file: videoFile, name: videoFile.name || 'Short Video', mediaType: 'video' });
            } else {
              toast.warning(t('modals.editor.fileNotSupported'));
            }
          }
          break;

        case 'render-request':
          handleRenderRequest(data.timeline);
          break;

        case 'get-playlist-covers': {
          // The audiograms' picture choice: the covers of the person's own playlists
          const owner = userRef.current;
          (async () => {
            let covers = [];
            try {
              if (owner) {
                const res = await fetch(`${PLAYLISTS_READ_URL}/playlists?owner=${encodeURIComponent(owner)}&limit=50`);
                if (res.ok) covers = playlistCoversOf((await res.json())?.playlists);
              }
            } catch { /* none, then */ }
            sendToEditor({ type: 'playlist-covers', covers });
          })();
          break;
        }

        // A Short's text (the audiograms) in our own post editor, over the editor
        case 'edit-text': {
          const requestId = typeof data.requestId === 'string' ? data.requestId.slice(0, 64) : '';
          if (!requestId) break;
          const maxLength = Math.min(5000, Math.max(1, Number(data.maxLength) || 5000));
          setTextEdit({ requestId, value: typeof data.value === 'string' ? data.value.slice(0, maxLength) : '', maxLength });
          sendToEditor({ type: 'text-edit-open', requestId });
          break;
        }

        case 'post-to-3speak':
          if (onVideoResult && !audioMode) {
            handleVideoResult(data);
            break;
          }
          // The audio editor's video podcast, and any video project that is not
          // 9:16 (format.short false): a normal 3Speak video, no story choice
          if (editorPostKind(data) === 'video' && (!audioMode || data.mediaType === 'video')) {
            handlePostTo3Speak(data.outputUrl, data.musicCredits, false, data.remixSource, data.subtitles, { asVideo: true, title: data.title, chapters: data.chapters });
            break;
          }
          if (audioMode) {
            handleAudioResult(data);
            break;
          }
          if (storiesEnabledFor(userRef.current)) {
            setPendingPost({ outputUrl: data.outputUrl, musicCredits: data.musicCredits, remixSource: data.remixSource, subtitles: data.subtitles });
            setRenderStatus('choose-target');
          } else {
            handlePostTo3Speak(data.outputUrl, data.musicCredits, false, data.remixSource, data.subtitles);
          }
          break;

        case 'editor-closed':
          // The editor already asked "are you sure" inside the iframe
          handleClose({ confirmed: true });
          break;

        // Our close button asked the editor first (request-close); it offered
        // to save the project and answers here
        case 'close-decision':
          if (data.close) handleClose({ confirmed: true });
          break;

        // "Save drafts" in the editor: sign in (one signature for wallet logins)
        case 'drafts-sign-in':
          sendDraftSession(true);
          break;

        case 'stt-config-request':
          replySttConfig(data.requestId);
          break;
      }
    };

    // Drafts: tell the editor who the user is with a token from our server,
    // which only issues it for a VERIFIED session (butrauth, or the wallet /
    // HiveSigner session cookie). No session yet: HiveSigner gets one silently;
    // wallet logins sign once, but only when they ask (interactive), never as
    // a surprise popup on opening the studio.
    const sendDraftSession = async (interactive) => {
      const who = userRef.current;
      const hasMedia = !!(videoUrl || videoFile || sound?.url || (audioMode && audioFile));
      if (!who) {
        sendToEditor({ type: 'drafts-session', session: null, reason: 'logged-out', hasMedia });
        return;
      }
      // Our account goes along: the server only uses a verified session of it
      const mint = () => fetch('/api/editor-token', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: String(who).toLowerCase() }),
      }).catch(() => null);
      let res = await mint();
      const silent = getCurrentProvider() === Providers.HiveSigner;
      if (res && res.status === 401 && (interactive || silent)) {
        try { await establishWalletSession(who); } catch { /* declined or failed */ }
        res = await mint();
      }
      let session = null;
      if (res && res.ok) {
        const s = await res.json().catch(() => null);
        // A session cookie left over from another account must not open its drafts
        if (s && s.user === String(who).toLowerCase()) session = s;
      }
      let reason = null;
      if (!session) {
        const needsSignIn = res && (res.status === 401 || res.ok);
        // Asked to sign in and it did not work (declined, or no signature): say so
        reason = needsSignIn ? (interactive ? 'sign-in-failed' : 'sign-in-needed') : 'unavailable';
      }
      sendToEditor({ type: 'drafts-session', session, reason, hasMedia });
    };

    // The editor's teleprompter asks for the STT server + a short-lived token.
    // It runs on another origin, so it can't call /api/stt-token itself; we mint
    // the token here and send it to the editor's origin only. Everyone gets it
    // where a server is set (sttEnabledFor); without one the url is empty and the
    // editor falls back to browser speech or timed scroll.
    const replySttConfig = async (requestId) => {
      if (typeof requestId !== 'string') return;
      let url = '';
      let token = '';
      let models = [];
      if (sttEnabledFor(userRef.current)) {
        const [tok, langs] = await Promise.all([
          getSttToken({ user: userRef.current || undefined, purpose: 'editor' }),
          fetch('/api/stt-langs').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (tok) {
          url = STT_WS_URL;
          token = tok;
          models = Array.isArray(langs?.models) ? langs.models : [];
        }
      }
      sendToEditor({ type: 'stt-config', requestId, url, token, models });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, resolvedUrl, videoUrl, videoName, videoType, clipStart, clipEnd, sendToEditor, videoFile, audioMode, audioFile, audioTrackId, sound, episode, onVideoResult, t]);

  // While the editor is open, keys must not reach the page behind it (the
  // shorts page plays/pauses on Space and switches videos on the arrow keys).
  // Space is forwarded so it plays/pauses the editor preview instead.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      const el = e.target;
      // Our own text editor over the editor (a Short's text): its keys are its own
      if (el?.closest?.('.short-text-modal-overlay')) return;
      const editable = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;
      e.stopImmediatePropagation();
      if (editable) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (editorReady) sendToEditor({ type: 'toggle-play' });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, editorReady, sendToEditor]);

  // Give the editor keyboard focus once it is ready, so its own shortcuts work
  useEffect(() => {
    if (editorReady) iframeRef.current?.focus();
  }, [editorReady]);

  // Prevent navigation away while the editor is open
  useEffect(() => {
    if (!isOpen || !editorReady) return;

    // Block real page unloads (refresh, close tab)
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };

    // Intercept internal link clicks (SPA navigation) in capture phase
    const handleClick = (e) => {
      const anchor = e.target.closest('a[href]');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      // Only intercept internal SPA links
      if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:')) return;

      const leave = window.confirm(
        t('modals.editor.confirmLeave')
      );

      if (!leave) {
        e.preventDefault();
        e.stopPropagation();
      }
      // If they confirm, let the click proceed — the component will unmount naturally
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleClick, true);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleClick, true);
    };
  }, [isOpen, editorReady, t]);

  // Handle render request from editor
  const handleRenderRequest = async (timeline) => {
    setRenderStatus('sending');

    try {
      // Collect media URLs from timeline
      const mediaUrls = [];
      for (const track of timeline.tracks || []) {
        for (const clip of track.clips || []) {
          if (clip.url) {
            mediaUrls.push({ id: clip.id, url: clip.url, type: clip.type });
          }
        }
      }

      const response = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeline: {
            tracks: timeline.tracks,
            outputWidth: 1280,
            outputHeight: 720,
            fps: 30
          },
          mediaUrls
        })
      });

      if (!response.ok) throw new Error('Render request failed');

      const { jobId } = await response.json();
      setRenderStatus('rendering');
      startPolling(jobId);
    } catch (err) {
      console.error('[EditorModal] Render request error:', err);
      console.log('[EditorModal] Timeline state for future render:', JSON.stringify(timeline, null, 2));
      setRenderStatus('error');
    }
  };

  // Handle "Post to 3Speak" from editor — fetch rendered video, navigate to embed-studio
  // `rawSubtitles`: the editor's auto captions, saved as the Short's subtitles
  // once it is published (EmbedUploadContext, utils/editorSubtitles.js)
  // `asVideo`: a normal 3Speak video (the video uploader), with the editor's
  // `title` and `chapters` when it has them (the video podcast), not a Short
  const handlePostTo3Speak = async (outputUrl, rawMusicCredits, asStory = false, editorRemix = null, rawSubtitles = null, { asVideo = false, title: rawTitle = null, chapters: rawChapters = null } = {}) => {
    if (!outputUrl) return;
    // The original a remix goes under: the one the remix button opened the editor
    // with, else the one the editor says (a remix draft opened again later)
    const fromEditor = !originalAuthor ? remixSourceOf(editorRemix) : null;
    const remixAuthor = originalAuthor || fromEditor?.author || null;
    const remixPermlink = originalPermlink || fromEditor?.permlink || null;

    try {
      setRenderStatus('preparing');
      console.log('[EditorModal] Post to 3Speak: fetching', outputUrl);

      // Fetch the rendered video as a blob
      const res = await fetch(outputUrl);
      if (!res.ok) throw new Error(`Failed to fetch rendered video: ${res.status}`);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.startsWith('text/')) {
        throw new Error(`Expected video file but got ${contentType}`);
      }
      const blob = await res.blob();
      const file = new File([blob], asVideo ? 'edited-video.mp4' : 'rendered-video.mp4', { type: blob.type || 'video/mp4' });
      console.log('[EditorModal] Post to 3Speak: fetched', file.size, 'bytes, type:', file.type);

      // Calculate video duration
      try {
        const video = document.createElement('video');
        video.preload = 'metadata';
        const duration = await new Promise((resolve) => {
          video.onloadedmetadata = () => {
            URL.revokeObjectURL(video.src);
            resolve(video.duration);
          };
          video.onerror = () => resolve(0);
          video.src = URL.createObjectURL(file);
        });
        setVideoDuration(duration);
      } catch { /* duration will be 0 */ }

      // Generate thumbnails from the video file (with timeout to avoid hanging)
      let thumbs = [];
      try {
        thumbs = await Promise.race([
          generateVideoThumbnailsAt(file),
          // Four frames now (start, 25/50/75%), hence more time than the old two.
          new Promise((_, reject) => setTimeout(() => reject(new Error('Thumbnail timeout')), 20000))
        ]);
        setGeneratedThumbnail(thumbs);
      } catch (thumbErr) {
        console.warn('[EditorModal] Thumbnail generation failed, continuing without:', thumbErr);
      }

      // Force-close the editor without confirmation
      setEditorReady(false);
      setRenderStatus(null);
      setRenderProgress(0);
      setRenderedVideoUrl(null);
      setResolvedUrl(null);
      setResolveError(false);
      mediaLoadedRef.current = false;
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      onClose();

      // "Make a Short from this video" (the finished upload's screen): the Short
      // starts clean, so nothing of the video just posted (title, description,
      // tags) carries over, and names the video it teases (EmbedUploadContext
      // teaserOf: "Full video" link + source metadata). Only the uploader's own
      // video, and never while another upload is still publishing.
      const teaserSource = !asVideo && teaser && !uploading && user && teaser.author === String(user).toLowerCase()
        ? { author: teaser.author, permlink: teaser.permlink }
        : null;
      if (teaserSource) resetUploadState();

      // Pre-set the file in embed context
      setVideoFile(file);
      setPrevVideoFile(file);

      // Set original author/permlink for credit attribution
      if (remixAuthor) setOriginalAuthor(remixAuthor);
      if (remixPermlink) setOriginalPermlink(remixPermlink);
      if (originalShortPermlink) setOriginalShortPermlink(originalShortPermlink);
      // The chain the remix button resolved (utils/remixChain.js); without one,
      // just the source, so the post still records where it came from
      const chain = remixAuthor && remixPermlink
        ? (remixChain?.length && !fromEditor ? remixChain : [{
          author: remixAuthor,
          permlink: remixPermlink,
          ...(!fromEditor && originalShortPermlink && originalShortPermlink !== originalPermlink ? { short: originalShortPermlink } : {}),
        }])
        : [];
      setRemixChain(chain);
      // The piece it was opened on (a clip of the creator's video, "Shorts from this video")
      setSourceRange(remixAuthor && !fromEditor && clipStart != null ? { start: clipStart, end: clipEnd ?? null } : null);

      // Songs from the editor's music library: credited in the post body and
      // metadata, and 3Speak sound creators get a locked 5% like remix authors.
      // The editor sends only the songs still on the timeline; the sound of
      // "Use this sound" goes first when it is one of them (its creator gets the split).
      const musicCredits = withSoundCredit(rawMusicCredits, soundRef.current?.credit || null);
      setMusicCredits(musicCredits);
      setEditorSubtitles(sanitizeEditorSubtitles(rawSubtitles));

      if (asVideo) {
        // The normal video uploader: title, tags, timeline step
        setFromStories(false);
        setIsStory(false);
        setVideoMode('longform');
        const suggested = editorTitle(rawTitle);
        if (suggested) setTitle(suggested);
        const marks = editorChapters(rawChapters);
        if (marks.length) setChapters(marks);
      } else {
        // Remix from shorts should use the short upload form (no title/tags)
        setFromStories(true);
        setIsStory(asStory);
        if (teaserSource) setTeaserOf(teaserSource);
      }

      // Pre-populate beneficiary list with locked minimums. Pro
      // subscribers skip the threespeakfund 10% — but the remix-author
      // 5% attribution always stays. The 1% encoder.pay split too: a rendered
      // short goes through the encoder like any upload, and the publish path
      // adds it either way (enforceLockedBeneficiaries), so the list must show it.
      const lockedBeneficiaries = getLockedBeneficiaries({
        isPremium,
        username: user,
        includeEncoder: true,
        originalAuthor: remixAuthor,
        remixAuthors: remixChainAuthors(chain, user),
        soundAuthors: soundAuthorsOf(musicCredits, user),
      });
      setList(lockedBeneficiaries);
      const usedPercent = lockedBeneficiaries.reduce((sum, b) => sum + b.percent, 0);
      setRemaingPercent(100 - usedPercent);

      // On to the uploader (video uploads at publish time). A story goes
      // straight to Post, like one picked in the uploader; anything else to
      // Details with the first frame as its thumbnail (three-step wizard,
      // changeable from its tile there). No frame: the thumbnail page first.
      if (pickFirstThumbnail(thumbs)) navigate(asStory && !asVideo ? '/embed-studio/preview' : '/embed-studio/details');
      else navigate(asVideo ? '/embed-studio/thumbnail' : '/embed-studio/thumbnail?from=stories');
    } catch (err) {
      console.error('[EditorModal] Post to 3Speak failed:', err);
      setRenderStatus('post-error');
    }
  };

  // Poll render status
  const startPolling = (jobId) => {
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);

    pollIntervalRef.current = setInterval(async () => {
      try {
        const response = await fetch(`/api/render/${jobId}`);
        const data = await response.json();

        setRenderProgress(data.progress || 0);

        if (data.status === 'complete') {
          clearInterval(pollIntervalRef.current);
          setRenderStatus('complete');
          setRenderedVideoUrl(data.outputUrl);
        } else if (data.status === 'error') {
          clearInterval(pollIntervalRef.current);
          setRenderStatus('error');
        }
      } catch {
        // Keep polling on transient errors
      }
    }, 2000);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, []);

  const handleClose = (opts) => {
    // A drafts-capable editor asks itself (save the project?) and answers with close-decision
    if (editorReady && opts?.confirmed !== true && editorDraftsRef.current) {
      sendToEditor({ type: 'request-close' });
      return;
    }
    if (editorReady && opts?.confirmed !== true && !window.confirm(t('modals.editor.confirmClose'))) {
      return;
    }
    setEditorReady(false);
    setRenderStatus(null);
    setRenderProgress(0);
    setRenderedVideoUrl(null);
    setResolvedUrl(null);
    setResolveError(false);
    mediaLoadedRef.current = false;
    editorDraftsRef.current = false;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    onClose();
  };

  const handleUseRenderedVideo = () => {
    if (renderedVideoUrl) {
      window.open(renderedVideoUrl, '_blank');
    }
    handleClose();
  };

  // 🔒 The landscape video editor is Pro only (hooks/useEditorLauncher.js decides
  // before opening; this is the guard for any other way in). Shorts (no aspect)
  // and audio stay free. Until the Pro status is known the editor is not loaded;
  // a free account (warm-up too) is closed out to the Pro upsell.
  const landscape = !audioMode && !!editorAspect(aspect);
  const landscapeAllowed = landscapeEditorAllowed(user, premiumStatus);
  const landscapeLocked = landscape && landscapeAllowed === false;
  useEffect(() => {
    if (!isOpen || !landscapeLocked) return;
    onClose?.();
    window.dispatchEvent(new CustomEvent('open-pro-upsell', { detail: { feature: 'landscape-editor' } }));
  }, [isOpen, landscapeLocked, onClose]);

  if (!isOpen || landscapeLocked) return null;

  // Portaled to <body> so nothing on the page behind (nav, shorts controls,
  // transformed containers) can sit above the backdrop and take the click.
  // Portal events still bubble through the React tree, so stop them here
  // before they reach the page's own click/touch handlers.
  const stop = (e) => e.stopPropagation();
  return createPortal(
    <div
      className="editor-modal"
      onClick={stop}
      onMouseDown={stop}
      onPointerDown={stop}
      onTouchStart={stop}
      onTouchEnd={stop}
      onWheel={stop}
    >
      <div className="editor-modal-overlay" onClick={() => handleClose()}></div>
      <div className="editor-modal-content">
        <div className="editor-modal-body">
          {/* Show iframe only after a working URL is resolved */}
          {resolvedUrl && (!landscape || landscapeAllowed) && (
            <iframe
              ref={iframeRef}
              src={editorUrlWithLang(`${resolvedUrl}?compact=true${audioMode ? '&mode=audio' : editorAspect(aspect) ? `&aspect=${encodeURIComponent(editorAspect(aspect))}` : ''}${onVideoResult && !audioMode ? '&use=video' : ''}`, openLang)}
              className="editor-iframe"
              allow="cross-origin-isolated; camera; microphone; fullscreen"
              allowFullScreen
              title={t(audioMode ? 'modals.editor.iframeTitleAudio' : 'modals.editor.iframeTitle')}
            />
          )}

          {/* Loading overlay — resolving URL or waiting for editor ready */}
          {(resolving || (!editorReady && !resolveError)) && (
            <div className="editor-loading-overlay">
              <Icon name="progress_activity" size={40} className="spinner" />
              <span>{resolving ? t('modals.editor.finding') : t('modals.editor.loading')}</span>
            </div>
          )}

          {/* Error: no editor available */}
          {resolveError && (
            <div className="editor-loading-overlay">
              <span>{t('modals.editor.unavailable')}</span>
              <Button variant="secondary" className="render-btn" onClick={handleClose}>
                {t('common.actions.close')}
              </Button>
            </div>
          )}

          {textEdit && (
            <ShortTextModal
              key={textEdit.requestId}
              value={textEdit.value}
              maxLength={textEdit.maxLength}
              onDone={(value) => { sendToEditor({ type: 'text-edited', requestId: textEdit.requestId, value }); setTextEdit(null); }}
              onCancel={() => { sendToEditor({ type: 'text-edit-cancelled', requestId: textEdit.requestId }); setTextEdit(null); }}
            />
          )}

          {/* Render status overlay */}
          {renderStatus && (
            <div className="render-overlay">
              {['sending', 'rendering', 'complete', 'preparing'].includes(renderStatus) && (() => {
                // 43b: the render flow as one card: the step list (done in muted,
                // the current step in cyan with a spinner, the next ones as rings),
                // the progress bar, and Use Video once the render is done.
                const order = ['finding', 'sending', 'rendering', 'preparing'];
                const at = renderStatus === 'complete' ? 3 : order.indexOf(renderStatus);
                const pct = Math.round(renderProgress);
                const label = {
                  finding: t('modals.editor.finding'),
                  sending: t('modals.editor.sending'),
                  rendering: renderStatus === 'complete' ? t('modals.editor.complete') : t('modals.editor.rendering', { percent: pct }),
                  preparing: t(audioMode ? 'modals.editor.preparingAudio' : 'modals.editor.preparing'),
                };
                const items = order.map((k, i) => ({
                  label: label[k],
                  state: i < at || (renderStatus === 'complete' && k === 'rendering') ? 'done' : i === at && renderStatus !== 'complete' ? 'current' : 'next',
                }));
                const value = renderStatus === 'sending' ? 0 : renderStatus === 'rendering' ? renderProgress : 100;
                return (
                  <div className="render-status render-flow">
                    <b className="render-flow__title">{t(audioMode ? 'modals.editor.iframeTitleAudio' : 'modals.editor.iframeTitle')}</b>
                    <StepList items={items} />
                    <div className="render-progress-bar">
                      <Progress value={value} tone="accent" label={label[order[Math.min(at, 3)]]} />
                    </div>
                    {renderStatus === 'complete' && (
                      <div className="render-actions render-flow__actions">
                        <Button variant="secondary" size={44} className="render-btn" onClick={() => setRenderStatus(null)}>
                          {t('modals.editor.backToEditor')}
                        </Button>
                        <Button variant="primary" size={44} className="render-btn" onClick={handleUseRenderedVideo}>
                          {t('modals.editor.useVideo')}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })()}
              {renderStatus === 'choose-target' && pendingPost && (
                <div className="render-status">
                  <span>{t('modals.editor.postAs')}</span>
                  <div className="post-target">
                    <button type="button" className="v2-choice post-target__btn" onClick={() => handlePostTo3Speak(pendingPost.outputUrl, pendingPost.musicCredits, true, pendingPost.remixSource, pendingPost.subtitles)}>
                      <Icon name="auto_stories" size={20} className="v2-choice__icon" />
                      <span className="v2-choice__body"><b>{t('modals.editor.postAsStory')}</b><span>{t('modals.editor.postAsStoryHint')}</span></span>
                    </button>
                    <button type="button" className="v2-choice post-target__btn" onClick={() => handlePostTo3Speak(pendingPost.outputUrl, pendingPost.musicCredits, false, pendingPost.remixSource, pendingPost.subtitles)}>
                      <Icon name="smart_display" size={20} className="v2-choice__icon" />
                      <span className="v2-choice__body"><b>{t('modals.editor.postAsShort')}</b><span>{t('modals.editor.postAsShortHint')}</span></span>
                    </button>
                  </div>
                  <div className="render-actions">
                    <Button variant="secondary" className="post-target__back" onClick={() => { setPendingPost(null); setRenderStatus(null); }}>
                      {t('modals.editor.backToEditor')}
                    </Button>
                  </div>
                </div>
              )}
              {renderStatus === 'error' && (
                <div className="render-status render-error">
                  <Icon name="error" size={24} className="render-error__icon" />
                  <span>{t('modals.editor.renderUnavailable')}</span>
                  <div className="render-actions">
                    <Button variant="secondary" className="render-btn" onClick={() => setRenderStatus(null)}>
                      {t('modals.editor.backToEditor')}
                    </Button>
                  </div>
                </div>
              )}
              {renderStatus === 'post-error' && (
                <div className="render-status render-error">
                  <Icon name="error" size={24} className="render-error__icon" />
                  <span>{t(audioMode ? 'modals.editor.postErrorAudio' : 'modals.editor.postError')}</span>
                  <div className="render-actions">
                    <Button variant="secondary" className="render-btn" onClick={() => setRenderStatus(null)}>
                      {t('modals.editor.backToEditor')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default EditorModal;
