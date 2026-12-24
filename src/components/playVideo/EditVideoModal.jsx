import { useState, useEffect, useMemo, useRef } from 'react';
import { getHiveClient } from '../../utils/hiveNode';
import { createPortal } from 'react-dom';
import { useTranslation, Trans } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import axios from 'axios';
import { Client } from '@hiveio/dhive';
import { HIVE_API_NODES, CHECKER_URL, CHECKER_API_KEY } from '../../utils/config';
import { commentWithAioha } from '../../hive-api/aioha';
import { uploadThumbnail } from '../../utils/uploadThumbnail';
import { uploadVideoAsset, probeVideoDuration, registerMediaReplacement, fetchReplaceTarget, videoEntryPermlink } from '../../utils/uploadVideoAsset';
import { setChannelTrailer, fetchChannelTrailer, trailerMatches } from '../../utils/channelTrailer';
import { useAppStore } from '../../lib/store';
import PromoteModal from '../Promote/PromoteModal';
import ModalHeader from '../ModalHeader/ModalHeader';
import { Button, ChoiceCard, Progress, SettingRow, Toggle } from '../v2/ui';
import UploadServerNote from '../UploadServerNote/UploadServerNote';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import TimelineEditor, { withTimelineKeys, chapterIssues } from '../timeline/TimelineEditor';
import { readTimeline, withTimeline, applyTimelineToBody, chaptersFromText } from '../../utils/videoTimeline';
import { fetchPlaySource } from '../../lib/videoData';
import { fetchCreatorAdPrefs, syncVideoAdChoice } from '../../lib/advertiseData';
import { adsEnabledFor } from '../../utils/config';
import { withVideoOwnerProof } from '../../utils/videoOwnerProof';
import { saveVideoRotation } from '../../utils/saveVideoRotation';
import RotateVideo from './RotateVideo';
import { isMissingOnHive } from '../../utils/hiveUtils';
import { splitShortHeading, withShortHeading, SHORT_TITLE_MAX } from '../../utils/shortTitle';
import './EditVideoModal.scss';
import Composer from '../common/Composer/Composer';

// Every toast from this module is headed "Video"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Video');

const hiveClient = getHiveClient();

const TITLE_MIN = 5;
const TITLE_MAX = 250;
const MAX_TAGS = 10;

/**
 * Split a 3Speak post body into three parts:
 *   header  — thumbnail image link + "▶️ Watch on 3Speak" + separator
 *   middle  — the user's actual description (what we let them edit)
 *   footer  — trailing separator + "▶️ [3Speak]" link
 *
 * If the body doesn't match the expected shape, we treat the whole thing as
 * editable middle with empty header/footer — editing then preserves everything.
 */
function splitPostBody(body) {
  if (typeof body !== 'string' || !body) {
    return { header: '', middle: '', footer: '' };
  }

  const src = body.replace(/\r\n/g, '\n');

  // Header pattern:
  //   [![](thumbUrl)](watchUrl)\n\n
  //   ▶️ [Watch on 3Speak](watchUrl)\n\n
  //   ---\n
  // We match leniently: any whitespace between the three pieces, "▶️" optional
  // variants, optional surrounding whitespace.
  const headerRe = new RegExp(
    '^\\s*' +
    // thumbnail image link: [![alt](thumb)](watch)
    '(?:\\[\\s*!\\[[^\\]]*\\]\\([^)]*\\)\\s*\\]\\([^)]*\\)\\s*\\n+)?' +
    // "Watch on 3Speak" line
    '(?:(?:▶️|â–¶ï¸|▶)?\\s*\\[\\s*Watch on 3Speak\\s*\\]\\([^)]*\\)\\s*\\n+)?' +
    // horizontal rule
    '(?:-{3,}\\s*\\n+)?',
    ''
  );

  // Footer pattern (at end of body):
  //   \n---\n\n▶️ [3Speak](watchUrl)\n
  const footerRe = new RegExp(
    '(?:\\n+-{3,}\\s*)?' +
    '\\n+(?:▶️|â–¶ï¸|▶)?\\s*\\[\\s*3Speak\\s*\\]\\([^)]*\\)\\s*$',
    ''
  );

  const headerMatch = src.match(headerRe);
  const header = headerMatch ? headerMatch[0] : '';
  const afterHeader = src.slice(header.length);

  const footerMatch = afterHeader.match(footerRe);
  const footer = footerMatch ? footerMatch[0] : '';
  const middle = footerMatch
    ? afterHeader.slice(0, afterHeader.length - footer.length)
    : afterHeader;

  // If neither header nor footer matched, expose the full body so the author
  // doesn't lose anything on save.
  if (!header && !footer) {
    return { header: '', middle: src, footer: '' };
  }

  return { header, middle: middle.trim(), footer };
}

/**
 * The timeline as the creator is editing it, for the change check. Raw, not
 * normalised: a half-made chapter (no title yet) normalises away, and it must
 * still count as a change, or its error badge and the Save guard never show.
 */
function timelineSnapshot(chapters, links) {
  return JSON.stringify([
    (chapters || []).map((c) => [c.start, c.title]),
    // eslint-disable-next-line no-unused-vars
    (links || []).map(({ _k, _thumb, ...rest }) => rest),
  ]);
}

// Shorts are Hive comments (replies to a snaps container); videos are root posts.
// The watch page opens this dialog without `isShort`, so the post decides too.
const isReplyPost = (post) => !!post?.parent_author;

function recombinePostBody(header, middle, footer) {
  const parts = [];
  if (header) parts.push(header.replace(/\s+$/, ''));
  parts.push((middle ?? '').trim());
  if (footer) parts.push(footer.replace(/^\s+/, ''));
  return parts.filter(Boolean).join('\n\n') + '\n';
}

// Section head of the design (33b): a 4px bar in the tone, a title, an aside.
function SecHead({ tone = 'accent', title: label, aside }) {
  return (
    <div className="evm-sec__head">
      <span className={cx('evm-sec__bar', `is-${tone}`)} aria-hidden="true" />
      <h4 className="evm-sec__title">{label}</h4>
      {aside && <span className="evm-sec__aside">{aside}</span>}
    </div>
  );
}

/**
 * Modal for editing a video post on Hive.
 * Broadcasts a `comment` operation with the same author/permlink to replace
 * on-chain title, body and json_metadata. Video file itself is never touched.
 *
 * @param {boolean} isOpen
 * @param {() => void} onClose
 * @param {string} author          - video author (must equal logged-in user)
 * @param {string} permlink
 * @param {(changes: { title, body, tags, thumbnail }) => void} onSaved
 */
