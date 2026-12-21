import { useState, useRef, useCallback, useEffect } from 'react';
import { Button, DockTile, Segmented } from '../v2/ui';
import * as tus from 'tus-js-client';
import { useTranslation } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { EMBED_UPLOAD_URL, EMBED_API_URL, EMBED_API_KEY, SHORTS_MAX_DURATION_SEC, shortsMaxDurationLabel } from '../../utils/config';
import { commentWithAioha, broadcastViaThreespeak, getCurrentProvider, Providers } from '../../hive-api/aioha';
import { hasThreespeakPostingAuth, addThreespeakToPostingAuth } from '../../utils/postingAuthority';
import { useAppStore } from '../../lib/store';
import { oaEnvelope, threespeakVideo, probeVideoOrientation, OA_COMMENT } from '../../utils/openAttribute';
import './ReactVideoModal.scss';
import { uprightStream, cropRect } from './uprightStream';
import ReactionPostModal from './ReactionPostModal';
import ShortThumbDesigner from '../AudioUploadModal/ShortThumbDesigner';
import Beneficiary_modal from '../modal/Beneficiary_modal';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { reactionCommentOptions, startBeneficiaries } from './reactionOptions';
import { uploadThumbnail } from '../../utils/uploadThumbnail';
import { captureFrameAt, dataUrlToBlob } from '../../utils/videoThumbnails';
import { registerDerivedLater, withSource } from '../../lib/derived';
import { withVideoOwnerProof, uploadProofMetadata } from '../../utils/videoOwnerProof';

// Every toast from this module is headed "Video"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Video');

/**
 * Inline "React" tab panel — sits inside the comment input container, beside
 * the original (the watch page's player). Lets users record from the webcam or
 * pick a file, add a description, then uploads via TUS and publishes as a
 * comment under the parent post.
 *
 * Design 48b "Post a video reaction" (Record Video / Upload Video, Start
 * Recording, the description, Show in 3Speak Shorts, the @threespeak
 * authorization as a cyan wash) and 22b while recording (the camera in an
 * accent frame with a REC timer, Mic / Camera / Restart tiles, Stop and review).
 *
 * `allowLandscape`: only a reaction to a landscape video at the top of a post
 * may be a regular (wide) video. Anything else, a reply to a comment above all,
 * is recorded upright (uprightStream.js), always posted as a Short and stopped
 * at the Shorts limit; an uploaded file has to be upright and short enough.
 */
