import React, { useRef, useState, useEffect, useMemo } from 'react'
import "../legacy-studio/VideoUploadStep1.scss"
import { generateVideoThumbnailsAt } from "../../utils/videoThumbnails";
import { toastIn } from '../../utils/toast';
import { useEmbedUpload } from '../../context/EmbedUploadContext';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getCurrentProvider, Providers } from '../../hive-api/aioha';
import { hasThreespeakPostingAuth, addThreespeakToPostingAuth } from '../../utils/postingAuthority';
import { useAppStore } from '../../lib/store';
import { canUseUploadFaults, getUploadFaults, setUploadFaults, initUploadFaults } from '../../utils/uploadFaults';
import { checkPostingRc } from '../../utils/rcCheck';
import RcInsufficientModal from './RcInsufficientModal';
import useCanImportVideos from '../../hooks/useCanImportVideos';
import StepActions from './StepActions';
import { StepProgress } from '../legacy-studio/StepProgress';
import EmbedUploadProgressBar from './EmbedUploadProgressBar';
import { Button, Icon, StatusPill } from '../v2/ui';
import { EDITOR_VIDEO_MAX_SEC } from '../../utils/editorFormat';
import ChallengeBanner from '../ChallengeBanner/ChallengeBanner';
import { SHORTS_PRO_MAX_DURATION_SEC, shortsMaxDurationSec, shortsMaxDurationLabel, cameraRecordEnabledFor, VIDEO_IMPORT_ENABLED, FEATURE_EDITOR, storiesEnabledFor, ENABLE_SUBS } from '../../utils/config';
import { isChromium } from '../../utils/browser';
import { useTranslation, Trans } from 'react-i18next';
import useUploadQuota from '../../hooks/useUploadQuota';
import UploadStatusLine from './UploadStatusLine';
import { isUsedUp, uploadLimitMessage, usedUpInfo, proPlansPath } from '../../lib/uploadQuota';
import usePublishQuota from '../../hooks/usePublishQuota';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { landscapeEditorAllowed } from '../../utils/editorFormat';
import ProLockBadge from '../ProUpsell/ProLockBadge';
import { openEncoder } from '../../lib/simpleencode';

// Every toast from this module is headed "Upload"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Upload');

// Above this a picked file gets a hint to make it smaller before uploading.
const SHRINK_HINT_BYTES = 250 * 1024 * 1024;

// "12.3 MB" / "1.4 GB" in the reader's language.
const formatSize = (bytes, lang) => {
  const gb = bytes >= 1024 ** 3;
  return new Intl.NumberFormat(lang || undefined, {
    style: 'unit', unit: gb ? 'gigabyte' : 'megabyte', unitDisplay: 'short',
    maximumFractionDigits: gb || bytes < 100 * 1024 ** 2 ? 1 : 0,
  }).format(bytes / (gb ? 1024 ** 3 : 1024 ** 2));
};

// The ?from= values that say what is posted (EmbedStudioPage reads them).
const TYPE_PARAMS = ['video', 'shorts', 'stories', 'story'];