// `suggestedChapters` ([{ start, title }]): chapters to start from when the post
// has none yet (a stream VOD's highlights, components/StreamChapters); nothing is
// saved until the creator saves.
// `onOpenEditor(onFile)`: the Shorts page's "Shorts editor" button for an own
// Short. It opens the editor with this Short's video; the finished render comes
// back through `onFile` and replaces the video file like "Replace video" does.
export default function EditVideoModal({ isOpen, onClose, author, permlink, onSaved, isShort = false, suggestedChapters = null, onOpenEditor = null }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);

  // Read when the post loads (the load effect runs per open, not per prop change).
  const suggestedRef = useRef(suggestedChapters);
  suggestedRef.current = suggestedChapters;
  // Original on-chain post — source of truth for round-trip fidelity.
  const [original, setOriginal] = useState(null);
  // Editing a short: its optional title is a `## Title` line in the body.
  const shortEdit = isShort || isReplyPost(original?.post);

  // Editable fields
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(''); // middle section only — what the user edits
  const [bodyHeader, setBodyHeader] = useState(''); // 3Speak thumb+link header, rewrite thumb on save
  const [bodyFooter, setBodyFooter] = useState(''); // trailing 3Speak link
  const [tagsInput, setTagsInput] = useState('');
  // Auto-added taxonomy tags (3speak, the community/category, short) kept aside
  // so the editable tag count matches the uploader (which validates only the
  // user's own tags). Re-prepended on save.
  const [systemTags, setSystemTags] = useState([]);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbUploading, setThumbUploading] = useState(false);
  // Replacing the video FILE. The post keeps its permlink, payout, votes and
  // comments; only the embed asset it points at changes. A replacement is always
  // a NEW asset (the embed service has no in-place swap, and minting a fresh one
  // means existing embeds of the old file elsewhere keep working).
  const [newVideoFile, setNewVideoFile] = useState(null);
  const [videoUploadPct, setVideoUploadPct] = useState(0);
  const [videoUploading, setVideoUploading] = useState(false);
  const [newAsset, setNewAsset] = useState(null); // { embedUrl, owner, permlink }
  const [, setNewDuration] = useState(0);
  // Which embed host the pool picked for this upload — shown while it runs, so a
  // misbehaving upload can be traced to an endpoint without opening devtools.
  const [uploadHost, setUploadHost] = useState('');
  const videoUploadRef = useRef(null);
  const thumbInputRef = useRef(null);

  // Listing / NSFW / promotion (checker-backed, same as the full Edit page)
  const [listed, setListed] = useState(true);
  // A 3Speak video with no Hive post behind it (e.g. a stream recording whose
  // announcement never went through): nothing on chain to edit, but the owner
  // can still unlist it, since listing lives on the checker only.
  const [listingOnly, setListingOnly] = useState(false);
  const [isNsfw, setIsNsfw] = useState(false);
  // Degrees clockwise the players turn the picture (lib/videoRotation.js). On the
  // checker only, like the listing: nothing about it goes on chain.
  const [rotation, setRotation] = useState(0);
  const initialRotationRef = useRef(0);
  const [reusable, setReusable] = useState(true);
  const [promotedUntil, setPromotedUntil] = useState(null);
  // The checker doc's `short` flag: the watch page opens this modal without
  // `isShort`, so a short edited from there is only known by its doc.
  const [docShort, setDocShort] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const initialListedRef = useRef(true);
  const initialNsfwRef = useRef(false);
  const initialReusableRef = useRef(true);
  const initialThumbRef = useRef(''); // loaded thumbnail baseline (for dirty check)

  // Channel trailer. Offered only for landscape videos — the Overview trailer
  // frame is 16:9, the same reason the uploader hides it for shorts — and only to
  // the creator themself, since it pins the video to THEIR profile.
  // `trailerKnown` gates the row on having actually read the current value: a
  // toggle that defaulted to off after a failed read would offer to "set" a
  // trailer that is already this video, or hide that another one is pinned.
  const loggedInUser = useAppStore((st) => st.user);
  const isOwner = !!loggedInUser
    && String(loggedInUser).toLowerCase() === String(author || '').toLowerCase();
  const [isTrailer, setIsTrailer] = useState(false);
  const [trailerKnown, setTrailerKnown] = useState(false);
  const initialTrailerRef = useRef(false);

  // Ads on THIS video, stored in the post (json_metadata["3speak"]: `ads: false`
  // = none, `rolls: false` = banners and tickers only) and mirrored by the
  // checker. Offered only when the account carries ads (and the rolls switch only
  // when it carries rolls), the same rule as the uploader's Details step.
  const [videoAds, setVideoAds] = useState(true);
  const [videoRolls, setVideoRolls] = useState(true);
  const [accountAds, setAccountAds] = useState({ ads: false, rolls: false });

  // ⏱️ Timeline (long-form only): chapters + link toasters, the same editor as
  // the upload wizard's Timeline step. Previewed against the published stream
  // (HLS via play.3speak.tv), fetched only once the section is opened.
  const [tlChapters, setTlChapters] = useState([]);
  const [tlLinks, setTlLinks] = useState([]);
  // Visited, not "open": set the first time the Chapters & links tab is shown,
  // which is what asks for the published stream. Stays set until the dialog closes.
  const [tlOpen, setTlOpen] = useState(false);
  // Which tab is showing. Every opening starts on Details.
  const [tab, setTab] = useState('details');
  const [tlSrc, setTlSrc] = useState(null);
  const [tlSrcState, setTlSrcState] = useState('idle'); // idle | loading | done
  const [tlDuration, setTlDuration] = useState(0);
  const tlBaselineRef = useRef('');

  // The account's own ad setting decides which per-video switches mean anything.
  // Hidden until a definite answer, like the uploader: a failed read must not
  // offer a switch that would do nothing.
  useEffect(() => {
    if (!isOpen || !isOwner || !adsEnabledFor(author)) return undefined;
    let alive = true;
    fetchCreatorAdPrefs(author)
      .then((p) => {
        if (!alive) return;
        const ads = p?.adsEnabled === true;
        setAccountAds({ ads, rolls: ads && p?.rollsEnabled !== false });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [isOpen, isOwner, author]);

  // Fetch original post when modal opens
  useEffect(() => {
    if (!isOpen || !author || !permlink) return;

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    // No Hive post: open the Visibility choice alone when 3Speak has the video.
    const openListingOnly = async () => {
      try {
        const { data: doc } = await axios.get(`${CHECKER_URL}/videodetails/${author}/${permlink}`);
        if (cancelled) return;
        if (doc && (doc.owner || doc.permlink)) {
          const isListed = doc.listed_on_3speak !== false;
          setListed(isListed);
          initialListedRef.current = isListed;
          setListingOnly(true);
          setTab('settings');
        } else {
          setLoadError(t('watch.edit.errors.notFound'));
        }
      } catch {
        if (!cancelled) setLoadError(t('watch.edit.errors.notFound'));
      }
      if (!cancelled) setLoading(false);
    };

    (async () => {
      try {
        let post;
        try {
          post = await hiveClient.call('condenser_api', 'get_content', [author, permlink]);
        } catch (err) {
          // hivemind answers a missing post with an error, not an empty one.
          if (!isMissingOnHive(err)) throw err;
          post = null;
        }
        if (cancelled) return;
        if (!post || !post.author) {
          await openListingOnly();
          return;
        }

        let meta = {};
        try { meta = JSON.parse(post.json_metadata || '{}'); } catch { /* keep {} */ }

        // Extract current thumbnail
        let currentThumb = '';
        const sourceMap = meta.video?.info?.sourceMap;
        if (Array.isArray(sourceMap)) {
          const thumbEntry = sourceMap.find((s) => s.type === 'thumbnail');
          if (thumbEntry?.url) currentThumb = thumbEntry.url;
        }
        if (!currentThumb && Array.isArray(meta.image) && meta.image[0]) {
          currentThumb = meta.image[0];
        }

        // Tags: prefer json_metadata.tags (that's what publishers use),
        // fall back to post.category + json_metadata.tags merge minus duplicates
        const metaTags = Array.isArray(meta.tags) ? meta.tags : [];

        const { header, middle, footer } = splitPostBody(post.body || '');
        // A short's title is the `## Title` first line of its body
        // (utils/shortTitle.js): edited in the title field, put back on top on save.
        const shortPost = isShort || isReplyPost(post);
        const { heading, rest } = shortPost ? splitShortHeading(middle) : { heading: '', rest: middle };

        setOriginal({ post, meta });
        setTitle(shortPost ? heading : (post.title || ''));
        setBody(rest);
        setBodyHeader(header);
        setBodyFooter(footer);
        const tagNsfw = metaTags.some((tag) => String(tag).toLowerCase() === 'nsfw');
        // Separate the auto-added taxonomy (3speak, community/category, short)
        // and the nsfw flag from the user's own tags, so the count/limit here
        // matches the uploader (which validates only the user tags and prepends
        // the taxonomy). The taxonomy is preserved and re-added on save.
        const category = String(post.category || '').toLowerCase();
        const isSystemTag = (tag) => {
          const lc = String(tag).toLowerCase();
          return lc === '3speak' || lc === 'short' || lc === 'nsfw' || lc === category;
        };
        setSystemTags(metaTags.filter((tag) => isSystemTag(tag) && String(tag).toLowerCase() !== 'nsfw'));
        setTagsInput(metaTags.filter((tag) => !isSystemTag(tag)).join(' '));
        setThumbnailUrl(currentThumb);
        initialThumbRef.current = currentThumb;
        const metaReusable = meta.video?.reusable !== false;
        setReusable(metaReusable);
        initialReusableRef.current = metaReusable;
        const adNs = meta['3speak'] && typeof meta['3speak'] === 'object' ? meta['3speak'] : {};
        setVideoAds(adNs.ads !== false);
        setVideoRolls(adNs.ads === false || adNs.rolls !== false);
        // Timeline: the stored one, or (none yet) chapters already typed into
        // the description, so the editor starts from what viewers see today.
        const metaDuration = Number(meta.video?.info?.duration) || 0;
        const tl = readTimeline(meta);
        const savedChapters = tl.chapters.length ? tl.chapters : chaptersFromText(middle);
        // Suggested chapters only fill an empty timeline, and count as a change
        // (the baseline stays what the post has), so Save writes them.
        const suggested = suggestedRef.current;
        const startChapters = !savedChapters.length && suggested?.length ? suggested : savedChapters;
        setTlDuration(metaDuration);
        setTlChapters(withTimelineKeys(startChapters));
        setTlLinks(withTimelineKeys(tl.links));
        tlBaselineRef.current = timelineSnapshot(savedChapters, tl.links);
        setLoading(false);

        // Pull checker-backed state (listing, NSFW flag, promotion) from the doc.
        try {
          const { data: doc } = await axios.get(`${CHECKER_URL}/videodetails/${author}/${permlink}`);
          if (!cancelled && doc) {
            const isListed = doc.listed_on_3speak !== false;
            const nsfw = doc.isNsfwContent === true || tagNsfw
              || (Array.isArray(doc.hive_tags) && doc.hive_tags.some((tag) => String(tag).toLowerCase() === 'nsfw'));
            setListed(isListed);
            setIsNsfw(nsfw);
            setPromotedUntil(doc.promotedUntil || null);
            setDocShort(doc.short === true);
            const turned = Number(doc.rotation) || 0;
            setRotation(turned);
            initialRotationRef.current = turned;
            initialListedRef.current = isListed;
            initialNsfwRef.current = nsfw;
            // Shorts store their thumbnail on the checker (not the video
            // sourceMap), so use it as the current thumbnail when none was found
            // in the post metadata.
            if (isShort && doc.thumbnail_url) {
              setThumbnailUrl((prev) => prev || doc.thumbnail_url);
              if (!initialThumbRef.current) initialThumbRef.current = doc.thumbnail_url;
            }
          } else if (!cancelled) {
            setIsNsfw(tagNsfw);
            initialNsfwRef.current = tagNsfw;
          }
        } catch {
          if (!cancelled) { setIsNsfw(tagNsfw); initialNsfwRef.current = tagNsfw; }
        }

        // What is pinned as this creator's trailer right now, so the toggle
        // reflects reality and can also UNPIN this video.
        if (!isShort && isOwner) {
          try {
            const trailer = await fetchChannelTrailer(author);
            if (!cancelled) {
              const on = trailerMatches(trailer, author, permlink);
              setIsTrailer(on);
              initialTrailerRef.current = on;
              setTrailerKnown(true);
            }
          } catch { /* couldn't read it — leave the row out entirely */ }
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load post for edit:', err);
        setLoadError(t('watch.edit.errors.loadFailed'));
        setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [isOpen, author, permlink]);

  // Reset local state when the modal closes
  useEffect(() => {
    if (isOpen) return;
    setOriginal(null);
    setTitle('');
    setBody('');
    setBodyHeader('');
    setBodyFooter('');
    setTagsInput('');
    setSystemTags([]);
    setThumbnailUrl('');
    initialThumbRef.current = '';
    setLoadError(null);
    setSaving(false);
    setListed(true);
    setListingOnly(false);
    setIsNsfw(false);
    setReusable(true);
    setPromotedUntil(null);
    setDocShort(false);
    setPromoteOpen(false);
    setIsTrailer(false);
    setTrailerKnown(false);
    setVideoAds(true);
    setVideoRolls(true);
    setAccountAds({ ads: false, rolls: false });
    initialListedRef.current = true;
    initialNsfwRef.current = false;
    setRotation(0);
    initialRotationRef.current = 0;
    initialReusableRef.current = true;
    initialTrailerRef.current = false;
    setTlChapters([]);
    setTlLinks([]);
    setTlOpen(false);
    setTab('details');
    setTlSrc(null);
    setTlSrcState('idle');
    setTlDuration(0);
    tlBaselineRef.current = '';
    tlSrcAskedRef.current = false;
  }, [isOpen]);

  // The published stream for the timeline preview, asked for when the section
  // opens. No source (a gated video, a missing asset) leaves manual times only.
  const tlSrcAskedRef = useRef(false);
  useEffect(() => {
    if (!isOpen || !tlOpen || tlSrcAskedRef.current || !author || !permlink) return undefined;
    tlSrcAskedRef.current = true;
    let alive = true;
    let finished = false;
    setTlSrcState('loading');
    fetchPlaySource(author, permlink)
      .then((src) => {
        if (!alive) return;
        setTlSrc(src?.play_url || null);
        if (src?.duration > 0) setTlDuration((d) => d || src.duration);
      })
      .catch(() => {})
      .finally(() => { finished = true; if (alive) setTlSrcState('done'); });
    return () => {
      alive = false;
      // Closed before it answered: ask again next time it opens.
      if (!finished) { tlSrcAskedRef.current = false; setTlSrcState('idle'); }
    };
  }, [isOpen, tlOpen, author, permlink]);

  // Parse tags input (space/comma separated, lowercased, deduplicated)
  const parsedTags = useMemo(() => {
    if (!tagsInput) return [];
    const raw = tagsInput
      .toLowerCase()
      .split(/[\s,]+/)
      .map((tag) => tag.trim())
      .filter(Boolean);
    return [...new Set(raw)];
  }, [tagsInput]);

  // Validation
  const titleLen = title.trim().length;
  // Shorts don't require a long title or any user tags (they carry a caption and
  // the fixed shorts taxonomy) — relax those minimums for shorts.
  const titleMax = shortEdit ? SHORT_TITLE_MAX : TITLE_MAX;
  const titleValid = titleLen <= titleMax && (shortEdit || titleLen >= TITLE_MIN);
  // The preserved taxonomy (community, short, …) counts toward the 10-tag limit,
  // so the user can add up to (10 − taxonomy) of their own — matching the uploader.
  const userTagLimit = Math.max(1, MAX_TAGS - systemTags.length);
  const tagsValid = parsedTags.length <= userTagLimit && (isShort || parsedTags.length > 0);
  const bodyValid = body.trim().length > 0;
  // The timeline lives in json_metadata, which contentDirty does not look at.
  const timelineDirty = !isShort && !!original
    && timelineSnapshot(tlChapters, tlLinks) !== tlBaselineRef.current;
  const timelineIssues = timelineDirty ? chapterIssues(tlChapters, tlDuration) : [];
  // Block Save while a replacement is still uploading: saving then would
  // broadcast the post still pointing at the OLD asset and silently discard the
  // upload in progress.
  const canSave = !!original && !saving && !videoUploading
    && !timelineIssues.length;

  // Final on-chain tags = preserved taxonomy + the user's tags + the canonical
  // `nsfw` tag when marked adult (deduped, taxonomy first — same shape the
  // uploader produces).
  const finalTags = useMemo(() => {
    const sys = systemTags.filter((tag) => String(tag).toLowerCase() !== 'nsfw');
    const user = parsedTags.filter((tag) => tag !== 'nsfw');
    const combined = [...new Set([...sys, ...user])];
    return isNsfw ? [...combined, 'nsfw'] : combined;
  }, [systemTags, parsedTags, isNsfw]);

  // What the post said when the dialog opened, for the change checks below.
  const orig = useMemo(() => {
    if (!original) return null;
    const sm = original.meta.video?.info?.sourceMap;
    const smThumb = Array.isArray(sm) ? sm.find((s) => s.type === 'thumbnail')?.url : '';
    const middle = splitPostBody(original.post.body || '').middle;
    const sh = (isShort || isReplyPost(original.post)) ? splitShortHeading(middle) : null;
    return {
      title: sh ? sh.heading : (original.post.title || '').trim(),
      middle: sh ? sh.rest : middle,
      tags: Array.isArray(original.meta.tags) ? original.meta.tags : [],
      thumb: smThumb || (Array.isArray(original.meta.image) ? (original.meta.image[0] || '') : ''),
      reusable: original.meta.video?.reusable !== false,
      ads: original.meta['3speak']?.ads !== false,
      rolls: original.meta['3speak']?.ads === false || original.meta['3speak']?.rolls !== false,
    };
  }, [original]);

  // Per field, so each tab can say whether IT has unsaved changes.
  const titleDirty = !!orig && title.trim() !== orig.title;
  const bodyDirty = !!orig && body !== orig.middle;
  const tagsDirty = !!orig && finalTags.join(' ') !== orig.tags.join(' ');   // includes the nsfw tag
  const userTagsDirty = !!orig && finalTags.filter((x) => x !== 'nsfw').join(' ') !== orig.tags.filter((x) => x !== 'nsfw').join(' ');
  const thumbDirty = !!orig && thumbnailUrl.trim() !== (orig.thumb || initialThumbRef.current || '').trim();
  const reusableDirty = !!orig && reusable !== orig.reusable;
  // Rolls only count while ads are on: with ads off the rolls switch is hidden.
  const adsDirty = !!orig && (videoAds !== orig.ads || (videoAds && videoRolls !== orig.rolls));

  // On-chain content change (needs a Hive broadcast). Includes the nsfw tag.
  const contentDirty = titleDirty || bodyDirty || tagsDirty || thumbDirty || reusableDirty || adsDirty;

  const listingChanged = listed !== initialListedRef.current;
  const nsfwChanged = isNsfw !== initialNsfwRef.current;
  const trailerChanged = isTrailer !== initialTrailerRef.current;
  // A replaced video file is deliberately NOT part of contentDirty: the media is
  // swapped on the existing embed entry, so the post's json_metadata and body
  // keep pointing at the same URL and no Hive broadcast is needed for it.
  const videoDirty = !!newAsset;
  // A new file starts upright, whatever the old one was turned to.
  const rotationChanged = !newVideoFile && rotation !== initialRotationRef.current;
  // Checker-only changes (listing) don't need a broadcast but should enable Save.
  const isDirty = contentDirty || listingChanged || videoDirty || trailerChanged || timelineDirty || rotationChanged;

  // Tab indicators: a dot for unsaved changes, a badge for something to fix.
  const detailsDirty = titleDirty || bodyDirty || userTagsDirty;
  const mediaDirty = thumbDirty || !!newVideoFile || rotationChanged;
  const settingsDirty = listingChanged || nsfwChanged || reusableDirty || trailerChanged || adsDirty;
  const detailsError = !!original && (!titleValid || !tagsValid || !bodyValid);
  // The first tab Save would trip over, in tab order.
  // Only for a save that writes the post: the turn, the listing or a new file change
  // nothing in it, so an old post with too few tags must not hold them up.
  const writesPost = contentDirty || timelineDirty;
  const errorTab = (writesPost && detailsError) ? 'details' : (timelineIssues.length ? 'timeline' : null);

  const selectTab = (id) => {
    if (id === 'timeline') {
      if (isShort) return;
      setTlOpen(true);
    }
    setTab(id);
  };

  // Save from any tab. With something to fix, it goes to that tab instead.
  const trySave = (e) => {
    e?.preventDefault?.();
    if (listingOnly) {
      saveListingOnly();
      return;
    }
    if (!original || saving || videoUploading) return;
    if (errorTab) {
      selectTab(errorTab);
      toast.error(t('watch.edit.fixErrors'));
      return;
    }
    handleSave();
  };

  // Esc closes, unless a dialog of its own is open on top (the link form of the
  // timeline editor, or Promote): that one takes the key.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (promoteOpen || document.querySelector('.tle-sheet')) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, promoteOpen, onClose]);

  const handleThumbFilePick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('watch.edit.errors.notImage'));
      return;
    }
    // 10 MB cap — same ballpark as the uploader
    if (file.size > 10 * 1024 * 1024) {
      toast.error(t('watch.edit.errors.imageTooLarge'));
      return;
    }
    setThumbUploading(true);
    try {
      const url = await uploadThumbnail(file);
      setThumbnailUrl(url);
      toast.success(t('watch.edit.thumbUploaded'));
    } catch (err) {
      console.error('Thumbnail upload failed:', err);
      toast.error(err?.message || t('watch.edit.errors.thumbUploadFailed'));
    } finally {
      setThumbUploading(false);
    }
  };

  const handleVideoFilePick = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-picking the same file
    if (file) startVideoReplacement(file);
  };

  // A new file for this post: a picked one, or the Shorts editor's render.
  const startVideoReplacement = async (file) => {
    if (!file.type.startsWith('video/')) {
      toast.error(t('watch.edit.errors.notVideo'));
      return;
    }
    // Same 5GB ceiling the embed studio enforces (and the server enforces too).
    if (file.size > 5 * 1024 * 1024 * 1024) {
      toast.error(t('watch.edit.errors.videoTooLarge'));
      return;
    }

    // Check the ORIGINAL is replaceable before uploading anything.
    //
    // Registration happens on save, long after the file has been uploaded and
    // encoded — so a post the service will refuse used to cost the creator a
    // full upload and leave behind an orphan asset (registration is also what
    // delists the carrier, so a refusal leaves it listed in their profile with
    // no Hive post). One request up front turns all of that into a sentence.
    const originalAssetPermlink = videoEntryPermlink(original?.meta, original?.post?.body, author);
    if (!originalAssetPermlink) {
      toast.error(t('watch.edit.errors.noVideoEntry'));
      return;
    }
    const target = await fetchReplaceTarget(originalAssetPermlink);
    // `null` means no host could answer. That's a health problem, not a verdict
    // on this video, so don't block the upload on it.
    if (target?.found === false) {
      toast.error(t('watch.edit.errors.notInLibrary'));
      return;
    }
    if (target?.owner && target.owner !== author) {
      toast.error(t('watch.edit.errors.notOwner'));
      return;
    }

    setNewVideoFile(file);
    setNewAsset(null);
    setVideoUploadPct(0);
    setUploadHost('');
    setVideoUploading(true);
    try {
      const duration = await probeVideoDuration(file);
      setNewDuration(duration);
      const asset = await uploadVideoAsset(file, {
        owner: author,
        duration,
        // ⏳ Replacing media is free: the embed service must not count or refuse
        // it under the daily upload limit, so it is told up front. No quota
        // check or notice here either, whatever the counter says.
        replaces: originalAssetPermlink,
        onProgress: setVideoUploadPct,
        onStart: (u) => { videoUploadRef.current = u; },
        onEndpoint: setUploadHost,
      });
      setNewAsset(asset);
      toast.success(t('watch.edit.videoUploaded'));
    } catch (err) {
      console.error('Video replacement upload failed:', err);
      toast.error(err?.message || t('watch.edit.errors.videoUploadFailed'));
      setNewVideoFile(null);
      setNewDuration(0);
    } finally {
      setVideoUploading(false);
      videoUploadRef.current = null;
    }
  };

  const cancelVideoReplacement = () => {
    try { videoUploadRef.current?.abort?.(); } catch { /* already finished */ }
    videoUploadRef.current = null;
    setNewVideoFile(null);
    setNewAsset(null);
    setNewDuration(0);
    setVideoUploadPct(0);
    setUploadHost('');
    setVideoUploading(false);
  };

  // No Hive post: the listing is the only thing to save.
  const saveListingOnly = async () => {
    if (saving) return;
    if (!listingChanged) {
      toast.info(t('watch.edit.noChanges'));
      return;
    }
    setSaving(true);
    try {
      await axios.put(`${CHECKER_URL}/video/listing`,
        await withVideoOwnerProof({ owner: author, permlink, listed }, 'listing', author, permlink, { establish: true }),
        { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } });
      initialListedRef.current = listed;
      toast.success(listed ? t('watch.edit.relisted') : t('watch.edit.unlisted'));
      // Nothing on chain changed, so callers get no content to show.
      onSaved?.(null);
      onClose();
    } catch (e) {
      console.warn('Listing update failed:', e?.message);
      toast.error(t('watch.edit.errors.listingFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (!canSave || errorTab) return;
    if (!isDirty) {
      toast.info(t('watch.edit.noChanges'));
      return;
    }

    setSaving(true);
    try {
      const { post, meta } = original;

      // --- Video file replacement ------------------------------------------
      // Hand the freshly-uploaded asset to the embed service as a replacement
      // for this post's EXISTING asset. The service copies its manifest onto the
      // original entry once encoding finishes, so the entry keeps its permlink,
      // upload date, view count and feed position — and nothing on-chain moves.
      if (newAsset?.permlink) {
        const originalAssetPermlink = videoEntryPermlink(meta, post.body, author);
        if (!originalAssetPermlink) {
          throw new Error(t('watch.edit.errors.noEmbedEntry'));
        }
        await registerMediaReplacement(newAsset.permlink, originalAssetPermlink, author);
        // A fresh, playable source means any "deleted"/unavailable shadow-ban no
        // longer applies — clear it so the badge drops. Best-effort + idempotent.
        if (CHECKER_API_KEY) {
          withVideoOwnerProof({ owner: author, permlink }, 'reinstate', author, permlink, { establish: true })
            .then((body) => axios.post(
              `${CHECKER_URL}/video/reinstate`,
              body,
              { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } },
            ))
            .catch((e) => console.warn('Reinstate (clear unavailable) failed:', e?.message));
        }
        // No toast here — the single success toast at the end carries the
        // encoding caveat, so a replacement doesn't fire two in a row.
      }
      const trimmedThumb = thumbnailUrl.trim();
      let finalBody = post.body || '';
      let savedMeta = null;

      // Only broadcast to Hive when on-chain content actually changed (title,
      // body, tags incl. nsfw, thumbnail, or the timeline). Listing is checker-only.
      if (contentDirty || timelineDirty) {
        const newMeta = { ...meta };
        newMeta.tags = finalTags;
        // Allow Remix/Clip lives at json_metadata.video.reusable.
        newMeta.video = { ...(newMeta.video || { platform: '3speak' }), reusable };
        // Ads on this video. Only the two keys this owns are touched, so anything
        // else some app keeps under "3speak" survives; an empty block is dropped.
        if (adsDirty) {
          const adNs = { ...(newMeta['3speak'] && typeof newMeta['3speak'] === 'object' ? newMeta['3speak'] : {}) };
          delete adNs.ads;
          delete adNs.rolls;
          if (!videoAds) adNs.ads = false;
          else if (!videoRolls) adNs.rolls = false;
          if (Object.keys(adNs).length) newMeta['3speak'] = adNs;
          else delete newMeta['3speak'];
        }
        // ⏱️ Timeline: rewritten only when it was edited, so an edit of something
        // else never touches (or re-normalises) what is stored.
        if (timelineDirty) {
          newMeta.video = withTimeline(newMeta.video, tlChapters, tlLinks, { duration: tlDuration });
        }

        // Update thumbnail references in both `image` and `video.info.sourceMap`
        if (trimmedThumb) {
          newMeta.image = Array.isArray(newMeta.image)
            ? [trimmedThumb, ...newMeta.image.filter((u) => u !== trimmedThumb)]
            : [trimmedThumb];

          if (newMeta.video?.info?.sourceMap && Array.isArray(newMeta.video.info.sourceMap)) {
            const sm = newMeta.video.info.sourceMap.map((s) =>
              s.type === 'thumbnail' ? { ...s, url: trimmedThumb } : s
            );
            if (!sm.some((s) => s.type === 'thumbnail')) {
              sm.push({ type: 'thumbnail', url: trimmedThumb });
            }
            newMeta.video = { ...newMeta.video, info: { ...newMeta.video.info, sourceMap: sm } };
          }
        }

        // Rewrite the thumbnail URL inside the header's image-link, if present.
        let finalHeader = bodyHeader;
        if (trimmedThumb && finalHeader) {
          finalHeader = finalHeader.replace(
            /(\[\s*!\[[^\]]*\]\()[^)]*(\)\s*\]\([^)]*\))/,
            `$1${trimmedThumb}$2`
          );
        }

        // Chapters and links also go into the description under "Video Chapters"
        // (3+ from 0:00, times linked to that moment on 3speak.tv) and "Video
        // Links" headings, replacing the old sections, so other Hive apps show them.
        const editedBody = timelineDirty
          ? applyTimelineToBody(body, withTimeline({}, tlChapters, tlLinks, { duration: tlDuration }), { author, permlink })
          : body;
        finalBody = recombinePostBody(finalHeader, shortEdit ? withShortHeading(title, editedBody) : editedBody, bodyFooter);
        savedMeta = newMeta;

        const result = await commentWithAioha(
          post.parent_author || '',
          post.parent_permlink || '',
          permlink,
          // A short is a comment: its Hive title stays as it was; its own title
          // went into the body above.
          shortEdit ? (post.title || '') : title.trim(),
          finalBody,
          newMeta,
          null // don't touch comment_options on edit
        );
        if (!result?.success) {
          throw new Error(result?.error || t('watch.edit.errors.broadcastFailed'));
        }

        // The checker mirrors the choice from the chain, so it waits for the edit
        // to be readable there. In the background: the save itself is done, and a
        // failure is said out loud because ads would keep playing as before.
        if (adsDirty) {
          const mode = !videoAds ? 'off' : (videoRolls ? 'on' : 'no-rolls');
          syncVideoAdChoice(author, permlink, mode)
            .catch((e) => {
              console.warn('Per-video ad setting sync failed:', e?.message);
              toast.error(t('watch.edit.errors.adsSyncFailed'));
            });
        }

        // Reflect the new thumbnail in Mongo immediately (best-effort).
        if (trimmedThumb && CHECKER_API_KEY) {
          try {
            await axios.put(
              `${CHECKER_URL}/video/thumbnail`,
              await withVideoOwnerProof({ owner: author, permlink, thumbnail: trimmedThumb }, 'thumbnail', author, permlink, { establish: true }),
              { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } },
            );
          } catch (thumbErr) {
            console.warn('Thumbnail Mongo update failed (will reconcile on sync):', thumbErr?.message);
          }
        }
      }

      // NSFW flag (immediate) — the nsfw tag above is canonical.
      if (nsfwChanged && CHECKER_API_KEY) {
        try {
          await axios.put(`${CHECKER_URL}/video/nsfw`,
            await withVideoOwnerProof({ owner: author, permlink, nsfw: isNsfw }, 'nsfw', author, permlink, { establish: true }),
            { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } });
          initialNsfwRef.current = isNsfw;
        } catch (e) { console.warn('NSFW flag update failed:', e?.message); }
      }

      // Listing (unlist / re-list).
      if (listingChanged && CHECKER_API_KEY) {
        try {
          await axios.put(`${CHECKER_URL}/video/listing`,
            await withVideoOwnerProof({ owner: author, permlink, listed }, 'listing', author, permlink, { establish: true }),
            { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } });
          initialListedRef.current = listed;
          toast.success(listed ? t('watch.edit.relisted') : t('watch.edit.unlisted'));
        } catch (e) {
          console.warn('Listing update failed:', e?.message);
          toast.error(t('watch.edit.errors.listingFailed'));
        }
      }

      // The turn of the picture. Players elsewhere keep an answer for a few minutes.
      if (rotationChanged) {
        try {
          await saveVideoRotation(author, permlink, rotation, { asset: videoEntryPermlink(meta, post.body, author) });
          initialRotationRef.current = rotation;
          toast.success(t('watch.edit.rotated'));
        } catch (e) {
          console.warn('Rotation update failed:', e?.message);
          toast.error(t('watch.edit.errors.rotateFailed'));
        }
      }

      // Channel trailer (pin / unpin on the creator's own profile). Last, and
      // best-effort: it broadcasts an account_update2 of its own to mirror the
      // choice on chain, and a refused signature there must not read as the whole
      // edit having failed.
      if (trailerChanged) {
        try {
          await setChannelTrailer(author, isTrailer ? permlink : null, { author });
          initialTrailerRef.current = isTrailer;
          toast.success(isTrailer
            ? t('watch.edit.trailerSet')
            : t('watch.edit.trailerRemoved'));
        } catch (e) {
          console.warn('Channel trailer update failed:', e?.message);
          toast.error(t('watch.edit.errors.trailerFailed'));
        }
      }

      // One success toast covering whatever actually changed. A replaced file
      // needs the encoding caveat: the save succeeded, but the new video will
      // not play for a few minutes yet — without saying so it reads as broken.
      if (videoDirty) {
        toast.success(t('watch.edit.updatedEncoding'));
      } else if (contentDirty || timelineDirty) {
        toast.success(t('watch.edit.updated'));
      }

      onSaved?.({
        title: title.trim(),
        body: finalBody,
        tags: finalTags,
        thumbnail: trimmedThumb,
        // The metadata as broadcast (null when nothing on chain changed), so the
        // watch page picks the new timeline up without waiting for the indexer.
        json_metadata: savedMeta,
      });
      onClose();
    } catch (err) {
      console.error('Edit save failed:', err);
      toast.error(err?.message || t('watch.edit.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const tabs = listingOnly ? [
    { id: 'settings', icon: 'tune', label: t('watch.edit.tabs.settings'), dirty: listingChanged, error: false },
  ] : [
    { id: 'details', icon: 'description', label: t('watch.edit.tabs.details'), dirty: detailsDirty, error: detailsError },
    { id: 'media', icon: 'image', label: t('watch.edit.tabs.media'), dirty: mediaDirty, error: false },
    ...(!isShort ? [{ id: 'timeline', icon: 'view_timeline', label: t('watch.edit.timeline'), dirty: timelineDirty, error: timelineIssues.length > 0 }] : []),
    { id: 'settings', icon: 'tune', label: t('watch.edit.tabs.settings'), dirty: settingsDirty, error: false },
  ];

  // Arrow keys move between tabs (and select them), Home/End jump to the ends.
  const onTabKey = (e) => {
    const i = tabs.findIndex((x) => x.id === tab);
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    e.preventDefault();
    selectTab(next.id);
    requestAnimationFrame(() => document.getElementById(`evm-tab-${next.id}`)?.focus());
  };

  const ready = !loading && !loadError && !!original;
  const listingReady = !loading && !loadError && listingOnly;
  const isPromoted = promotedUntil && new Date(promotedUntil).getTime() > Date.now();

  return createPortal(
    <div className="v2-dialog edit-video-modal-overlay" onClick={onClose}>
      <form
        className="v2-dialog__panel edit-video-modal-content"
        onClick={(e) => e.stopPropagation()}
        onSubmit={trySave}
        role="dialog"
        aria-modal="true"
        aria-labelledby="evm-title"
        noValidate
      >
        <div className="v2-dialog__grab" aria-hidden="true" />
        <ModalHeader closeOnEscape={false} className="evm-header" title={t('watch.edit.title')} titleId="evm-title" onClose={onClose} />
        <p className="edit-video-subtitle">@{author}/{permlink}</p>

        <div className="evm-tabs v2-seg is-block is-scroll" role="tablist" aria-label={t('watch.edit.tabs.label')} onKeyDown={onTabKey}>
          {tabs.map(({ id, icon, label, dirty, error }) => (
            <button
              key={id}
              id={`evm-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls={`evm-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className={cx('v2-seg__opt', 'h36', 'evm-tab', tab === id && 'is-on is-active', error && 'has-error')}
              onClick={() => selectTab(id)}
              disabled={!ready && !listingReady}
            >
              <Icon name={icon} size={16} />
              <span className="evm-tab__label">{label}</span>
              {error ? (
                <span className="evm-tab__badge" title={t('watch.edit.tabs.hasErrors')} aria-label={t('watch.edit.tabs.hasErrors')}>!</span>
              ) : dirty ? (
                <span className="evm-tab__dot" title={t('watch.edit.tabs.unsaved')} aria-label={t('watch.edit.tabs.unsaved')} />
              ) : null}
            </button>
          ))}
        </div>

        <div className="evm-body">
          {loading && (
            <div className="edit-video-loading" role="status">
              <Icon name="progress_activity" size={18} className="v2-spin" />
              {t('watch.edit.loading')}
            </div>
          )}

          {loadError && !loading && (
            <div className="edit-video-error v2-failure" role="alert"><b>{loadError}</b></div>
          )}

          {ready && tab === 'details' && (
            <div className="evm-panel" role="tabpanel" id="evm-panel-details" aria-labelledby="evm-tab-details">
              <div className="evm-details-top">
                {/* The thumbnail is edited on the Media tab; here it is the shortcut there. */}
                <button
                  type="button"
                  className="evm-thumb v2-thumb r16"
                  onClick={() => selectTab('media')}
                  aria-label={t('watch.edit.thumbnail')}
                  title={t('watch.edit.thumbnail')}
                >
                  {thumbnailUrl && <img src={thumbnailUrl} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />}
                  <span className="v2-media-pill is-br evm-thumb__pill"><Icon name="image" size={12} />{t('watch.edit.thumbnail')}</span>
                </button>

                <div className="evm-details-fields">
                  {/* Title. For a short it is optional and lives in the body as a
                      `## Title` first line (utils/shortTitle.js). */}
                  <div className={cx('v2-field', 'evm-field', !titleValid && title && 'is-error')}>
                    <label className="v2-eyebrow" htmlFor="evm-title-input">{shortEdit ? t('upload.details.titleShort') : t('watch.edit.titleLabel')}</label>
                    <input
                      id="evm-title-input"
                      type="text"
                      className="v2-input h44 evm-title-input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      maxLength={titleMax}
                    />
                    <span className={cx('v2-field__hint', 'edit-video-hint', !titleValid && title && 'error')}>
                      {shortEdit ? `${titleLen}/${SHORT_TITLE_MAX}` : <>{titleLen}/{TITLE_MAX} · {t('watch.edit.titleMin', { min: TITLE_MIN })}</>}
                    </span>
                  </div>

                  <div className={cx('v2-field', 'evm-field', !tagsValid && 'is-error')}>
                    <label className="v2-eyebrow" htmlFor="evm-tags-input">{t('watch.edit.tags')}</label>
                    <input
                      id="evm-tags-input"
                      type="text"
                      className="v2-input h44"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder={t('watch.edit.tagsPlaceholder')}
                    />
                    <div className="edit-video-tags-preview">
                      {/* Auto-added taxonomy (community/category): shown pinned and
                          can't be removed; it's always preserved on save. */}
                      {systemTags.map((tag) => (
                        <span key={`sys-${tag}`} className="tag--auto" title={t('watch.edit.autoTag')}>
                          <Icon name="lock" size={12} />{tag}
                        </span>
                      ))}
                      {parsedTags.map((tag) => <span key={tag}>{tag}</span>)}
                    </div>
                    <span className={cx('v2-field__hint', 'edit-video-hint', !tagsValid && 'error')}>
                      {isShort ? t('watch.edit.tagCount', { count: parsedTags.length, max: userTagLimit }) : t('watch.edit.tagCountRequired', { count: parsedTags.length, max: userTagLimit })}
                    </span>
                  </div>
                </div>
              </div>

              <div className={cx('v2-field', 'evm-field', 'evm-field--grow', !bodyValid && 'is-error')}>
                <label className="v2-eyebrow" htmlFor="evm-body-input">{t('watch.edit.description')}</label>
                {/* The one editor (common/Composer), as on every post field. */}
                <Composer
                  mode="full"
                  expandable={false}
                  value={body}
                  onChange={setBody}
                  placeholder={t('watch.edit.descriptionPlaceholder')}
                  textareaProps={{ id: 'evm-body-input' }}
                />
                <span className={cx('v2-field__hint', 'edit-video-hint', !bodyValid && 'error')}>{t('watch.edit.markdownHint')}</span>
                {!isShort && (
                  <p className="evm-note">
                    <Icon name="view_timeline" size={16} />
                    <span>{t('watch.edit.chaptersNoteAll')}</span>
                    <button type="button" className="evm-linkbtn" onClick={() => selectTab('timeline')}>
                      {t('watch.edit.editChapters')}
                    </button>
                  </p>
                )}
              </div>
            </div>
          )}

          {ready && tab === 'media' && (
            <div className="evm-panel" role="tabpanel" id="evm-panel-media" aria-labelledby="evm-tab-media">
              <section className="evm-sec">
                <SecHead tone="accent" title={t('watch.edit.thumbnail')} />
                <div className="evm-sec__grid">
                  <div className="evm-preview v2-thumb r16">
                    {thumbnailUrl ? (
                      <img
                        className="edit-video-thumb-preview"
                        src={thumbnailUrl}
                        alt={t('watch.edit.thumbPreviewAlt')}
                        onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
                        onLoad={(e) => { e.currentTarget.style.visibility = 'visible'; }}
                      />
                    ) : (
                      <div className="edit-video-thumb-placeholder"><Icon name="image" size={28} /></div>
                    )}
                  </div>
                  <div className="evm-sec__side">
                    <input
                      type="url"
                      className="v2-input"
                      value={thumbnailUrl}
                      onChange={(e) => setThumbnailUrl(e.target.value)}
                      placeholder="https://..."
                      disabled={thumbUploading}
                      aria-label={t('watch.edit.thumbnail')}
                    />
                    <div className="evm-row">
                      <Button
                        variant="secondary"
                        icon="upload"
                        loading={thumbUploading}
                        onClick={() => thumbInputRef.current?.click()}
                        disabled={thumbUploading || saving}
                        title={t('watch.edit.uploadImage')}
                      >
                        {thumbUploading ? t('watch.edit.uploading') : t('common.actions.upload')}
                      </Button>
                    </div>
                    <input
                      ref={thumbInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handleThumbFilePick}
                    />
                    <span className="v2-field__hint">{t('watch.edit.thumbHint')}</span>
                  </div>
                </div>
              </section>

              {/* Video file: swap the media without touching the post itself. */}
              <section className="evm-sec">
                <SecHead
                  tone="accent"
                  title={t('watch.edit.videoFile')}
                  aside={newVideoFile ? <span className="num" title={newVideoFile.name}>{newVideoFile.name}</span> : null}
                />
                <div className="evm-sec__grid">
                  <div className="evm-preview v2-thumb r16" aria-hidden="true">
                    {thumbnailUrl && <img src={thumbnailUrl} alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />}
                    <span className="v2-media-pill is-tl"><Icon name="movie" size={12} /></span>
                  </div>
                  <div className="evm-sec__side evm-video-replace">
                    {!newVideoFile && (
                      <>
                        <p className="evm-copy">{t('watch.edit.replaceHint')}</p>
                        <div className="evm-row">
                          <label className="v2-btn v2-btn--secondary h40 evm-video-pick">
                            <Icon name="swap_horiz" size={18} />
                            <span className="v2-btn__label">{t('watch.edit.replaceVideo')}</span>
                            <input
                              type="file"
                              accept="video/*"
                              hidden
                              onChange={handleVideoFilePick}
                            />
                          </label>
                          {/* Own Short: edit it in the Shorts editor, the render
                              replaces this video file (not a new Short) */}
                          {onOpenEditor && shortEdit && (
                            <button
                              type="button"
                              className="v2-btn v2-btn--secondary h40 evm-video-editor"
                              onClick={() => onOpenEditor((file) => startVideoReplacement(file))}
                            >
                              <Icon name="movie_edit" size={18} />
                              <span className="v2-btn__label">{t('misc.uploadLinks.shortsEditor')}</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    {newVideoFile && (
                      <div className="evm-video-staged">
                        {videoUploading && (
                          <div className="evm-video-progress">
                            <div className="evm-video-staged__status">
                              <span>
                                {uploadHost
                                  ? t('upload.progress.uploadingPct', { pct: videoUploadPct })
                                  : t('watch.edit.choosingServer')}
                              </span>
                            </div>
                            <Progress value={videoUploadPct} label={t('watch.edit.videoFile')} />
                            <UploadServerNote url={uploadHost} />
                          </div>
                        )}

                        {!videoUploading && newAsset && (
                          <div className="evm-video-staged__status evm-video-staged__status--ok">
                            <Icon name="check_circle" size={18} />
                            <span>
                              {uploadHost
                                ? <Trans i18nKey="watch.edit.uploadedTo" values={{ host: uploadHost }} components={{ b: <b /> }} />
                                : t('watch.edit.uploaded')}
                            </span>
                          </div>
                        )}

                        <div className="evm-row">
                          <Button
                            variant="secondary"
                            icon={videoUploading ? 'close' : 'undo'}
                            className="evm-video-cancel"
                            onClick={cancelVideoReplacement}
                          >
                            {videoUploading ? t('watch.edit.cancelUpload') : t('watch.edit.keepCurrent')}
                          </Button>
                        </div>

                        {!videoUploading && newAsset && (
                          <p className="v2-field__hint">{t('watch.edit.encodeHint')}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Turn the picture: the players do it, the file stays as it is. */}
              {!newVideoFile && (
                <section className="evm-sec">
                  <SecHead
                    tone="accent"
                    title={t('watch.edit.rotate')}
                    aside={rotation ? <span className="num">{rotation}°</span> : null}
                  />
                  <RotateVideo author={author} permlink={permlink} value={rotation} onChange={setRotation} disabled={saving} />
                </section>
              )}
            </div>
          )}

          {/* ⏱️ Chapters + link toasters (long-form only). The published stream
              for its preview is fetched the first time this tab opens. */}
          {ready && tab === 'timeline' && !isShort && (
            <div className="evm-panel" role="tabpanel" id="evm-panel-timeline" aria-labelledby="evm-tab-timeline">
              <section className="evm-sec">
                <SecHead tone="cyan" title={t('watch.edit.timeline')} />
                <p className="evm-copy evm-panel__intro">{t('watch.edit.timelineHint')}</p>
                {tlSrcState === 'loading' ? (
                  <p className="evm-copy evm-loading-line">
                    <Icon name="progress_activity" size={16} className="v2-spin" />
                    {t('watch.edit.timelineLoadingVideo')}
                  </p>
                ) : (
                  <TimelineEditor
                    src={tlSrc}
                    hls
                    poster={thumbnailUrl || null}
                    duration={tlDuration}
                    chapters={tlChapters}
                    links={tlLinks}
                    onChaptersChange={setTlChapters}
                    onLinksChange={setTlLinks}
                  />
                )}
                <p className="v2-field__hint">{t('watch.edit.chaptersNoteAll')}</p>
              </section>
            </div>
          )}

          {(ready || listingReady) && tab === 'settings' && (
            <div className="evm-panel" role="tabpanel" id="evm-panel-settings" aria-labelledby="evm-tab-settings">
              {listingReady && (
                <p className="evm-note is-sentence" role="note">
                  <Icon name="info" size={16} />
                  <span>{t('watch.edit.noHivePost')}</span>
                </p>
              )}
              <section className="evm-group">
                <h4 className="evm-group__title v2-eyebrow">{t('watch.edit.sections.visibility')}</h4>
                <div className="evm-listing" role="radiogroup" aria-label={t('watch.edit.sections.visibility')}>
                  <ChoiceCard
                    className="evm-listing__opt"
                    selected={listed}
                    icon="public"
                    title={t('watch.edit.listed')}
                    sub={t('watch.edit.listedHint')}
                    onClick={() => setListed(true)}
                    disabled={saving}
                  />
                  <ChoiceCard
                    className="evm-listing__opt"
                    selected={!listed}
                    icon="link"
                    title={t('watch.edit.unlistedLabel')}
                    sub={t('watch.edit.unlistedHint')}
                    onClick={() => setListed(false)}
                    disabled={saving}
                  />
                </div>
              </section>

              {/* 33b: one group, "Content, ads and promotion"; the ad rows join it. */}
              {ready && (
              <section className="evm-group">
                <h4 className="evm-group__title v2-eyebrow">{t('watch.edit.sections.contentAds')}</h4>
                <div className="evm-toggle-row">
                  {!isShort && (
                    <SettingRow
                      icon="content_cut"
                      title={t('watch.edit.allowRemix')}
                      sub={reusable ? t('watch.edit.remixOn') : t('watch.edit.remixOff')}
                      control={<Toggle checked={reusable} onChange={(v) => setReusable(v)} label={t('watch.edit.allowRemix')} disabled={saving} />}
                    />
                  )}

                  {/* Landscape only: the trailer frame on Overview is 16:9. */}
                  {!isShort && isOwner && trailerKnown && (
                    <SettingRow
                      icon="play_circle"
                      title={t('watch.edit.trailer')}
                      sub={isTrailer ? t('watch.edit.trailerOn') : t('watch.edit.trailerOff')}
                      control={<Toggle checked={isTrailer} onChange={(v) => setIsTrailer(v)} label={t('watch.edit.trailer')} disabled={saving} />}
                    />
                  )}

                  {/* Shorts and stories never carry ads, so there is nothing to switch. */}
                  {isOwner && accountAds.ads && !isShort && !docShort && (
                    <SettingRow
                      icon="ads_click"
                      title={t('watch.edit.adsOnVideo')}
                      sub={videoAds ? t('watch.edit.adsOnHint') : t('watch.edit.adsOffHint')}
                      control={<Toggle checked={videoAds} onChange={(v) => setVideoAds(v)} label={t('watch.edit.adsOnVideo')} disabled={saving} />}
                    />
                  )}
                  {isOwner && accountAds.ads && !isShort && !docShort && accountAds.rolls && videoAds && (
                    <SettingRow
                      icon="smart_display"
                      title={t('watch.edit.rollsOnVideo')}
                      sub={videoRolls ? t('watch.edit.rollsOnHint') : t('watch.edit.rollsOffHint')}
                      control={<Toggle checked={videoRolls} onChange={(v) => setVideoRolls(v)} label={t('watch.edit.rollsOnVideo')} disabled={saving} />}
                    />
                  )}

                  {/* 33b: the row keeps its name; the line says what the switch does. */}
                  <SettingRow
                    icon="explicit"
                    title={t('watch.edit.nsfw')}
                    sub={isNsfw ? t('watch.edit.nsfwHint') : t('watch.edit.nsfwOffHint')}
                    control={<Toggle checked={isNsfw} onChange={(v) => setIsNsfw(v)} label={t('watch.edit.nsfw')} disabled={saving} />}
                  />
                </div>
              </section>
              )}

            </div>
          )}
        </div>

        {/* One Save for every tab, as before: only what changed is written. */}
        <footer className="v2-dialog__foot evm-footer">
          {/* 33b: Promote and Save side by side, 56 tall, labels flush left; the X closes. */}
          {!isShort && !listingOnly && (
            <Button
              variant="secondary"
              size={56}
              trailing="campaign"
              className={cx('evm-promote-btn is-next', isPromoted && 'is-promoted')}
              onClick={() => setPromoteOpen(true)}
              disabled={saving || !ready}
              title={t('watch.edit.sections.promotion')}
            >
              {isPromoted ? t('watch.edit.promoted') : t('watch.edit.promote')}
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size={56}
            trailing="check"
            loading={saving}
            className={cx('edit-video-btn-primary is-next', errorTab && 'is-blocked')}
            disabled={!(ready || listingReady) || !isDirty || saving || videoUploading}
            aria-disabled={errorTab ? 'true' : undefined}
          >
            {saving ? t('common.actions.saving') : t('watch.edit.saveChanges')}
          </Button>
        </footer>
      </form>

      <PromoteModal
        open={promoteOpen}
        onClose={() => setPromoteOpen(false)}
        author={author}
        permlink={permlink}
        promotedUntil={promotedUntil}
        onPromoted={(until) => setPromotedUntil(until)}
      />
    </div>,
    document.body
  );
}
