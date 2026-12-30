import React, { createContext, useContext, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { resolveSnapsContainer } from '../utils/snapsContainer';
import { creatorKey, getCreatorSettings, isUploadBlocked } from '../utils/creatorSettings';
import { useSupportBlock } from '../lib/supportBlockStore';
import { useNavigate } from 'react-router-dom';
import { toastIn } from '../utils/toast';
import { EMBED_UPLOAD_URL, EMBED_API_URL, EMBED_API_KEY, HIVE_API_URL, EMBED_DEBUG, CHECKER_API_KEY, ENABLE_SUBS } from '../utils/config';
import { uploadThumbnail } from '../utils/uploadThumbnail';
import { pickEmbedEndpoint } from '../utils/embedEndpoints';
import { reloadIfStale } from '../utils/checkLatestVersion';
import { uploadsPausedForMaintenance } from '../lib/uploadsPaused';
import { commentWithAioha, broadcastWithAioha, signMessageWithAioha, isLoggedIn, getCurrentProvider, Providers, broadcastViaThreespeak, KeyTypes } from '../hive-api/aioha';
import { hasThreespeakPostingAuth, addThreespeakToPostingAuth } from '../utils/postingAuthority';
import { proveScheduledPost, scheduledPostWriteError } from '../utils/scheduledPostProof';
import { useAppStore } from '../lib/store';
import { usePremiumStatus } from '../hooks/usePremiumStatus';
import { setChannelTrailer } from '../utils/channelTrailer';
import { syncVideoAdOptOut } from '../lib/advertiseData';
import { markImportPublished } from '../lib/youtubeImport';
import { sanitizeMusicCredits, soundAuthorsOf, soundCreditsMarkdown, primarySoundMetadata } from '../utils/soundCredits';
import { saveCaptionEdit } from '../lib/captionEdit';
import { registerCollab, collabWeight } from '../lib/collabs';
import { enforceLockedBeneficiaries, getLockedBeneficiaries, chargesEncoder, LOCKED_FUND_ACCOUNT, LOCKED_ENCODER_ACCOUNT } from '../utils/beneficiaries';
import { applyClipShare, streamClipMetadata } from '../lib/streamClips';
import { derivedSource, registerDerivedLater } from '../lib/derived';
import { remixChainAuthors, remixChainMarkdown } from '../utils/remixChain';
import { oaEnvelope, threespeakVideo, probeVideoOrientation, OA_ARTICLE, OA_MICROPOST, OA_COMMENT } from '../utils/openAttribute';
import axios from 'axios';
import { isWeakLinkForced } from '../utils/uploadFaults';
import { useTranslation } from 'react-i18next';
import { readAddToBlog, writeAddToBlog, reblogOp } from '../utils/addToBlog';
import { readContentLanguage, writeContentLanguage } from '../utils/contentLanguage';
import { clearDraft, defaultSubtitleLanguage, downloadSrt, draftKeyFor, linesForSaving, loadDraft, saveDraft, subtitleLanguage } from '../utils/authorSubtitles';
import { timelineMeta, applyTimelineToDescription } from '../utils/videoTimeline';
import { registerStory } from '../lib/stories';
import { dataUrlToBlob } from '../utils/videoThumbnails';
import { addToPlaylist } from '../utils/playlistOperations';
import { SERIES_APPEND_POSITION } from '../lib/series';
import { buildPollMeta, openPollFields, POLL_MIN_OPTIONS, POLL_MAX_OPTIONS } from '../lib/polls';

// The body of a story posted without a caption (see publishToEmbed).
const STORY_FALLBACK_CAPTION = 'My 24-hour story on 3Speak.';
import { withShortHeading, shortHeading } from '../utils/shortTitle';
import { uploadLimitFromAxios, uploadLimitError, uploadLimitMessage, isUploadLimitError, refreshUploadQuota, proPlansPath } from '../lib/uploadQuota';
import { publishLimitFromError, refreshPublishQuota } from '../lib/publishQuota';
import { earlyAccessBody, createOneTimeSale, savePaidPost } from '../lib/memberships';
import { withVideoOwnerProof, uploadProofMetadata, UPLOAD_PERMLINK } from '../utils/videoOwnerProof';
import { ideaTakeMarkdown } from '../lib/ideaShorts';

// Every toast from this module is headed "Upload"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Upload');

// Hosts that support TUS resume (tusd-backed). The legacy embed.3speak.tv origin
// does NOT — a leftover fingerprint there fails with "invalid or missing length
// value" — so cross-session resume must stay OFF for it.
const NON_RESUMABLE_UPLOAD_RX = /(^|\/\/)embed\.3speak\.tv\b/i;
function endpointSupportsResume(endpoint) {
  return !NON_RESUMABLE_UPLOAD_RX.test(endpoint || '');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// sleep(), but a tab coming back to the foreground cuts it short. Android Chrome
// suspends timers in background tabs, so a chunk that failed just before the user
// switched away would otherwise sit on a backoff that never fires: one real upload
// lost 23 minutes in a single gap that way, with zero requests reaching the server.
// Waking on visibilitychange turns that dead time back into a retry.
const sleepUntilVisible = (ms) => new Promise((resolve) => {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    try { document.removeEventListener('visibilitychange', onVis); } catch { /* ignore */ }
    resolve();
  };
  const onVis = () => { if (document.visibilityState === 'visible') finish(); };
  const timer = setTimeout(finish, ms);
  try { document.addEventListener('visibilitychange', onVis); } catch { /* ignore */ }
});

// Browser connection hint. On a thin/flaky/metered uplink we shrink to small
// SEQUENTIAL chunks: big parallel chunks contend for bandwidth and trip tusd's
// ~60s body-read timeout (the ERR_READ_TIMEOUT / ERR_UPLOAD_INTERRUPTED cascade
// that loses uploads on bad connections).
function getConnectionProfile() {
  // Test override (badadib only): the weak profile cannot be reached on a healthy
  // line, so without this the multi-worker path could only be exercised by
  // finding a genuinely bad mobile connection. See utils/uploadFaults.
  if (isWeakLinkForced()) return { weak: true, effectiveType: 'forced', forced: true };
  const c = (typeof navigator !== 'undefined' &&
    (navigator.connection || navigator.mozConnection || navigator.webkitConnection)) || null;
  // No Network Information API (Firefox/Safari) → we can't measure the link, so
  // be conservative and treat it as weak. Parallel multi-part uploads strand at
  // 0% on slow/flaky mobile links, and we'd rather a reliable sequential upload
  // than an aggressive one that never gets a byte through.
  if (!c) return { weak: true, effectiveType: 'unknown' };
  const et = String(c.effectiveType || '');
  const dl = Number(c.downlink);        // Mbps (optimistic estimate)
  const rtt = Number(c.rtt);            // ms
  // downlink/effectiveType read optimistically on mobile (a flaky 4G still says
  // "4g"), so lean toward "weak": anything below 4g, < 3 Mbps, high latency, or
  // Data Saver on.
  const weak =
    /(slow-2g|2g|3g)/i.test(et) ||
    (Number.isFinite(dl) && dl > 0 && dl < 3) ||
    (Number.isFinite(rtt) && rtt > 400) ||
    !!c.saveData;
  return { weak, effectiveType: et, downlink: dl, rtt, saveData: !!c.saveData };
}

const EmbedUploadContext = createContext(null);

export function useEmbedUpload() {
  const ctx = useContext(EmbedUploadContext);
  if (!ctx) throw new Error('useEmbedUpload must be used within EmbedUploadProvider');
  return ctx;
}

export function EmbedUploadProvider({ children }) {
  const { t, i18n } = useTranslation();
  const { user, incubationHandle } = useAppStore();
  // Who the uploaded ASSET belongs to.
  //
  // embed-video keys assets by a plain owner string and creates the row from it
  // on first upload — it never checks the name against Hive — so an incubating
  // user can own assets under their handle. Graduation rewrites these to the
  // real account (see /backfill/claim-assets).
  //
  // Deliberately NOT used for `username:` below: those feed beneficiary and Pro
  // calculations, which are Hive payout concepts. A post with no payout has no
  // beneficiaries, and passing a handle there would invent a payee.
  const assetOwner = user || incubationHandle;
  const navigate = useNavigate();
  // Pro subscribers skip the threespeakfund 10% — their sub fee
  // covers what that split normally funds. Remix attribution to the
  // original creator stays for both tiers (handled in the publish path).
  const premiumStatus = usePremiumStatus(user);
  const isPremium = !!premiumStatus?.premium;

  // Step tracking
  // 🔧 TEMPORARY DEV HACK — remove before this ships.
  // `?devstep=3` drops straight onto the details/description step so the form
  // can be styled without clicking through upload and thumbnail every reload.
  // Nothing is uploaded, so publishing from a jumped-to step will not work.
  const [step, setStep] = useState(() => {
    if (typeof window === 'undefined') return 1;
    const forced = parseInt(new URLSearchParams(window.location.search).get('devstep') || '', 10);
    if (Number.isInteger(forced) && forced >= 1 && forced <= 5) {
      console.warn(`[dev] jumping to wizard step ${forced} via ?devstep — remove this hack before release`);
      return forced;
    }
    return 1;
  });

  // Video file state
  const [videoFile, setVideoFile] = useState(null);
  const [prevVideoFile, setPrevVideoFile] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);
  // Which studio mode the currently-selected video was picked under: 'shorts' | 'longform' | null.
  // Used to clear a stale selection when the studio is reopened in the other mode.
  const [videoMode, setVideoMode] = useState(null);

  // Thumbnail state
  const [generatedThumbnail, setGeneratedThumbnail] = useState([]);
  const [selectedThumbnail, setSelectedThumbnail] = useState(null);
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(null);
  // The thumbnail step's choice and the editor's design, kept here so Back from
  // Details finds them as they were: { src, edit, active, plainSrc } (see
  // EmbedThumbnail.jsx; `edit` as in embed-studio/thumbnail-editor/editState.js).
  // `editedThumbnail` is the thumbnail in use as a data URL, for the posters on
  // later steps; `thumbnailFile` is the same image as a Blob.
  const [thumbnailDesign, setThumbnailDesign] = useState(null);
  const [editedThumbnail, setEditedThumbnail] = useState(null);
  // Pictures added on the thumbnail step beside the generated frames:
  // [{ src, kind: 'custom' | 'picked' }] (an uploaded image / a frame picked
  // from the video).
  const [thumbnailExtras, setThumbnailExtras] = useState([]);
  // The quick story flow skips the thumbnail step: the first generated frame is
  // the cover. False when there is no frame, so the caller can fall back to the step.
  const pickFirstThumbnail = useCallback((thumbs) => {
    const first = thumbs?.[0];
    if (!first) return false;
    setSelectedIndex(0);
    setSelectedThumbnail(first);
    setThumbnailFile(dataUrlToBlob(first));
    setThumbnailDesign(null);
    setEditedThumbnail(null);
    return true;
  }, []);

  // Details state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInputValue, setTagsInputValue] = useState('');
  const [tagsPreview, setTagsPreview] = useState([]);
  const [community, setCommunity] = useState('hive-181335');
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [declineRewards, SetDeclineRewards] = useState(false);
  const [rewardPowerup, setRewardPowerup] = useState(false);
  const [isNsfw, setIsNsfw] = useState(false);
  // The language spoken in the video (utils/contentLanguage.js), remembered.
  const [contentLanguage, setContentLanguageState] = useState(readContentLanguage);
  const setContentLanguage = useCallback((code) => { setContentLanguageState(code); writeContentLanguage(code); }, []);
  // "Add to my blog" (utils/addToBlog.js): reblog a regular video right after
  // publishing so it reaches the creator's blog and followers' feeds. Never
  // for shorts, which are replies, not posts. On by default, remembered.
  const [addToBlog, setAddToBlogState] = useState(readAddToBlog);
  const setAddToBlog = useCallback((on) => { setAddToBlogState(on); writeAddToBlog(on); }, []);
  // Per-video ad opt-out. Only offered to creators whose account-level setting
  // carries ads; written into the post itself, see the publish path below.
  const [videoAdsEnabled, setVideoAdsEnabled] = useState(true);
  // Video rolls on THIS video (banners and tickers stay when off).
  const [videoRollsEnabled, setVideoRollsEnabled] = useState(true);
  // "Mark as channel trailer" — pinned to the creator's profile after publish.
  const [isChannelTrailer, setIsChannelTrailer] = useState(false);
  // Collab post (lib/collabs.js): { account, split } or null. Regular videos by
  // a Hive account only; the co-creator gets an invite on the checker.
  const [collaborator, setCollaborator] = useState(null);
  // A live-stream clip posted as a Short (lib/streamClips.js): { room, host,
  // clipper, offsetSec, share } or null. `share` is the other side's locked split.
  const [streamClip, setStreamClip] = useState(null);
  // A Story or Short teasing one of the creator's videos or premieres
  // (`?teaser=author/permlink`, "Tease as Story" on the watch page): { author, permlink } or null.
  const [teaserOf, setTeaserOf] = useState(null);
  // A Short answering an idea short ("Share your take", `?idea=<id>`): { id, title }
  // or null. The post ends with a link back to the idea (lib/ideaShorts.js).
  const [ideaOf, setIdeaOf] = useState(null);
  // The piece of the source a clip or remix was opened on in the editor
  // ({ start, end } seconds), for its 3speak.source (and "Part 2 of 4" order).
  const [sourceRange, setSourceRange] = useState(null);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  // "List as a premiere" (opt-in, scheduled posts only): a public countdown page
  // with Notify me, and a shared start with a live chat (checker routes/premieres.js).
  const [isPremiere, setIsPremiere] = useState(false);
  // "Save as draft": the post is built and kept on the checker without a time
  // (utils/scheduledPosts.js drafts) instead of going out; published later from
  // the studio's Drafts. Exclusive with a schedule.
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  // A Short's series (lib/series.js): the playlist it is added to as the next part.
  const [seriesId, setSeriesId] = useState('');
  // A poll on the video or Short (lib/polls.js): its own question, 2 to 4
  // options and how many days it runs. Off until the creator adds one.
  const [pollOn, setPollOn] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollDays, setPollDays] = useState(1);

  // Community data
  const [communitiesData, setCommunitiesData] = useState([]);

  // Modal state
  const [isOpen, setIsOpen] = useState(false);
  const [benficaryOpen, setBeneficiaryOpen] = useState(false);
  const [BeneficiaryList, setBeneficiaryList] = useState([]);
  // Initial UI list — show the locked threespeakfund (10%) + encoder.pay (1%)
  // splits only for non-premium users. Both are locked: the modal renders
  // them without a delete control and won't let them drop below minPercent.
  // Premium users (or remix flows) get an updated list pushed in by the
  // relevant pre-fill code paths.
  const [list, setList] = useState([
    { account: LOCKED_FUND_ACCOUNT, percent: 10, locked: true, minPercent: 10 },
    { account: LOCKED_ENCODER_ACCOUNT, percent: 1, locked: true, minPercent: 1 },
  ]);
  const [remaingPercent, setRemaingPercent] = useState(89);

  // Premium status lands asynchronously (1 network call). When it flips
  // to true we drop the locked threespeakfund row (and the encoder.pay row,
  // UNLESS this Pro holder is grandfathered into still paying it) from the
  // UI so it matches what the publish path actually broadcasts. Guarded by a
  // ref so it prunes exactly once even if the effect re-runs. Non-Pro stays.
  const prunedLockedRef = useRef(false);
  useEffect(() => {
    if (!isPremium || prunedLockedRef.current) return;
    prunedLockedRef.current = true;
    const keepEncoder = chargesEncoder({ isPremium, username: user, includeEncoder: true });
    setList((prev) => prev.filter(
      (b) => b.account !== LOCKED_FUND_ACCOUNT
        && (keepEncoder || b.account !== LOCKED_ENCODER_ACCOUNT),
    ));
    // Always reclaim the 10% fund; reclaim the 1% encoder only when dropped.
    setRemaingPercent((prev) => Math.min(100, prev + (keepEncoder ? 10 : 11)));
  }, [isPremium, user]);

  // Entry origin (stories → "Share a Short", default → "Share a Video")
  const [fromStories, setFromStories] = useState(false);
  // A 24h story (share menu → Story, `?from=story`). Always a short too, so every
  // `fromStories` branch applies; this only adds the story flag on publish.
  const [isStory, setIsStory] = useState(false);
  // 🔐 Gated (paid) upload. Only offered to 3Speak Pro users, and only ever
  // honoured because the embed backend re-checks Pro status when it mints the
  // upload token — this flag is a UI intent, not an authorisation.
  const [gated, setGated] = useState(false);
  // 🔐 Named accounts that may watch a gated video without 3Speak Pro. Sent with
  // the upload token, stored server-side, and deliberately NOT written into the
  // Hive post: post metadata is public and permanent, so an on-chain list would
  // publish who the video was sent to, forever.
  const [gatedAllowlist, setGatedAllowlist] = useState([]);
  // 🔐 Early access: members watch first, everyone from this date (ISO, or ''
  // for members-only for good). Sent as `public_at` with the upload token and
  // the finalize call; embedvideos registers it with the gate.
  const [gatedPublicAt, setGatedPublicAt] = useState('');
  // A members-only Story: only the channel's members see it in the Stories row.
  // The post's own `3speak.membersOnly` flag, which the checker reads back.
  const [storyMembersOnly, setStoryMembersOnly] = useState(false);
  // 🔐 "Allow one-time payment" on a members-only video: anyone may unlock this
  // one post for a price. { on, asset: 'hbd'|'hive'|'3sp', price }. The creator
  // signs the subs offer right after the post is out (lib/memberships.js).
  const [postOneTime, setPostOneTime] = useState({ on: false, asset: 'hbd', price: '' });

  // Original video attribution (for remix/clip)
  const [originalAuthor, setOriginalAuthor] = useState(null);
  const [originalPermlink, setOriginalPermlink] = useState(null);
  const [originalShortPermlink, setOriginalShortPermlink] = useState(null);
  // The whole remix chain, source first (utils/remixChain.js): every author
  // gets a split, the earlier videos are linked in the body
  const [remixChain, setRemixChain] = useState([]);

  // Songs from the shorts editor's music library (credited in the body, shown
  // in the soundtrack ticker, 3Speak sound creators get a locked split)
  const [musicCredits, setMusicCreditsRaw] = useState([]);
  const setMusicCredits = useCallback((raw) => setMusicCreditsRaw(sanitizeMusicCredits(raw)), []);
  // The shorts editor's auto captions ({ language, cues, burnedIn }, already
  // checked: utils/editorSubtitles.js), saved as the Short's subtitles once it is published
  const [editorSubtitles, setEditorSubtitles] = useState(null);

  // 💬 The creator's own subtitles (videos and Shorts, embed-studio/EmbedSubtitles.jsx).
  // The language is null until picked, and follows the spoken language picked
  // on Details until then. Kept in this browser per file until the video is
  // published (utils/authorSubtitles drafts), then saved as the video's
  // subtitles in that language, the one the generator translates from.
  const [authorSubtitleLines, setAuthorSubtitleLinesRaw] = useState([]);
  const [authorSubtitleLangPicked, setAuthorSubtitleLang] = useState(null);
  const [authorSubtitlesRestored, setAuthorSubtitlesRestored] = useState(false);
  // Only an edit writes the draft: a freshly picked file must not wipe the one kept for it.
  const subtitlesTouchedRef = useRef(false);
  const setAuthorSubtitleLines = useCallback((lines) => {
    subtitlesTouchedRef.current = true;
    setAuthorSubtitleLinesRaw(Array.isArray(lines) ? lines : []);
  }, []);
  const authorSubtitles = useMemo(() => ({
    lines: authorSubtitleLines,
    lang: subtitleLanguage(authorSubtitleLangPicked) || defaultSubtitleLanguage(contentLanguage, i18n?.language),
  }), [authorSubtitleLines, authorSubtitleLangPicked, contentLanguage, i18n?.language]);
  const subtitleDraftKey = useMemo(() => draftKeyFor(prevVideoFile || videoFile), [prevVideoFile, videoFile]);
  // The same file picked again (after a reload or a crash): the lines written for it come back.
  useEffect(() => {
    const kept = loadDraft(subtitleDraftKey);
    if (!kept) return;
    subtitlesTouchedRef.current = false;
    setAuthorSubtitleLinesRaw(kept.lines);
    if (kept.lang) setAuthorSubtitleLang(kept.lang);
    setAuthorSubtitlesRestored(true);
  }, [subtitleDraftKey]);
  useEffect(() => {
    if (!subtitleDraftKey || !subtitlesTouchedRef.current) return undefined;
    const id = setTimeout(() => saveDraft(subtitleDraftKey, authorSubtitles), 400);
    return () => clearTimeout(id);
  }, [subtitleDraftKey, authorSubtitles]);

  // Reusable flag (allow others to remix/clip this video)
  const [reusable, setReusable] = useState(true);

  // ⏱️ Timeline step (long-form only): chapters + link toasters. Editing arrays,
  // items carry an `_k` key; utils/videoTimeline normalises them on publish.
  // `timelineSeeded` = the chapters were already prefilled from the description
  // once, so clearing them in the editor is not undone by the next visit.
  const [chapters, setChapters] = useState([]);
  const [timelineLinks, setTimelineLinks] = useState([]);
  const [timelineSeeded, setTimelineSeeded] = useState(false);

  // Publish state
  const [uploading, setUploading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  // Structured detail for the progress bar's diagnostics line. The percentage
  // alone cannot distinguish "slow" from "wedged", which is the whole problem
  // with an upload that sits at 0%: the user needs to see WHICH method is in
  // play, WHAT it is waiting on, and whether bytes are actually moving.
  //   method:  'resumable' (TUS) | 'reliable' (chunked fallback)
  //   phase:   short human label for the current step
  //   sent/total, chunksDone/chunksTotal: byte + chunk counters (may be absent)
  //   attempt/attempts: retry position, when retrying
  //   chunkBytes/workers: the settled transport shape
  //   probeBps: measured uplink, 0 when the probe could not get through
  //   link/linkDown/linkRtt/saveData: what the browser claims about the link
  //   retries/lastError/lastStatus: cumulative failures and the most recent one
  //   fileBytes/startedAt: for a screenshot to be readable without other context
  const [uploadDetail, setUploadDetail] = useState(null);
  const patchUploadDetail = useCallback((patch) => {
    setUploadDetail((prev) => ({ ...(prev || {}), ...patch }));
  }, []);
  const [statusMessages, setStatusMessages] = useState([]);
  const [embedUrl, setEmbedUrl] = useState('');
  // ⏳ The free plan's daily limit, as the embed API last refused it
  // (lib/uploadQuota.js parseUploadLimit): { code, kind, limit, used, nextAt },
  // or null. Shown beside the picker; cleared with the video.
  const [uploadLimit, setUploadLimit] = useState(null);
  // Hive permlink of the just-published post — used by the success screen to
  // offer promotion of the new video.
  const [publishedPermlink, setPublishedPermlink] = useState('');
  // ▶️ Set when the video came from the importer (/import):
  // { id: "<youtube id>" | "tiktok:<id>" | "instagram:<shortcode>", platform, url }. On publish it goes into
  // the post's json_metadata (imported_from) and is reported to our API, so the
  // import grid can mark it as already on 3Speak.
  const [importSource, setImportSource] = useState(null);

  // Prefilled state — set when arriving from an external upload (e.g. Hangouts
  // server-side recording) that already pushed a video to the embed service.
  // When prefilled, the publish flow skips the TUS upload and goes straight to
  // thumbnail + Hive post + link, using the captured embed URL.
  const [prefilled, setPrefilled] = useState(false);
  const [prefilledPermlink, setPrefilledPermlink] = useState('');
  const [prefilledOwner, setPrefilledOwner] = useState('');
  const [prefilledEmbedUrl, setPrefilledEmbedUrl] = useState('');

  const setPrefilledFromQuery = ({ permlink, owner, embedUrl: url }) => {
    setPrefilled(true);
    setPrefilledPermlink(permlink || '');
    setPrefilledOwner(owner || '');
    setPrefilledEmbedUrl(url || '');
    setEmbedUrl(url || '');
  };

  const tusUploadRef = useRef(null);
  // In-flight chunked-upload XHRs (there can be several in parallel), so an
  // explicit reset can abort them — tusUploadRef only tracks the TUS upload.
  const uploadXhrsRef = useRef(new Set());
  // Once PATCH is detected blocked this session, stick to the chunked fallback
  // for every subsequent attempt instead of re-probing TUS each time.
  const sessionForcedReliableRef = useRef(false);
  // The file the user explicitly cancelled. startEarlyUpload refuses to restart
  // this exact File, so cancelling actually stops instead of being undone by the
  // details-step effect on its next run.
  const cancelledFileRef = useRef(null);
  // The file the daily limit refused. Like a cancel, the background upload does
  // not start it again by itself (each try would only be refused again); an
  // explicit publish still asks the server once more.
  const limitedFileRef = useRef(null);

  // Early/background video upload — the TUS upload starts while the user is still
  // on the "Add details" step (instead of only at final publish), so by the time
  // they finish the video is usually already up. State drives the progress bar;
  // refs hold the captured URL + in-flight promise so publishToEmbed can reuse
  // (and await) it without stale-closure issues.
  // videoUploadStatus: 'idle' | 'uploading' | 'done' | 'error'
  const [videoUploadStatus, setVideoUploadStatus] = useState('idle');
  // The embed host chosen for the current upload (reactive copy of
  // chosenEmbedBaseRef, for display under the progress bar).
  const [selectedEndpoint, setSelectedEndpoint] = useState('');
  const earlyEmbedUrlRef = useRef('');
  // 🔐 Deferred encoding. The embed backend can hold the encode until publish so
  // the gated choice can still be made after the upload has started — which it
  // must be, because the upload begins the moment this step opens and the gated
  // toggle lives on that very screen. Absent on an instance that predates it,
  // in which case gating still has to be settled before the first byte.
  //
  // The deferral is deliberately NOT held in a ref. It used to be, and because
  // one slot was shared by all three upload paths, an attempt started while an
  // earlier one was still running would overwrite it — publish then commissioned
  // the encode against the abandoned permlink and got a 409, while the upload
  // that actually landed sat pinned at awaiting_encode and never encoded. It now
  // travels as a value, returned by each uploader with the URL it produced.
  const earlyUploadPromiseRef = useRef(null);
  // The deferral belonging to the background upload specifically, so publish can
  // still find it when the upload finished before the user pressed the button.
  const earlyDeferralRef = useRef(null);
  const earlyUploadStartedRef = useRef(false);
  const earlyUploadedFileRef = useRef(null); // which file the background upload used
  // Bumped by every start and reset: a background attempt that is no longer the
  // latest (the video was replaced or the upload cancelled) must not write its
  // late success or failure into the state the newer attempt now owns.
  const earlyAttemptRef = useRef(0);
  // The embed server chosen for this upload. Sticky for the whole lifecycle so
  // the post-upload /video/*/hive + /thumbnail writes hit the same host as the
  // bytes (works whether or not the servers share a MongoDB).
  const chosenEmbedBaseRef = useRef('');

  // A 429 `daily_upload_limit` from an upload-token mint, as an Error whose
  // message the creator can read; null for any other failure. Every upload path
  // calls this before deciding what a failed mint means: the limit is final, it
  // must never fall through to another transport or to the API-key upload.
  const limitErrorFrom = useCallback((err) => {
    const info = uploadLimitFromAxios(err, fromStories ? 'short' : 'video');
    return info ? uploadLimitError(info, uploadLimitMessage(t, info, i18n?.language)) : null;
  }, [fromStories, t, i18n]);

  // Say a limit refusal where the creator is looking, with the way out (Pro).
  const reportUploadLimit = useCallback((err) => {
    setUploadLimit(err.limit);
    refreshUploadQuota();
    toast.error(err.message, ENABLE_SUBS && user
      ? { action: { label: t('uploadLimits.goPro'), onClick: () => navigate(proPlansPath(user)) } }
      : undefined);
  }, [navigate, user, t]);

  const addMessage = (msg, type = 'info') => {
    setStatusMessages(prev => [...prev, {
      time: new Date().toLocaleTimeString(),
      message: msg,
      type,
    }]);
  };

  // Clear only the selected video + its derived thumbnails (not the whole form).
  // Used when the studio is reopened in a different mode than the video was picked in.
  const clearVideoSelection = () => {
    setVideoFile(null);
    setPrevVideoFile(null);
    setVideoDuration(0);
    setGeneratedThumbnail([]);
    setSelectedThumbnail(null);
    setThumbnailFile(null);
    setSelectedIndex(null);
    setThumbnailDesign(null);
    setEditedThumbnail(null);
    setThumbnailExtras([]);
    setVideoMode(null);
    // Times belong to the video they were set against.
    setChapters([]);
    setTimelineLinks([]);
    setTimelineSeeded(false);
    // A stream clip's share (usePostClipAsShort) belongs to that clip: another
    // video drops it and its locked row. The fund and encoder rows stay.
    const clipShare = streamClip?.share;
    if (clipShare?.account) {
      const isClipRow = (b) => b.locked && b.account === clipShare.account
        && b.account !== LOCKED_FUND_ACCOUNT && b.account !== LOCKED_ENCODER_ACCOUNT;
      const dropped = list.filter(isClipRow).reduce((sum, b) => sum + (Number(b.percent) || 0), 0);
      if (dropped) {
        setList(list.filter((b) => !isClipRow(b)));
        setRemaingPercent((prev) => prev + dropped);
      }
    }
    setStreamClip(null);
    setUploadLimit(null);
    resetEarlyUpload();
  };

  const resetUploadState = () => {
    // Abort any in-progress TUS upload and clear cached fingerprints
    if (tusUploadRef.current) {
      try { tusUploadRef.current.abort(); } catch { }
      tusUploadRef.current = null;
    }
    // Clear TUS fingerprints from localStorage to prevent resume of old uploads
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('tus::')) localStorage.removeItem(key);
      });
    } catch { }

    setStep(1);
    setVideoFile(null);
    setPrevVideoFile(null);
    setVideoDuration(0);
    setGeneratedThumbnail([]);
    setSelectedThumbnail(null);
    setThumbnailFile(null);
    setSelectedIndex(null);
    setThumbnailDesign(null);
    setEditedThumbnail(null);
    setThumbnailExtras([]);
    setVideoMode(null);
    setTitle('');
    setDescription('');
    setTagsInputValue('');
    setTagsPreview([]);
    setCommunity('hive-181335');
    setBeneficiaries([]);
    setIsNsfw(false);
    setVideoAdsEnabled(true);
    setVideoRollsEnabled(true);
    setIsChannelTrailer(false);
    setCollaborator(null);
    setStreamClip(null);
    setTeaserOf(null);
    setIdeaOf(null);
    setSourceRange(null);
    SetDeclineRewards(false);
    setRewardPowerup(false);
    setIsScheduled(false);
    setSaveAsDraft(false);
    setSeriesId('');
    setPollOn(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollDays(1);
    setScheduleDateTime('');
    setIsPremiere(false);
    setFromStories(false);
    setIsStory(false);
    setStoryMembersOnly(false);
    setGatedPublicAt('');
    setPostOneTime({ on: false, asset: 'hbd', price: '' });
    setOriginalAuthor(null);
    setOriginalPermlink(null);
    setOriginalShortPermlink(null);
    setRemixChain([]);
    setMusicCreditsRaw([]);
    setEditorSubtitles(null);
    subtitlesTouchedRef.current = false;
    setAuthorSubtitleLinesRaw([]);
    setAuthorSubtitleLang(null);
    setAuthorSubtitlesRestored(false);
    setReusable(true);
    setChapters([]);
    setTimelineLinks([]);
    setTimelineSeeded(false);
    setUploading(false);
    setCompleted(false);
    setUploadProgress(0);
    setStatusText('');
    setUploadDetail(null);
    setStatusMessages([]);
    setEmbedUrl('');
    setPublishedPermlink('');
    setImportSource(null);
    setBeneficiaryList([]);
    // Re-seed the LOCKED rows instead of emptying the list. Emptying left a
    // non-Pro user looking like they had no splits at all after their first
    // upload (this reset runs on re-entering the studio once one completed),
    // while the publish path went on applying them — the UI just stopped
    // saying so. Seeded from the CURRENT Pro status, so Pro still gets none.
    const lockedOnReset = getLockedBeneficiaries({
      isPremium,
      username: user,
      includeEncoder: true,
    });
    setList(lockedOnReset);
    setRemaingPercent(100 - lockedOnReset.reduce((sum, b) => sum + b.percent, 0));
    setPrefilled(false);
    setPrefilledPermlink('');
    setPrefilledOwner('');
    setPrefilledEmbedUrl('');
    setUploadLimit(null);
    resetEarlyUpload();
  };

  // Forget any background upload so a newly-selected/replaced video re-uploads.
  // This is an EXPLICIT user reset (Replace Video / pick another), so it must
  // also discard any resumable state — terminate the partial on the server and
  // clear stored TUS fingerprints — otherwise re-picking the same file would
  // silently resume when the user wanted a clean start. (A crash/reload, by
  // contrast, leaves the fingerprint in place so resume still works there.)
  const resetEarlyUpload = useCallback(() => {
    if (tusUploadRef.current) {
      // abort(true) sends a DELETE to terminate the upload + drops its fingerprint.
      try { Promise.resolve(tusUploadRef.current.abort(true)).catch(() => {}); } catch { /* ignore */ }
      tusUploadRef.current = null;
    }
    // Abort any in-flight chunked-upload requests too.
    if (uploadXhrsRef.current.size) {
      for (const xhr of uploadXhrsRef.current) { try { xhr.abort(); } catch { /* ignore */ } }
      uploadXhrsRef.current.clear();
    }
    // Belt-and-suspenders: clear any leftover resume state synchronously so the
    // next selection can't resume a stale partial (only one upload at a time).
    // `chunked::` is the fallback's equivalent of a TUS fingerprint — it was
    // missing here, so replacing a video silently resumed the old chunk session
    // against the new selection instead of starting clean.
    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('tus::') || key.startsWith('chunked::')) localStorage.removeItem(key);
      });
    } catch { /* ignore */ }
    earlyAttemptRef.current += 1;
    earlyEmbedUrlRef.current = '';
    earlyUploadPromiseRef.current = null;
    earlyDeferralRef.current = null;
    earlyUploadStartedRef.current = false;
    earlyUploadedFileRef.current = null;
    chosenEmbedBaseRef.current = '';
    setSelectedEndpoint('');
    setVideoUploadStatus('idle');
  }, []);

  // The user's way out of a background upload that is going nowhere. Until this
  // existed the progress bar was display-only: an upload that could not move a
  // byte retried silently and forever, with nothing on screen to stop it.
  //
  // Everything resetEarlyUpload does, plus clearing the readout and remembering
  // WHICH file was cancelled, so the details-step effect does not simply start it
  // again on its next run. Pressing publish still re-runs the upload inline, so
  // cancelling stops the background attempt without stranding the video.
  const cancelEarlyUpload = useCallback(() => {
    cancelledFileRef.current = videoFile || null;
    sessionForcedReliableRef.current = false;
    resetEarlyUpload();
    setUploadProgress(0);
    setStatusText('');
    setUploadDetail(null);
    toast.message(t('upload.progress.cancelled'));
  }, [videoFile, resetEarlyUpload, t]);

  // The raw TUS upload of `videoFile` to the embed service. Shared by the
  // background (early) upload and the publish fallback. `uploadEndpoint` is the
  // chosen server's /uploads URL (defaults to the single configured host).
  // Returns the embed URL.
  /**
   * Record whether this upload's encode was deferred.
   *
   * A backend that supports it echoes `defer_encode: true` and hands back a
   * finalize token; one that does not simply omits both, and the gated decision
   * stays frozen at whatever the token was minted with. Publishing checks this,
   * so the difference surfaces as a refusal rather than as a supporters-only
   * video quietly going out in the clear.
   */
  const captureDeferral = useCallback((data) => {
    const deferred = data?.defer_encode === true && !!data?.finalize_token;
    return {
      finalizeToken: deferred ? data.finalize_token : null,
      permlink: deferred ? (data.permlink || '') : '',
      gated: data?.gated === true,
    };
  }, []);

  const runTusUpload = useCallback(async (generatedPermlink, uploadEndpoint = EMBED_UPLOAD_URL) => {
    // The TUS client (~80 KB) is only fetched once someone really uploads, not
    // with the first page every visitor loads.
    const tus = await import('tus-js-client');
    // Clear stale TUS fingerprints — embed.3speak.tv can't resume, so a leftover
    // fingerprint causes "invalid or missing length value" errors.
    try {
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('tus::') && key.includes('embed.3speak.tv')) {
          localStorage.removeItem(key);
        }
      });
    } catch { /* ignore */ }

    // Mint an upload token so this upload can defer its encode.
    //
    // The API-key path cannot defer: deferring is a signed claim, because the
    // embed API key ships inside this bundle and an API-key caller must not be
    // able to park uploads with no encode. Without a token here, TUS — the
    // default path for almost every upload — would queue the encode as soon as
    // the bytes land, and the gated toggle on the details step would already be
    // too late.
    //
    // Minted against the host that will receive the upload, not the configured
    // API base: the two can be different deployments with different signing
    // keys. A failure here is not fatal, it just means no deferral, and publish
    // refuses rather than guessing if gating was wanted.
    const tokenBase = uploadEndpoint.replace(/\/uploads\/?$/, '').replace(/\/+$/, '');
    let tusToken = null;
    let tokenEmbedUrl = '';
    // Assigned on both the success and the mint-failure path below.
    let deferral;
    try {
      // The owner's proof for an upload in their name (utils/videoOwnerProof.js).
      const tokenRes = await axios.post(
        `${tokenBase}/uploads/token`,
        await withVideoOwnerProof({
          owner: assetOwner,
          frontend_app: '3speak-tv',
          short: !!fromStories,
          gated: !!gated,
          defer_encode: true,
          ...(gated && gatedAllowlist.length ? { allowlist: gatedAllowlist } : {}), ...earlyAccessBody(gated, gatedPublicAt),
        }, 'upload', assetOwner, UPLOAD_PERMLINK, { establish: true }),
        { headers: { 'X-API-Key': EMBED_API_KEY, 'Content-Type': 'application/json' } },
      );
      deferral = captureDeferral(tokenRes.data);
      tusToken = tokenRes.data?.token || null;
      tokenEmbedUrl = tokenRes.data?.embed_url || '';
    } catch (tokenErr) {
      // 🚨 Over the free plan's daily limit: stop. The API-key fallback below
      // would carry the same video past the limit the server just refused.
      const limitErr = limitErrorFrom(tokenErr);
      if (limitErr) throw limitErr;
      console.warn('Upload token mint failed — falling back to API-key upload (no deferral)', tokenErr);
      deferral = captureDeferral(null);
    }

    const MB = 1024 * 1024;
    const sizeBytes = videoFile.size || 0;
    const conn = getConnectionProfile();
    // chunkSize is a RETRY UNIT, not a throughput knob. tus re-sends the whole
    // chunk from the server's offset on every retry, so the unit is what a flaky
    // link has to carry in one unbroken request — and the LAST chunk is the one
    // that decides whether the upload finishes at all. A 636MB upload sized from
    // navigator.connection ("4g dl10") took 16MB chunks, reached 97.8%, then spent
    // ten minutes re-sending the same final 14MB chunk and never landed it.
    //
    // So do NOT size this from navigator.connection. That API reports
    // optimistically on mobile — a dying carrier link still answers "4g", and the
    // same phone reported dl0.05 and dl10 on two attempts minutes apart. This is
    // the same trap the chunked tier was taken off in 1.78.51; the weak hint now
    // only decides whether we open a second stream, never how big a bite we take.
    // 4MB is the largest unit that still re-sends cheaply on a bad link, and it
    // is bounded by the uplink, not by us: throughput comes from the pipe.
    const chunkSize = 4 * MB;
    // Parallel multi-part uploads split the uplink N ways and each part is a
    // separate upload that can strand — great on a fat pipe, fragile otherwise.
    // Cap at 2 and only where there is real work to split.
    const parallelUploads = (!conn.weak && sizeBytes > 50 * MB) ? 2 : 1;
    patchUploadDetail({ chunkBytes: chunkSize, workers: parallelUploads });

    // Cross-session resume only on tusd-backed hosts (see endpointSupportsResume).
    const resumable = endpointSupportsResume(uploadEndpoint);

    let capturedEmbedUrl = tokenEmbedUrl;
    let resolveDone, rejectDone;
    const done = new Promise((resolve, reject) => { resolveDone = resolve; rejectDone = reject; });

    // PATCH-blocked detector. The failure signature we're catching is: create
    // (POST) + HEAD succeed, but not a single PATCH is acknowledged — the server
    // offset never advances (some carriers/WebViews drop the PATCH method or its
    // application/offset+octet-stream body). If no chunk is server-acked within
    // WATCHDOG_MS, we abort and let the caller fall back to the chunked path.
    // A false positive is cheap: the chunked fallback is also resumable.
    const WATCHDOG_MS = 15000;
    let firstAck = false;
    // Server-confirmed offset per PARTIAL upload, keyed by that partial's own URL.
    // tus fires onChunkComplete on each partial with no way to tell them apart, so
    // summing there is impossible and the old code just showed whichever partial
    // reported last AS IF it were the whole upload: a 636MB upload that genuinely
    // had 652,084,181 bytes on the server displayed "304 MB confirmed" — the exact
    // number that makes a healthy upload look like it lost half its data. The
    // request URL is the identity the callback lacks.
    const ackedByPart = new Map();
    const totalAcked = () => {
      let sum = 0;
      for (const v of ackedByPart.values()) sum += v;
      return Math.min(sum, videoFile.size || sum);
    };
    let watchdog = setTimeout(() => {
      if (!firstAck) {
        try { upload.abort(); } catch { /* ignore */ }
        rejectDone(Object.assign(new Error(t('upload.errors.patchBlocked')), { code: 'PATCH_BLOCKED' }));
      }
    }, WATCHDOG_MS);
    const clearWatchdog = () => { if (watchdog) { clearTimeout(watchdog); watchdog = null; } };

    const proofMeta = tusToken ? {} : await uploadProofMetadata(assetOwner, { establish: true });
    const upload = new tus.Upload(videoFile, {
      endpoint: uploadEndpoint,
      chunkSize,
      parallelUploads,
      // ~2 min of backoff so transient drops recover instead of hard-failing.
      // Each retry HEADs the upload and continues from the server's offset.
      retryDelays: [0, 3000, 5000, 10000, 20000, 30000, 60000],
      storeFingerprintForResuming: resumable,
      removeFingerprintOnSuccess: true,
      // Retry network drops + the transient 5xx tusd returns for stalled/
      // interrupted bodies (ERR_READ_TIMEOUT / EOF / lock); never retry auth/4xx.
      onShouldRetry: (err) => {
        const status = err?.originalResponse?.getStatus?.() ?? 0;
        const willRetry = status === 0 || status === 409 || status === 423 ||
          status === 429 || status >= 500;
        if (willRetry) setStatusText(t('upload.progress.connectionUnstable'));
        return willRetry;
      },
      headers: tusToken
        // Never both: the server checks X-API-Key first and would ignore the
        // token, losing the deferral along with it.
        ? { Authorization: `Bearer ${tusToken}` }
        : { ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}) },
      metadata: {
        filename: videoFile.name,
        filetype: videoFile.type,
        frontend_app: '3speak-tv',
        owner: assetOwner,
        // With the app key (no token), the owner's proof rides in the metadata.
        ...proofMeta,
        short: fromStories ? 'true' : 'false',
        duration: String(Math.round(videoDuration)),
        ...(generatedPermlink ? { permlink: generatedPermlink } : {}),
      },
      onError: (err) => {
        clearWatchdog();
        console.error('TUS upload error:', err);
        rejectDone(err);
      },
      // Fires when the server ACKNOWLEDGES received bytes (bytesAccepted) — the
      // reliable "a PATCH actually landed" signal. onProgress alone isn't enough:
      // it reflects bytes the browser pushed into the socket, which a proxy can
      // accept and then black-hole. First ack ⇒ PATCH works ⇒ disarm the watchdog.
      onChunkComplete: (_partChunkSize, bytesAccepted) => {
        if (bytesAccepted > 0 && !firstAck) { firstAck = true; clearWatchdog(); }
        // Server-confirmed bytes, summed across partials (see ackedByPart).
        // Distinct from onProgress below, which is only "pushed into the socket" —
        // the gap between the two is exactly what a black-holing proxy looks like,
        // so show both.
        patchUploadDetail({ acked: totalAcked(), phase: t('upload.progress.phase.uploading') });
      },
      onProgress: (bytesUploaded, bytesTotal) => {
        const pct = Math.round((bytesUploaded / bytesTotal) * 100);
        setUploadProgress(pct);
        setStatusText(t('upload.progress.uploadingVideoPct', { pct }));
        patchUploadDetail({
          method: 'resumable',
          phase: firstAck ? t('upload.progress.phase.uploading') : t('upload.progress.phase.waitingFirstAck'),
          // Keep the spinner up through the pre-ack window even though bytes are
          // leaving: that gap is exactly where a PATCH-eating proxy hides, so
          // "sending, nothing acknowledged" must not look like healthy progress.
          waitingOn: firstAck ? undefined : 'first server ack — 15s watchdog',
          sent: bytesUploaded,
          total: bytesTotal,
        });
      },
      onSuccess: () => { clearWatchdog(); resolveDone(); },
      onAfterResponse: (req, res) => {
        const header = res.getHeader('X-Embed-URL') || res.getHeader('x-embed-url');
        if (header) capturedEmbedUrl = header;
        try {
          // HEAD as well as PATCH: on a resume the partials already hold bytes we
          // never sent this session, and tus HEADs each one to find its offset.
          // Without it a resumed 652MB upload would read "0 confirmed" until the
          // first chunk of the session landed. The final concatenated upload can
          // get a HEAD too, but its offset is the full size and totalAcked()
          // clamps to the file, so it can only ever read correct-and-complete.
          const m = req.getMethod();
          if (m === 'PATCH' || m === 'HEAD') {
            const off = parseInt(res.getHeader('Upload-Offset') || '', 10);
            if (Number.isFinite(off)) {
              ackedByPart.set(req.getURL(), off);
              patchUploadDetail({ acked: totalAcked() });
            }
          }
        } catch { /* header shapes vary by stack — never break the upload for a counter */ }
      },
    });
    tusUploadRef.current = upload;
    // Resume an interrupted upload from a previous session if one exists for this
    // file on a resumable host — picks up where the dropped connection left off
    // instead of restarting at 0%.
    if (resumable) {
      try {
        const prev = await upload.findPreviousUploads();
        if (prev && prev.length) upload.resumeFromPreviousUpload(prev[0]);
      } catch { /* no resumable upload — start fresh */ }
    }
    upload.start();
    await done;
    return { embedUrl: capturedEmbedUrl, deferral };
  }, [videoFile, user, fromStories, videoDuration, gated, gatedAllowlist, gatedPublicAt, captureDeferral, limitErrorFrom, t]);

  // Preflight-free multipart POST helper for the chunked protocol. No custom
  // request headers (FormData sets multipart/form-data itself) so the browser
  // skips the CORS preflight — the whole point of the fallback. Tracks the XHR
  // so an explicit reset can abort it; resolves the parsed JSON body, rejects
  // with an Error carrying { status, body } on non-2xx.
  //
  // Three things here are what make the fallback survivable, and all three were
  // missing — which is why a fallback upload could sit at 0% forever:
  //
  //  - onProgress: without xhr.upload.onprogress the caller can only move the bar
  //    when a WHOLE chunk lands. On the slow links this fallback exists for, that
  //    is minutes of a frozen bar, and if the first chunk never lands the bar
  //    never moves at all.
  //
  //  - stallMs: a NO-BYTES-MOVED watchdog. The exact failure this fallback is for
  //    is a network that accepts the request and then black-holes it — no error,
  //    no response, forever. An XHR in that state never fires load/error/timeout,
  //    so the promise never settles and the retry loop below never runs. We watch
  //    the upload's own progress events and abort if nothing moves. Crucially this
  //    is byte-based, NOT wall-clock: a slow-but-moving upload keeps ticking and is
  //    never killed.
  //
  //  - timeoutMs: a hard backstop kept just UNDER nginx's client_body_timeout
  //    (300s) so a too-slow chunk fails as OUR retryable timeout instead of coming
  //    back as an opaque 408 after the fact (24 of those yesterday, ~all Android).
  const postForm = useCallback((url, fields, files, opts = {}) => {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      Object.entries(fields || {}).forEach(([k, v]) => form.append(k, v));
      // File/blob parts LAST so the server reads the metadata fields first.
      Object.entries(files || {}).forEach(([k, v]) => form.append(k, v, (v && v.name) || k));

      const xhr = new XMLHttpRequest();
      uploadXhrsRef.current.add(xhr);

      // Distinguishes OUR abort (retryable) from the user hitting reset (fatal).
      let selfAborted = null;
      let lastByteAt = Date.now();
      let stallTimer = null;
      let deadlineTimer = null;
      const done = () => {
        if (stallTimer) { clearInterval(stallTimer); stallTimer = null; }
        if (deadlineTimer) { clearTimeout(deadlineTimer); deadlineTimer = null; }
        uploadXhrsRef.current.delete(xhr);
      };

      if (xhr.upload) {
        xhr.upload.onprogress = (e) => {
          lastByteAt = Date.now();
          if (opts.onProgress && e.lengthComputable) opts.onProgress(e.loaded, e.total);
        };
      }
      if (opts.stallMs) {
        stallTimer = setInterval(() => {
          if (Date.now() - lastByteAt > opts.stallMs) {
            selfAborted = 'STALLED';
            try { xhr.abort(); } catch { /* already gone */ }
            // Settle directly, same reasoning as the deadline below: a swallowed
            // request may never dispatch ANY event, so the watchdog cannot depend
            // on abort() producing one.
            done();
            reject(Object.assign(new Error(t('upload.errors.stalled')), { code: 'STALLED', retryable: true }));
          }
        }, 2000);
      }

      xhr.open('POST', url);
      if (opts.timeoutMs) {
        xhr.timeout = opts.timeoutMs;
        xhr.ontimeout = () => {
          done();
          reject(Object.assign(new Error(t('upload.errors.timedOut')), { code: 'TIMEOUT', retryable: true }));
        };
        // `xhr.timeout` only starts counting once send() actually dispatches the
        // request. A middlebox that swallows the request whole never lets it get
        // that far, so ontimeout never fires and the promise hangs forever — the
        // "stuck at 0%, upload never starts" report. Own the deadline ourselves so
        // it holds even when the request never leaves. Slightly later than
        // xhr.timeout so the native event wins when the request DID go out.
        //
        // Settle the promise HERE rather than relying on abort() to fire onabort:
        // when the request never really left, there is no guarantee any event is
        // dispatched at all, and a deadline that depends on the very machinery it
        // is guarding against is not a deadline. reject() after settle is a no-op,
        // so the native onabort path staying is harmless.
        deadlineTimer = setTimeout(() => {
          selfAborted = 'TIMEOUT';
          try { xhr.abort(); } catch { /* already gone */ }
          done();
          reject(Object.assign(new Error(t('upload.errors.timedOut')), { code: 'TIMEOUT', retryable: true }));
        }, opts.timeoutMs + 1000);
      }
      xhr.onload = () => {
        done();
        let body = {};
        try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(Object.assign(new Error(body.error || `HTTP ${xhr.status}`), { status: xhr.status, body }));
      };
      xhr.onerror = () => {
        done();
        reject(Object.assign(new Error(t('upload.errors.network')), { code: 'NETWORK', retryable: true }));
      };
      xhr.onabort = () => {
        done();
        if (selfAborted) {
          const msg = selfAborted === 'TIMEOUT'
            ? t('upload.errors.timedOut')
            : t('upload.errors.stalled');
          reject(Object.assign(new Error(msg), { code: selfAborted, retryable: true }));
        } else {
          reject(Object.assign(new Error(t('upload.errors.aborted')), { code: 'ABORTED' }));
        }
      };
      xhr.send(form);
    });
  }, [t]);

  // Resumable, parallel, PATCH-free chunked upload — the fallback for clients
  // where the TUS PATCH flow is blocked. Mints a single-use token, opens a
  // chunk session, then uploads index-addressed chunks over plain multipart
  // POSTs (any order, up to `parallel` at a time). Survives drops: on retry /
  // reload it re-queries /status and re-sends only the missing chunks. Returns
  // the embed URL.
  //
  // Pinned to EMBED_API_URL (not pickEmbedEndpoint). This is no longer because the
  // other hosts lack /upload/chunk — as of 2026-07-14 every pool host exposes it —
  // but because a chunk SESSION is host-bound: the server keeps it in memory and
  // writes into one temp file, so a mid-upload host switch would lose the session.
  // The host is therefore chosen once, up front, and kept.
  const runChunkedUpload = useCallback(async () => {
    const base = (EMBED_API_URL || '').replace(/\/+$/, '');
    if (!base) throw new Error(t('upload.errors.noHost'));
    const file = videoFile;
    const size = file.size || 0;
    if (!size) throw new Error(t('upload.errors.emptyFile'));

    const MB = 1024 * 1024;

    // Bounds on what the probe may conclude. The floor is the server's
    // CHUNK_MIN_SIZE; the ceiling keeps a fast link from picking a chunk so large
    // that losing one costs minutes of re-send.
    const CHUNK_FLOOR = 256 * 1024;
    const CHUNK_CEIL = size > 500 * MB ? 4 * MB : size > 50 * MB ? 2 * MB : 1 * MB;
    // How long one chunk should take on the measured link. Well inside HARD_MS
    // (280s, itself just under nginx's client_body_timeout), so a chunk that runs
    // slower than the probe suggested still lands instead of timing out.
    const CHUNK_TARGET_SECONDS = 45;
    const PROBE_BYTES = 256 * 1024;

    // Measure, don't guess.
    //
    // This used to read navigator.connection and pick a size from it. That API
    // reports optimistically on mobile (a dying carrier link still answers "4g"),
    // and chunkSize is frozen for the life of the session, because the server
    // pre-sizes the file and demands every chunk be exactly that many bytes. So a
    // guess that came out too high could never be walked back: the upload just sat
    // at 0% re-sending a body the link had never once delivered.
    //
    // Pushing the smallest body this path would ever send and timing it answers
    // the only question that matters. A probe that cannot get through is itself
    // the answer: take the floor.
    //
    // Worker count is NOT decided here. It is derived from the settled chunkSize
    // further down, so the two cannot come from different passes.
    const measureChunkSize = async () => {
      setStatusText(t('upload.progress.checkingConnection'));
      patchUploadDetail({
        method: 'reliable',
        phase: t('upload.progress.phase.measuring'),
        waitingOn: 'POST /upload/probe',
        sent: 0,
        total: size,
      });
      const blob = file.slice(0, Math.min(PROBE_BYTES, size));
      const startedAt = Date.now();
      try {
        await postForm(`${base}/upload/probe`, {}, { chunk: blob }, { stallMs: 30000, timeoutMs: 90000 });
      } catch (e) {
        if (e?.code === 'ABORTED') throw e;
        patchUploadDetail({ probeBps: 0, lastError: e?.code || 'PROBE_FAIL', lastStatus: e?.status || 0 });
        return CHUNK_FLOOR;
      }
      const seconds = Math.max(0.05, (Date.now() - startedAt) / 1000);
      patchUploadDetail({ probeBps: blob.size / seconds });
      const target = (blob.size / seconds) * CHUNK_TARGET_SECONDS;
      // Whole multiples of the floor, so the sizes stay legible in server logs.
      const stepped = Math.floor(target / CHUNK_FLOOR) * CHUNK_FLOOR;
      return Math.max(CHUNK_FLOOR, Math.min(CHUNK_CEIL, stepped));
    };

    // Settled per session: measured below for a fresh one, or taken from the
    // server on resume.
    let chunkSize = 0;

    const fpKey = `chunked::${base}::${file.name}::${size}`;
    let sessionId = null;
    let totalChunks = 0;
    let received = new Set();
    let embedFromServer = '';
    let deferral = null;

    // Resume a live session for this exact file (survives a reload / retry).
    let stored = null;
    try { stored = localStorage.getItem(fpKey); } catch { /* ignore */ }
    // Sessions written by builds before the deferral was persisted are a bare
    // sessionId string; anything newer is {sessionId, deferral}.
    let storedId = null;
    let storedDeferral = null;
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        storedId = parsed?.sessionId || null;
        storedDeferral = parsed?.deferral || null;
      } catch { storedId = stored; }
    }
    if (storedId) {
      try {
        const st = await postForm(`${base}/upload/chunk/status`, { sessionId: storedId }, null, { timeoutMs: 15000 });
        if (st && Number.isFinite(st.totalChunks)) {
          sessionId = storedId;
          totalChunks = st.totalChunks;
          chunkSize = st.chunkSize || CHUNK_FLOOR;
          received = new Set(st.received || []);
          // A resumed session mints no token, so the deferral has to come back
          // out of storage — otherwise publish would reach for whatever the last
          // unrelated mint happened to leave in the refs. If it is missing, the
          // server still parked this upload and we can no longer commission it:
          // mark it so publish refuses instead of posting to Hive regardless.
          deferral = storedDeferral || { finalizeToken: null, permlink: '', gated: false, lost: true };
        }
      } catch { /* expired/unknown — create a fresh session below */ }
    }

    if (!sessionId) {
      chunkSize = await measureChunkSize();
      let tokenRes;
      try {
        tokenRes = await axios.post(
          `${base}/uploads/token`,
          await withVideoOwnerProof({ owner: assetOwner, frontend_app: '3speak-tv', short: !!fromStories, gated: !!gated, defer_encode: true, ...(gated && gatedAllowlist.length ? { allowlist: gatedAllowlist } : {}), ...earlyAccessBody(gated, gatedPublicAt) }, 'upload', assetOwner, UPLOAD_PERMLINK, { establish: true }),
          { headers: { 'X-API-Key': EMBED_API_KEY, 'Content-Type': 'application/json' } }
        );
      } catch (tokenErr) {
        throw limitErrorFrom(tokenErr) || tokenErr;
      }
      const token = tokenRes.data?.token;
      embedFromServer = tokenRes.data?.embed_url || '';
      if (!token) throw new Error(t('upload.errors.noToken'));
      // 🔐 Refuse to continue if we asked for a gated upload and the embed
      // instance did not confirm it. An older instance returns a perfectly valid
      // token with the flag silently dropped, and uploading against it would
      // publish a supporters-only video in the clear. IPFS content cannot be
      // withdrawn, so failing loudly here is the only safe response.
      deferral = captureDeferral(tokenRes.data);
      if (gated && tokenRes.data?.gated !== true) {
        throw new Error(t('upload.errors.gatedUnsupported'));
      }


      // The control-plane calls (create/status/finish) carry no payload worth
      // speaking of, so the byte-based stall watchdog cannot guard them — nothing
      // ever "moves" for it to notice. They get a hard deadline instead, and
      // create is retried: a middlebox that swallows chunk POSTs swallows THIS
      // one too, and an unguarded create is precisely the failure where the bar
      // sits at 0% and the upload never starts at all.
      // Short deadline on purpose: create carries a handful of form fields, so if
      // it has not answered in 15s the path is dead, not slow. A long timeout here
      // buys nothing and just leaves the bar sitting at 0% with no explanation.
      const CREATE_TIMEOUT_MS = 15000;
      const CREATE_ATTEMPTS = 3;
      let created = null;
      let createErr = null;
      for (let attempt = 0; attempt < CREATE_ATTEMPTS && !created; attempt++) {
        // Say something BEFORE the first attempt too. Otherwise the whole first
        // deadline elapses with the bar frozen at 0% and no status change, which
        // reads exactly like the hang this guard was added to prevent.
        setStatusText(attempt === 0
          ? t('upload.progress.startingUpload')
          : t('upload.progress.connectionUnstableAttempt', { attempt: attempt + 1, attempts: CREATE_ATTEMPTS }));
        patchUploadDetail({
          method: 'reliable',
          phase: attempt === 0 ? t('upload.progress.phase.openingSession') : t('upload.progress.phase.retryingSession'),
          waitingOn: `POST /upload/chunk/create — ${CREATE_TIMEOUT_MS / 1000}s deadline`,
          attempt: attempt + 1,
          attempts: CREATE_ATTEMPTS,
          sent: 0,
          total: size,
        });
        if (attempt > 0) {
          await sleep(2000 * attempt);
        }
        try {
          created = await postForm(
            `${base}/upload/chunk/create`,
            {
              token,
              filename: file.name,
              duration: String(Math.round(videoDuration)),
              size: String(size),
              chunkSize: String(chunkSize),
              // The server clamps an UNprobed size down to its floor, because
              // that client is guessing. This one measured.
              probed: '1',
            },
            null,
            { timeoutMs: CREATE_TIMEOUT_MS },
          );
        } catch (e) {
          if (e?.code === 'ABORTED') throw e;   // user hit reset — stop
          createErr = e;
        }
      }
      if (!created) {
        throw createErr || new Error(t('upload.errors.couldNotStart'));
      }
      sessionId = created.sessionId;
      totalChunks = created.totalChunks;
      chunkSize = created.chunkSize;
      embedFromServer = created.embed_url || embedFromServer;
      received = new Set(created.received || []);
      try { localStorage.setItem(fpKey, JSON.stringify({ sessionId, deferral })); } catch { /* ignore */ }
    }

    // Bound BYTES in flight, not streams. `parallel` used to be computed up front
    // from a fresh connection reading while chunkSize came back from the server on
    // resume: two different passes, free to disagree. That is how a session ended
    // up pushing five 1MB chunks at a link that had never delivered one. Deriving
    // the worker count from the size it will actually send means they cannot.
    // 5 is the practical ceiling: embed2 speaks HTTP/1.1 and browsers allow 6
    // connections per origin, so the 6th stays free for status/finish. Raising it
    // would mean HTTP/2, which is a REGRESSION here: h2 multiplexes every stream
    // over ONE TCP connection, so a single lost packet head-of-line blocks all of
    // them. Independent TCP connections are what give the stall isolation.
    const MAX_INFLIGHT_BYTES = 1.25 * MB;
    const parallel = Math.max(1, Math.min(5, Math.floor(MAX_INFLIGHT_BYTES / chunkSize)));
    patchUploadDetail({ chunkBytes: chunkSize, workers: 1 });

    // Ramp, don't fan out. Worker count is derived from chunkSize, and the FLOOR
    // chunk size is chosen precisely BECAUSE the probe could not get through — so
    // the worst links were the ones handed the most concurrent streams. Measured
    // across every user on this path: floor-size sessions (5 workers) delivered
    // ZERO bytes 15 times in 28, while every 1-worker session moved data. Five
    // flows do not multiply a saturated uplink, they just make each request five
    // times longer and five times likelier to hit STALL_MS.
    //
    // So prove the transport can carry one chunk before opening the rest. A
    // healthy link ramps in seconds; a link that never lands its first chunk now
    // fails having tied up one stream instead of five. The gate must also open on
    // the way out, or workers parked on it would hang Promise.all forever.
    let ramped = false;
    let openRamp;
    const rampGate = new Promise((r) => { openRamp = r; });
    const releaseRamp = () => {
      if (ramped) return;
      ramped = true;
      openRamp();
    };

    // Progress = bytes the SERVER has confirmed + bytes currently in flight. The
    // in-flight half is what keeps the bar alive: without it the bar can only step
    // once per completed chunk, which on a slow link means it looks frozen for
    // minutes — and looks broken forever if the first chunk keeps failing.
    let serverBytes = received.size * chunkSize;
    const inflight = new Map();   // chunk index -> bytes uploaded so far
    const paint = () => {
      const live = serverBytes + [...inflight.values()].reduce((a, b) => a + b, 0);
      const pct = size ? Math.min(99, Math.floor((live / size) * 100)) : 0;
      setUploadProgress(pct);
      setStatusText(t('upload.progress.uploadingVideoPct', { pct }));
      patchUploadDetail({
        method: 'reliable',
        phase: t('upload.progress.phase.uploading'),
        waitingOn: undefined,   // session is open; we are moving, not waiting
        attempt: undefined,
        attempts: undefined,
        sent: live,
        acked: serverBytes,
        total: size,
        chunksDone: received.size,
        chunksTotal: totalChunks,
      });
    };
    paint();

    // Work queue = the indices the server doesn't have yet.
    const queue = [];
    for (let i = 0; i < totalChunks; i++) if (!received.has(i)) queue.push(i);

    // Retry a chunk for as long as it takes. There is no attempt ceiling: giving
    // up threw away an upload that was often 90%+ done, and a resend is free
    // because the server no-ops an index it already holds. Backoff plateaus at
    // 30s rather than climbing to 60s — the old ladder spent minutes asleep on
    // links that had already come back.
    // CHUNK_BUDGET_MS is a backstop against a genuinely dead link, not a target:
    // at a 30s plateau it allows ~60 attempts on one chunk before giving up.
    const RETRY_DELAYS = [0, 2000, 5000, 10000, 20000, 30000];
    const CHUNK_BUDGET_MS = 30 * 60 * 1000;
    const STALL_MS = 45000;    // no bytes moved at all -> abort this attempt, retry
    const HARD_MS = 280000;    // just under nginx client_body_timeout (300s)
    let failed = null;
    let retries = 0;

    const worker = async (slot) => {
      // Everyone but the pathfinder waits for the first server-acked chunk.
      if (slot > 0) await rampGate;
      while (queue.length && !failed) {
        const index = queue.shift();
        const start = index * chunkSize;
        const blob = file.slice(start, Math.min(start + chunkSize, size));
        let ok = false;
        let lastErr;

        const chunkStartedAt = Date.now();
        for (let attempt = 0; !ok && !failed; attempt++) {
          if (attempt > 0 && Date.now() - chunkStartedAt > CHUNK_BUDGET_MS) break;
          if (attempt > 0) {
            setStatusText(t('upload.progress.connectionUnstable'));
            // Clamp: the loop now runs past the end of the ladder, and an
            // undefined delay would make setTimeout fire immediately and spin.
            await sleepUntilVisible(RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)]);
            if (failed) break;
          }
          try {
            const r = await postForm(
              `${base}/upload/chunk`,
              { sessionId, index: String(index) },
              { chunk: blob },
              {
                stallMs: STALL_MS,
                timeoutMs: HARD_MS,
                onProgress: (loaded) => { inflight.set(index, loaded); paint(); },
              },
            );
            ok = true;
            // A chunk landed: the transport works, so open the other streams.
            if (!ramped) { patchUploadDetail({ workers: parallel }); releaseRamp(); }
            inflight.delete(index);
            received.add(index);
            if (Number.isFinite(r.receivedBytes)) serverBytes = r.receivedBytes;
            paint();
          } catch (e) {
            inflight.delete(index);
            retries += 1;
            patchUploadDetail({ retries, lastError: e?.code || 'ERR', lastStatus: e?.status || 0 });
            paint();
            if (e?.code === 'ABORTED') { failed = e; return; }   // user reset — stop

            // The session is gone (host restarted, or idle past CHUNK_SESSION_TTL).
            // Retrying this chunk can only 404 forever, so surface it and let the
            // caller start a fresh session rather than spinning.
            if (e?.status === 404) {
              try { localStorage.removeItem(fpKey); } catch { /* ignore */ }
              failed = Object.assign(new Error(t('upload.errors.sessionExpired')), { code: 'SESSION_GONE' });
              return;
            }
            lastErr = e;
          }
        }

        if (!ok) {
          // Last word goes to the server: the chunk may actually have landed and
          // only the ACK was lost (a stalled/aborted POST looks identical to us).
          // Re-syncing also picks up chunks a sibling worker completed.
          try {
            const st = await postForm(`${base}/upload/chunk/status`, { sessionId }, null, { timeoutMs: 30000 });
            if (st && Array.isArray(st.received)) {
              st.received.forEach((i) => received.add(i));
              if (Number.isFinite(st.receivedBytes)) { serverBytes = st.receivedBytes; paint(); }
              if (st.received.includes(index)) {
                ok = true;   // it did land — move on
                // Landed-but-unacked still proves the transport carries a chunk,
                // so this must open the ramp too. Otherwise a link whose ACKs keep
                // getting lost would run on one worker for the whole upload.
                if (!ramped) { patchUploadDetail({ workers: parallel }); releaseRamp(); }
              }
            }
          } catch { /* status unreachable — fall through to the failure below */ }
        }
        if (!ok) { failed = lastErr || new Error(t('upload.errors.chunkFailed', { index })); return; }
      }
    };

    const workers = Math.max(1, Math.min(parallel, queue.length || 1));
    await Promise.all(Array.from({ length: workers }, (_, slot) => (
      // The pathfinder opens the gate on its way out HOWEVER it exits, so a first
      // chunk that never lands can never strand the ramped workers on Promise.all.
      slot === 0 ? worker(0).finally(releaseRamp) : worker(slot)
    )));
    if (failed) throw failed;

    const fin = await postForm(`${base}/upload/chunk/finish`, { sessionId }, null, { timeoutMs: 60000 });
    try { localStorage.removeItem(fpKey); } catch { /* ignore */ }
    // finish reports the permlink that actually received the bytes — the only
    // authority on the subject. A finalize token is bound to one permlink server
    // side, so if the two disagree the token belongs to some other upload and
    // sending it would 403; treat that as a lost deferral rather than
    // commissioning the wrong video.
    const finPermlink = fin?.permlink || '';
    if (deferral?.finalizeToken && finPermlink && deferral.permlink !== finPermlink) {
      console.warn(`Chunked finish landed on ${finPermlink} but the deferral holds ${deferral.permlink} — discarding mismatched finalize token`);
      deferral = { finalizeToken: null, permlink: finPermlink, gated: deferral.gated, lost: true };
    }
    return { embedUrl: fin.embed_url || embedFromServer || '', deferral };
  }, [user, fromStories, gated, gatedAllowlist, gatedPublicAt, videoFile, videoDuration, postForm, limitErrorFrom, t]);

  // TIER 3, last resort: ONE multipart POST carrying the whole file.
  //
  // Why it can help when the other two are dead: it is the smallest possible
  // request shape. No PATCH (tier 1's weak spot), no session handshake and no
  // repeated same-shaped POSTs (tier 2's), just a single ordinary form upload of
  // the kind every proxy on earth already passes. A middlebox that mangles the
  // chunk protocol often waves this straight through.
  //
  // The trade is real and it is why this is LAST, not first: there is no resume.
  // One drop and the whole file starts over, so on a genuinely bad link this can
  // burn a lot of bandwidth for nothing. Guarded by stallMs (byte-based) and
  // deliberately NOT by a hard timeout — a slow-but-moving upload must never be
  // killed for being slow, which is the whole point of offering it.
  const runSimpleUpload = useCallback(async () => {
    const base = (EMBED_API_URL || '').replace(/\/+$/, '');
    const file = videoFile;
    if (!file) throw new Error(t('upload.errors.noVideoSelected'));
    const size = file.size;

    setStatusText(t('upload.progress.tryingSingleRequest'));
    patchUploadDetail({
      method: 'single-shot',
      phase: t('upload.progress.phase.singleRequest'),
      waitingOn: 'POST /upload/simple',
      attempt: undefined,
      attempts: undefined,
      chunksDone: undefined,
      chunksTotal: undefined,
      acked: undefined,
      sent: 0,
      total: size,
    });

    let tokenRes;
    try {
      tokenRes = await axios.post(
        `${base}/uploads/token`,
        await withVideoOwnerProof({ owner: assetOwner, frontend_app: '3speak-tv', short: !!fromStories, gated: !!gated, defer_encode: true, ...(gated && gatedAllowlist.length ? { allowlist: gatedAllowlist } : {}), ...earlyAccessBody(gated, gatedPublicAt) }, 'upload', assetOwner, UPLOAD_PERMLINK, { establish: true }),
        { headers: { 'X-API-Key': EMBED_API_KEY, 'Content-Type': 'application/json' } },
      );
    } catch (tokenErr) {
      throw limitErrorFrom(tokenErr) || tokenErr;
    }
    const token = tokenRes.data?.token;
    if (!token) throw new Error(t('upload.errors.noToken'));
    // 🔐 Refuse to continue if we asked for a gated upload and the embed
    // instance did not confirm it. An older instance returns a perfectly valid
    // token with the flag silently dropped, and uploading against it would
    // publish a supporters-only video in the clear. IPFS content cannot be
    // withdrawn, so failing loudly here is the only safe response.
    const deferral = captureDeferral(tokenRes.data);
    if (gated && tokenRes.data?.gated !== true) {
      throw new Error(t('upload.errors.gatedUnsupported'));
    }


    const res = await postForm(
      `${base}/upload/simple`,
      {
        token,
        filename: file.name,
        duration: String(Math.round(videoDuration)),
        frontend_app: '3speak-tv',
      },
      { file },
      {
        stallMs: 60000,
        onProgress: (loaded) => {
          const pct = size ? Math.min(99, Math.floor((loaded / size) * 100)) : 0;
          setUploadProgress(pct);
          setStatusText(t('upload.progress.uploadingSinglePct', { pct }));
          patchUploadDetail({
            sent: loaded,
            total: size,
            waitingOn: loaded > 0 ? undefined : 'POST /upload/simple',
          });
        },
      },
    );

    if (!res || !res.embed_url) throw new Error(t('upload.errors.singleNoEmbedUrl'));
    return { embedUrl: res.embed_url, deferral };
  }, [user, fromStories, gated, gatedAllowlist, gatedPublicAt, videoFile, videoDuration, postForm, limitErrorFrom, t]);

  // Upload with automatic fallback. Primary path is TUS on the fastest host that is not full;
  // if the user forced the reliable path (checkbox) or PATCH was already detected
  // blocked this session, go straight to the chunked fallback. If TUS trips the
  // PATCH-blocked watchdog mid-attempt, switch to chunked and remember it for the
  // rest of the session. Returns { embedUrl, deferral } — the deferral belongs to
  // whichever path actually produced the bytes, so publish can never commission
  // the encode against an attempt that was abandoned along the way.
  const runUploadWithFallback = useCallback(async (generatedPermlink) => {
    // 🛠️ Planned maintenance (lib/uploadsPaused.jsx): no upload starts while ops
    // have paused uploads, whichever page it was started from.
    if (await uploadsPausedForMaintenance()) {
      useSupportBlock.getState().showSupportBlock('maintenance');
      throw new Error(t('app.supportBlock.maintenance.title'));
    }
    const reliableBase = (EMBED_API_URL || '').replace(/\/+$/, '');

    // Chunked, then the single-request last resort if chunked itself is dead.
    // A user reset (ABORTED) is deliberate and must never escalate to another
    // attempt — only genuine transport failures fall through.
    const chunkedThenSimple = async () => {
      try {
        return await runChunkedUpload();
      } catch (chunkErr) {
        // A user reset, or the daily limit: neither is a transport failure.
        if (chunkErr?.code === 'ABORTED' || isUploadLimitError(chunkErr)) throw chunkErr;
        console.warn('Chunked upload failed — trying single-request fallback', chunkErr);
        toast.message(t('upload.progress.stillStuck'));
        return await runSimpleUpload();
      }
    };

    // Gating no longer decides the path. Every path now mints an upload token
    // and asks the backend to defer the encode, so the gated choice is made at
    // publish instead of travelling with the bytes — which is what lets the
    // toggle work at all, given the upload starts before the user can reach it.
    // If a backend does not support deferral, publish refuses rather than
    // shipping a supporters-only video in the clear.
    if (sessionForcedReliableRef.current) {
      chosenEmbedBaseRef.current = reliableBase;
      setSelectedEndpoint(reliableBase);
      return await chunkedThenSimple();
    }

    const { base, uploadUrl } = await pickEmbedEndpoint();
    chosenEmbedBaseRef.current = base;
    setSelectedEndpoint(base);
    try {
      return await runTusUpload(generatedPermlink, uploadUrl);
    } catch (err) {
      if (err?.code === 'PATCH_BLOCKED') {
        sessionForcedReliableRef.current = true;   // stick to reliable this session
        console.warn('PATCH blocked — switching to chunked upload fallback');
        toast.message(t('upload.progress.patchBlockedSwitching'));
        setStatusText(t('upload.progress.switchingMethod'));
        setUploadProgress(0);
        chosenEmbedBaseRef.current = reliableBase;
        setSelectedEndpoint(reliableBase);
        return await chunkedThenSimple();
      }
      throw err;
    }
  }, [gated, runTusUpload, runChunkedUpload, runSimpleUpload, t]);

  // Kick off the background upload (called when the user reaches "Add details").
  // Idempotent: only starts once per selected video. The embed asset gets its own
  // permlink here — the Hive post keeps its title-derived permlink and the two are
  // bridged at publish by the /video/{embedPermlink}/hive link step.
  const startEarlyUpload = useCallback(() => {
    if (prefilled || EMBED_DEBUG) return;            // nothing to upload in these flows
    if (!videoFile) return;
    // Cancelled by hand. Only an explicit publish restarts this one.
    if (cancelledFileRef.current === videoFile) return;
    // Refused by the daily limit: the same goes.
    if (limitedFileRef.current === videoFile) return;
    // A different file is now selected (e.g. "Replace Video") → start fresh.
    if (earlyUploadStartedRef.current && earlyUploadedFileRef.current !== videoFile) {
      resetEarlyUpload();
    }
    if (earlyUploadStartedRef.current) return;       // already started/done for this file
    earlyUploadStartedRef.current = true;
    earlyUploadedFileRef.current = videoFile;
    setVideoUploadStatus('uploading');
    setUploadProgress(0);
    setStatusText(t('upload.progress.uploadingBackground'));
    // Snapshot what the browser claims about the link at kickoff. It is not used
    // to size anything any more (the probe does that), but it is the first thing
    // worth seeing on a screenshot of an upload that went wrong.
    const conn = getConnectionProfile();
    patchUploadDetail({
      link: conn.effectiveType || 'unknown',
      linkDown: Number.isFinite(conn.downlink) ? conn.downlink : null,
      linkRtt: Number.isFinite(conn.rtt) ? conn.rtt : null,
      saveData: !!conn.saveData,
      fileBytes: videoFile?.size || 0,
      startedAt: Date.now(),
      retries: 0,
    });
    earlyAttemptRef.current += 1;
    const attempt = earlyAttemptRef.current;
    const superseded = () => earlyAttemptRef.current !== attempt;
    const p = (async () => {
      try {
        // Stale-client guard: if a newer build is deployed, force-reload onto it
        // BEFORE any upload starts, so nobody uploads on cached/retired code.
        if (await reloadIfStale()) return { embedUrl: '', deferral: null };   // page is reloading — bail out
        // TUS on the fastest host that is not full, auto-falling back to chunked if PATCH is blocked.
        const { embedUrl: url, deferral } = await runUploadWithFallback('');
        if (!url) throw new Error(t('upload.errors.noEmbedUrl'));
        if (superseded()) return { embedUrl: url, deferral };
        earlyEmbedUrlRef.current = url;
        // Pin the deferral to THIS upload. Whatever else starts and mints a
        // token later cannot move the target the encode gets commissioned at.
        earlyDeferralRef.current = deferral;
        setEmbedUrl(url);
        setUploadProgress(100);
        setVideoUploadStatus('done');
        setStatusText('');
        // This upload now counts against the day: the picker's note reads it again.
        refreshUploadQuota();
        return { embedUrl: url, deferral };
      } catch (err) {
        // An abandoned attempt (video replaced, upload cancelled) fails quietly:
        // the refs and the bar belong to whatever runs now.
        if (superseded()) return { embedUrl: '', deferral: null };
        console.error('Background video upload failed:', err);
        // Allow the publish step to retry the upload inline.
        earlyUploadStartedRef.current = false;
        earlyUploadPromiseRef.current = null;
        earlyDeferralRef.current = null;
        setVideoUploadStatus('error');
        // Say WHY, in the bar the user is actually looking at. Without this the
        // last thing on screen stays "retrying…" forever, which is
        // indistinguishable from the hang these guards exist to prevent.
        setStatusText(err?.message || t('upload.errors.uploadFailedRetry'));
        if (isUploadLimitError(err)) {
          limitedFileRef.current = videoFile;
          reportUploadLimit(err);
          // Publish must not try again inline: the server has just said no.
          return { embedUrl: '', deferral: null, limit: err };
        }
        toast.error(err?.message || t('upload.errors.uploadFailedRetry'));
        return { embedUrl: '', deferral: null };
      }
    })();
    earlyUploadPromiseRef.current = p;
  }, [prefilled, videoFile, runUploadWithFallback, resetEarlyUpload, patchUploadDetail, reportUploadLimit, t]);

  /**
   * publishToEmbed — the 3-step publish:
   * 1. TUS upload to embed service
   * 2. Post to Hive via aioha
   * 3. Link embed video to Hive post
   */
  // ─── The creator's own subtitles → the video's subtitles in their language ───
  // After the post exists (or is scheduled), under its Hive permlink: what the
  // watch page asks for. `source` makes it the language the generator
  // translates into the others, and `embedPermlink` lets the checker put the
  // same lines on the upload's own record (the embed player and the generator
  // read that one). Tried a few times: these are a creator's hours of typing.
  // On failure the lines stay kept in this browser and can be downloaded.
  // In the language of the video editor's captions they take their place, and
  // stay marked as burnt in when those were (the words are in the picture).
  const saveAuthorSubtitles = async (hivePermlink, embedPermlink) => {
    const lines = linesForSaving(authorSubtitles.lines);
    if (!lines.length || !user || incubationHandle || !hivePermlink) return;
    const lang = authorSubtitles.lang;
    const burnedIn = editorSubtitles?.burnedIn === true && subtitleLanguage(editorSubtitles.language) === lang;
    setStatusText(t('upload.subtitles.saving'));
    let lastErr = null;
    for (const wait of [0, 1500, 4000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try {
        await saveCaptionEdit({ author: user, permlink: hivePermlink, lang, cues: lines, burnedIn, source: true, embedPermlink: embedPermlink || undefined });
        clearDraft(subtitleDraftKey);
        addMessage(t('upload.subtitles.savedLog', { count: lines.length }), 'success');
        return;
      } catch (err) {
        lastErr = err;
        // A signature the creator turned down is an answer, not a hiccup.
        if (err?.message === t('comments.transcript.edit.signatureRejected')) break;
      }
    }
    console.warn('Failed to save the subtitles:', lastErr);
    addMessage(t('upload.subtitles.saveFailedLog'), 'warning');
    toast.warning(t('upload.subtitles.saveFailed'), {
      duration: 30000,
      action: { label: t('upload.subtitles.download'), onClick: () => downloadSrt(lines, `${hivePermlink}.${lang}`) },
    });
  };

  const publishToEmbed = async () => {
    // `assetOwner` is the Hive account when there is one and the incubation
    // handle otherwise. Guarding on `user` alone refused every incubating
    // uploader with "User not logged in", which is not what had happened: they
    // are logged in, they simply have no Hive account yet.
    if (!assetOwner) {
      toast.error(t('upload.errors.notLoggedIn'));
      return;
    }
    // Fail fast on a stale/expired wallet session (e.g. an expired HiveSigner
    // token): `user` can be a leftover localStorage value while aioha has no
    // live session. Without this, the whole video + thumbnail upload runs and
    // only the final Hive broadcast fails with "Not logged in". isLoggedIn()
    // is true for an aioha session OR a ManteAuth/ButrAuth login.
    if (!isLoggedIn()) {
      toast.error(t('upload.errors.sessionExpiredLogin'));
      return;
    }
    // For non-prefilled flows we need a local file. Prefilled flows already
    // have the embed URL handed over from an external uploader.
    if (!prefilled && !videoFile) {
      toast.error(t('upload.errors.noVideoFile'));
      return;
    }
    if (!fromStories && !title?.trim()) {
      toast.error(t('upload.details.errors.titleRequired'));
      return;
    }
    // A story may go out without a caption (the quick story flow posts in two
    // taps); its post still needs a body, so it gets a plain one. English, like
    // everything sent to Hive.
    const caption = description?.trim() ? description : (isStory && fromStories ? STORY_FALLBACK_CAPTION : description);
    if (!caption?.trim()) {
      toast.error(t('upload.details.errors.descriptionRequired'));
      return;
    }
    if (!fromStories && (!tagsPreview || tagsPreview.length === 0)) {
      toast.error(t('upload.details.errors.tagRequired'));
      return;
    }
    // A poll needs its question and 2 to 4 different options.
    const pollMeta = pollOn && !incubationHandle && !isStory ? buildPollMeta(pollOptions, pollDays) : null;
    if (pollOn && !incubationHandle && !isStory && (!pollMeta || !pollQuestion.trim())) {
      toast.error(t('social.polls.invalidVideo', { min: POLL_MIN_OPTIONS, max: POLL_MAX_OPTIONS }));
      return;
    }

    // Backstop upload gate: blocks "Post Video/Short" for creators with
    // canUpload === false, even if they reached /embed-studio directly (bypassing
    // the upload-button gate). Fails open if the check errors.
    // A warm-up user is looked up as `~<handle>` (creatorKey).
    const gateKey = creatorKey(user, incubationHandle);
    if (gateKey && isUploadBlocked(await getCreatorSettings(gateKey))) {
      useSupportBlock.getState().showSupportBlock('upload');
      return;
    }

    // If the background upload (started on the "Add details" step) is running or
    // done, reuse it instead of uploading again. Wait for an in-flight one.
    let earlyUrl = earlyEmbedUrlRef.current;
    // Travels with the bytes from here on, never out of shared state: by the
    // time publish runs a second attempt may have started, and commissioning
    // against its permlink strands the upload that actually landed at
    // awaiting_encode forever.
    let deferral = earlyDeferralRef.current;
    if (!prefilled && !earlyUrl && earlyUploadPromiseRef.current) {
      setUploading(true);
      setStatusText(t('upload.publishing.finishingUpload'));
      let early = null;
      try {
        early = await earlyUploadPromiseRef.current;
        earlyUrl = early?.embedUrl || '';
        deferral = early?.deferral || null;
      } catch { earlyUrl = ''; deferral = null; }
      if (early?.limit) {
        addMessage(early.limit.message, 'error');
        setUploading(false);
        setStatusText('');
        return;
      }
    }
    const alreadyUploaded = !prefilled && !!earlyUrl;

    setUploading(true);
    setUploadProgress(alreadyUploaded ? 100 : 0);
    setStatusText(prefilled ? t('upload.publishing.preparing') : (alreadyUploaded ? t('upload.publishing.finalizing') : t('upload.publishing.uploadingVideo')));
    addMessage(prefilled ? t('upload.publishing.log.usingPreuploaded') : (alreadyUploaded ? t('upload.publishing.log.alreadyUploaded') : t('upload.publishing.log.startingUpload')));

    try {
      // For prefilled flows, the permlink was decided by whoever uploaded the
      // file (e.g. the Hangouts server). Reuse it so the Hive post permlink
      // matches the embed permlink — that's what the existing /video/{p}/hive
      // link endpoint expects.
      // Permlink slug source: longform videos use the title; shorts have no
      // title, so they keep using the first words of the description (caption).
      const slugSource = ((fromStories ? (title || caption) : title) || caption || '').trim();
      const slug = slugSource
        ? slugSource.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 27).replace(/-+$/, '')
        : '';
      const generatedPermlink = prefilled && prefilledPermlink
        ? prefilledPermlink
        : (slug ? `${slug}-${Date.now() % 1000}` : '');

      // ─── Step 1: TUS upload to embed service ───
      // Skipped when prefilled OR when the background upload already finished it.
      let capturedEmbedUrl = prefilled ? prefilledEmbedUrl : (alreadyUploaded ? earlyUrl : '');

      if (prefilled) {
        // Nothing to upload — the file was already pushed to embed.3speak.tv
        // by an external uploader. Skip straight to thumbnail + Hive linking.
        setUploadProgress(100);
        addMessage(t('upload.publishing.log.preuploadedReady'));
      } else if (alreadyUploaded) {
        // Background upload (from the details step) already produced the embed URL.
        setUploadProgress(100);
        addMessage(t('upload.publishing.log.uploadedInBackground'));
      } else if (EMBED_DEBUG) {
        // Debug mode: simulate upload progress without actually uploading
        addMessage('[DEBUG] Simulating upload...');
        for (let pct = 0; pct <= 100; pct += 5) {
          await new Promise(r => setTimeout(r, 150));
          setUploadProgress(pct);
          setStatusText(t('upload.progress.uploadingVideoPct', { pct }));
        }
        capturedEmbedUrl = `https://embed.okinoko.io/embed?v=debug/${Date.now()}`;
        addMessage('[DEBUG] Simulated upload complete');
      } else {
        // No background upload available (it failed, or the user reached publish
        // before "Add details" started one) → upload inline now, with fallback.
        const uploaded = await runUploadWithFallback(generatedPermlink);
        capturedEmbedUrl = uploaded?.embedUrl || '';
        deferral = uploaded?.deferral || null;
      }

      // Fallback: if no X-Embed-URL header, warn but don't use the raw TUS URL
      if (!capturedEmbedUrl) {
        console.warn('No X-Embed-URL header received from embed service');
      }

      if (!capturedEmbedUrl) {
        throw new Error(t('upload.errors.noEmbedUrlAfterUpload'));
      }

      setEmbedUrl(capturedEmbedUrl);
      addMessage(t('upload.publishing.log.uploaded'));

      // 🔐 Commission the encode now that the gated choice is final.
      //
      // A deferred upload has no encode job yet: its bytes are pinned and the
      // video is parked. This call settles gating and queues the job together,
      // which is the whole reason for deferring — the encoder is what encrypts,
      // and an unencrypted rendition is public the moment its CID is pinned, so
      // the decision cannot be revisited afterwards.
      if (deferral?.lost) {
        // The bytes landed, but the finalize token that goes with them is gone
        // (a session resumed from an older build, or a token bound to a
        // different permlink). Commissioning is impossible, and posting to Hive
        // anyway would publish a video that stays parked and never encodes.
        throw new Error(t('upload.errors.deferralLost'));
      }

      if (deferral?.finalizeToken && deferral?.permlink) {
        const finalizeBase = (chosenEmbedBaseRef.current || EMBED_API_URL || '').replace(/\/+$/, '');
        addMessage(gated ? t('upload.publishing.log.startingEncryptedEncode') : t('upload.publishing.log.startingEncode'));
        // The upload's success response comes back BEFORE the server has pinned
        // the file: post-finish answers immediately and then pins on setImmediate,
        // so for a while the video is still `uploading` and commissioning replies
        // 409 not_awaiting_encode (or not_pinned while the CID is still landing).
        // That is "not yet", not "no", and the wait scales with file size — a
        // 105MB short raced it by ~3s. Failing the publish there made the user
        // click Post a second time to get the same upload commissioned, so poll
        // instead. Only these two codes retry: 401/403/404 are real and must
        // surface immediately rather than being sat on for a minute and a half.
        const FINALIZE_RETRY_MS = [1000, 2000, 3000, 5000, 5000, 8000, 8000, 10000, 12000, 15000, 20000];
        for (let attempt = 0; ; attempt++) {
          try {
            // 2xx ends the loop: 201 commissioned, or 200 already_queued, which
            // makes a repeat attempt after a lost response harmless.
            await axios.post(
              `${finalizeBase}/video/${deferral.permlink}/encode`,
              { gated: !!gated, ...(gated && gatedAllowlist.length ? { allowlist: gatedAllowlist } : {}), ...earlyAccessBody(gated, gatedPublicAt) },
              {
                headers: {
                  Authorization: `Bearer ${deferral.finalizeToken}`,
                  'Content-Type': 'application/json',
                },
              },
            );
            break;
          } catch (encErr) {
            const code = encErr?.response?.data?.code;
            const notReady = encErr?.response?.status === 409
              && (code === 'not_awaiting_encode' || code === 'not_pinned');
            if (!notReady || attempt >= FINALIZE_RETRY_MS.length) throw encErr;
            setStatusText(t('upload.publishing.finishingOnServer'));
            await new Promise(r => setTimeout(r, FINALIZE_RETRY_MS[attempt]));
          }
        }
      } else if (gated && !deferral?.gated) {
        // Not deferred, and the toggle went on after the token was minted. The
        // upload is already committed as public; encoding it now would publish
        // it in the clear, and IPFS content cannot be withdrawn. Stop before the
        // Hive post exists rather than after.
        throw new Error(t('upload.errors.gatedTooLate'));
      }

      // ─── Upload thumbnail if available ───
      let thumbnailUrl = null;
      if (thumbnailFile) {
        try {
          setStatusText(t('upload.publishing.uploadingThumbnail'));
          addMessage(t('upload.publishing.uploadingThumbnail'));
          // Embed posts are broadcast by @threespeak, so the thumbnail goes
          // straight to the 3Speak image server (static key) — no user signature.
          thumbnailUrl = await uploadThumbnail(thumbnailFile, user, { preferStatic: true });
          addMessage(t('upload.publishing.log.thumbnailUploaded'));
        } catch (thumbErr) {
          console.warn('Thumbnail upload failed:', thumbErr);
          addMessage(t('upload.publishing.log.thumbnailFailed'), 'warning');
        }
      }

      if (EMBED_DEBUG) {
        addMessage('[DEBUG] Skipping Hive posting and embed linking');
        setStatusText('[DEBUG] Done — staying on screen');
        setUploadProgress(100);
        // Keep uploading=true so the status screen stays visible
        return;
      }

      setStatusText(t('upload.publishing.postingToHive'));
      addMessage(t('upload.publishing.log.publishingToHive'));

      // ─── Step 2: Post to Hive via aioha ───
      // Normally the app's generated permlink, which a Hive upload also hands to
      // the embed asset -- and a 3Speak video resolves its play source from the
      // post's author/permlink, so the two matching is what makes playback work
      // at all.
      //
      // An INCUBATING upload does not get that for free: its asset is created
      // without a Hive owner and keeps a server-generated id, so the post and
      // the asset diverged and the player found nothing. Take the asset's id as
      // the post permlink, which is the invariant a Hive upload satisfies by
      // accident. It has to hold at graduation too, when this row is replayed
      // on chain and has to resolve the same way.
      let hivePermlink = generatedPermlink;
      if (incubationHandle) {
        try {
          const assetId = (new URL(capturedEmbedUrl).searchParams.get('v') || '').split('/')[1];
          if (assetId) hivePermlink = assetId;
        } catch { /* no parseable embed URL: keep the generated permlink */ }
      }
      const communityTag = typeof community === 'string' ? community : community?.name || 'hive-181335';

      // ⏱️ Timeline (long-form only). Chapters and links go into the metadata AND
      // into the description under "Video Chapters" (3+ from 0:00, each time
      // linked to that moment on 3speak.tv; the permlink is fixed above) and
      // "Video Links" headings, so PeakD/Ecency show them too.
      const timelineDuration = Number(videoDuration) || 0;
      const timeline = fromStories ? {} : timelineMeta(chapters, timelineLinks, { duration: timelineDuration });
      const publishDescription = fromStories
        ? caption
        : applyTimelineToDescription(caption, timeline, { author: assetOwner, permlink: hivePermlink });

      // Build body: embed URL (video first) + description + credit to original author.
      // A short's optional title goes on top as a `## Title` heading: shorts are
      // Hive comments with no title field, and 3Speak shows that line as the
      // short's title (utils/shortTitle.js).
      let postBody = `${capturedEmbedUrl}\n\n${publishDescription}`;
      if (fromStories) postBody = withShortHeading(title, postBody);
      if (originalAuthor && originalPermlink) {
        // Use shorts link format when remix comes from a short
        const shortPl = originalShortPermlink || originalPermlink;
        const originalLink = fromStories
          ? `${window.location.origin}/shorts?v=${originalAuthor}/${shortPl}`
          : `${window.location.origin}/@${originalAuthor}/${originalPermlink}`;
        postBody += `\n\n---\n*Based on a video by [@${originalAuthor}](${originalLink})*`;
        postBody += remixChainMarkdown(remixChain);
      }
      postBody += soundCreditsMarkdown(musicCredits);

      // A teaser points at what it teases (other front ends read the line; the
      // Shorts page shows a card from 3speak.source instead).
      if (teaserOf && !streamClip && !(originalAuthor && originalPermlink)) {
        postBody += `\n\n▶ Full video: https://3speak.tv/@${teaserOf.author}/${teaserOf.permlink}`;
      }

      // A take on an idea short links back to the idea in the shorts player.
      if (ideaOf && fromStories) {
        const line = ideaTakeMarkdown(ideaOf);
        if (line) postBody += `\n\n${line}`;
      }

      // "Watch on 3Speak" link at the bottom, pointing at the right page for the
      // content type: shorts → /shorts, regular videos → /watch. Always points at
      // the main instance (3speak.tv), never preview, regardless of where posted.
      // assetOwner, not user: a warm-up uploader has no Hive name yet, and `user`
      // wrote "v=null/..." into every warm-up post (issue #502).
      const watchPath = fromStories
        ? `/shorts?v=${assetOwner}/${hivePermlink}`
        : `/@${assetOwner}/${hivePermlink}`;
      postBody += `\n\n---\n▶ [Watch on 3speak.tv](https://3speak.tv${watchPath})`;

      // The creator's banner under it, long-form only: the auto-updating
      // 3speak.tv/banners/<user>.png (3speak-banners service), linked to their
      // channel. It needs a Hive account, so warm-up and incubating uploads get
      // none. server/import-batch.cjs writes the same line.
      if (!fromStories && user && !incubationHandle) {
        // No alt text: PeakD prints it as a caption under the image.
        postBody += `\n\n[![](https://3speak.tv/banners/${user}.png)](https://3speak.tv/user/${user})`;
      }

      // Only the community tag is added automatically (no '3speak', no 'short').
      // Shorts are identified by the embed-video `short` DB field, not a Hive tag.
      // The community tag is surfaced in the uploader's tag list and counts toward
      // the 10-tag limit, so the total never exceeds 10.
      const baseTags = fromStories
        ? ['hive-181335']
        : [communityTag];
      // When marked adult, append the canonical Hive `nsfw` tag so the whole Hive
      // ecosystem (and our hive_tags filter) treats it as NSFW.
      const userTags = [
        ...tagsPreview.filter(tag => !baseTags.includes(tag)),
        ...(isNsfw ? ['nsfw'] : []),
      ].filter((tag, i, a) => a.indexOf(tag) === i);

      // Embed ASSET owner/permlink (…/embed?v=owner/permlink) — this is what the
      // `video.info` block below carries so peakd/ecency render the player.
      // assetOwner, not user: normally this is overwritten from the embed URL
      // below, but the fallback ran with `null` for an incubating uploader and
      // would have written video.info.author = null into the post metadata.
      let embedOwner = assetOwner;
      let embedAssetPermlink = hivePermlink;
      try {
        const vParam = new URL(capturedEmbedUrl).searchParams.get('v') || '';
        const [o, p] = vParam.split('/');
        if (o) embedOwner = o;
        if (p) embedAssetPermlink = p;
      } catch { /* fall back to user / hive permlink */ }

      // OpenAttribute: read the source aspect off the file we are publishing.
      // Resolves null (and the attribute is then omitted) when there is no local
      // file — a remix that reuses an existing embed never had one.
      const oaOrientation = await probeVideoOrientation(videoFile);

      // Collab post: a regular video by a Hive account naming someone else.
      const collab = (!fromStories && !incubationHandle && collaborator?.account && collaborator.account !== user)
        ? collaborator : null;

      // What this was made from (lib/derived.js): a live stream's clip (or the
      // host's recap of it) names the stream's VOD (host/room); a teaser names the
      // video or premiere it teases; a Short from a video names that video, a clip
      // when it is the creator's own, a remix otherwise.
      const madeFrom = streamClipMetadata(streamClip)
        ? derivedSource({ kind: streamClip.recap ? 'recap' : 'stream_clip', author: streamClip.host, permlink: streamClip.room, start: streamClip.offsetSec })
        : (originalAuthor && originalPermlink
          ? derivedSource({
            kind: String(originalAuthor).toLowerCase() === String(user).toLowerCase() ? 'clip' : 'remix',
            author: originalAuthor,
            permlink: originalPermlink,
            start: sourceRange?.start,
            end: sourceRange?.end,
          })
          : (teaserOf ? derivedSource({ kind: 'teaser', author: teaserOf.author, permlink: teaserOf.permlink }) : null));
      const jsonMetadata = {
        app: '3speak/embed',
        format: 'markdown',
        tags: [...baseTags, ...userTags],
        // The language spoken in it (utils/contentLanguage.js).
        ...(contentLanguage ? { language: contentLanguage } : {}),
        // Who made it with the author (routes/collabs.js on the checker reads it
        // back from the post and invites them). The split is a beneficiary below.
        ...(collab ? { collaborators: [collab.account] } : {}),
        // A poll: our block and the Hive Open Polls fields (PeakD and Ecency
        // show it too); the question is the creator's own, not the title.
        ...(pollMeta ? { poll: pollMeta, ...openPollFields(pollQuestion, pollMeta) } : {}),
        // Top-level `image: [url]` is the Hive-wide convention frontends read to
        // pick a post's cover (peakd, ecency, hive.blog, …). Only add it when we
        // actually have a thumbnail — otherwise we'd post `image: [null]` which
        // some renderers choke on. The same field is duplicated inside `video`
        // for legacy 3Speak readers that look for it there.
        ...(thumbnailUrl ? { image: [thumbnailUrl] } : {}),
        // Top-level `links` array — the Hive-wide convention (peakd, ecency, …)
        // for cataloguing the URLs in the body. Listing the play.3speak.tv embed
        // here is what lets other frontends detect and render the 3Speak player
        // inline (matches the Snapie.io posts). `capturedEmbedUrl` is already the
        // canonical `https://play.3speak.tv/embed?v=owner/permlink` form that the
        // body leads with.
        links: [capturedEmbedUrl],
        video: {
          platform: '3speak',
          url: capturedEmbedUrl,
          reusable: (originalAuthor && originalPermlink) ? true : reusable,
          ...(thumbnailUrl ? { thumbnail: thumbnailUrl } : {}),
          ...(originalAuthor ? { originalAuthor, originalPermlink } : {}),
          ...(originalAuthor && remixChain.length ? { remixChain } : {}),
          // Clipped from a live stream: whose show, who clipped it, where.
          ...(streamClipMetadata(streamClip) ? { streamClip: streamClipMetadata(streamClip) } : {}),
          ...(musicCredits.length ? { sound: primarySoundMetadata(musicCredits) } : {}),
          // Listed as a premiere: the watch page asks the checker for its
          // countdown, shared start and chat (lib/premieres.js).
          ...(isScheduled && scheduleDateTime && isPremiere && !fromStories ? { premiere: true } : {}),
          // Chapters + link toasters (utils/videoTimeline.js). Read by the watch
          // page and the embed player; nothing when the creator added none.
          ...timeline,
          // Legacy 3Speak `info` block. Other Hive frontends (peakd, ecency, …)
          // render the player by reading video.info.author + video.info.permlink
          // to build the embed — WITHOUT it they request an EMPTY owner/permlink
          // and show nothing. Mirrors the schema of classic 3speak.tv posts, and
          // our own PostView/WatchedView/chatLinks read video.info too.
          info: {
            platform: '3speak',
            author: embedOwner,
            permlink: embedAssetPermlink,
            title: title || '',
            duration: Number(videoDuration) || 0,
            ...(thumbnailUrl ? { sourceMap: [{ url: thumbnailUrl, type: 'thumbnail' }] } : {}),
          },
        },
        // OpenAttribute. A short is a MicroPost: without this it depends on the
        // reading app having peak.snaps in its own container list, and any app
        // that does not falls through to plain `Comment`. A regular upload is an
        // Article, which is what the spec's rules would infer anyway — the value
        // there is that the reader stops guessing and gets the attribute below.
        ...oaEnvelope(fromStories ? OA_MICROPOST : OA_ARTICLE),
        // `surface` is where this was published to be watched, not how long it
        // is: a 16-second landscape clip is still a `watch` video.
        ...threespeakVideo({
          surface: fromStories ? 'shorts' : 'watch',
          orientation: oaOrientation,
          duration: videoDuration,
        }),
        // 🔐 Marks the post as supporters-only so a watch page knows to ask the
        // gate before trying to play anything. It is a HINT for rendering, never
        // the access decision: the gate re-checks entitlement on every manifest
        // and key request, so editing this out of the post buys nothing.
        // The gate knows the asset by its EMBED permlink, which is not always
        // the Hive permlink (a remix reuses an existing asset), so it is stored
        // explicitly rather than re-derived by every reader.
        // `publicAt`: the early-access date, a hint for cards and the watch page
        // ("members first, everyone from …"); the gate keeps its own copy.
        ...(gated ? { gated: true, gatedVideoId: embedAssetPermlink, ...(earlyAccessBody(gated, gatedPublicAt).public_at ? { publicAt: earlyAccessBody(gated, gatedPublicAt).public_at } : {}) } : {}),
        // Per-video ad opt-out, namespaced like the account-level `3speak.ads` in
        // posting_json_metadata: `ads: false` = no ads, `rolls: false` = banners
        // and tickers only. Written only when off: the post is the creator's
        // signed record, and the checker mirrors it from the chain (routes/
        // advertise.js, /creator/video-ads/sync), so no separate signature is asked.
        // `story: true` lives in the same namespace: the post is the author's signed
        // claim that this short expires after 24h, which the checker reads back
        // (routes/stories.js) instead of asking for another signature.
        // `source`: what this was made from, in the shape every derived post
        // shares (lib/derived.js), for the source's "Made from this" rail.
        ...((!videoAdsEnabled || !videoRollsEnabled || (isStory && fromStories) || madeFrom) ? {
          '3speak': {
            ...(!videoAdsEnabled ? { ads: false } : (!videoRollsEnabled ? { rolls: false } : {})),
            ...(isStory && fromStories ? { story: true, ...(storyMembersOnly ? { membersOnly: true } : {}) } : {}),
            ...(madeFrom ? { source: madeFrom } : {}),
          },
        } : {}),
        // ▶️ Where an imported video came from (/import): provenance on the
        // creator's own signed record, for later features (dedupe, re-sync,
        // "originally on …") without depending on our server's bookkeeping.
        ...(importSource ? {
          imported_from: {
            platform: importSource.platform,
            id: String(importSource.id).replace(/^[a-z]+:/, ''),
            url: importSource.url,
          },
        } : {}),
      };

      // Build comment_options. The beneficiaries go on the post even when the
      // author declines the payout: they earn nothing then, but the credit to
      // a remix's or a sound's creator stays on Hive with the post, as the
      // review step shows it.
      let allBeneficiaries = [];
      let parsedBeneficiaries = beneficiaries;
      if (typeof parsedBeneficiaries === 'string') {
        try { parsedBeneficiaries = JSON.parse(parsedBeneficiaries); } catch { parsedBeneficiaries = []; }
      }

      // Start with user-set beneficiaries (from the UI list, includes locked items)
      const beneMap = new Map();
      for (const b of (Array.isArray(parsedBeneficiaries) ? parsedBeneficiaries : [])) {
        beneMap.set(b.account, Math.max(beneMap.get(b.account) || 0, b.weight));
      }

      // Apply locked beneficiaries: 10% threespeakfund + 1% encoder.pay for
      // non-Pro users (both skipped for Pro subscribers) + the original
      // creator's share on a remix/clip, 15% stepping down a chain (kept for
      // both tiers). encoder.pay rides on
      // embed uploads specifically because they go through 3Speak's encoder.
      enforceLockedBeneficiaries(beneMap, {
      isPremium,
      username: user,
      includeEncoder: true,
      originalAuthor: originalAuthor && originalPermlink ? originalAuthor : null,
      remixAuthors: originalAuthor && originalPermlink ? remixChainAuthors(remixChain, user) : [],
      soundAuthors: soundAuthorsOf(musicCredits, user),
      });
      // A stream clip's share: the clipper (host posts) or the host (clipper posts).
      applyClipShare(beneMap, streamClip, user);

      // The collaborator's split: their share of what the author keeps after
      // every other beneficiary (lib/collabs.js collabWeight). Skipped, with a
      // note in the log, when Hive's beneficiary limit leaves no room.
      if (collab) {
        const others = [...beneMap.entries()].filter(([a]) => a !== collab.account).map(([account, weight]) => ({ account, weight }));
        const w = collabWeight(others, collab.split);
        if (w) beneMap.set(collab.account, w);
        else addMessage(t('social.collab.noRoom', { user: collab.account }), 'error');
      }

      // Convert map to sorted array (sorted by account name — required by Hive protocol)
      allBeneficiaries = [...beneMap.entries()]
        .map(([account, weight]) => ({ account, weight }))
        .sort((a, b) => a.account.localeCompare(b.account));

      const commentOptions = {
        author: user,
        permlink: hivePermlink,
        max_accepted_payout: declineRewards ? '0.000 HBD' : '1000000.000 HBD',
        percent_hbd: rewardPowerup ? 0 : 10000,
        allow_votes: true,
        allow_curation_rewards: true,
        // Hive rejects an empty beneficiaries extension ("Must specify at least one
        // beneficiary") — Premium users with no beneficiaries have an empty list —
        // but the broadcaster's serializer needs `extensions` to be an array. So use
        // an empty array (not a missing field, and not an empty-beneficiaries entry).
        extensions: allBeneficiaries.length > 0 ? [[0, { beneficiaries: allBeneficiaries }]] : [],
      };

      // Determine parent:
      // - Short remix → comment under the original short
      // - New short → reply to @peak.snaps latest container post
      // - Regular video → root post in community
      let parentAuthor = '';
      let parentPermlink = communityTag;

      if (fromStories && originalAuthor && originalPermlink) {
        // Remix of an existing short → post as comment under the original
        parentAuthor = originalAuthor;
        parentPermlink = originalPermlink;
        addMessage(t('upload.publishing.log.replyingTo', { author: parentAuthor, permlink: parentPermlink }));
      } else if (fromStories) {
        addMessage(t('upload.publishing.findingSnapsContainer'));
        setStatusText(t('upload.publishing.findingSnapsContainer'));
        try {
          // @peak.snaps always has a live container (a new one every ~8-13h,
          // and the previous one keeps accepting replies), so a failure here
          // is the RPC node, not a gap in the containers. The shared resolver
          // therefore walks every configured node and both hivemind APIs,
          // retrying in rounds, instead of giving up after one call.
          const container = await resolveSnapsContainer({
            onProgress: (msg) => { addMessage(msg); setStatusText(msg); },
          });
          parentAuthor = container.author;
          parentPermlink = container.permlink;
          addMessage(t('upload.publishing.log.replyingTo', { author: parentAuthor, permlink: parentPermlink }));
        } catch (snapErr) {
          console.error('Failed to fetch snaps container:', snapErr);
          throw new Error(snapErr?.message || t('upload.errors.noSnapsContainer'));
        }
      }

      // ─── Scheduled-post branch ─────────────────────────────────────
      // If the user toggled "schedule this post", we don't broadcast now.
      // Instead we ensure @threespeak is in their posting account_auths (asks
      // for an account_update2 signature on the first scheduled post ever),
      // then POST the fully-built post to the checker, which has a 5-minute
      // cron that broadcasts due posts as @threespeak on the user's behalf.
      const asDraft = saveAsDraft && !fromStories && !incubationHandle;
      if (((isScheduled && scheduleDateTime) || asDraft) && !fromStories) {
        try {
          setStatusText(t('upload.publishing.checkingAuthority'));
          addMessage(t('upload.publishing.checkingAuthority'));
          const hasAuth = await hasThreespeakPostingAuth(user);
          if (!hasAuth) {
            setStatusText(t('upload.publishing.authorizingStatus'));
            addMessage(t('upload.publishing.log.authorizing'));
            await addThreespeakToPostingAuth(user);
            addMessage(t('upload.publishing.log.authorized'));
          }

          // The HTML datetime-local string is local-tz; convert to a real ISO UTC.
          // A draft has no time at all.
          const scheduledOnIso = asDraft ? null : new Date(scheduleDateTime).toISOString();

          // Auth: the app key, plus the owner's signature over this create
          // (utils/scheduledPostProof.js: @threespeak via our API for every login,
          // the wallet itself as a fallback). The checker also verifies on chain
          // that the user granted @threespeak posting authority (ensured above;
          // the cron relies on it).
          const payoutOptions = declineRewards ? 'decline' : (rewardPowerup ? 'powerup' : 'default');
          const checkerBase =
            import.meta.env.VITE_SCHEDULED_POSTS_API_URL || 'https://prod-checker.okinoko.io';
          const url = `${checkerBase.replace(/\/$/, '')}/scheduled-posts/create`;

          // The embedvideos service indexes uploads by their own permlink. We extract
          // it from the capturedEmbedUrl (format: ?v=<owner>/<embedPermlink>) so the
          // cron can later link the broadcast Hive post back to the embed-video record.
          let embedPermlink = null;
          try {
            const v = new URL(capturedEmbedUrl).searchParams.get('v');
            if (v) embedPermlink = v.split('/').pop() || null;
          } catch { /* leave null — link step in cron is best-effort */ }

          setStatusText(t(asDraft ? 'episodes.drafts.saving' : 'upload.publishing.savingScheduled'));
          addMessage(t(asDraft ? 'episodes.drafts.saving' : 'upload.publishing.savingScheduled'));
          // Signed right before the write (the checker allows 5 minutes), over
          // the very scheduledOn string the body carries (a draft: no time).
          const proof = await proveScheduledPost(asDraft
            ? { action: 'draft', owner: assetOwner, permlink: hivePermlink }
            : { action: 'create', owner: assetOwner, permlink: hivePermlink, scheduledOn: scheduledOnIso });
          const resp = await axios.post(url, {
            ...proof,
            owner: assetOwner,
            permlink: hivePermlink,
            ...(asDraft ? { draft: true } : { scheduledOn: scheduledOnIso }),
            title,
            description: publishDescription,
            body: postBody,
            tags: jsonMetadata.tags,
            jsonMetadata,
            beneficiaries: allBeneficiaries,
            payoutOptions,
            thumbnail: thumbnailUrl,
            parentAuthor,
            parentPermlink,
            embedPermlink,
            // "Add to my blog": the checker reblogs it once the cron publishes it.
            reblog: !!addToBlog && !fromStories,
            // Opt-in: off unless the creator switched it on in the schedule sheet.
            premiere: !!isPremiere,
          }, {
            headers: CHECKER_API_KEY ? { Authorization: `Bearer ${CHECKER_API_KEY}` } : {},
          });

          if (resp.status !== 201 || !resp.data?.success) {
            throw new Error(resp.data?.error || t('upload.errors.scheduleSaveFailed'));
          }

          // We deliberately SKIP the regular Hive broadcast and the embed-link
          // step here — the cron does both at publish time.
          if (asDraft) {
            setStatusText(t('episodes.drafts.saved'));
            addMessage(t('episodes.drafts.savedLong'), 'success');
            toast.success(t('episodes.drafts.saved'));
          } else {
            setStatusText(t('upload.publishing.scheduledFor', { when: new Date(scheduledOnIso).toLocaleString() }));
            addMessage(t('upload.publishing.scheduledFor', { when: new Date(scheduledOnIso).toLocaleString() }), 'success');
            toast.success(t('upload.publishing.scheduled'));
          }
          // The subtitles go on now, under the permlink the post will have.
          await saveAuthorSubtitles(hivePermlink, embedPermlink);
          setCompleted(true);
          setUploading(false);
          setUploadProgress(100);
          // ⏳ The scheduled time is taken now: every publish quota on screen reads again.
          if (!asDraft) refreshPublishQuota();
          return;
        } catch (schedErr) {
          console.error('Scheduled-post error:', schedErr);
          // ⏳ The checker refused the time (the free plan's daily publish
          // limit, 429): the studio's notes read the quota again and show what
          // takes it. The message below says the same (scheduledPostWriteError).
          if (publishLimitFromError(schedErr)) refreshPublishQuota();
          const msg = scheduledPostWriteError(schedErr, t('upload.errors.couldNotSchedule'));
          const failKey = asDraft ? 'episodes.drafts.saveFailed' : 'upload.errors.scheduleFailed';
          addMessage(t(failKey, { msg }), 'error');
          toast.error(t(failKey, { msg }));
          throw schedErr;
        }
      }

      // Policy: video posts in the embed route are broadcast by @threespeak, not
      // signed by the user. Every aioha login (Keychain/HiveAuth/PeakVault/Ledger
      // /HiveSigner) routes its post through our server, which signs+broadcasts as
      // @threespeak on the user's behalf (they granted @threespeak posting
      // authority via the pre-upload gate). ButrAuth (getCurrentProvider() ===
      // null) keeps its own cookie-authenticated server path via commentWithAioha.
      const useThreespeakProxy = !!getCurrentProvider();
      if (useThreespeakProxy) {
        addMessage(t('upload.publishing.log.viaThreespeak'));
      }

      let result;

      // Not for an incubating user: the dual post is two ops in ONE transaction,
      // which is atomic on chain and which the off-chain path deliberately will
      // not half-apply. They get the single post; the "I remixed this" reply is
      // a courtesy notification, not the upload itself.
      if (originalAuthor && originalPermlink && !fromStories && !incubationHandle) {
        // Dual post (non-short remix): video post + comment on original video
        addMessage(t('upload.publishing.log.creatingRemixPost'));

        const mainPostOp = ['comment', {
          parent_author: parentAuthor,
          parent_permlink: parentPermlink,
          author: user,
          permlink: hivePermlink,
          title: title,
          body: postBody,
          json_metadata: JSON.stringify(jsonMetadata),
        }];

        const commentOptionsOp = ['comment_options', commentOptions];

        const replyPermlink = `re-${originalAuthor}-${Date.now()}`;
        const replyBody = `I created a remix/clip from this video!\n\nCheck it out: [${title || 'My remix'}](${window.location.origin}/@${user}/${hivePermlink})`;
        const replyOp = ['comment', {
          parent_author: originalAuthor,
          parent_permlink: originalPermlink,
          author: user,
          permlink: replyPermlink,
          title: '',
          body: replyBody,
          // A notification pointing at the remix, not the remix itself, so it
          // carries no video attribute — only the envelope saying what it is.
          json_metadata: JSON.stringify({ app: '3speak/embed', tags: ['3speak'], ...oaEnvelope(OA_COMMENT) }),
        }];

        const remixOps = [mainPostOp, commentOptionsOp, replyOp];
        result = useThreespeakProxy
          ? await broadcastViaThreespeak(remixOps)
          : await broadcastWithAioha(remixOps, KeyTypes.Posting);
      } else {
        // Single post: shorts (including short remixes) and regular uploads
        if (useThreespeakProxy) {
          // Build the raw ops commentWithAioha would have built, and post them
          // server-side as @threespeak.
          const ops = [
            ['comment', {
              parent_author: parentAuthor,
              parent_permlink: parentPermlink,
              author: user,
              permlink: hivePermlink,
              title: fromStories ? '' : title,
              body: postBody,
              json_metadata: JSON.stringify(jsonMetadata),
            }],
            ['comment_options', commentOptions],
          ];
          result = await broadcastViaThreespeak(ops);
        } else {
          result = await commentWithAioha(
            parentAuthor,
            parentPermlink,
            hivePermlink,
            fromStories ? '' : title,
            postBody,
            jsonMetadata,
            commentOptions
          );
        }
      }

      if (!result.success) {
        throw new Error(t('upload.errors.hivePostFailed'));
      }

      // "Add to my blog": reblog the video right after it is out, as its own
      // broadcast (the way Ecency does it). Regular videos only. Never fails
      // the upload: the video is published either way.
      if (addToBlog && !fromStories && !incubationHandle) {
        try {
          const reblog = [reblogOp(user, user, hivePermlink)];
          if (useThreespeakProxy) await broadcastViaThreespeak(reblog);
          else await broadcastWithAioha(reblog, KeyTypes.Posting);
        } catch (reblogErr) {
          toast.error(t('upload.errors.addToBlogFailed', { error: reblogErr?.message || '' }));
        }
      }

      addMessage(t('upload.publishing.log.postedToHive'));

      // Collab: the checker reads the post back and invites the co-creator.
      // In the background: the upload is done either way.
      if (collab && !result.incubation) {
        registerCollab(user, hivePermlink).catch(() => {});
      }
      setStatusText(t('upload.publishing.linkingEmbed'));

      // ─── Step 3: Link embed video to Hive post ───
      const vParam = new URL(capturedEmbedUrl).searchParams.get('v');
      const embedPermlink = vParam ? vParam.split('/').pop() : null;
      // Target the SAME server the bytes went to (the returned embed URL is the
      // shared player host, not the upload server, so we can't derive it).
      const embedApiBase = chosenEmbedBaseRef.current || EMBED_API_URL;

      try {
        // Skipped when the post went off-chain: there is no Hive post to point
        // at, and sending hive_author: null would write a broken association
        // that the graduation replay would then have to unpick.
        if (embedPermlink && embedApiBase && !result.incubation) {
          await fetch(`${embedApiBase}/video/${embedPermlink}/hive`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}),
            },
            body: JSON.stringify(await withVideoOwnerProof({
              hive_author: user,
              hive_permlink: hivePermlink,
              hive_title: fromStories ? shortHeading(postBody) : title,
              hive_body: postBody,
              hive_tags: ['3speak', ...tagsPreview],
            }, 'hive', user, embedPermlink)),
          });
          addMessage(t('upload.publishing.log.embedLinked'));
        }
      } catch (linkErr) {
        console.warn('Failed to link embed video to Hive post:', linkErr);
        addMessage(t('upload.publishing.log.embedLinkFailed'), 'warning');
      }

      // ─── Step 4: Update thumbnail on embed service ───
      if (thumbnailUrl && embedPermlink && embedApiBase) {
        try {
          await fetch(`${embedApiBase}/video/${embedPermlink}/thumbnail`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {}),
            },
            body: JSON.stringify(await withVideoOwnerProof({ thumbnail_url: thumbnailUrl }, 'thumbnail', user, embedPermlink)),
          });
          addMessage(t('upload.publishing.log.thumbnailLinked'));
        } catch (thumbLinkErr) {
          console.warn('Failed to set embed thumbnail:', thumbLinkErr);
          addMessage(t('upload.publishing.log.thumbnailLinkFailed'), 'warning');
        }
      }

      // ─── Per-video ad opt-out ───
      // Only needed when off: an absent row already means ads on. Non-fatal, but
      // surfaced, because a quiet failure means ads play on a video the creator
      // said should have none. A scheduled post is synced by the checker itself.
      if ((!videoAdsEnabled || !videoRollsEnabled) && !result.incubation) {
        try {
          await syncVideoAdOptOut(user, hivePermlink);
          addMessage(t(videoAdsEnabled ? 'upload.publishing.log.rollsOffSaved' : 'upload.publishing.log.adsOffSaved'), 'success');
        } catch (adsErr) {
          console.warn('Failed to save per-video ad opt-out:', adsErr);
          addMessage(t(videoAdsEnabled ? 'upload.publishing.log.rollsOffFailed' : 'upload.publishing.log.adsOffFailed'), 'warning');
          toast.error(t(videoAdsEnabled ? 'upload.publishing.rollsOffFailedToast' : 'upload.publishing.adsOffFailedToast'));
        }
      }

      // ─── Channel trailer ───
      // After the post exists, never before: the checker verifies the permlink
      // really belongs to this creator before pinning it. Non-fatal — the video
      // is published either way, so a failure here is a warning, not an error.
      if (isChannelTrailer) {
        try {
          await setChannelTrailer(user, hivePermlink, { author: user });
          addMessage(t('upload.publishing.log.trailerSet'), 'success');
        } catch (trailerErr) {
          console.warn('Failed to set channel trailer:', trailerErr);
          addMessage(t('upload.publishing.log.trailerFailed'), 'warning');
          // Surfaced, not just logged into the status list: the video publishes
          // fine either way, so a quiet failure looks like the toggle did nothing.
          toast.error(t('upload.publishing.trailerFailedToast'));
        }
      }

      // ─── Story: start its 24 hours ───
      // Until the checker has read the flag back, the short behaves like any other
      // (it would even show in the shorts feeds), so this one is worth a warning.
      if (isStory && fromStories && !result.incubation) {
        try {
          await registerStory(user, hivePermlink);
          addMessage(t('upload.publishing.log.storyRegistered'), 'success');
        } catch (storyErr) {
          console.warn('Failed to register the story:', storyErr);
          addMessage(t('upload.publishing.log.storyRegisterFailed'), 'warning');
          toast.error(t('upload.publishing.storyRegisterFailedToast'));
        }
      }

      // ─── Members-only video: the one-time unlock price ───
      // After the post exists: a subs one_time offer (one more wallet signature),
      // then the signed checker PUT. Non-fatal: the creator can set it again on
      // the watch page.
      if (gated && postOneTime.on && Number(postOneTime.price) > 0 && !result.incubation && user) {
        try {
          await createOneTimeSale({
            name: `Unlock ${hivePermlink}`.slice(0, 100),
            description: `One-time unlock of @${user}/${hivePermlink} on 3Speak`,
            asset: postOneTime.asset,
            price: Number(postOneTime.price),
            save: (offerId) => savePaidPost(user, hivePermlink, { offerId, asset: postOneTime.asset, price: Number(postOneTime.price), videoId: embedAssetPermlink }),
          });
          addMessage(t('memberships.unlock.saved'), 'success');
        } catch (saleErr) {
          console.warn('Failed to set the one-time unlock price:', saleErr);
          addMessage(t('memberships.unlock.uploadFailed'), 'warning');
          toast.error(t('memberships.unlock.uploadFailed'));
        }
      }

      // ─── Made from another post: onto its "Made from this" rail ───
      // Best effort and not awaited: the post already says where it is from.
      if (madeFrom && !result.incubation) registerDerivedLater(user, hivePermlink);

      // ─── A Short's series: the next part ───
      // After the post exists (the indexer checks the item). Non-fatal: the Short
      // is out either way and can be added from the series page.
      if (fromStories && seriesId && !result.incubation) {
        try {
          await addToPlaylist(seriesId, user, hivePermlink, SERIES_APPEND_POSITION);
          addMessage(t('episodes.series.addedLog'), 'success');
        } catch (seriesErr) {
          console.warn('Failed to add the short to its series:', seriesErr);
          addMessage(t('episodes.series.addFailed'), 'warning');
          toast.error(t('episodes.series.addFailed'));
        }
      }

      // ─── The shorts editor's captions: the Short's subtitles ───
      // After the post exists, under its Hive permlink (what the watch page and
      // the transcript ask for). The author adds the language (checker POST
      // /subtitles/edit); burnt-in ones are marked so CC stays off for them by
      // default. Non-fatal: the Short is out either way. Not when the creator's
      // own lines are in that language: those were made from these and replace them.
      const replacedByOwn = linesForSaving(authorSubtitles.lines).length > 0
        && subtitleLanguage(editorSubtitles?.language) === authorSubtitles.lang;
      if (editorSubtitles?.cues?.length && !result.incubation && user && !replacedByOwn) {
        try {
          await saveCaptionEdit({ author: user, permlink: hivePermlink, lang: editorSubtitles.language || 'en', cues: editorSubtitles.cues, burnedIn: editorSubtitles.burnedIn === true });
          addMessage(t('editorLink.captionsSaved'), 'success');
        } catch (capErr) {
          console.warn('Failed to save the editor captions as subtitles:', capErr);
          addMessage(t('editorLink.captionsFailed'), 'warning');
        }
      }

      // ─── The creator's own subtitles (the Subtitles page) ───
      // Non-fatal like the rest after the post: the video is out either way.
      if (!result.incubation) await saveAuthorSubtitles(hivePermlink, embedPermlink);

      // ─── Imported video: remember it is on 3Speak now ───
      // Non-fatal and silent: it only feeds the ✓ on the import page.
      if (importSource && !result.incubation) {
        markImportPublished(importSource.id, hivePermlink).catch((e) => console.warn('Could not record the import:', e.message));
      }

      // ─── Done ───
      setStatusText(t('upload.publishing.completed'));
      setPublishedPermlink(hivePermlink);
      setCompleted(true);
      setUploading(false);
      refreshUploadQuota();
      refreshPublishQuota();
      addMessage(t('upload.publishing.log.published'), 'success');
      toast.success(t('upload.publishing.publishedToast'));

    } catch (err) {
      console.error('Publish error:', err);
      if (isUploadLimitError(err)) {
        addMessage(err.message, 'error');
        reportUploadLimit(err);
        setUploading(false);
        setStatusText('');
        return;
      }
      // ⏳ A scheduled time the checker refused (daily publish limit): already
      // worded by the scheduled-post branch, and the review shows what takes it.
      if (publishLimitFromError(err)) {
        setUploading(false);
        setStatusText('');
        return;
      }
      addMessage(t('upload.errors.uploadFailedWith', { msg: err.message }), 'error');
      toast.error(t('upload.errors.uploadFailedWith', { msg: err.message }));
      setUploading(false);
      setStatusText('');
    }
  };

  const value = {
    // Read by the publish summary so it shows the same locked splits publishing adds
    isPremium,
    // Step
    step, setStep,
    // Video
    videoFile, setVideoFile,
    prevVideoFile, setPrevVideoFile,
    videoDuration, setVideoDuration,
    videoMode, setVideoMode,
    clearVideoSelection,
    // Thumbnail
    generatedThumbnail, setGeneratedThumbnail,
    selectedThumbnail, setSelectedThumbnail,
    thumbnailFile, setThumbnailFile,
    selectedIndex, setSelectedIndex,
    thumbnailDesign, setThumbnailDesign,
    editedThumbnail, setEditedThumbnail,
    thumbnailExtras, setThumbnailExtras,
    pickFirstThumbnail,
    // Details
    title, setTitle,
    description, setDescription,
    tagsInputValue, setTagsInputValue,
    tagsPreview, setTagsPreview,
    community, setCommunity,
    addToBlog, setAddToBlog,
    beneficiaries, setBeneficiaries,
    declineRewards, SetDeclineRewards,
    rewardPowerup, setRewardPowerup,
    isNsfw, setIsNsfw,
    contentLanguage, setContentLanguage,
    videoAdsEnabled, setVideoAdsEnabled,
    videoRollsEnabled, setVideoRollsEnabled,
    isChannelTrailer, setIsChannelTrailer,
    collaborator, setCollaborator,
    streamClip, setStreamClip,
    teaserOf, setTeaserOf,
    ideaOf, setIdeaOf,
    sourceRange, setSourceRange,
    isScheduled, setIsScheduled,
    scheduleDateTime, setScheduleDateTime,
    isPremiere, setIsPremiere,
    saveAsDraft, setSaveAsDraft,
    seriesId, setSeriesId,
    pollOn, setPollOn,
    pollQuestion, setPollQuestion,
    pollOptions, setPollOptions,
    pollDays, setPollDays,
    // Community data
    communitiesData, setCommunitiesData,
    // Modals
    isOpen, setIsOpen,
    benficaryOpen, setBeneficiaryOpen,
    BeneficiaryList, setBeneficiaryList,
    list, setList,
    remaingPercent, setRemaingPercent,
    // Publish state
    uploading, setUploading,
    completed, setCompleted,
    uploadProgress, setUploadProgress,
    statusText, setStatusText,
    uploadDetail, setUploadDetail,
    statusMessages, setStatusMessages,
    embedUrl, setEmbedUrl,
    publishedPermlink,
    importSource, setImportSource,
    // ⏳ The daily limit the embed API refused this video with, or null
    uploadLimit,
    // Background ('early') video upload that starts on the details step
    videoUploadStatus,
    selectedEndpoint,
    startEarlyUpload,
    // Opt-in "reliable" (resumable chunked, PATCH-free) upload fallback
    // Prefilled flow (e.g. Hangouts server-side recording)
    prefilled,
    prefilledPermlink,
    prefilledOwner,
    prefilledEmbedUrl,
    setPrefilledFromQuery,
    // Entry origin
    fromStories, setFromStories,
    isStory, setIsStory,
    gated, setGated,
    gatedAllowlist, setGatedAllowlist,
    gatedPublicAt, setGatedPublicAt,
    storyMembersOnly, setStoryMembersOnly,
    postOneTime, setPostOneTime,
    // Original video attribution
    originalAuthor, setOriginalAuthor,
    originalPermlink, setOriginalPermlink,
    originalShortPermlink, setOriginalShortPermlink,
    remixChain, setRemixChain,
    musicCredits, setMusicCredits,
    editorSubtitles, setEditorSubtitles,
    authorSubtitles, setAuthorSubtitleLines, setAuthorSubtitleLang,
    authorSubtitlesRestored, setAuthorSubtitlesRestored,
    // Reusable flag
    reusable, setReusable,
    // Timeline step
    chapters, setChapters,
    timelineLinks, setTimelineLinks,
    timelineSeeded, setTimelineSeeded,
    // User
    user,
    navigate,
    // Functions
    publishToEmbed,
    resetUploadState,
    cancelEarlyUpload,
  };

  return (
    <EmbedUploadContext.Provider value={value}>
      {children}
    </EmbedUploadContext.Provider>
  );
}