function EmbedVideoUploadStep1() {
  const { t, i18n } = useTranslation();
  const {
    setVideoDuration,
    videoDuration,
    videoFile,
    setVideoFile,
    setPrevVideoFile,
    setGeneratedThumbnail,
    setVideoMode,
    clearVideoSelection,
    fromStories,
    isStory,
    generatedThumbnail,
    selectedThumbnail,
    pickFirstThumbnail,
    user,
    step,
    uploadLimit,
  } = useEmbedUpload()
  const location = useLocation()

  // ⏳ The free plan's daily limit for what this studio uploads: a Short (a
  // story is one too) or a regular video. Nothing is known for Pro, warm-up or
  // while the backend has no limits (useUploadQuota fails open), so nothing shows
  // and nothing is blocked then. A refusal the embed API already sent for this
  // kind counts until the counter shows room again or its time has passed.
  const quota = useUploadQuota({ audio: false })
  const quotaKind = fromStories ? 'short' : 'video'
  const quotaEntry = quota[quotaKind]
  const quotaRefusal = uploadLimit && uploadLimit.kind === quotaKind
    && !(quotaEntry && quotaEntry.remaining > 0)
    && !(uploadLimit.nextAt && uploadLimit.nextAt <= Date.now())
    ? uploadLimit : null
  const quotaBlocked = !!quotaRefusal || isUsedUp(quotaEntry)
  // ⏳ The free plan's daily PUBLISH limit (1 video, 3 Shorts per 24 hours) is
  // never a block here: uploading is not limited. When publishing this kind
  // right now is taken, a warning says so and that it can still be uploaded and
  // scheduled (a Short: posted from its free time). The kind is known from the
  // path already (the Shorts studio or the video one).
  const publishQuota = usePublishQuota({ kind: quotaKind, enabled: !!user })
  // 🔒 "Edit video" on a regular video opens the landscape editor: Pro only. A
  // free account sees a Pro badge, the tap opens the upsell (useEditorLauncher).
  const premiumStatus = usePremiumStatus(user)
  const landscapeLocked = landscapeEditorAllowed(user, premiumStatus) === false
  // ⏱️ Shorts: 2 minutes, 3 for Pro (owner 2026-12-20, utils/config.js
  // shortsMaxDurationSec). A Pro status still loading counts as free.
  const isPro = premiumStatus?.premium === true
  const shortsCap = shortsMaxDurationSec(isPro)
  const shortsCapLabel = shortsMaxDurationLabel(isPro)
  // A free account's Short that is too long for free but would fit Pro: the
  // refusal says so, with a way to the Pro plans.
  const proWouldFit = (duration) => ENABLE_SUBS && !!user && premiumStatus?.premium === false
    && isFinite(duration) && duration > shortsCap && duration <= SHORTS_PRO_MAX_DURATION_SEC
  const shortTooLongText = (duration) => t('upload.select.shortTooLong', { max: shortsCapLabel, seconds: Math.round(duration) })
  // The toast's "Get 3Speak Pro" button, for such a Short.
  const proToastAction = (duration) => (proWouldFit(duration)
    ? { action: { label: t('uploadLimits.goPro'), onClick: () => navigate(proPlansPath(user)) } }
    : undefined)

  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  // The last file refused here (not a video, too big, a Short too long or not
  // vertical). The toast says it once; this keeps it beside the picker, as a
  // check row (design 35b), until a file is taken. `rejectedPro`: the Short
  // was refused for its length and would fit 3Speak Pro's longer Shorts.
  const [rejected, setRejected] = useState('')
  const [rejectedPro, setRejectedPro] = useState(false)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  // @threespeak posting gate: embed posts are broadcast by @threespeak, which
  // requires the user to have granted @threespeak posting authority before they
  // can pick a file (applies to every aioha login).
  const [needsAuth, setNeedsAuth] = useState(false)
  const [authChecking, setAuthChecking] = useState(true)
  const [authorizing, setAuthorizing] = useState(false)
  // RC gate: a Hive post costs Resource Credits, which a low-Hive-Power account
  // may not have. Check before any upload so the user doesn't upload a whole
  // video only to fail at broadcast. (RC is charged to the post author — the
  // user — even though @threespeak signs the broadcast.)
  const [rcStatus, setRcStatus] = useState(null)
  const [rcChecking, setRcChecking] = useState(false)
  const [rcModalOpen, setRcModalOpen] = useState(false)
  const rcInsufficient = rcStatus ? rcStatus.ok === false : false
  const navigate = useNavigate()
  const canImport = useCanImportVideos(VIDEO_IMPORT_ENABLED ? user : null, fromStories ? 'shorts' : 'videos')

  // Upload fault injection — badadib only. These failure modes (a carrier eating
  // PATCH, a middlebox black-holing a POST) cannot be reproduced on a healthy
  // connection, so they get simulated on demand instead.
  const faultUser = useAppStore((st) => st.user)
  const faultsAllowed = canUseUploadFaults(faultUser)
  const [faults, setFaults] = useState(() => getUploadFaults())
  const applyFault = (patch) => setFaults(setUploadFaults(faultUser, patch))
  // Re-arm after a reload: the flags survive in sessionStorage, but the XHR patch
  // has to be re-installed on the fresh page — otherwise a reload mid-upload
  // silently disarms the harness and the test quietly passes for the wrong reason.
  useEffect(() => { initUploadFaults(faultUser) }, [faultUser])

  const runRcCheck = async ({ openModalIfLow = false } = {}) => {
    if (!user) return null;
    setRcChecking(true);
    try {
      const result = await checkPostingRc(user);
      setRcStatus(result);
      if (result.ok === false && openModalIfLow) setRcModalOpen(true);
      if (result.ok === true) setRcModalOpen(false);
      return result;
    } catch {
      // Fail open — never block the upload on our own check failing.
      const open = { ok: true, unknown: true };
      setRcStatus(open);
      return open;
    } finally {
      setRcChecking(false);
    }
  };

  useEffect(() => {
    const mql = window.matchMedia('(max-width: 767px)');
    const onChange = (e) => setIsMobile(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // Every aioha login (Keychain/HiveAuth/PeakVault/Ledger/HiveSigner) posts via
  // @threespeak now, so they all need the @threespeak posting-authority grant
  // before picking a file. ButrAuth (getCurrentProvider() === null) keeps its own
  // cookie-authenticated path → no gate.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getCurrentProvider() || !user) {
        if (!cancelled) { setNeedsAuth(false); setAuthChecking(false); }
        return;
      }
      try {
        const ok = await hasThreespeakPostingAuth(user);
        if (!cancelled) setNeedsAuth(!ok);
      } catch {
        if (!cancelled) setNeedsAuth(true); // fail closed — require authorization
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  // RC pre-flight — runs once we know the user. Pops the explainer modal if low.
  useEffect(() => {
    let cancelled = false;
    if (!user) { setRcStatus(null); return; }
    (async () => {
      setRcChecking(true);
      try {
        const result = await checkPostingRc(user);
        if (cancelled) return;
        setRcStatus(result);
        if (result.ok === false) setRcModalOpen(true);
      } catch {
        if (!cancelled) setRcStatus({ ok: true, unknown: true }); // fail open
      } finally {
        if (!cancelled) setRcChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user]);

  const handleAuthorize = async () => {
    setAuthorizing(true);
    // Open the popup synchronously within the click so it isn't blocked; for
    // HiveSigner the account_update2 is signed in this window.
    const signWindow = getCurrentProvider() === Providers.HiveSigner ? window.open('', '_blank') : null;
    try {
      await addThreespeakToPostingAuth(user, { signWindow }); // HiveSigner signs in the popup; others sign with the active key
      setNeedsAuth(false);
      toast.success(t('upload.select.authorized'));
    } catch (e) {
      try { signWindow?.close(); } catch { /* ignore */ }
      toast.error(e?.message || t('upload.select.authorizationFailed'));
    } finally {
      setAuthorizing(false);
    }
  };

  const videoInputRef = useRef(null);
  // 🗜️ "Make it smaller": Simple Encode (simpleencode.3speak.tv) opens in a popup
  // (on phones and tablets a full-screen layer on this page: a new tab there made
  // Firefox for Android delete the picked file) with the picked file, encodes it
  // on the user's own device and hands the
  // smaller MP4 back, which then replaces the pick. Nothing is uploaded yet at
  // this step, so the smaller file is what goes up. null = not running, else
  // { progress } (0..1 or null while it starts).
  const [shrink, setShrink] = useState(null);
  const shrinkAbort = useRef(null);
  const pickedRef = useRef(videoFile);
  useEffect(() => { pickedRef.current = videoFile; }, [videoFile]);
  // Leaving the page closes the popup.
  useEffect(() => () => shrinkAbort.current?.abort(), []);
  const videoPreviewUrl = useMemo(() => videoFile ? URL.createObjectURL(videoFile) : null, [videoFile]);

  // Reset the "can't preview" flag whenever a new file is chosen.
  useEffect(() => { setPreviewError(false); }, [videoPreviewUrl]);

  // Best-effort metadata read. Some files (e.g. a metadata-less .MOV) never fire
  // loadedmetadata or error in some browsers, so we also time out — and we resolve
  // (never reject) with NaN/0 so a failure here can't block the upload.
  const getVideoMetadata = (file) => {
    return new Promise((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      let settled = false;
      const finish = (meta) => {
        if (settled) return;
        settled = true;
        try { window.URL.revokeObjectURL(video.src); } catch { /* ignore */ }
        resolve(meta);
      };
      video.onloadedmetadata = () => finish({
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
      });
      video.onerror = () => finish({ duration: NaN, width: 0, height: 0 });
      setTimeout(() => finish({ duration: NaN, width: 0, height: 0 }), 8000);
      video.src = URL.createObjectURL(file);
    });
  };

  // 📐 What the picked file is, for the Video / Short / Story switch: a Short
  // has to be vertical and no longer than shortsCap. Read again
  // when coming Back here with a file already picked (this step remounts).
  const [pickedMeta, setPickedMeta] = useState(null)
  useEffect(() => {
    if (!videoFile) { setPickedMeta(null); return undefined; }
    if (pickedMeta?.file === videoFile) return undefined;
    let alive = true;
    getVideoMetadata(videoFile).then((meta) => { if (alive) setPickedMeta({ ...meta, file: videoFile }); });
    return () => { alive = false; };
  }, [videoFile]); // eslint-disable-line react-hooks/exhaustive-deps

  // Why this clip cannot go out as a Short, or null. Unknown metadata never
  // blocks (the server validates too).
  const shortMismatch = (meta) => {
    if (!meta) return null;
    const { duration, width, height } = meta;
    if (isFinite(duration) && duration > shortsCap) return shortTooLongText(duration);
    if (width > 0 && height > 0 && width > height) return t('upload.select.shortNotVertical');
    return null;
  };
  const fitsShort = (meta) => !!meta && isFinite(meta.duration) && meta.duration > 0
    && meta.width > 0 && meta.height > meta.width && meta.duration <= shortsCap;

  // 🗂️ What is posted is chosen first, on three big tiles (owner 2026-12-09:
  // people uploaded Shorts as regular videos). The choice lives in the URL
  // (?from=video|shorts|story; EmbedStudioPage reads it into fromStories /
  // isStory), so deep links from the Create menu and elsewhere arrive with it
  // made. A file already picked (Back from Details, a share or an import) counts
  // as chosen too. The picked file's mode goes first, so switching keeps the
  // file instead of clearing it as stale.
  const mode = fromStories ? (isStory ? 'story' : 'short') : 'video'
  const storiesOn = storiesEnabledFor(user)
  const fromParam = new URLSearchParams(location.search).get('from')
  // A file on its way in (share sheet, OpenPods recording, import): read once
  // at mount, as EmbedStudioPage takes the hand-off right after.
  const [incomingFile] = useState(() => typeof window !== 'undefined'
    && (!!window.__pwaSharedFile || new URLSearchParams(location.search).get('shared') === 'true'))
  const typeChosen = TYPE_PARAMS.includes(fromParam) || !!videoFile || incomingFile
  const switchMode = (next) => {
    if (next === mode && typeChosen) return;
    if (videoFile) setVideoMode(next === 'video' ? 'longform' : 'shorts');
    const params = new URLSearchParams(location.search);
    params.set('from', next === 'story' ? 'story' : next === 'short' ? 'shorts' : 'video');
    navigate({ pathname: location.pathname, search: `?${params.toString()}` }, { replace: true });
  };
  // Changing the type with a file picked runs the same checks as picking it:
  // a landscape or too long clip is refused for a Short or a Story.
  const pickMode = (next) => {
    if (next !== 'video' && videoFile) {
      const why = shortMismatch(pickedMeta);
      if (why) { toast.error(why, proToastAction(pickedMeta?.duration)); return; }
    }
    switchMode(next);
  };
  // Never switched by itself (owner 2026-12-09): a vertical clip short enough
  // for a Short, picked as a Video, only gets a hint with a way across.
  const looksLikeShort = mode === 'video' && !!videoFile && fitsShort(pickedMeta);

  const handleVideoSelect = (e) => {
    processVideoFile(e.target.files[0]);
  };

  const processVideoFile = async (file) => {
    if (!file) return;

    // Don't let a video be picked while RC is too low to ever publish it.
    if (rcInsufficient) {
      setRcModalOpen(true);
      return;
    }
    // Nor once today's free uploads of this kind are used up.
    if (quotaBlocked) {
      toast.error(uploadLimitMessage(t, quotaRefusal || usedUpInfo(quotaEntry, quotaKind), i18n?.language));
      return;
    }

    if (!file.type.startsWith("video/")) {
      toast.error(t("upload.select.invalidVideo"));
      setRejected(t("upload.select.invalidVideo")); setRejectedPro(false);
      return;
    }

    // Embed uploads are capped at 5GB (enforced server-side too).
    const MAX_FILE_SIZE = 5 * 1024 * 1024 * 1024; // 5GB
    if (file.size > MAX_FILE_SIZE) {
      toast.error(t("upload.select.tooLarge"));
      setRejected(t("upload.select.tooLarge")); setRejectedPro(false);
      return;
    }

    setLoading(true);

    try {
      const { duration, width, height } = await getVideoMetadata(file);
      const hasDuration = isFinite(duration) && duration > 0;
      const hasDimensions = width > 0 && height > 0;

      // Shorts checks only run when we could actually read the metadata — a
      // metadata-less file shouldn't be blocked here (the server validates too).
      if (fromStories && hasDuration && duration > shortsCap) {
        toast.error(shortTooLongText(duration), proToastAction(duration));
        setRejected(shortTooLongText(duration));
        setRejectedPro(proWouldFit(duration));
        setLoading(false);
        return;
      }
      if (fromStories && hasDimensions && width > height) {
        toast.error(t("upload.select.shortNotVertical"));
        setRejected(t("upload.select.shortNotVertical")); setRejectedPro(false);
        setLoading(false);
        return;
      }

      // Generate thumbnails — best effort. Some files (e.g. metadata-less .MOV)
      // can't be decoded for frames in the browser; that must NOT block the
      // upload — the user can add a custom thumbnail on the next step.
      let thumbs = [];
      try {
        thumbs = await generateVideoThumbnailsAt(file);
      } catch (thumbErr) {
        console.warn("Thumbnail generation failed; continuing without a preview", thumbErr);
        toast(t("upload.select.thumbnailGenFailed"));
      }
      // A different file replacing one picked earlier (now also reachable with
      // Back from the later steps): drop what belonged to the old one, i.e. the
      // chosen thumbnail (it would stay selected over the new frames), the
      // timeline times and any background upload of the old bytes. Only here,
      // once the new file passed every check, so a rejected pick keeps the old one.
      if (videoFile && videoFile !== file) clearVideoSelection();
      setGeneratedThumbnail(thumbs);
      setRejected(''); setRejectedPro(false);

      // Store video for next step
      setVideoFile(file);
      setPrevVideoFile(file);
      setVideoDuration(hasDuration ? duration : 0);
      setPickedMeta({ duration, width, height, file });
      setVideoMode(fromStories ? 'shorts' : 'longform');

      // A story goes straight to Post: the first frame is its cover and the
      // caption is optional, so there is nothing for the two steps between to ask.
      if (isStory && pickFirstThumbnail(thumbs)) navigate('/embed-studio/preview');

    } catch (err) {
      console.error(err);
      toast.error(err.message || t("upload.select.processFailed"));
    }

    setLoading(false);
  };

  const uploadVideo = () => {
    if (!videoFile) {
      toast.error(t("upload.select.selectFirst"));
      return;
    }
    if (quotaBlocked) {
      toast.error(uploadLimitMessage(t, quotaRefusal || usedUpInfo(quotaEntry, quotaKind), i18n?.language));
      return;
    }

    if (isStory && pickFirstThumbnail(generatedThumbnail)) {
      navigate("/embed-studio/preview");
      return;
    }
    // Three steps (2026-12): the first frame is the thumbnail until the
    // creator changes it from its tile on Details. A thumbnail chosen before
    // (Back from Details, same file) stays. No frame could be read (some
    // phones, some files): the thumbnail page asks for one first.
    if (selectedThumbnail || pickFirstThumbnail(generatedThumbnail)) {
      navigate("/embed-studio/details");
      return;
    }
    navigate("/embed-studio/thumbnail");
  };

  // Must run straight from the click (no await before openEncoder), or the
  // browser blocks the popup.
  const shrinkVideo = () => {
    if (!videoFile || shrink) return;
    const original = videoFile;
    const ctrl = new AbortController();
    shrinkAbort.current = ctrl;
    setShrink({ progress: null });
    openEncoder({
      file: original,
      // 3Speak plays 1080p at most, and on a phone a 4K original is what runs
      // the encoder out of memory (it needs about three times as much).
      resolution: '1080',
      signal: ctrl.signal,
      onProgress: ({ progress }) => setShrink({ progress }),
    })
      .then(async ({ file, encoded }) => {
        // Another file was picked meanwhile: that one stays.
        if (pickedRef.current !== original) return;
        if (!encoded) { toast(t('upload.select.shrinkKept')); return; }
        await processVideoFile(file);
        toast.success(t('upload.select.shrinkDone', {
          before: formatSize(original.size, i18n?.language),
          after: formatSize(file.size, i18n?.language),
        }));
      })
      .catch((err) => {
        if (err?.code === 'popup_blocked') toast.error(t('upload.select.shrinkPopupBlocked'));
        else if (!['closed', 'cancelled', 'aborted'].includes(err?.code)) {
          console.error('Simple Encode failed', err);
          toast.error(t('upload.select.shrinkFailed'));
        }
      })
      .finally(() => {
        if (shrinkAbort.current === ctrl) shrinkAbort.current = null;
        setShrink(null);
      });
  };
  const shrinkLabel = !shrink
    ? t('upload.select.shrink')
    : Number.isFinite(shrink.progress)
      ? t('upload.select.shrinkingPercent', { percent: Math.floor(shrink.progress * 100) })
      : t('upload.select.shrinking');

  // Rendered above and below the picker from this one object. No Back: this is
  // the first step. Proceed waits for a processed file.
  const actions = {
    primary: [{
      key: 'proceed',
      label: t('upload.details.nextStep', { step: t('upload.steps.addDetails') }),
      onClick: uploadVideo,
      disabled: !videoFile || loading || quotaBlocked,
      title: !videoFile ? t("upload.select.selectFirst") : undefined,
    }],
  };

  // The file input itself is hidden (display:none); these real buttons open it,
  // so the picker is reachable from the keyboard too.
  const openPicker = () => { if (!quotaBlocked) videoInputRef.current?.click(); };

  // Drag & drop onto the upload box (gated behind the same @threespeak auth check)
  const handleDragOver = (e) => {
    if (needsAuth || rcInsufficient || loading || quotaBlocked) return;
    e.preventDefault();
    setDragging(true);
  };
  const handleDragLeave = (e) => {
    e.preventDefault();
    setDragging(false);
  };
  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (needsAuth || rcInsufficient || loading || quotaBlocked) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) processVideoFile(file);
  };

  // The type tiles. Story only where it was offered before (storiesEnabledFor).
  const typeOptions = [
    { value: 'video', tone: 'accent', icon: 'smart_display', label: t('upload.select.mode.video'), sub: t('upload.select.type.videoSub') },
    { value: 'short', tone: 'cyan', icon: 'view_day', label: t('upload.select.mode.short'), sub: t('upload.select.type.shortSub', { max: shortsCapLabel }) },
    storiesOn && { value: 'story', tone: 'cyan', icon: 'history_toggle_off', label: t('upload.select.mode.story'), sub: t('upload.select.type.storySub') },
  ].filter(Boolean);

  // Spinner while a check runs. role=status so assistive tech (and the tests)
  // can tell "still checking" from "ready".
  const spinner = (
    <span className="upload-select__spinner" role="status" aria-label={t('upload.rc.checking')}>
      <Icon name="progress_activity" size={28} className="v2-spin" />
    </span>
  );

  return (
    <div className="upload-select">
      <StepProgress step={step} short={fromStories} actions={actions} />
      {/* Hidden until the background upload runs (it starts on Details), so it
          only shows after coming Back here, where it keeps going. */}
      <EmbedUploadProgressBar />

      {/* 🗂️ Video, Short or 24h Story: chosen first, on big tiles, before
          anything else of this step shows. A Story leads the Shorts feed and
          reaches followers as a notification, and can still be kept as a Short. */}
      <section className={`upload-type${typeChosen ? ' is-chosen' : ''}`} aria-labelledby="upload-type-title">
        <h2 id="upload-type-title" className="upload-type__title">{t('upload.select.type.title')}</h2>
        <div className="upload-type__tiles">
          {typeOptions.map((o) => {
            const on = typeChosen && mode === o.value;
            return (
              <button
                key={o.value}
                type="button"
                className={`upload-type__tile tone-${o.tone}${on ? ' is-on' : ''}`}
                aria-pressed={on}
                onClick={() => pickMode(o.value)}
              >
                <span className="upload-type__icon"><Icon name={o.icon} size={28} /></span>
                <b className="upload-type__label">{o.label}</b>
                <span className="upload-type__sub">{o.sub}</span>
                {on && <Icon name="check_circle" size={22} fill className="upload-type__check" />}
              </button>
            );
          })}
        </div>
        {typeChosen && mode === 'story' && <p className="upload-type__hint">{t('upload.select.asStoryHint')}</p>}
        {looksLikeShort && (
          <div className="upload-type__hint upload-type__suggest">
            <Icon name="view_day" size={18} />
            <span>{t('upload.select.type.looksLikeShort')}</span>
            <Button variant="secondary" size={32} onClick={() => pickMode('short')}>
              {t('upload.select.type.postAsShort')}
            </Button>
          </div>
        )}
      </section>

      {typeChosen && (<>
        {/* 🏁 This week's Shorts challenge, for a Short (a Story lasts a day) */}
        {fromStories && !isStory && <ChallengeBanner />}

        {/* ⏳ One compact line: what the free plan allows today, when the publish
            limit lets this go out, and the original content rule (owner
            2026-11-12). A full warning only once picking is blocked. */}
        <UploadStatusLine
          kind={quotaKind}
          entry={quotaEntry}
          refusal={quotaRefusal}
          blocked={quotaBlocked}
          publish={publishQuota.quota}
          user={user}
        />

        <div className="upload-step">
          <div
            className={`file-upload${dragging ? ' is-dragging' : ''}${videoFile ? ' has-file' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <input
              type="file"
              accept="video/mp4, video/x-m4v, video/*, .mkv, .flv, .mov, .avi, .wmv"
              ref={videoInputRef}
              onChange={handleVideoSelect}
              className="input"
              id="embed-video-upload"
              tabIndex={-1}
              disabled={needsAuth || rcInsufficient || quotaBlocked}
            />

            {videoFile ? (
              // Picked: the clip on the left, what happens next on the right.
              <div className="upload-picked">
                {videoPreviewUrl && (
                  <div className="video-preview-container">
                    {previewError ? (
                      <div className="video-preview-fallback">
                        <Icon name="info" size={20} className="video-preview-fallback-icon" />
                        <p>{t("upload.preview.cannotPreviewHevc")}</p>
                      </div>
                    ) : (
                      <video
                        src={videoPreviewUrl}
                        controls
                        muted
                        playsInline
                        className="video-preview"
                        onError={() => setPreviewError(true)}
                      />
                    )}
                  </div>
                )}

                <div className='isselected-wrap'>
                  <span className="upload-picked__check"><Icon name="check" size={24} /></span>
                  <h3 className="upload-picked__title">{t("upload.select.selectedNext")}</h3>
                  <p className="video-preview-name num">{videoFile.name}</p>
                  <div className="upload-info-note">
                    <Icon name="cloud_upload" size={18} />
                    <span>{t("upload.select.backgroundInfo")}</span>
                  </div>
                  {/* "Make it smaller" gets a row of its own in the brand cyan, not a grey
                      button among the others: for a big file it is the quickest win on
                      this screen, so there the hint and the button share one box. */}
                  <div className={`upload-shrink${videoFile.size >= SHRINK_HINT_BYTES ? " is-big" : ""}`}>
                    {videoFile.size >= SHRINK_HINT_BYTES && (
                      <p className="upload-shrink-hint">
                        <Icon name="close_fullscreen" size={18} />
                        <span>{t("upload.select.shrinkHint", { size: formatSize(videoFile.size, i18n?.language) })}</span>
                      </p>
                    )}
                    <Button
                      variant="cyan"
                      size={44}
                      icon="close_fullscreen"
                      className="upload-shrink-btn"
                      onClick={shrinkVideo}
                      disabled={!!shrink || loading}
                      loading={!!shrink}
                    >
                      {shrinkLabel}
                    </Button>
                  </div>

                  {faultsAllowed && (
                    <div className="upload-fault-panel v2-admin" onClick={(e) => e.stopPropagation()}>
                      <b className="upload-fault-panel__title"><Icon name="science" size={18} /> Upload test mode</b>

                      <label className="v2-check upload-fault-panel__row">
                        <input
                          type="checkbox"
                          checked={!!faults.blockPatch}
                          onChange={(e) => applyFault({ blockPatch: e.target.checked })}
                        />
                        <span>Block resumable (PATCH) — simulates the carrier that eats TUS. Expect: watchdog trips, &ldquo;switching to a more compatible method&rdquo;, chunked fallback takes over.</span>
                      </label>

                      <label className="v2-check upload-fault-panel__row">
                        <input
                          type="checkbox"
                          checked={!!faults.blackholeChunks}
                          onChange={(e) => applyFault({ blackholeChunks: e.target.checked })}
                        />
                        <span>Black-hole the chunk protocol — the reported bug. Swallows the session <em>create</em> POST too, not just the data chunks. Expect: &ldquo;Starting upload…&rdquo;, ~50s of &ldquo;Connection unstable — retrying… (n/3)&rdquo;, then it gives up on chunks and <strong>the single-request last resort takes over and finishes the upload</strong>. Before the fix, create had no deadline at all and the bar sat at 0% forever with nothing on screen.</span>
                      </label>

                      <label className="v2-check upload-fault-panel__row">
                        <input
                          type="checkbox"
                          checked={!!faults.blackholeSimple}
                          onChange={(e) => applyFault({ blackholeSimple: e.target.checked })}
                        />
                        <span>Black-hole the single-request fallback too — total blackout, every transport dead. Only useful with the box above ticked. Expect: all three tiers tried in order, then a clean <em>Request timed out</em> failure. Nothing can upload under this by construction; it verifies we FAIL LOUDLY rather than hang.</span>
                      </label>

                      <label className="v2-check upload-fault-panel__row">
                        <input
                          type="checkbox"
                          checked={faults.chunkFailRate > 0}
                          onChange={(e) => applyFault({ chunkFailRate: e.target.checked ? 0.5 : 0 })}
                        />
                        <span>Flaky link — drop 50% of chunks. Expect: retries + /status resync, upload still completes.</span>
                      </label>

                      <label className="v2-check upload-fault-panel__row">
                        <input
                          type="checkbox"
                          checked={!!faults.forceWeakLink}
                          onChange={(e) => applyFault({ forceWeakLink: e.target.checked })}
                        />
                        <span>Weak-link profile — pretend the phone reports a thin uplink. Expect: the chunked path switches to <strong>256KB chunks across 5 parallel POSTs</strong> instead of one at a time (watch the Network tab: five <code>/upload/chunk</code> in flight together). This does <em>not</em> slow anything down; it selects the profile that a real mobile link would get, which is otherwise unreachable on a healthy line. Tick <em>Flaky link</em> too to also exercise retry + resync with several workers running.</span>
                      </label>

                      <p className="upload-fault-panel__note">
                        Tick the first two together to reproduce the exact user report — it should now RECOVER via the
                        single-request tier instead of hanging. Add the third for a total blackout. Clears when the tab closes.
                        <br />
                        These simulate 100% loss, not a slow link: under a black-hole nothing gets through no matter how
                        long you wait, so &ldquo;upload anyway, just slowly&rdquo; is only meaningful for the flaky/throttled cases below.
                        <br />
                        For a genuinely SLOW upload (the 408s), DevTools throttling does <strong>not</strong> work —
                        browser throttling is request-level, so the request body already went out at full speed.
                        Throttle the socket instead: <code>sudo scripts/throttle-upload.sh on 50kbit</code> on your own machine.
                      </p>
                    </div>
                  )}

                  {/* The way on sits right beside Replace, not only in the action rows
                      above and below: with a file picked, this box is where people look,
                      and "Replace Video" alone read as the only thing to do next. */}
                  <div className="button-group button-group--row">
                    <Button variant="secondary" size={44} icon="swap_horiz" onClick={openPicker}>
                      {t("upload.select.replace")}
                    </Button>
                    {/* Open the picked clip in the editor, already on the timeline: a Short
                        in the shorts editor, a normal video as a landscape project (up to
                        10 minutes). A render posted from there replaces this file. */}
                    {fromStories && FEATURE_EDITOR && (
                      <Button
                        variant="secondary"
                        size={44}
                        icon="content_cut"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-shorts-editor', { detail: { file: videoFile } }))}
                      >
                        {t("upload.select.editVideo")}
                      </Button>
                    )}
                    {!fromStories && FEATURE_EDITOR && (
                      <Button
                        variant="secondary"
                        size={44}
                        icon="content_cut"
                        disabled={videoDuration > EDITOR_VIDEO_MAX_SEC + 1}
                        trailing={landscapeLocked ? <ProLockBadge /> : undefined}
                        title={videoDuration > EDITOR_VIDEO_MAX_SEC + 1 ? t('editorFormat.editorTooLong', { minutes: EDITOR_VIDEO_MAX_SEC / 60 }) : undefined}
                        onClick={() => window.dispatchEvent(new CustomEvent('open-video-editor', { detail: { file: videoFile } }))}
                      >
                        {t("upload.select.editVideo")}
                      </Button>
                    )}
                    <Button variant="inverse" size={44} next onClick={uploadVideo} disabled={quotaBlocked}>
                      {t('upload.details.nextStep', { step: t('upload.steps.addDetails') })}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="content">
                {(authChecking || rcChecking) ? (
                  spinner
                ) : rcInsufficient ? (
                  // Not enough Resource Credits to publish: say so, and why on request.
                  <div className="threespeak-auth-gate is-blocked">
                    <span className="upload-gate__icon is-accent"><Icon name="bolt" size={24} fill /></span>
                    <b className="upload-gate__title">{t('upload.select.iconTitleNoRc')}</b>
                    <p className="formats">
                      <Trans i18nKey="upload.select.noRc" components={{ b: <strong /> }} />
                    </p>
                    <Button variant="secondary" size={44} icon="help" onClick={() => setRcModalOpen(true)}>
                      {t("upload.select.whyCantUpload")}
                    </Button>
                  </div>
                ) : needsAuth ? (
                  // 35b: authorize @threespeak first, once.
                  <div className="threespeak-auth-gate">
                    <span className="upload-gate__icon"><Icon name="verified_user" size={24} /></span>
                    <b className="upload-gate__title">{t('upload.select.iconTitleNeedsAuth')}</b>
                    <p className="formats">
                      <Trans i18nKey="upload.select.needsAuth" components={{ b: <strong /> }} />
                    </p>
                    <Button variant="cyan" size={48} trailing="key" className="is-next upload-gate__btn" onClick={handleAuthorize} disabled={authorizing} loading={authorizing}>
                      {authorizing ? t('upload.select.authorizing') : t('upload.select.authorize')}
                    </Button>
                  </div>
                ) : (
                  <>
                    <div
                      className="icon"
                      onClick={() => {
                        if (rcInsufficient) { setRcModalOpen(true); return; }
                        if (!needsAuth) openPicker();
                      }}
                      title={t('upload.select.iconTitle')}
                    >
                      <Icon name="upload" size={32} />
                    </div>

                    <div className="text">
                      <h3 className="title">{isMobile ? t(`upload.select.pickOrRecordAs.${mode}`) : t(`upload.select.chooseFileAs.${mode}`)}</h3>
                      {!isMobile && (
                        <p className="formats drag-hint">{t(`upload.select.dragHintAs.${mode}`)}</p>
                      )}
                      <p className="formats">
                        {t("upload.select.formats")}
                      </p>
                    </div>

                    {/* What the file has to be (35b checks): the Shorts rules, and the
                        last file refused here. */}
                    {(fromStories || rejected) && (
                      <div className="upload-checks">
                        {fromStories && (
                          <div className="upload-check is-info">
                            <Icon name="screen_rotation" size={18} />
                            <span className="formats short-hint">{t("upload.select.shortHint", { max: shortsCapLabel })}</span>
                          </div>
                        )}
                        {rejected && (
                          <div className="upload-check is-error">
                            <Icon name="error" size={18} />
                            <span>
                              {rejected}
                              {rejectedPro && (
                                <>
                                  {' '}{t('upload.select.shortProHint', { max: shortsMaxDurationLabel(true) })}{' '}
                                  <Link to={proPlansPath(user)}>{t('uploadLimits.goPro')}</Link>
                                </>
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {loading ? spinner : (cameraRecordEnabledFor(faultUser) && isMobile && isChromium()) ? (
                      // Mobile + Chromium only (Web Speech API): record straight from
                      // the front camera with a voice-driven teleprompter, or pick a file.
                      <div className="button-group">
                        <Button variant="inverse" size={48} icon="video_library" onClick={openPicker} disabled={quotaBlocked}>
                          {t(`upload.select.selectFileAs.${mode}`)}
                        </Button>
                        <Button
                          variant="secondary"
                          size={48}
                          icon="videocam"
                          disabled={quotaBlocked}
                          onClick={() => navigate(fromStories ? `/embed-studio/record?from=${isStory ? 'story' : 'stories'}` : '/embed-studio/record')}
                          trailing={<StatusPill tone="cyan">{t("upload.select.beta")}</StatusPill>}
                        >
                          {t("upload.select.selfieTeleprompter")}
                        </Button>
                      </div>
                    ) : (
                      <Button variant="inverse" size={48} icon="video_library" onClick={openPicker} disabled={quotaBlocked}>
                        {isMobile ? t(`upload.select.selectFileAs.${mode}`) : t("upload.select.browseFiles")}
                      </Button>
                    )}

                    {/* ▶️ Import from the creator's own verified YouTube / TikTok. The mode
                        makes the import page offer only what fits this uploader:
                        Shorts → YouTube Shorts + TikTok, videos → YouTube videos + streams.
                        Only shown with a verified link to a platform that fits the mode. */}
                    {VIDEO_IMPORT_ENABLED && canImport && (
                      <Button
                        variant="secondary"
                        size={44}
                        icon="download"
                        disabled={quotaBlocked}
                        className="yt-import-entry"
                        onClick={() => navigate(`/import?mode=${fromStories ? 'shorts' : 'videos'}`)}
                      >
                        {t('ytimport.entry')}
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <StepActions placement="bottom" {...actions} />
      </>)}

      <RcInsufficientModal
        isOpen={rcModalOpen}
        status={rcStatus}
        rechecking={rcChecking}
        onClose={() => setRcModalOpen(false)}
        onRecheck={() => runRcCheck({ openModalIfLow: true })}
      />
    </div>
  );
}

export default EmbedVideoUploadStep1;
