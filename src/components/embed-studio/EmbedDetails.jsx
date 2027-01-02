import React, { useEffect, useMemo, useRef, useState } from 'react'
import { toastIn } from '../../utils/toast';
import { StepProgress } from '../legacy-studio/StepProgress';
import CommunityModal from "../modal/Community_modal";
import Beneficiary_modal from '../modal/Beneficiary_modal';
import CollabModal from './CollabModal';
import { Link, Navigate } from 'react-router-dom';
import { useEmbedUpload } from '../../context/EmbedUploadContext';
import { useAppStore } from '../../lib/store';
import MarkdownComposer from '../studio/MarkdownComposer';
import DictateButton from '../studio/DictateButton';
import { getMinMaxDates } from '../../utils/schedulingHelpers';
import { ScheduleDayStrip, formatScheduleWhen } from '../studio/ScheduleCalendar';
import EmbedUploadProgressBar from './EmbedUploadProgressBar';
import StepActions from './StepActions';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { dictationEnabledFor, isTestUser } from '../../utils/config';
import { getHiveClient } from '../../utils/hiveNode';
import { fetchCreatorAdPrefs } from '../../lib/advertiseData';
// This route renders on its own, so it imports the studio stylesheet rather
// than relying on EmbedStudioPage having mounted first and pulled it in.
// ScheduledPostEditor already does the same for the same reason; Vite dedupes.
import '../legacy-studio/StudioPage.scss';
import SettingInfo, { SettingSheet } from './SettingInfo';
import './EmbedDetails.scss';
import '../memberships/memberships.scss';
import { useTranslation, Trans } from 'react-i18next';
import { SHORT_TITLE_MAX } from '../../utils/shortTitle';
import { chaptersFromText, descriptionChapterSync } from '../../utils/videoTimeline';
import { chapterIssues, withTimelineKeys } from '../timeline/TimelineEditor';
import { Button, Icon, IconButton, Segmented, Toggle } from '../v2/ui';
import PremiereSwitch from '../Premiere/PremiereSwitch';
import ShortSeriesSelect from '../Episodes/ShortSeriesSelect';
import PollEditor, { PollToggle } from '../Polls/PollEditor';
import { CONTENT_LANGUAGES, NO_SPEECH, languageNamer } from '../../utils/contentLanguage';
import { subtitleLanguageName, writtenLineCount } from '../../utils/authorSubtitles';
import { challengeText, takeJoin, useCurrentChallenge, withChallengeTag } from '../../lib/shortsChallenge';
import usePublishQuota from '../../hooks/usePublishQuota';
import PublishLimitNote from '../PublishLimit/PublishLimitNote';
import { MEMBER_ASSETS, assetLabel, contractPrice, offersMemberships, toLocalInput, validPublicAt } from '../../lib/memberships';
import { useMembershipSettings } from '../../hooks/useMemberships';
import { formatDate } from '../../i18n';
import { takeUploadHandoff } from '../../lib/scriptsHandoff';

// Every toast from this module is headed "Upload"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Upload');
const SHORT_DESC_MAX = 240;

/**
 * One publish option as a tile (design 35c): a tinted icon box and the control
 * (a switch, or a chevron for a picker) on top, the name with its (i) and a
 * short line at the bottom. `tone` cyan for community and reach, accent for
 * money and content rules; the border takes the tone while the option is on.
 * Module level on purpose: defined inside the page it would remount on every
 * keystroke and close an open (i).
 */
function OptTile({ icon, tone = 'cyan', on, label, info, hint, onClick, control, value, extra, className = '', picker = false }) {
  const onKey = picker ? (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); }
  } : undefined;
  return (
    <div
      className={`beneficiary-wrap opt-tile tone-${tone}${on ? ' is-on' : ''}${onClick ? ' is-clickable' : ''} ${className}`.trim()}
      onClick={onClick}
      onKeyDown={onKey}
      role={picker ? 'button' : undefined}
      tabIndex={picker ? 0 : undefined}
    >
      <div className="opt-tile__head">
        <span className="opt-tile__icon"><Icon name={icon} size={20} /></span>
        <span className="opt-tile__spacer" />
        {control}
      </div>
      <div className="wrap">
        <span>{label}<SettingInfo title={label}>{info}</SettingInfo></span>
        {hint && <span>{hint}</span>}
      </div>
      {value}
      {extra}
    </div>
  );
}

// The switch inside a tile. The tile toggles on a click too, so the switch's
// own click must not reach it (that would toggle twice).
const tileSwitch = (checked, onChange, label, disabled = false) => (
  <span className="opt-tile__switch" onClick={(e) => e.stopPropagation()}>
    <Toggle checked={!!checked} onChange={onChange} label={label} disabled={disabled} />
  </span>
);
const chevron = <Icon name="chevron_right" size={20} className="opt-tile__chev" />;
const NOOP = () => {};
const NO_ONE_TIME = { on: false, asset: 'hbd', price: '' };

const REWARD_LABELS = {
  default: 'upload.details.rewards.default',
  powerup: 'upload.details.rewards.powerup',
  decline: 'upload.details.rewards.decline',
};

