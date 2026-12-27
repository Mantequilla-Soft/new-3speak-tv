import React, { useEffect, useRef } from "react";
import { getHiveUrl } from '../../utils/hiveNode';
import "../legacy-studio/StudioPage.scss";
import EmbedVideoUploadStep1 from "./EmbedVideoUploadStep1";
import VerifyAuthModal from "../modal/VerifyAuthModal";
import axios from "axios";
import { has3SpeakPostAuth } from "../../utils/hiveUtils";
import { useEmbedUpload } from "../../context/EmbedUploadContext";
import { splitRef } from "../../lib/derived";
import { HIVE_API_URL, shortsMaxDurationSec, storiesEnabledFor } from "../../utils/config";
import { usePremiumStatus } from "../../hooks/usePremiumStatus";
import { useNavigate, useLocation } from "react-router-dom";
import { useState } from "react";
import { generateVideoThumbnailsAt, THUMBNAIL_FRAME_POINTS } from "../../utils/videoThumbnails";
import { useTranslation } from "react-i18next";
import { fetchIdea, IDEA_ID_RE } from "../../lib/ideaShorts";

function EmbedStudioPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [isVerifying, setIsVerifying] = useState(false);
  const [isOpenAuth, setIsOpenAuth] = useState(false);

  const {
    user,
    setIsChannelTrailer,
    setCommunitiesData,
    setStep,
    fromStories, setFromStories,
    isStory, setIsStory,
    completed,
    resetUploadState,
    videoFile,
    setVideoFile,
    setPrevVideoFile,
    setVideoDuration,
    setGeneratedThumbnail,
    setPrefilledFromQuery,
    videoMode, setVideoMode,
    clearVideoSelection,
    setCommunity,
    setTitle,
    setDescription,
    setTagsPreview,
    setImportSource,
    setTeaserOf,
    setIdeaOf,
  } = useEmbedUpload();

  // `?trailer=1` — arrived from the "Upload a channel trailer" button on an own
  // profile with no trailer set. Preselect the checkbox so the upload lands as
  // the trailer without the user having to find it on the details step. Only on
  // entry: resetUpload() clears it, and a later plain upload is unaffected.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('trailer') === '1') {
      setIsChannelTrailer(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // Detect stories origin from URL param. If a video that was picked in the OTHER
  // mode (e.g. a longform video) is still selected from a previous session, clear it
  // so reopening the studio as a Short doesn't inherit the wrong file.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const from = params.get("from");
    // `story` = a 24h story (share menu → Story): a short with one more flag.
    const isShorts = from === "stories" || from === "shorts" || from === "story";
    const enteringMode = isShorts ? "shorts" : "longform";
    if (videoFile && videoMode && videoMode !== enteringMode) {
      clearVideoSelection();
    }
    setFromStories(isShorts);
    setIsStory(from === "story" && storiesEnabledFor(user));
    // "Tease as Story" (watch page): the Story or Short names the video it teases.
    const teaser = isShorts ? splitRef(params.get("teaser") || "") : null;
    setTeaserOf(teaser && user && teaser.author === String(user).toLowerCase() ? teaser : null);
  }, [location.search, user]);

  // Prefilled flow: an external uploader (e.g. Hangouts server-side recording)
  // has already pushed a video to the embed service. Skip Step 1 and land the
  // user on the thumbnail step so they can finish title/description/tags.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("prefilled") !== "true") return;
    const permlink = params.get("permlink");
    const owner = params.get("owner");
    const embedUrl = params.get("embedUrl");
    if (!permlink || !embedUrl) return;
    setPrefilledFromQuery({ permlink, owner: owner || "", embedUrl });
    navigate("/embed-studio/thumbnail", { replace: true });
  }, [location.search, setPrefilledFromQuery, navigate]);

  const checkPostAuth = async (username) => {
    if (!username) return;
    const hasAuth = await has3SpeakPostAuth(username);
    if (!hasAuth) {
      setIsOpenAuth(true);
    }
  };

  // Reset all upload state when arriving fresh (previous upload completed)
  useEffect(() => {
    // 🔧 TEMPORARY DEV HACK — remove with the ?devstep handling in
    // EmbedUploadContext. This mount reset is what was overriding the jumped-to
    // step, so it has to opt out too.
    const devStep = new URLSearchParams(window.location.search).get('devstep');
    if (devStep) return;

    if (completed) {
      resetUploadState();
      // resetUploadState() sets fromStories back to false, and this effect is
      // declared AFTER the one that reads ?from= -- so on a mount where the
      // previous upload had completed, the reset ran second and threw the mode
      // away. Opening "Post a short" straight after finishing a video landed on
      // "Share a Video", which read as the uploader ignoring the button.
      //
      // Re-derived from the URL rather than captured before the reset: the URL
      // is the thing that actually says which uploader was asked for, and it
      // cannot be stale by the time this runs.
      const from = new URLSearchParams(window.location.search).get('from');
      setFromStories(from === 'stories' || from === 'shorts' || from === 'story');
      setIsStory(from === 'story' && storiesEnabledFor(user));
    } else {
      setStep(1);
    }
  }, []);

  // `?community=hive-…&communityTitle=…` — arrived from a community page's
  // "Upload to this community" button. Preselects the community on the details
  // step (the same {name, title} shape the picker sets). Declared AFTER the reset
  // above on purpose: that reset puts the community back to 3Speak's default.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const name = params.get('community') || '';
    if (!/^hive-\d+$/.test(name)) return;
    setCommunity(name === 'hive-181335' ? name : { name, title: params.get('communityTitle') || name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // `?from=shorts&idea=<id>`: "Record your take" on an idea short. The Short's
  // post links back to the idea; its title comes from the checker for the line
  // and the note on the details step. Declared AFTER the reset above, which
  // clears it, for the same reason as the community.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get('from') === 'shorts' ? params.get('idea') || '' : '';
    if (!IDEA_ID_RE.test(id)) { setIdeaOf(null); return undefined; }
    let live = true;
    setIdeaOf({ id, title: '' });
    fetchIdea(id)
      .then((it) => { if (live && it) setIdeaOf({ id, title: it.title }); })
      .catch(() => { /* the link goes in without the title */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // Pro may post longer Shorts (utils/config.js shortsMaxDurationSec). Read
  // through a ref: the hand-off below runs once, after its awaits, by when the
  // status has usually arrived; until then it counts as free.
  const isPro = usePremiumStatus(user)?.premium === true;
  const isProRef = useRef(isPro);
  useEffect(() => { isProRef.current = isPro; }, [isPro]);

  // Pick up file shared from StudioPage (vertical short redirect) or PWA file_handlers
  const sharedFileHandled = useRef(false);
  useEffect(() => {
    if (sharedFileHandled.current) return;

    // A file shared from the phone's share sheet is never made a Short by
    // itself (owner 2026-12-09): it arrives as a video, and step 1 offers
    // "Post as a Short" when it looks like one.
    const processFile = async (file) => {
      if (!file || !file.type.startsWith('video/')) return;
      sharedFileHandled.current = true;

      const video = document.createElement('video');
      video.preload = 'metadata';
      const { duration } = await new Promise((resolve) => {
        video.onloadedmetadata = () => {
          URL.revokeObjectURL(video.src);
          resolve({ duration: video.duration });
        };
        video.src = URL.createObjectURL(file);
      });
      // ▶️ Import (/import): carry over title, description, tags
      // and the original thumbnail, which goes first so it is preselected. It
      // takes the start frame's place, so the thumbnail step still offers four.
      const ytMeta = window.__ytImportMeta;
      delete window.__ytImportMeta;
      const thumbs = await generateVideoThumbnailsAt(
        file,
        ytMeta?.thumbnail ? THUMBNAIL_FRAME_POINTS.filter((p) => p > 0) : THUMBNAIL_FRAME_POINTS,
      );
      if (ytMeta) {
        setImportSource(ytMeta.videoId ? { id: ytMeta.videoId, platform: ytMeta.platform, url: ytMeta.sourceUrl } : null);
        if (ytMeta.title) setTitle(ytMeta.title);
        if (ytMeta.description) setDescription(ytMeta.description);
        if (ytMeta.tags?.length) setTagsPreview(ytMeta.tags);
        setGeneratedThumbnail(ytMeta.thumbnail ? [ytMeta.thumbnail, ...thumbs] : thumbs);
      } else {
        setGeneratedThumbnail(thumbs);
      }
      setVideoFile(file);
      setPrevVideoFile(file);
      setVideoDuration(duration);
      // `fromStories` here is the value from the first render, before the ?from=
      // effect ran, so an import says which mode it wants explicitly. An imported
      // TikTok is sent as a Short before anyone measured it; if the file is longer
      // than a Short may be, it goes in as a normal video instead.
      let mode = ytMeta?.mode || (fromStories ? 'shorts' : 'longform');
      if (ytMeta?.mode === 'shorts' && duration > shortsMaxDurationSec(isProRef.current)) {
        mode = 'longform';
        setFromStories(false);
      }
      setVideoMode(mode);
    };

    // Check for file passed from StudioPage redirect (vertical short)
    if (window.__pwaSharedFile) {
      const file = window.__pwaSharedFile;
      delete window.__pwaSharedFile;
      processFile(file);
      return;
    }

    // OS share sheet (sw.js share target) and the OpenPods recording handoff both
    // park the file in this cache and land here with ?shared=true.
    if (new URLSearchParams(window.location.search).get('shared') === 'true' && typeof caches !== 'undefined') {
      sharedFileHandled.current = true; // before the await: a second mount must not take it too
      (async () => {
        try {
          const cache = await caches.open('share-target-cache');
          const res = await cache.match('/shared-video');
          if (!res) return;
          const blob = await res.blob();
          await cache.delete('/shared-video');
          const name = res.headers.get('X-File-Name') || 'shared-video.mp4';
          await processFile(
            new File([blob], name, { type: blob.type || res.headers.get('Content-Type') || 'video/mp4' }),
          );
        } catch (err) {
          console.error('Shared video pickup failed:', err);
        }
      })();
      return;
    }

    // Handle PWA file_handlers (editor "Open with" action)
    if ('launchQueue' in window) {
      window.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams.files?.length) return;
        const handle = launchParams.files[0];
        const file = await handle.getFile();
        processFile(file);
      });
    }
  }, []);

  useEffect(() => {
    const fetchCommunities = async () => {
      try {
        const response = await axios.post(getHiveUrl(), {
          jsonrpc: "2.0",
          method: "bridge.list_communities",
          params: { last: "", limit: 100 },
          id: 1,
        });
        setCommunitiesData(response.data.result || []);
      } catch (error) {
        console.error("Error fetching communities:", error);
      }
    };
    fetchCommunities();
  }, []);

  const handleAuthSuccess = () => {
    setIsOpenAuth(false);
  };

  const toggleUploadModalAuth = async () => {
    setIsOpenAuth(false);
    setIsVerifying(true);
    setTimeout(async () => {
      try {
        const hasAuth = await has3SpeakPostAuth(user);
        setIsVerifying(false);
        if (!hasAuth) {
          navigate('/new');
        }
      } catch (error) {
        console.error('Error checking auth:', error);
        setIsVerifying(false);
        navigate('/new');
      }
    }, 4000);
  };

  return (
    <>
      <div className="studio-main-container embed-wizard">
        <div className="studio-page-header">
          <h1>{fromStories ? t(isStory ? "upload.page.shareStory" : "upload.page.shareShort") : t("upload.page.shareVideo")}</h1>
        </div>
        {/* The stepper bar, the background upload card (shown after coming
            Back here while it keeps going) and the picker: EmbedVideoUploadStep1. */}
        <div className="studio-page-content">
          {/* Original content only (owner 2026-11-12): part of the status line
              in EmbedVideoUploadStep1 (UploadStatusLine). */}
          <EmbedVideoUploadStep1 />
        </div>
      </div>
      <VerifyAuthModal isOpen={isVerifying} />
    </>
  );
}

export default EmbedStudioPage;