const fmtClock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function ReactVideoTab({ author, permlink, currentTime, onPosted, onRecordStart, allowLandscape = false }) {
  const { t } = useTranslation();
  const { user } = useAppStore();
  const upright = !allowLandscape;
  const isPremium = !!usePremiumStatus(user)?.premium;

  // Source selection
  const [source, setSource] = useState(null); // 'upload' | 'record' | null
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);

  // Webcam / recording
  const [stream, setStream] = useState(null);
  const [recording, setRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [recordedUrl, setRecordedUrl] = useState(null);
  // "Start Recording" before the camera is open: open it, then start.
  const [autoStart, setAutoStart] = useState(false);
  // Seconds since the recorder started (the REC pill, 22b).
  const [recSeconds, setRecSeconds] = useState(0);
  // Mic / Camera tiles: enable or mute the live tracks.
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  // Description & options
  const [description, setDescription] = useState('');
  const [isShort, setIsShort] = useState(true);

  // The review popup (ReactionPostModal), opened once a take is ready: a short
  // version of the Shorts wizard with its thumbnail editor and post options.
  const [postOpen, setPostOpen] = useState(false);
  const [thumbOpen, setThumbOpen] = useState(false);
  // The picture the thumbnail editor uploaded (url) and its preview; until
  // then `autoFrame`, a frame of the take, is the thumbnail.
  const [thumbUrl, setThumbUrl] = useState(null);
  const [thumbPreview, setThumbPreview] = useState(null);
  const [autoFrame, setAutoFrame] = useState(null);
  // The take's shape: the thumbnail is 9:16 for an upright one, else 16:9.
  const [takeWide, setTakeWide] = useState(false);
  const [reward, setReward] = useState('default');
  const [nsfw, setNsfw] = useState(false);
  const [beneOpen, setBeneOpen] = useState(false);
  const [beneList, setBeneList] = useState(() => startBeneficiaries({ isPremium: false, username: user }).list);
  const [beneRemaining, setBeneRemaining] = useState(() => startBeneficiaries({ isPremium: false, username: user }).remaining);
  const [beneString, setBeneString] = useState(null);

  // Upload state
  const [uploadProgress, setUploadProgress] = useState(0);
  // The server taking the file, shown small under the progress bar.
  const [uploadServer, setUploadServer] = useState('');
  const [uploading, setUploading] = useState(false);
  const [statusText, setStatusText] = useState('');

  // @threespeak posting gate — reactions are broadcast by @threespeak, so the
  // user must have granted @threespeak posting authority (every aioha login;
  // ButrAuth → getCurrentProvider() null → keeps its own cookie path, no gate).
  const [needsAuth, setNeedsAuth] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);

  const fileInputRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const webcamRef = useRef(null);
  const tusUploadRef = useRef(null);
  // Restart: stop the recorder without keeping what it recorded.
  const discardRef = useRef(false);
  // The Mic / Camera / Restart / Stop row, brought into view when recording starts.
  const recRowRef = useRef(null);
  // The upright crop being recorded (uprightStream), and when the take started.
  const cropRef = useRef(null);
  const recStartRef = useRef(0);
  // A frame of the camera taken a moment into the take: the default thumbnail
  // (a recorded webm can be slow or unable to seek for one afterwards).
  const liveFrameRef = useRef(null);
  const beneTouchedRef = useRef(false);

  // Pro drops the locked shares from the list (utils/beneficiaries.js), as long
  // as the viewer has not edited it yet.
  useEffect(() => {
    if (beneTouchedRef.current) return;
    const start = startBeneficiaries({ isPremium, username: user });
    setBeneList(start.list);
    setBeneRemaining(start.remaining);
  }, [isPremium, user]);

  // -- Cleanup helpers --
  const stopStream = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    }
  }, [stream]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      if (stream) stream.getTracks().forEach(track => track.stop());
      cropRef.current?.stop();
    };
  }, []);

  // Attach stream to webcam video element
  useEffect(() => {
    if (webcamRef.current && stream) {
      webcamRef.current.srcObject = stream;
    }
  }, [stream]);

  // A new camera starts with the mic and the picture on.
  useEffect(() => {
    if (!stream) return;
    setMicOn(true);
    setCamOn(true);
  }, [stream]);

  // The REC timer runs while the recorder does.
  useEffect(() => {
    if (!recording) return undefined;
    // In the side panel the tab scrolls: keep Stop and review in reach.
    recRowRef.current?.scrollIntoView?.({ block: 'nearest' });
    setRecSeconds(0);
    const started = Date.now();
    const id = setInterval(() => setRecSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    // The default thumbnail: the camera a second in, cut like the recording.
    const grab = setTimeout(() => {
      const v = webcamRef.current;
      if (!v || !v.videoWidth) return;
      try {
        const r = upright ? cropRect(v.videoWidth, v.videoHeight) : { sx: 0, sy: 0, sw: v.videoWidth, sh: v.videoHeight };
        const canvas = document.createElement('canvas');
        canvas.width = r.sw;
        canvas.height = r.sh;
        canvas.getContext('2d').drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, r.sw, r.sh);
        liveFrameRef.current = canvas.toDataURL('image/jpeg', 0.85);
      } catch { /* no frame: the editor offers Pick frame */ }
    }, 1200);
    // An upright take is a Short: it stops just inside the Shorts limit.
    const cap = upright
      ? setTimeout(() => { if (recorderRef.current?.state === 'recording') recorderRef.current.stop(); setRecording(false); }, (SHORTS_MAX_DURATION_SEC - 0.5) * 1000)
      : null;
    return () => { clearInterval(id); clearTimeout(cap); clearTimeout(grab); };
  }, [recording, upright]);

  // Check the @threespeak posting-auth grant for aioha logins (eagerly, so the
  // gate is resolved by the time a video is ready to post).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getCurrentProvider() || !user) { if (!cancelled) setNeedsAuth(false); return; }
      try {
        const ok = await hasThreespeakPostingAuth(user);
        if (!cancelled) setNeedsAuth(!ok);
      } catch {
        if (!cancelled) setNeedsAuth(true); // fail closed — require authorization
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const handleAuthorize = useCallback(async () => {
    setAuthorizing(true);
    // Open the popup synchronously within the click so it isn't blocked; for
    // HiveSigner the account_update2 is signed in this window.
    const signWindow = getCurrentProvider() === Providers.HiveSigner ? window.open('', '_blank') : null;
    try {
      await addThreespeakToPostingAuth(user, { signWindow });
      setNeedsAuth(false);
      toast.success(t('player.reactionUpload.authorized'));
    } catch (e) {
      try { signWindow?.close(); } catch { /* ignore */ }
      toast.error(e?.message || t('player.reactionUpload.authFailed'));
    } finally {
      setAuthorizing(false);
    }
  }, [user]);

  // Calculate video duration from file
  const calcDuration = useCallback((file) => {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        URL.revokeObjectURL(video.src);
        resolve(video.duration);
      };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    });
  }, []);

  // A take is ready (recorded or picked): a fresh thumbnail, then the review popup.
  const takeReady = useCallback((file, dur, liveFrame) => {
    setThumbUrl(null);
    setThumbPreview(null);
    setAutoFrame(liveFrame || null);
    setTakeWide(false);
    setPostOpen(true);
    if (!upright) probeVideoOrientation(file).then((o) => setTakeWide(o === 'landscape')).catch(() => {});
    if (!liveFrame) {
      captureFrameAt(file, Math.min(1, (dur || 2) / 2)).then((f) => { if (f) setAutoFrame(f); }).catch(() => {});
    }
  }, [upright]);

  // -- Upload card click --
  const handleUploadClick = useCallback(() => {
    stopStream();
    setRecordedBlob(null);
    if (recordedUrl) { URL.revokeObjectURL(recordedUrl); setRecordedUrl(null); }
    setRecording(false);
    setSource('upload');
    setTimeout(() => fileInputRef.current?.click(), 0);
  }, [stopStream, recordedUrl]);

  const handleFileChange = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = ''; // the same file can be picked again
    if (!file) return;
    const dur = await calcDuration(file);
    if (upright) {
      // Posted as a Short: it has to be upright and short enough.
      if (await probeVideoOrientation(file) === 'landscape') {
        toast.error(t('player.reactionUpload.uprightOnly'));
        return;
      }
      if (dur > SHORTS_MAX_DURATION_SEC) {
        toast.error(t('player.reactionUpload.shortOnlyTooLong', { max: shortsMaxDurationLabel() }));
        return;
      }
    }
    setVideoFile(file);
    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    setVideoPreviewUrl(URL.createObjectURL(file));
    setVideoDuration(dur);
    setIsShort(upright || dur <= SHORTS_MAX_DURATION_SEC);
    takeReady(file, dur, null);
  }, [videoPreviewUrl, calcDuration, upright, t, takeReady]);

  // -- Record card click --
  const handleRecordClick = useCallback(async () => {
    setVideoFile(null);
    if (videoPreviewUrl) { URL.revokeObjectURL(videoPreviewUrl); setVideoPreviewUrl(null); }
    setRecordedBlob(null);
    if (recordedUrl) { URL.revokeObjectURL(recordedUrl); setRecordedUrl(null); }
    setSource('record');
    try {
      // Upright: ask for a sharp picture, its middle is cut out (a phone held
      // upright gives a tall one by itself).
      const video = upright ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : true;
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      setStream(mediaStream);
    } catch (err) {
      console.error('Webcam access denied:', err);
      toast.error(t('player.reactionUpload.webcamDenied'));
      setAutoStart(false);
      setSource(null);
    }
  }, [videoPreviewUrl, recordedUrl, upright]);

  // The Record Video / Upload Video track (48b). Record shows Start Recording;
  // the camera opens when recording starts. Upload opens the file picker.
  const handleSourceChange = useCallback((next) => {
    if (next === 'upload') { handleUploadClick(); return; }
    if (source === 'record') return;
    setVideoFile(null);
    if (videoPreviewUrl) { URL.revokeObjectURL(videoPreviewUrl); setVideoPreviewUrl(null); }
    setSource('record');
  }, [source, videoPreviewUrl, handleUploadClick]);

  const startRecording = useCallback(() => {
    if (!stream) return;
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';
    cropRef.current?.stop();
    cropRef.current = upright ? uprightStream(stream) : null;
    const recorder = new MediaRecorder(cropRef.current?.stream || stream, mimeType ? { mimeType } : undefined);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      const seconds = (Date.now() - recStartRef.current) / 1000;
      cropRef.current?.stop();
      cropRef.current = null;
      // Restart: drop this take and record again on the same camera.
      if (discardRef.current) {
        discardRef.current = false;
        chunksRef.current = [];
        setAutoStart(true);
        return;
      }
      const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
      setRecordedBlob(blob);
      setRecordedUrl(URL.createObjectURL(blob));
      // Convert blob to File for TUS upload
      const file = new File([blob], `reaction-${Date.now()}.webm`, { type: blob.type });
      setVideoFile(file);
      // A recorded webm often carries no length (Infinity): the take's own time then.
      const probed = await calcDuration(file);
      const dur = Number.isFinite(probed) && probed > 0 ? probed : seconds;
      setVideoDuration(dur);
      setIsShort(upright || dur <= SHORTS_MAX_DURATION_SEC);
      takeReady(file, dur, liveFrameRef.current);
      // Stop webcam
      stream.getTracks().forEach(track => track.stop());
      setStream(null);
    };
    recorderRef.current = recorder;
    recStartRef.current = Date.now();
    liveFrameRef.current = null;
    recorder.start();
    setRecording(true);
    onRecordStart?.();
  }, [stream, calcDuration, onRecordStart, upright, takeReady]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }, []);

  // Start Recording: on the open camera, or open it first and start once it is live.
  const handleStartClick = useCallback(() => {
    if (stream) { startRecording(); return; }
    setAutoStart(true);
    handleRecordClick();
  }, [stream, startRecording, handleRecordClick]);

  useEffect(() => {
    if (!autoStart || !stream || recording) return;
    setAutoStart(false);
    startRecording();
  }, [autoStart, stream, recording, startRecording]);

  // Restart (22b): while recording, throw the take away and start over; after
  // a take, record a new one.
  const handleRestart = useCallback(() => {
    if (recording) {
      discardRef.current = true;
      stopRecording();
      return;
    }
    setAutoStart(true);
    handleRecordClick();
  }, [recording, stopRecording, handleRecordClick]);

  const toggleMic = useCallback(() => {
    const next = !micOn;
    stream?.getAudioTracks().forEach((track) => { track.enabled = next; });
    setMicOn(next);
  }, [micOn, stream]);

  const toggleCam = useCallback(() => {
    const next = !camOn;
    stream?.getVideoTracks().forEach((track) => { track.enabled = next; });
    setCamOn(next);
  }, [camOn, stream]);

  // -- TUS Upload to embed.3speak.tv + Hive comment --
  const handleSubmit = useCallback(async () => {
    const file = videoFile;
    if (!file || !user) return;
    const short = upright || isShort;

    if (short && videoDuration > SHORTS_MAX_DURATION_SEC) {
      toast.error(upright
        ? t('player.reactionUpload.shortOnlyTooLong', { max: shortsMaxDurationLabel() })
        : t('player.reactionUpload.shortTooLong', { max: shortsMaxDurationLabel() }));
      return;
    }

    setUploading(true);
    setStatusText(t('player.reactionUpload.uploadingVideo'));
    setUploadProgress(0);

    try {
      // 1. Upload video via TUS to embed.3speak.tv
      //    The X-Embed-URL response header gives us the embed URL
      let embedUrl = '';

      const proofMeta = await uploadProofMetadata(user, { establish: true });
      const uploadEndpoint = EMBED_UPLOAD_URL;
      setUploadServer(uploadEndpoint);
      await new Promise((resolve, reject) => {
        const upload = new tus.Upload(file, {
          endpoint: uploadEndpoint,
          chunkSize: 5 * 1024 * 1024, // 5 MB
          retryDelays: [0, 2000, 5000, 10000],
          headers: {
            ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}),
          },
          metadata: {
            filename: file.name,
            filetype: file.type,
            frontend_app: '3speak-tv',
            owner: user,
            ...proofMeta,
            short: short ? 'true' : 'false',
            duration: String(Math.round(videoDuration)),
          },
          onError: (err) => {
            console.error('TUS upload error:', err);
            reject(err);
          },
          onProgress: (bytesUploaded, bytesTotal) => {
            setUploadProgress(Math.round((bytesUploaded / bytesTotal) * 100));
          },
          onSuccess: () => {
            // Try to get embed URL from the upload URL
            // The upload.url is the TUS resource URL; the embed URL
            // may come from X-Embed-URL header captured during upload
            resolve();
          },
          onAfterResponse: (req, res) => {
            // Capture X-Embed-URL from any TUS response
            const header = res.getHeader('X-Embed-URL') || res.getHeader('x-embed-url');
            if (header) embedUrl = header;
          },
        });
        tusUploadRef.current = upload;
        upload.start();
      });

      // If no embed URL from header, construct one from the upload URL
      if (!embedUrl && tusUploadRef.current?.url) {
        const uploadUrl = tusUploadRef.current.url;
        const assetId = uploadUrl.split('/').pop();
        // Fallback: the embed URL pattern may be like play.3speak.tv/embed?v=user/assetId
        embedUrl = uploadUrl;
        console.log('No X-Embed-URL header, using upload URL as reference:', assetId);
      }

      if (!embedUrl) {
        throw new Error(t('player.reactionUpload.noEmbedUrl'));
      }

      // The thumbnail: the editor's (already uploaded), else the take's own frame.
      let thumbnailUrl = thumbUrl;
      if (!thumbnailUrl && autoFrame) {
        try {
          const blob = dataUrlToBlob(autoFrame);
          thumbnailUrl = await uploadThumbnail(new File([blob], 'reaction-thumbnail.jpg', { type: 'image/jpeg' }), user, { preferStatic: true });
        } catch (thumbErr) {
          console.warn('Reaction thumbnail upload failed:', thumbErr);
        }
      }

      setStatusText(t('player.reactionUpload.publishingComment'));

      // 2. Post Hive comment with video embed URL
      const timestampSec = currentTime ? Math.round(currentTime) : 0;
      const commentText = description.trim() || 'Video reaction';
      // Body: description text + embed URL on its own line
      let commentBody = `${commentText}\n${embedUrl}`;
      // Append "replied to" timestamp reference
      if (timestampSec > 0) {
        const mins = Math.floor(timestampSec / 60);
        const secs = Math.floor(timestampSec % 60);
        const tsLabel = `${mins}:${secs.toString().padStart(2, '0')}`;
        const baseUrl = window.location.origin;
        const host = window.location.host;
        commentBody += `\n<sup>replied to [${tsLabel}](${baseUrl}/watch?v=${author}/${permlink}&t=${timestampSec}) on [${host}](${baseUrl})</sup>`;
      }
      const newPermlink = `re-${permlink}-${Date.now()}`;

      // OpenAttribute: a reaction is a reply carrying its own video, so it is a
      // Comment that still gets the video attribute. Orientation comes off the
      // recorded blob when the reaction was filmed here rather than uploaded.
      const oaOrientation = await probeVideoOrientation(videoFile || recordedBlob);

      // `3speak.source` (lib/derived.js): the video it reacts to, for that video's
      // "Made from this" rail; the Hive parent says the same to everyone else.
      const metadata = withSource({
        app: '3speak/new-version',
        format: 'markdown',
        tags: ['3speak', 'reaction', ...(nsfw ? ['nsfw'] : [])],
        ...(thumbnailUrl ? { image: [thumbnailUrl] } : {}),
        ...(timestampSec > 0 ? { parentTimestamp: timestampSec } : {}),
        video: {
          platform: '3speak',
          url: embedUrl,
        },
        ...oaEnvelope(OA_COMMENT),
        ...threespeakVideo({
          surface: short ? 'shorts' : 'watch',
          orientation: oaOrientation,
          duration: videoDuration,
        }),
      }, { kind: 'reaction', author, permlink, start: timestampSec > 0 ? timestampSec : null });

      // Beneficiaries and payout, by the same rules as every embed upload
      // (reactionOptions.js: the locked 3Speak shares always ride along).
      const commentOptions = reactionCommentOptions({
        author: user, permlink: newPermlink, beneficiaries: beneString ?? beneList, isPremium, reward,
      });

      // Broadcast the reaction. Every aioha login posts via @threespeak (the
      // server signs on the user's behalf); ButrAuth keeps its own cookie path
      // through commentWithAioha.
      const result = getCurrentProvider()
        ? await broadcastViaThreespeak([
            ['comment', {
              parent_author: author,
              parent_permlink: permlink,
              author: user,
              permlink: newPermlink,
              title: '',
              body: commentBody,
              json_metadata: JSON.stringify(metadata),
            }],
            ['comment_options', commentOptions],
          ])
        : await commentWithAioha(author, permlink, newPermlink, '', commentBody, metadata, commentOptions);

      if (result.success) {
        // Link the embed video to the Hive post
        try {
          // Extract embed permlink from embedUrl (format: .../embed?v=owner/permlink)
          const vParam = new URL(embedUrl).searchParams.get('v');
          const embedPermlink = vParam ? vParam.split('/').pop() : null;
          const embedOwner = (vParam && vParam.includes('/') ? vParam.split('/')[0] : user) || user;
          if (embedPermlink && EMBED_API_URL) {
            await fetch(`${EMBED_API_URL}/video/${embedPermlink}/hive`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}),
              },
              body: JSON.stringify(await withVideoOwnerProof({
                hive_author: user,
                hive_permlink: newPermlink,
                hive_title: '',
                hive_body: commentBody,
                hive_tags: ['3speak', 'reaction', ...(nsfw ? ['nsfw'] : [])],
              }, 'hive', embedOwner, embedPermlink)),
            });
            // The thumbnail the player and the Shorts feed show.
            if (thumbnailUrl) {
              await fetch(`${EMBED_API_URL}/video/${embedPermlink}/thumbnail`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}),
                },
                body: JSON.stringify(await withVideoOwnerProof({ thumbnail_url: thumbnailUrl }, 'thumbnail', embedOwner, embedPermlink)),
              }).catch((thumbLinkErr) => console.warn('Failed to set reaction thumbnail:', thumbLinkErr));
            }
          }
        } catch (linkErr) {
          console.warn('Failed to link embed video to Hive post:', linkErr);
        }

        registerDerivedLater(user, newPermlink);
        toast.success(t('player.reactionUpload.posted'));
        setStatusText(t('common.status.success'));
        if (onPosted) onPosted();
        // Reset
        setPostOpen(false);
        setThumbUrl(null);
        setThumbPreview(null);
        setAutoFrame(null);
        setVideoFile(null);
        setDescription('');
        setSource(null);
        setUploadProgress(0);
        setUploadServer('');
        if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setVideoPreviewUrl(null);
        setRecordedUrl(null);
        setRecordedBlob(null);
      } else {
        throw new Error(t('player.reactionUpload.postFailed'));
      }
    } catch (err) {
      console.error('React upload failed:', err);
      toast.error(err.message || t('player.reactionUpload.uploadFailed'));
      setStatusText('');
    } finally {
      setUploading(false);
    }
  }, [videoFile, user, videoDuration, currentTime, description, isShort, upright, author, permlink, onPosted, videoPreviewUrl, recordedUrl, recordedBlob, thumbUrl, autoFrame, nsfw, beneString, beneList, isPremium, reward]);

  const hasVideo = !!(videoFile || recordedBlob);
  const canSubmit = hasVideo && !uploading;
  const mode = source || 'record';
  const cameraLive = mode === 'record' && !!stream && !recordedBlob;

  return (
    <div className="react-video-tab">
      <b className="rvt-title">{t('player.reactionUpload.title')}</b>

      {/* Record Video / Upload Video (48b) */}
      <Segmented
        className="rvt-source"
        size={32}
        label={t('player.reactionUpload.title')}
        value={mode}
        onChange={uploading ? undefined : handleSourceChange}
        options={[
          { value: 'record', label: t('player.reactionUpload.recordVideo') },
          { value: 'upload', label: t('player.reactionUpload.uploadVideo') },
        ]}
      />

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Upload: the picked file, or the way to pick one */}
      {mode === 'upload' && (videoFile && videoPreviewUrl ? (
        <div className="rvt-preview">
          <video src={videoPreviewUrl} controls muted className="rvt-video" />
          <p className="rvt-filename">{videoFile.name}</p>
        </div>
      ) : (
        <Button variant="secondary" size={32} icon="upload_file" className="rvt-pick" onClick={handleUploadClick} disabled={uploading}>
          {t('player.reactionUpload.uploadVideo')}
        </Button>
      ))}

      {/* Record: the camera in an accent frame with the REC timer while it runs (22b) */}
      {cameraLive && (
        <div className={`rvt-cam${recording ? ' is-rec' : ''}${upright ? ' is-upright' : ''}`}>
          <video ref={webcamRef} autoPlay muted playsInline className="rvt-video" />
          {recording && (
            <span className="rvt-rec" role="status">
              <span className="rvt-rec__dot" aria-hidden="true" />
              {t('player.reactionUpload.rec', { time: fmtClock(recSeconds) })}
              {upright && ` / ${fmtClock(SHORTS_MAX_DURATION_SEC)}`}
            </span>
          )}
        </div>
      )}

      {mode === 'record' && recordedBlob && recordedUrl && (
        <div className="rvt-preview">
          <video src={recordedUrl} controls className="rvt-video" />
          <p className="rvt-filename">{t('player.reactionUpload.recordedVideo')}</p>
        </div>
      )}

      {/* While recording (22b): Mic / Camera / Restart, then Stop and review on the
          same row. After a take: Restart to record a new one. */}
      {mode === 'record' && (recording || recordedBlob) && (
        <div className="rvt-row" ref={recRowRef}>
          {recording && (
            <>
              <DockTile iconSize={24} icon={micOn ? 'mic' : 'mic_off'} label={t('player.reactionUpload.mic')} active={!micOn} onClick={toggleMic} aria-label={micOn ? t('player.controls.mute') : t('player.controls.unmute')} />
              <DockTile iconSize={24} icon={camOn ? 'videocam' : 'videocam_off'} label={t('player.reactionUpload.camera')} active={!camOn} onClick={toggleCam} />
            </>
          )}
          <DockTile iconSize={24} icon="replay" label={t('player.reactionUpload.restart')} onClick={handleRestart} disabled={uploading} />
          {recording && (
            <Button variant="primary" size={64} trailing="stop_circle" className="rvt-rec-btn rvt-rec-btn--stop" onClick={stopRecording}>
              {t('player.reactionUpload.stopRecording')}
            </Button>
          )}
        </div>
      )}

      {mode === 'record' && !recordedBlob && !recording && (
        <Button variant="primary" size={32} block icon="fiber_manual_record" className="rvt-rec-btn rvt-rec-btn--start" onClick={handleStartClick} disabled={autoStart}>
          {t('player.reactionUpload.startRecording')}
        </Button>
      )}

      {/* Before a take: what it will be. After it: Next opens the review popup
          (thumbnail, description, post options), which holds the Post button. */}
      {!recording && !hasVideo && upright && (
        <p className="rvt-upright-note" role="note">
          {t('player.reactionUpload.uprightNote', { max: shortsMaxDurationLabel() })}
        </p>
      )}
      {!recording && hasVideo && (
        <Button variant="primary" size={40} block next className="rvt-submit" onClick={() => setPostOpen(true)} disabled={uploading}>
          {t('common.actions.next')}
        </Button>
      )}

      <ReactionPostModal
        open={postOpen && hasVideo && !thumbOpen && !beneOpen}
        onClose={() => setPostOpen(false)}
        previewUrl={recordedUrl || videoPreviewUrl}
        upright={upright}
        thumbSrc={thumbPreview || autoFrame}
        onEditThumb={() => setThumbOpen(true)}
        description={description}
        onDescription={setDescription}
        reward={reward}
        onReward={setReward}
        beneficiaryCount={beneList.length}
        onBeneficiaries={() => setBeneOpen(true)}
        nsfw={nsfw}
        onNsfw={setNsfw}
        isShort={isShort}
        onIsShort={setIsShort}
        shortsNote={upright ? t('player.reactionUpload.uprightNote', { max: shortsMaxDurationLabel() }) : null}
        needsAuth={needsAuth}
        authorizing={authorizing}
        onAuthorize={handleAuthorize}
        uploading={uploading}
        uploadProgress={uploadProgress}
        uploadServer={uploadServer}
        statusText={statusText}
        canPost={canSubmit}
        onPost={handleSubmit}
      />
      {thumbOpen && videoFile && (
        <ShortThumbDesigner
          videoFile={videoFile}
          startSrc={autoFrame}
          portrait={!takeWide}
          frameAt={Math.min(1, (videoDuration || 2) / 2)}
          title={t('upload.thumbnail.title')}
          owner={user}
          onDone={(url, dataUrl) => { setThumbUrl(url); setThumbPreview(dataUrl || null); setThumbOpen(false); }}
          onClose={() => setThumbOpen(false)}
        />
      )}
      {beneOpen && (
        <Beneficiary_modal
          isOpen
          close={() => setBeneOpen(false)}
          setBeneficiaries={setBeneString}
          setBeneficiaryList={() => {}}
          setList={(next) => { beneTouchedRef.current = true; setBeneList(next); }}
          list={beneList}
          remaingPercent={beneRemaining}
          setRemaingPercent={setBeneRemaining}
          variant="embed"
        />
      )}
    </div>
  );
}

export default ReactVideoTab;