function EmbedDetails() {
  const { t } = useTranslation();
  // Someone with no Hive account yet. Their upload is stored off-chain, so
  // every Hive payout concept below is inapplicable rather than merely unset.
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const {
    title, setTitle,
    description, setDescription,
    tagsInputValue, setTagsInputValue,
    tagsPreview, setTagsPreview,
    community, setCommunity, setBeneficiaries,
    declineRewards, SetDeclineRewards,
    rewardPowerup, setRewardPowerup,
    communitiesData,
    navigate,
    BeneficiaryList, setBeneficiaryList,
    list, setList,
    remaingPercent, setRemaingPercent,
    step, setStep,
    isOpen, setIsOpen,
    benficaryOpen, setBeneficiaryOpen,
    selectedThumbnail,
    editedThumbnail,
    isScheduled, setIsScheduled,
    scheduleDateTime, setScheduleDateTime,
    isPremiere, setIsPremiere,
    saveAsDraft, setSaveAsDraft,
    seriesId, setSeriesId,
    pollOn, setPollOn,
    pollQuestion, setPollQuestion,
    pollOptions, setPollOptions,
    pollDays, setPollDays,
    fromStories,
    isStory,
    reusable, setReusable,
    isNsfw, setIsNsfw,
    contentLanguage, setContentLanguage,
    // The creator's own subtitles (EmbedSubtitles.jsx); absent in older test contexts.
    authorSubtitles = null,
    addToBlog, setAddToBlog,
    videoAdsEnabled, setVideoAdsEnabled,
    videoRollsEnabled, setVideoRollsEnabled,
    gated, setGated,
    gatedAllowlist, setGatedAllowlist,
    // Defaults for callers that hand in a partial context (tests, older drafts).
    gatedPublicAt = '', setGatedPublicAt = NOOP,
    storyMembersOnly = false, setStoryMembersOnly = NOOP,
    postOneTime = NO_ONE_TIME, setPostOneTime = NOOP,
    user,
    isChannelTrailer, setIsChannelTrailer,
    collaborator, setCollaborator,
    originalAuthor, originalPermlink,
    startEarlyUpload,
    // The thumbnail and the chapters: tiles on this step (three-step wizard).
    generatedThumbnail = [],
    thumbnailDesign,
    chapters = [], setChapters = NOOP,
    timelineLinks = [],
    timelineSeeded, setTimelineSeeded = NOOP,
    videoDuration,
    ideaOf,
  } = useEmbedUpload();

  // A video planned in Scripts ("Upload this video"): its title, description
  // (hook and chapter lines, which the timeline step turns into chapters) and
  // tags, once, into fields that are still empty (lib/scriptsHandoff.js).
  useEffect(() => {
    const h = takeUploadHandoff();
    if (!h) return;
    if (h.title && !title) setTitle(h.title);
    if (h.description && !description) setDescription(h.description);
    if (h.tags.length) setTagsPreview([...new Set([...(tagsPreview || []), ...h.tags])].slice(0, 10));
    // Once, when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 🔐 Pro status decides whether the supporters-only control is offered. The
  // hook returns null while loading, so the toggle stays hidden until we have a
  // definite yes rather than flashing in and out.
  const premiumStatus = usePremiumStatus(user);

  // The spoken-language choices, by name in the site language.
  const languageOptions = useMemo(() => {
    const name = languageNamer();
    return CONTENT_LANGUAGES.map((c) => [c, name(c)]).sort((a, b) => a[1].localeCompare(b[1]));
  }, []);
  const isPro = premiumStatus?.premium === true;

  // Never leave a stale gated intent behind: if Pro lapses mid-session, or the
  // user switches to a short, the flag must not survive into the token request.
  useEffect(() => {
    if (gated && (!isPro || fromStories || !isTestUser(user))) setGated(false);
  }, [gated, isPro, fromStories, user, setGated]);

  // Turning the paywall off drops the guest list with it, so a list cannot be
  // silently attached to an ungated upload. The early-access date and the
  // one-time price go with it too.
  useEffect(() => {
    if (!gated && gatedAllowlist.length) setGatedAllowlist([]);
  }, [gated, gatedAllowlist, setGatedAllowlist]);
  useEffect(() => {
    if (!gated && gatedPublicAt) setGatedPublicAt('');
    if (!gated && postOneTime.on) setPostOneTime({ ...postOneTime, on: false });
  }, [gated, gatedPublicAt, setGatedPublicAt, postOneTime, setPostOneTime]);

  // Channel memberships: members-only Stories need the creator's Stories perk on.
  const { data: membershipSettings } = useMembershipSettings(user);
  const storiesForMembers = offersMemberships(membershipSettings) && !!membershipSettings?.perks?.stories;
  useEffect(() => {
    if (storyMembersOnly && (!storiesForMembers || !isStory || !fromStories)) setStoryMembersOnly(false);
  }, [storyMembersOnly, storiesForMembers, isStory, fromStories, setStoryMembersOnly]);
  const publicAtValid = validPublicAt(gatedPublicAt);
  const oneTimeValid = !!contractPrice(postOneTime.asset, postOneTime.price);

  // Per-video ad opt-out is only offered to a creator whose account carries ads.
  // Read from the checker, the same row the ad server decides on. Hidden until a
  // definite yes: a failed read (or ads switched off platform-wide, which 404s)
  // must not offer a switch that would do nothing.
  const [accountAdsOn, setAccountAdsOn] = useState(false);
  // The rolls switch likewise only when the account takes rolls at all: with
  // the account on banners and tickers only, this video already gets no rolls.
  const [accountRollsOn, setAccountRollsOn] = useState(false);
  useEffect(() => {
    if (!user || incubationHandle) { setAccountAdsOn(false); setAccountRollsOn(false); return undefined; }
    let alive = true;
    fetchCreatorAdPrefs(user)
      .then((p) => {
        if (!alive) return;
        setAccountAdsOn(p?.adsEnabled === true);
        setAccountRollsOn(p?.adsEnabled === true && p?.rollsEnabled !== false);
      })
      .catch(() => { if (alive) { setAccountAdsOn(false); setAccountRollsOn(false); } });
    return () => { alive = false; };
  }, [user, incubationHandle]);

  // Never carry a stale "no ads" into the post if the switch is not on screen.
  useEffect(() => {
    if (!accountAdsOn && !videoAdsEnabled) setVideoAdsEnabled(true);
  }, [accountAdsOn, videoAdsEnabled, setVideoAdsEnabled]);
  useEffect(() => {
    if ((!accountRollsOn || !videoAdsEnabled) && !videoRollsEnabled) setVideoRollsEnabled(true);
  }, [accountRollsOn, videoAdsEnabled, videoRollsEnabled, setVideoRollsEnabled]);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  // The sheet edits a draft; only OK writes it back, so closing or pressing
  // Escape leaves the previously chosen time alone.
  const [scheduleDraft, setScheduleDraft] = useState('');
  const [premiereDraft, setPremiereDraft] = useState(false);

  // ⏳ The free plan's daily publish limit (lib/publishQuota.js) for the time
  // being picked in the schedule sheet (asked once the picking settles). "Now"
  // and the chosen time are checked where the post goes out (Review). A draft
  // has no time and never counts; a warm-up account is never limited. Nothing
  // is known (and nothing held back) for Pro or while the checker has no answer.
  const publishKind = fromStories ? 'short' : 'video';
  const limitOn = !(saveAsDraft && !fromStories) && !incubationHandle;
  const draftCheck = usePublishQuota({ kind: publishKind, at: scheduleDraft || null, enabled: limitOn && scheduleOpen && !!scheduleDraft, debounceMs: 400 });
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // From the upload state, not 'default': this page is revisited (Back from
  // Timeline/Preview), and the tile must show what will actually be published.
  const [rewardChoice, setRewardChoice] = useState(() => (declineRewards ? 'decline' : rewardPowerup ? 'powerup' : 'default'));
  const [allowlistDraft, setAllowlistDraft] = useState('');
  const [allowlistChecking, setAllowlistChecking] = useState(false);
  // Same check the beneficiary dialog uses: the name has to be shaped like a
  // Hive account AND actually exist. A typo here silently means the person you
  // meant to invite cannot watch, and you would not find out until they told
  // you, so it is worth the lookup.
  const addAllowlistNames = async () => {
    const names = [...new Set(allowlistDraft
      .split(/[\s,]+/)
      .map((n) => n.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean))];
    if (!names.length) return;

    const malformed = names.filter((n) => !/^[a-z][a-z0-9.-]{2,15}$/.test(n));
    const candidates = names.filter((n) => !malformed.includes(n));

    let existing = [];
    let missing = [];
    if (candidates.length) {
      setAllowlistChecking(true);
      try {
        const accounts = await getHiveClient().database.getAccounts(candidates);
        const found = new Set(accounts.map((a) => a.name));
        existing = candidates.filter((n) => found.has(n));
        missing = candidates.filter((n) => !found.has(n));
      } catch (err) {
        // A node hiccup must not silently drop the names: say so and add nothing.
        console.error('[allowlist] account lookup failed:', err?.message || err);
        toast.error(t('upload.details.guests.verifyFailed'));
        setAllowlistChecking(false);
        return;
      }
      setAllowlistChecking(false);
    }

    if (malformed.length) toast.error(t('upload.details.guests.invalidNames', { names: malformed.join(', ') }));
    if (missing.length) toast.error(t('upload.details.guests.missingAccounts', { names: missing.join(', ') }));

    if (existing.length) {
      setGatedAllowlist([...new Set([...gatedAllowlist, ...existing])]);
      setAllowlistDraft('');
    }
  };

  const isRemix = !!(originalAuthor && originalPermlink);
  const descLimitToastRef = useRef(null);
  // 🎙️ Dictation (DictateButton): Next waits for it, so the last words are in.
  const descInputRef = useRef(null);
  const dictateRef = useRef(null);
  const [dictating, setDictating] = useState(false);

  // Start uploading the video in the background as soon as the user reaches this
  // "Add details" step, so it's usually done by the time they hit publish.
  // startEarlyUpload is idempotent (only runs once per selected video).
  useEffect(() => {
    startEarlyUpload();
  }, [startEarlyUpload]);

  // 🏁 Weekly Shorts challenge (lib/shortsChallenge.js): a Short (not a 24h
  // Story) joins this week's theme by carrying its tag. On when the creator came
  // from /challenge's "Join with a Short"; the switch adds or removes the tag.
  const thisWeek = useCurrentChallenge();
  const challenge = fromStories && !isStory ? thisWeek : null;
  const inChallenge = !!challenge && (tagsPreview || []).includes(challenge.tag);
  const setInChallenge = (on) => {
    if (challenge) setTagsPreview(withChallengeTag(tagsPreview, challenge.week, on));
  };
  useEffect(() => {
    if (challenge && takeJoin(challenge.week) && !(tagsPreview || []).includes(challenge.tag)) {
      setTagsPreview(withChallengeTag(tagsPreview, challenge.week, true));
    }
  }, [challenge?.week]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDescriptionChange = (val) => {
    if (fromStories) {
      if (val.length > SHORT_DESC_MAX) {
        // Only fire a toast if one isn't already showing (3-second throttle)
        if (!descLimitToastRef.current) {
          descLimitToastRef.current = toast.error(
            t('upload.details.shortDescLimit'),
            { duration: 3000 }
          );
          setTimeout(() => { descLimitToastRef.current = null; }, 3000);
        }
        return; // block the update
      }
    }
    setDescription(val);
  };

  // Step 2 of 3: Pick, Details, Review.
  useEffect(() => {
    setStep(2)
  }, [])
  // "Add a collaborator" dialog (CollabModal.jsx). Above the early return below.
  const [collabOpen, setCollabOpen] = useState(false);

  // 🔧 TEMPORARY DEV HACK — remove with the other ?devstep handling.
  // /embed-studio/details?devstep=3 renders the form with no upload behind it,
  // purely so the layout can be worked on. Publishing from here will not work.
  const devStep = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('devstep');

  if (!selectedThumbnail && !devStep) {
    return <Navigate to="/embed-studio" replace />;
  }

  const closeCommunityModal = () => {
    setIsOpen(false);
  };

  const toggleBeneficiaryModal = () => {
    setBeneficiaryOpen((prev) => !prev)
  }
  const openCommunityModal = () => {
    setIsOpen(true);
  };

  const handleSelect = (e) => {
    const value = typeof e === 'string' ? e : e.target.value;
    setRewardChoice(value);
    if (value === "powerup") {
      setRewardPowerup(true)
      SetDeclineRewards(false)
    } else if (value === "decline") {
      SetDeclineRewards(true)
      setRewardPowerup(false)
    } else {
      SetDeclineRewards(false)
      setRewardPowerup(false)
    }
  }

  const process = () => {
    if (dictating) {
      dictateRef.current?.stop();
      toast.error(t('upload.details.dictate.wait'));
      return;
    }

    if (!fromStories && !title?.trim()) {
      toast.error(t("upload.details.errors.titleRequired"));
      return;
    }

    // A story may go without a caption (publishToEmbed gives it a plain one).
    if (!description?.trim() && !(isStory && fromStories)) {
      toast.error(t("upload.details.errors.descriptionRequired"));
      return;
    }

    if (!fromStories && (!tagsPreview || tagsPreview.length === 0)) {
      toast.error(t("upload.details.errors.tagRequired"));
      return;
    }

    // Long-form: a chapter list in the description becomes the chapters, as
    // the Chapters page does on a visit (EmbedTimeline.jsx). A changed list over
    // chapters edited by hand, or chapters that do not fit the video, go to that
    // page first, where it asks or says what to fix.
    if (!fromStories) {
      const sync = descriptionChapterSync(description, chapters, timelineSeeded);
      let next = chapters;
      if (sync.action === 'apply') {
        next = withTimelineKeys(sync.chapters);
        setChapters(next);
        setTimelineSeeded(sync.key);
      }
      const duration = Number(videoDuration) > 0 ? Number(videoDuration) : 0;
      if (sync.action === 'ask' || chapterIssues(next, duration).length) {
        if (sync.action !== 'ask') toast.error(t('upload.timeline.fixChapters'));
        navigate('/embed-studio/timeline');
        return;
      }
    }
    navigate("/embed-studio/preview");
    setStep(3);
  };

  // Rendered above and below the form from this one object; validation stays in
  // process(), so either Next shows the same single message. Back keeps every
  // field: they live in the upload state, not in this page.
  // Back is the pick step, in this upload's mode (its URL says which).
  const backToPick = fromStories ? `/embed-studio?from=${isStory ? 'story' : 'shorts'}` : '/embed-studio';
  const actions = {
    back: { label: t('common.actions.back'), onClick: () => navigate(backToPick) },
    primary: [{ key: 'proceed', label: t('upload.details.proceed'), onClick: process }],
  };


  // Auto taxonomy tags that we add + show in the list and count toward the
  // 10-tag limit. Only the community tag is added automatically — no '3speak',
  // no 'short' (shorts are identified by the embed-video `short` DB field).
  // The community tag counts so the total can't exceed 10.
  const communityTag = typeof community === 'string'
    ? (community || 'hive-181335')
    : (community?.name || 'hive-181335');
  const autoTags = fromStories ? ['hive-181335'] : [communityTag];
  // A Short that joins this week's challenge keeps its tag pinned like the
  // community one: the tag field never holds it, so typing there must not drop
  // it. Only the challenge switch takes it off.
  const challengeTag = inChallenge ? challenge.tag : null;
  const pinnedTags = challengeTag ? [...autoTags, challengeTag] : autoTags;
  const maxUserTags = Math.max(0, 10 - pinnedTags.length);
  const allTags = [...pinnedTags, ...tagsPreview.filter((tag) => !pinnedTags.includes(tag))];

  const handleTagChange = (e) => {
    const value = e.target.value.toLowerCase();

    const tags = value
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const uniqueTags = [...new Set(tags)].filter((tag) => !pinnedTags.includes(tag));

    if (uniqueTags.length > maxUserTags) {
      toast.error(t('upload.details.errors.tooManyTags', { max: maxUserTags }));
      return;
    }

    setTagsInputValue(value);
    setTagsPreview(challengeTag ? [...uniqueTags, challengeTag] : uniqueTags);
  };

  // The Schedule row opens the 17d sheet on the chosen time, or the earliest
  // allowed one, so the strip is never empty. Scheduling is switched on by the
  // sheet's main action and off by its "Publish right away".
  const openScheduleSheet = () => {
    const { minFormatted, minDate } = getMinMaxDates();
    setScheduleDraft((isScheduled && scheduleDateTime) || minFormatted || minDate?.toISOString().slice(0, 16) || '');
    setPremiereDraft(!!isScheduled && !!isPremiere);
    setScheduleOpen(true);
  };

  const descLen = description?.length || 0;
  // Long-form only: a chapter list in the description fills the Timeline step
  // (EmbedTimeline.jsx). The hint says so, and confirms once a list is read.
  // (A plain value, not a hook: this is past the early return above.)
  const descHasChapters = !fromStories && chaptersFromText(description).length > 0;
  const poster = editedThumbnail || selectedThumbnail;
  const pageTitle = fromStories ? t(isStory ? "upload.page.shareStory" : "upload.page.shareShort") : t("upload.page.shareVideo");

  // 21c: the advanced options (35c tiles) live in a side sheet behind the
  // "NSFW / payout" row; community and tags are tiles under the description.
  const optionTiles = (
    <div className="advance-option details-sheet-options">
      <OptTile
        icon="payments"
        tone="accent"
        on={rewardChoice !== 'decline'}
        picker
        onClick={() => setRewardsOpen(true)}
        label={t('upload.details.rewards.label')}
        info={t('upload.details.rewards.info')}
        hint={t('upload.details.rewards.hint')}
        control={chevron}
        value={<div className="tile-value">{t(REWARD_LABELS[rewardChoice] || REWARD_LABELS.default)}</div>}
      />
      <OptTile
        icon="call_split"
        tone="accent"
        on={list.length > 0}
        picker
        onClick={toggleBeneficiaryModal}
        label={t('upload.details.beneficiaries.label')}
        info={t('upload.details.beneficiaries.info')}
        hint={t('upload.details.beneficiaries.hint')}
        control={chevron}
        value={(
          <div className="tile-value">{list.length > 0
            ? t('upload.details.beneficiaries.accounts', { count: list.length })
            : t('upload.details.beneficiaries.none')}</div>
        )}
      />
      <OptTile
        icon="content_cut"
        tone="cyan"
        on={isRemix || reusable}
        onClick={() => { if (!isRemix) setReusable(!reusable); }}
        label={t('upload.details.remix.label')}
        info={t('upload.details.remix.info')}
        hint={t('upload.details.remix.hint')}
        control={tileSwitch(isRemix ? true : reusable, setReusable, t('upload.details.remix.label'), isRemix)}
      />
      <OptTile
        icon="explicit"
        tone="accent"
        on={!!isNsfw}
        onClick={() => setIsNsfw(!isNsfw)}
        label={t('upload.details.nsfw.label')}
        info={<Trans i18nKey="upload.details.nsfw.info" components={{ code: <code /> }} />}
        hint={t('upload.details.nsfw.hint')}
        control={tileSwitch(isNsfw, setIsNsfw, t('upload.details.nsfw.label'))}
      />
      <OptTile
        icon="translate"
        tone="cyan"
        on
        label={t('upload.details.language.label')}
        info={t('upload.details.language.info')}
        hint={t('upload.details.language.hint')}
        extra={(
          <select
            className="v2-input is-select opt-tile__select"
            value={contentLanguage}
            onChange={(e) => setContentLanguage(e.target.value)}
            aria-label={t('upload.details.language.label')}
          >
            {languageOptions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            <option value={NO_SPEECH}>{t('upload.details.language.none')}</option>
          </select>
        )}
      />
      {/* Regular videos only: a short is a reply, not a post, so there
          is nothing to put on a blog. */}
      {!fromStories && (
        <OptTile
          icon="article"
          tone="cyan"
          on={!!addToBlog}
          onClick={() => setAddToBlog(!addToBlog)}
          label={t('upload.details.addToBlog.label')}
          info={t('upload.details.addToBlog.info')}
          hint={t('upload.details.addToBlog.hint')}
          control={tileSwitch(addToBlog, setAddToBlog, t('upload.details.addToBlog.label'))}
        />
      )}
      {/* Shorts and stories never carry ads, so there is nothing to switch. */}
      {accountAdsOn && !fromStories && (
        <OptTile
          icon="ads_click"
          tone="accent"
          on={!!videoAdsEnabled}
          onClick={() => setVideoAdsEnabled(!videoAdsEnabled)}
          label={t('upload.details.ads.label')}
          info={t('upload.details.ads.info')}
          hint={videoAdsEnabled ? t('upload.details.ads.hintOn') : t('upload.details.ads.hintOff')}
          control={tileSwitch(videoAdsEnabled, setVideoAdsEnabled, t('upload.details.ads.label'))}
        />
      )}
      {accountAdsOn && accountRollsOn && videoAdsEnabled && !fromStories && (
        <OptTile
          icon="smart_display"
          tone="accent"
          on={!!videoRollsEnabled}
          onClick={() => setVideoRollsEnabled(!videoRollsEnabled)}
          label={t('upload.details.rolls.label')}
          info={t('upload.details.rolls.info')}
          hint={videoRollsEnabled ? t('upload.details.rolls.hintOn') : t('upload.details.rolls.hintOff')}
          control={tileSwitch(videoRollsEnabled, setVideoRollsEnabled, t('upload.details.rolls.label'))}
        />
      )}
      {/* 🔐 Supporters-only. Pro-gated in the UI, but the backend
          re-checks Pro status when it mints the upload token, so
          hiding this control is presentation, not enforcement. Not
          offered for shorts: a paywalled short is a worse product
          than a free one, and the preview would be most of the clip. */}
      {/* Still under test: visible only to the team's test accounts, the
          same list that gates OpenPods and the camera recorder. Drop
          `isTestUser` here to open it to every Pro user. */}
      {!fromStories && isPro && isTestUser(user) && (
        <OptTile
          icon="lock"
          tone="cyan"
          on={!!gated}
          onClick={() => setGated(!gated)}
          label={t('upload.details.gated.label')}
          info={<Trans i18nKey="memberships.upload.info" components={{ b: <strong /> }} />}
          hint={gated && gatedAllowlist.length
            ? t('memberships.upload.withGuests', { count: gatedAllowlist.length })
            : t('memberships.upload.hint')}
          control={tileSwitch(gated, setGated, t('upload.details.gated.label'))}
        />
      )}
      {/* 🔐 Early access: members first, everyone from the date picked
          (sent as public_at with the upload, kept by the gate). */}
      {!fromStories && gated && isPro && isTestUser(user) && (
        <OptTile
          icon="schedule"
          tone="cyan"
          on={!!gatedPublicAt}
          label={t('memberships.earlyAccess.label')}
          info={t('memberships.earlyAccess.info')}
          hint={gatedPublicAt && publicAtValid
            ? t('memberships.earlyAccess.hintOn', { date: formatDate(gatedPublicAt, { dateStyle: 'medium', timeStyle: 'short' }) })
            : t('memberships.earlyAccess.hintOff')}
          control={tileSwitch(!!gatedPublicAt, (on) => setGatedPublicAt(on ? new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString() : ''), t('memberships.earlyAccess.label'))}
          extra={gatedPublicAt ? (
            <div className="opt-tile__extra" onClick={(e) => e.stopPropagation()}>
              <input
                type="datetime-local"
                className="v2-input"
                value={toLocalInput(gatedPublicAt)}
                aria-label={t('memberships.earlyAccess.date')}
                onChange={(e) => setGatedPublicAt(e.target.value ? new Date(e.target.value).toISOString() : '')}
              />
              {!publicAtValid && <span className="v2-field__err" role="alert">{t('memberships.earlyAccess.invalid')}</span>}
            </div>
          ) : null}
        />
      )}
      {/* 🔐 One-time unlock: anyone may pay once for this one video. The
          offer is signed right after publishing. */}
      {!fromStories && gated && isPro && isTestUser(user) && (
        <OptTile
          icon="lock_open"
          tone="cyan"
          on={!!postOneTime.on}
          label={t('memberships.unlock.allow')}
          info={t('memberships.unlock.allowInfo')}
          hint={postOneTime.on && oneTimeValid
            ? t('memberships.studio.playlistPrice', { price: postOneTime.price, asset: assetLabel(postOneTime.asset) })
            : t('memberships.unlock.allowHint')}
          control={tileSwitch(!!postOneTime.on, (on) => setPostOneTime({ ...postOneTime, on }), t('memberships.unlock.allow'))}
          extra={postOneTime.on ? (
            <div className="opt-tile__extra opt-tile__price" onClick={(e) => e.stopPropagation()}>
              <select
                className="v2-input is-select"
                value={postOneTime.asset}
                aria-label={t('memberships.join.payWith')}
                onChange={(e) => setPostOneTime({ ...postOneTime, asset: e.target.value })}
              >
                {MEMBER_ASSETS.map((a) => <option key={a} value={a}>{assetLabel(a)}</option>)}
              </select>
              <input
                type="number"
                className="v2-input"
                inputMode="decimal"
                min={postOneTime.asset === '3sp' ? 1 : 0.001}
                step={postOneTime.asset === '3sp' ? 1 : 0.001}
                value={postOneTime.price}
                placeholder={t('memberships.studio.pricePlaceholder')}
                aria-label={t('memberships.playlist.price')}
                onChange={(e) => setPostOneTime({ ...postOneTime, price: e.target.value })}
              />
              {postOneTime.price && !oneTimeValid && <span className="v2-field__err" role="alert">{t('memberships.errors.price')}</span>}
            </div>
          ) : null}
        />
      )}
      {/* Members-only Story: only the channel's members see it in the row
          (the post's 3speak.membersOnly flag, the checker lists it). */}
      {fromStories && isStory && storiesForMembers && (
        <OptTile
          icon="stars"
          tone="cyan"
          on={!!storyMembersOnly}
          onClick={() => setStoryMembersOnly(!storyMembersOnly)}
          label={t('memberships.stories.label')}
          info={t('memberships.stories.info')}
          hint={storyMembersOnly ? t('memberships.stories.hintOn') : t('memberships.stories.hintOff')}
          control={tileSwitch(storyMembersOnly, setStoryMembersOnly, t('memberships.stories.label'))}
        />
      )}
      {/* 🔐 Guest list. Named accounts watch without needing Pro, which
          is what makes this usable for sending a video to specific
          people. Stored on our servers only — never in the Hive post,
          so the recipient list is not published on-chain. */}
      {!fromStories && gated && isPro && isTestUser(user) && (
        <div
          className="beneficiary-wrap opt-tile guest-tile tone-cyan is-on is-clickable"
          role="button"
          tabIndex={0}
          onClick={() => setGuestsOpen(true)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setGuestsOpen(true); } }}
        >
          <div className="guest-tile__head">
            <Icon name="group" size={20} />
            <b>{t('upload.details.guests.title')}</b>
            <span className="num">{gatedAllowlist.length}</span>
          </div>
          {gatedAllowlist.length > 0 && (
            <div className="gated-guests__chips">
              {gatedAllowlist.map((name) => <span className="gated-guests__chip" key={name}>@{name}</span>)}
            </div>
          )}
          <span className="guest-tile__note">{t('memberships.guests.note')}</span>
        </div>
      )}
      {/* Not offered for shorts: the Overview trailer frame is 16:9. */}
      {!fromStories && (
        <OptTile
          icon="play_circle"
          tone="cyan"
          on={!!isChannelTrailer}
          onClick={() => setIsChannelTrailer(!isChannelTrailer)}
          label={t('upload.details.trailer.label')}
          info={<Trans i18nKey="upload.details.trailer.info" components={{ b: <strong /> }} />}
          hint={t('upload.details.trailer.hint')}
          control={tileSwitch(isChannelTrailer, setIsChannelTrailer, t('upload.details.trailer.label'))}
        />
      )}
    </div>
  );

  const communityName = community
    ? (community === 'hive-181335' ? 'Threespeak' : (community.title || community.name))
    : t('upload.details.community.select');
  const nextLabel = t('upload.details.nextStep', { step: t('upload.steps.previewUpload') });
  // The thumbnail tile: the first frame until another picture or a design is
  // chosen on the thumbnail page.
  const customThumb = !!thumbnailDesign?.active
    || (!!selectedThumbnail && generatedThumbnail.length > 0 && selectedThumbnail !== generatedThumbnail[0]);
  const timelineCount = (chapters?.length || 0) + (timelineLinks?.length || 0);
  const subtitleCount = writtenLineCount(authorSubtitles?.lines);
  actions.primary = [{ key: 'proceed', label: nextLabel, onClick: process }];

  // "Add a collaborator" (lib/collabs.js): the creator's own share now, for the
  // modal's preview of the split.
  const creatorPercent = Math.max(0, 100 - (list || []).reduce((n, b) => n + (Number(b.percent) || 0), 0));
  // ⏱️ When it goes out: one choice of three (2026-12), as the audio upload has
  // it (AudioPublishWhen): now, at a time (the schedule sheet, where premiere
  // and the publish limit live) or kept as a draft. A draft and a schedule
  // exclude each other, and a premiere needs a start time, so never a draft.
  // Regular videos only: a Short goes out now (and is not on Hive drafts).
  const when = saveAsDraft ? 'draft' : isScheduled ? 'schedule' : 'now';
  const pickWhen = (next) => {
    if (next === 'schedule') { openScheduleSheet(); return; }
    setSaveAsDraft(next === 'draft');
    setIsScheduled(false);
    setIsPremiere(false);
  };
  const showWhen = !fromStories && !incubationHandle;

  // 💸 Both split the payout with other accounts: the beneficiary list, and
  // a collaborator (an invite too, and the video on both channels; added as a
  // beneficiary when it is published). Two stores, so two rows under one heading.
  const splitRows = [
    {
      key: 'share',
      icon: 'call_split',
      title: t('upload.details.shareRewards'),
      sub: list.length > 0
        ? t('upload.details.beneficiaries.accounts', { count: list.length })
        : t('upload.details.shareRewardsSub'),
      on: list.length > 0,
      onClick: toggleBeneficiaryModal,
    },
    !fromStories && {
      key: 'collab',
      icon: 'group_add',
      title: t('social.collab.row'),
      sub: collaborator?.account
        ? t('social.collab.rowSet', { user: collaborator.account, split: collaborator.split })
        : t('social.collab.rowSub'),
      on: !!collaborator?.account,
      onClick: () => setCollabOpen(true),
    },
  ].filter(Boolean);
  const settingGroups = [
    { key: 'split', heading: t('upload.details.splitRewards'), rows: splitRows },
    {
      key: 'more',
      rows: [{
        key: 'advanced',
        icon: 'visibility_off',
        title: t('upload.details.advanced'),
        sub: t('upload.details.advancedSub'),
        onClick: () => setAdvancedOpen(true),
      }],
    },
  ];
  const settingRow = (row) => (
    <button type="button" role="listitem" key={row.key} className={`details-settings__row${row.on ? ' is-on' : ''}`} onClick={row.onClick}>
      <span className="details-settings__icon"><Icon name={row.icon} size={20} /></span>
      <span className="details-settings__body">
        <b>{row.title}</b>
        <span>{row.sub}</span>
      </span>
      <Icon name="chevron_right" size={20} className="details-settings__chev" />
    </button>
  );

  return (
    <>
      <div className="studio-main-container embed-wizard embed-details-page">
        <div className="studio-page-header">
          <h1>{pageTitle}</h1>
        </div>
        <StepProgress step={step} short={fromStories} actions={actions} />
        <div className="studio-page-content">
          <div className={`embed-details-layout${fromStories ? ' is-short' : ''}`}>
            <div className="embed-details-main">
              {/* The publish limit and the original content rule are said once:
                  on step 1 (UploadStatusLine), and where they hold the post back
                  (Review's Post, the schedule picker below). */}
              {/* Shorts and stories: optional, posted as a `## Title` line on top of
                  the post and then shown as the short's title on 3Speak
                  (utils/shortTitle.js). */}
              <section className="v2-card details-card details-card--title input-group">
                <label htmlFor="ed-title">
                  <span>{fromStories ? t("upload.details.titleShort") : t("upload.details.title")}</span>
                  {fromStories && <span className="details-count num">{title.length}/{SHORT_TITLE_MAX}</span>}
                </label>
                <input
                  id="ed-title"
                  type="text"
                  className="details-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  {...(fromStories ? { maxLength: SHORT_TITLE_MAX } : {})}
                />
              </section>

              <section className="v2-card details-card input-group">
                <div className="details-card__head">
                  <label htmlFor="">{t("upload.details.description")}</label>
                  {dictationEnabledFor(user) && (
                    <DictateButton
                      ref={dictateRef}
                      user={user}
                      value={description}
                      onChange={handleDescriptionChange}
                      inputRef={descInputRef}
                      language={contentLanguage}
                      onBusy={setDictating}
                      // A Short's 240 characters are about 15 seconds of talking
                      {...(fromStories ? { max: SHORT_DESC_MAX, pieceMs: 15000 } : {})}
                    />
                  )}
                </div>
                <div className={`wrap-dec${fromStories ? ' wrap-dec--short' : ''}`}>
                  <MarkdownComposer
                    value={description}
                    onChange={handleDescriptionChange}
                    inputRef={descInputRef}
                    onFocusMode={() => dictateRef.current?.stop()}
                    placeholder={fromStories ? t("upload.details.descriptionPlaceholderShort") : t("upload.details.descriptionPlaceholder")}
                  />
                </div>
                {/* A take on an idea short: say that the link back is added. */}
                {fromStories && ideaOf && (
                  <p className="details-chapters-hint is-found">
                    <Icon name="lightbulb" size={16} />
                    <span>{ideaOf.title ? t('upload.details.ideaTake', { title: ideaOf.title }) : t('upload.details.ideaTakeNoTitle')}</span>
                  </p>
                )}
                {!fromStories && (
                  <p className={`details-chapters-hint${descHasChapters ? ' is-found' : ''}`} aria-live="polite">
                    <Icon name={descHasChapters ? 'check_circle' : 'info'} size={16} />
                    <span>{t(descHasChapters ? 'upload.details.chaptersFoundTile' : 'upload.details.chaptersHintTile')}</span>
                  </p>
                )}
                {fromStories && (
                  <div className={`char-counter num${descLen >= 240 ? ' is-max' : descLen >= 200 ? ' is-near' : ''}`}>
                    {descLen} / 240
                  </div>
                )}
              </section>

              {/* 🏁 This week's Shorts challenge: on adds the week's tag (lib/shortsChallenge.js) */}
              {challenge && (
                <section className={`v2-card details-card input-group details-challenge${inChallenge ? ' is-on' : ''}`}>
                  <div className="details-challenge__head">
                    <Icon name="emoji_events" size={20} />
                    <span className="details-challenge__label">{t('challenges.detailsSwitch')}</span>
                    <Toggle checked={inChallenge} onChange={setInChallenge} label={t('challenges.detailsSwitch')} />
                  </div>
                  <p className="details-challenge__hint">
                    {t('challenges.detailsSwitchHint', { title: challengeText(challenge, 'title'), tag: challenge.tag })}{' '}
                    <Link to="/challenge" target="_blank" rel="noopener">{t('challenges.detailsSee')}</Link>
                  </p>
                </section>
              )}

              {/* The series a Short continues. A regular video has no season
                  or episode numbers to set (owner 2026-11-16): only audio
                  episodes have them. */}
              {fromStories && !isStory && !incubationHandle && (
                <section className="v2-card details-card input-group">
                  <ShortSeriesSelect value={seriesId} onChange={setSeriesId} />
                </section>
              )}

              {/* A poll on the video or Short (on Hive, so not for a warm-up
                  account, nor on a 24h story): the small poll button opens it. */}
              {!isStory && !incubationHandle && (
                <section className="v2-card details-card input-group details-poll">
                  <div className="details-poll__head">
                    <PollToggle on={pollOn} onToggle={() => setPollOn((v) => !v)} />
                    <span className="details-poll__label">{t('social.polls.addPollTitle')}</span>
                  </div>
                  {pollOn && (
                    <PollEditor
                      options={pollOptions}
                      onOptions={setPollOptions}
                      days={pollDays}
                      onDays={setPollDays}
                      question={pollQuestion}
                      onQuestion={setPollQuestion}
                    />
                  )}
                </section>
              )}

              {/* Choices as tiles (21c): what the post is filed under. Each opens
                  its picker; Community is a Hive category, so it is left out for
                  someone with no Hive account yet and for shorts. */}
              <div className="details-meta">
                {!fromStories && !incubationHandle && (
                  <button type="button" className="details-meta__tile is-cyan" onClick={openCommunityModal}>
                    <Icon name="groups" size={24} />
                    <span className="details-meta__label">{t('upload.details.community.label')}</span>
                    <b className="details-meta__value">{communityName}</b>
                  </button>
                )}
                <button type="button" className="details-meta__tile" onClick={() => setTagsOpen(true)}>
                  <Icon name="tag" size={24} />
                  <span className="details-meta__label">{t('upload.review.tags')}</span>
                  <b className="details-meta__value">{t('upload.details.tagsCount', { count: allTags.length })}</b>
                </button>
                {/* Three steps (2026-12): the thumbnail and the chapters were steps
                    of their own; now tiles that open those pages and come back. */}
                <button type="button" className="details-meta__tile details-meta__tile--thumb" onClick={() => navigate('/embed-studio/thumbnail', { state: { fromDetails: true } })}>
                  {/* The thumbnail itself, small: the first frame or the pick. */}
                  {poster ? (
                    <span className={`details-meta__thumb${fromStories ? ' is-portrait' : ''}`}>
                      <img src={poster} alt="" />
                    </span>
                  ) : <Icon name="image" size={24} />}
                  <span className="details-meta__label">{t('upload.details.thumbTile.label')}</span>
                  <b className="details-meta__value">{t(customThumb ? 'upload.details.thumbTile.custom' : 'upload.details.thumbTile.auto')}</b>
                </button>
                {!fromStories && (
                  <button type="button" className="details-meta__tile details-meta__tile--timeline" onClick={() => navigate('/embed-studio/timeline')}>
                    <Icon name="timeline" size={24} />
                    <span className="details-meta__label">{t('upload.timeline.title')}</span>
                    <b className="details-meta__value">{timelineCount > 0 ? t('upload.details.timelineTile.count', { count: timelineCount }) : t('upload.details.timelineTile.none')}</b>
                  </button>
                )}
                {/* The creator's own subtitles (videos and Shorts): saved under
                    their Hive account after publishing, so not before they have one. */}
                {!incubationHandle && (
                  <button type="button" className="details-meta__tile details-meta__tile--subtitles" onClick={() => navigate('/embed-studio/subtitles')}>
                    <Icon name="subtitles" size={24} />
                    <span className="details-meta__label">{t('upload.subtitles.title')}</span>
                    <b className="details-meta__value">
                      {subtitleCount > 0
                        ? t('upload.details.subtitlesTile.count', { count: subtitleCount, language: subtitleLanguageName(authorSubtitles.lang) })
                        : t('upload.details.timelineTile.none')}
                    </b>
                  </button>
                )}
              </div>
            </div>

            {/* Side column (21c): the post as it will show with the background
                upload under it, then the settings, each in a side sheet. */}
            <aside className="embed-details-aside">
              <div className="v2-card details-preview">
                <div className={`details-preview__thumb v2-thumb${fromStories ? ' is-portrait' : ''}`}>
                  {poster && <img src={poster} alt="" />}
                </div>
                <div className="details-preview__body">
                  <EmbedUploadProgressBar compact />
                </div>
              </div>

              {/* Hidden, not removed, for someone with no Hive account. Rewards,
                  Beneficiaries and Remix all divide a payout that an off-chain post
                  does not have. They come back by themselves once the user graduates. */}
              {showWhen && (
                <div className="v2-card details-when">
                  <span className="v2-eyebrow">{t('episodes.when.label')}</span>
                  <Segmented
                    label={t('episodes.when.label')}
                    value={when}
                    onChange={pickWhen}
                    options={[
                      { value: 'now', label: t('episodes.when.now'), icon: 'bolt' },
                      { value: 'schedule', label: t('episodes.when.schedule'), icon: 'event' },
                      { value: 'draft', label: t('episodes.when.draft'), icon: 'edit_note' },
                    ]}
                  />
                  {when === 'schedule' && scheduleDateTime ? (
                    <button type="button" className="details-when__time" onClick={openScheduleSheet}>
                      <Icon name="event" size={18} />
                      <span>
                        {t('episodes.when.scheduledFor', { when: formatScheduleWhen(scheduleDateTime) })}
                        {isPremiere ? ` · ${t('premieres.badge')}` : ''}
                      </span>
                      <span className="details-when__change">{t('upload.details.schedule.changeTime')}</span>
                    </button>
                  ) : (
                    <p className="details-when__hint">
                      {t(when === 'draft' ? 'episodes.when.draftHint' : 'episodes.when.nowHint')}
                    </p>
                  )}
                </div>
              )}
              {!incubationHandle && (
                <div className="v2-card details-settings" role="list" aria-label={t('upload.review.publishSettings')}>
                  {settingGroups.map((group) => (
                    <React.Fragment key={group.key}>
                      {group.heading && <span className="details-settings__heading v2-eyebrow" role="presentation">{group.heading}</span>}
                      {group.rows.map(settingRow)}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </aside>
          </div>

          <SettingSheet
            side
            tone="cyan"
            title={t('upload.review.tags')}
            open={tagsOpen}
            onClose={() => setTagsOpen(false)}
            footer={(
              <Button variant="inverse" size={48} block trailing="check" className="dlg-main" onClick={() => setTagsOpen(false)}>
                {t('common.actions.done')}
              </Button>
            )}
          >
            <div className="details-tags input-group">
              <label htmlFor="ed-tags" className="details-tags__head">
                <span className="v2-eyebrow">{t("upload.details.tag")}</span>
                <span className={`tag-count num${allTags.length >= 10 ? ' is-full' : ''}`}>
                  {!fromStories ? t('upload.details.tagCountRequired', { n: allTags.length }) : t('upload.details.tagCount', { n: allTags.length })}
                </span>
              </label>
              <input id="ed-tags" type="text" value={tagsInputValue} onChange={handleTagChange} autoFocus />
              <div className="wrap">
                <Trans i18nKey="upload.details.tagsSeparator" components={{ text: <span />, space: <span /> }} />
              </div>
              {/* The community (and 'short' for shorts) is added automatically —
                  shown here as a pinned tag and counted toward the 10-tag limit. */}
              <div className="preview-tags">
                <span>{allTags.map((item, index) => {
                  const pinned = index < pinnedTags.length;
                  const isChallenge = pinned && item === challengeTag;
                  return (
                    <span
                      className={`item${pinned ? ' item--auto' : ''}`}
                      key={index}
                      title={isChallenge ? t('challenges.tagPinned') : pinned ? t('upload.details.addedAutomatically') : undefined}
                    >
                      {pinned && <Icon name={isChallenge ? 'emoji_events' : 'groups'} size={14} />}
                      {item}
                    </span>
                  );
                })}</span>
              </div>
            </div>
          </SettingSheet>

          <SettingSheet
            side
            tone="accent"
            title={t('upload.details.advanced')}
            open={advancedOpen}
            onClose={() => setAdvancedOpen(false)}
            footer={(
              <Button variant="inverse" size={48} block trailing="check" className="dlg-main" onClick={() => setAdvancedOpen(false)}>
                {t('common.actions.done')}
              </Button>
            )}
          >
            {optionTiles}
          </SettingSheet>

          <SettingSheet title={t('upload.details.rewards.label')} open={rewardsOpen} onClose={() => setRewardsOpen(false)}>
            <div className="option-sheet" role="radiogroup" aria-label={t('upload.details.rewards.label')}>
              {[
                { value: 'default', label: t('upload.details.rewards.default'), hint: t('upload.details.rewards.defaultHint') },
                { value: 'powerup', label: t('upload.details.rewards.powerup'), hint: t('upload.details.rewards.powerupHint') },
                { value: 'decline', label: t('upload.details.rewards.decline'), hint: t('upload.details.rewards.declineHint') },
              ].map((opt) => (
                <button
                  type="button"
                  key={opt.value}
                  role="radio"
                  aria-checked={rewardChoice === opt.value}
                  className={`option-sheet__item${rewardChoice === opt.value ? ' is-active' : ''}`}
                  onClick={() => { handleSelect(opt.value); setRewardsOpen(false); }}
                >
                  <strong>{opt.label}</strong>
                  <span>{opt.hint}</span>
                </button>
              ))}
            </div>
          </SettingSheet>

          <SettingSheet title={t('upload.details.guests.title')} open={guestsOpen} onClose={() => setGuestsOpen(false)}>
            <p className="schedule-sheet__note" style={{ marginTop: 0 }}>
              {t('memberships.guests.note')}
            </p>
            <div className="gated-guests__editor">
              <div className="gated-guests__input-row">
                <input
                  type="text"
                  className="v2-input"
                  value={allowlistDraft}
                  placeholder={t('upload.details.guests.placeholder')}
                  aria-label={t('upload.details.guests.title')}
                  onChange={(e) => setAllowlistDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAllowlistNames(); } }}
                />
                <Button variant="primary" size={40} icon="person_add" onClick={addAllowlistNames} disabled={allowlistChecking} loading={allowlistChecking}>
                  {allowlistChecking ? t('upload.details.guests.checking') : t('common.actions.add')}
                </Button>
              </div>
              {gatedAllowlist.length > 0 && (
                <div className="gated-guests__chips">
                  {gatedAllowlist.map((name) => (
                    <span className="gated-guests__chip" key={name}>
                      @{name}
                      <IconButton
                        icon="close"
                        size={24}
                        variant="ghost"
                        label={t('upload.details.guests.remove', { name })}
                        onClick={() => setGatedAllowlist(gatedAllowlist.filter((n) => n !== name))}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
          </SettingSheet>

          {/* 17d: a strip of days, the time and the zone, and the main action
              names the slot. The draft is only written back by that button. */}
          <SettingSheet
            side
            tone="cyan"
            title={t('upload.details.schedule.short')}
            open={scheduleOpen}
            onClose={() => setScheduleOpen(false)}
            footer={(
              <>
                {isScheduled && (
                  <Button variant="ghost" size={40} block icon="bolt" onClick={() => { setIsScheduled(false); setIsPremiere(false); setScheduleOpen(false); }}>
                    {t('upload.details.schedule.publishNow')}
                  </Button>
                )}
                <Button
                  variant="inverse"
                  size={48}
                  block
                  trailing="event"
                  className="dlg-main"
                  disabled={!scheduleDraft || draftCheck.blocked}
                  onClick={() => { setScheduleDateTime(scheduleDraft); setIsScheduled(true); setIsPremiere(premiereDraft); setSaveAsDraft(false); setScheduleOpen(false); }}
                >
                  {t('upload.details.schedule.scheduleFor', { when: formatScheduleWhen(scheduleDraft) })}
                </Button>
              </>
            )}
          >
            {(() => {
              const { minFormatted, maxFormatted } = getMinMaxDates();
              return (
                <>
                  <ScheduleDayStrip
                    value={scheduleDraft}
                    min={minFormatted}
                    max={maxFormatted}
                    onChange={setScheduleDraft}
                  />
                  {/* ⏳ The picked time is taken (the free plan's daily limit):
                      what takes it, and the next free time to pick instead. */}
                  <PublishLimitNote
                    mode="publish"
                    info={draftCheck.quota}
                    onUseTime={setScheduleDraft}
                    action="use"
                    user={user}
                    newTab
                    className="publish-limit-note--below"
                  />
                  <p className="schedule-sheet__note">
                    {t('upload.details.schedule.note')}
                  </p>
                  {/* Opt-in (owner: "make listing as premiere optional"). */}
                  <PremiereSwitch checked={premiereDraft} onChange={setPremiereDraft} />
                </>
              );
            })()}
          </SettingSheet>

          <StepActions placement="bottom" {...actions} />
        </div>
      </div>
      {isOpen && <CommunityModal isOpen={isOpen} data={communitiesData} close={closeCommunityModal} setCommunity={setCommunity} selected={community} />}
      <CollabModal
        open={collabOpen}
        onClose={() => setCollabOpen(false)}
        value={collaborator}
        onSave={setCollaborator}
        user={user}
        creatorPercent={creatorPercent}
      />
      {benficaryOpen && <Beneficiary_modal
        close={toggleBeneficiaryModal}
        isOpen={benficaryOpen}
        setBeneficiaries={setBeneficiaries}
        setBeneficiaryList={setBeneficiaryList}
        setList={setList}
        list={list}
        setRemaingPercent={setRemaingPercent}
        remaingPercent={remaingPercent}
        variant="embed"
      />}

    </>
  )
}

export default EmbedDetails
