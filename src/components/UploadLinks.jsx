import { Link, useNavigate } from "react-router-dom";
import { Icon } from "./v2/Icon";
import { FEATURE_EDITOR, VIDEO_IMPORT_ENABLED, openpodsEnabledFor, storiesEnabledFor } from "../utils/config";
import { blockIfMaintenance, blockIfUploadsPausedNow } from "../lib/uploadsPaused";
import { creatorKey, getCreatorSettings, isUploadBlocked } from "../utils/creatorSettings";
import { useSupportBlock } from "../lib/supportBlockStore";
import { useAppStore } from "../lib/store";
import { useTranslation } from "react-i18next";
import { usePremiumStatus } from "../hooks/usePremiumStatus";
import { landscapeEditorAllowed } from "../utils/editorFormat";
import useCanImportVideos from "../hooks/useCanImportVideos";
import ProLockBadge from "./ProUpsell/ProLockBadge";
import "./UploadLinks.scss";
import { challengeText, useCurrentChallenge } from "../lib/shortsChallenge";

function pauseAllMedia() {
  document.querySelectorAll('video, audio').forEach((el) => {
    if (!el.paused) el.pause();
  });
}

// The icon in a well, tinted by category (44c): video and live in the accent,
// audio cyan, the rest muted. 28 on a 52px well in the tiles.
function ItemIcon({ name, tone, className }) {
  return (
    <span className={`${className} share-menu-icon is-${tone}`} aria-hidden="true">
      <Icon name={name} size={28} />
    </span>
  );
}

// Label plus a one-line subtitle saying what the entry makes.
function ItemText({ label, sub, badge = null }) {
  return (
    <span className="share-menu-text">
      <span className="share-menu-label">{label}{badge && <> {badge}</>}</span>
      <span className="share-menu-sub">{sub}</span>
    </span>
  );
}

/**
 * The Create menu. Simplification pass (2026-12): four primary tiles that act
 * straight away (Upload, Audio, Go live, Import), then two small rows: "Edit"
 * for the editors and "Others" for the rest (the weekly challenge, community
 * snap, playlist). Go live covers group chats too (the form's Solo / Group). One Upload entry for videos, Shorts and Stories:
 * the uploader tells a Short from the picked file and has a Video / Short /
 * Story switch (EmbedVideoUploadStep1). A tile or row with nothing behind it
 * for this user is left out. Shared by the desktop flyout and the
 * narrow-screen sheet (Nav.jsx).
 *
 * @param {string}   linkClass  – className applied to each entry
 * @param {string}   iconClass  – className applied to each icon (optional)
 * @param {function} onClick    – optional callback fired when an entry is clicked
 */
export default function UploadLinks({ linkClass, iconClass = "icon", onClick }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  // 🔒 The landscape video editor is Pro: a free account sees it with a Pro
  // badge, and a tap opens the upsell (hooks/useEditorLauncher.js). No badge
  // while the Pro status loads.
  const premiumStatus = usePremiumStatus(user);
  const videoEditorLocked = landscapeEditorAllowed(user, premiumStatus) === false;
  // ▶️ Import: the same gate as the import page (a verified link to a platform
  // the importer reads), so no tile ends in a dead end.
  const canImport = useCanImportVideos(VIDEO_IMPORT_ENABLED ? user : null);

  // Plain navigation entries (Go Live, Import, the challenge, Community Snap,
  // Playlist): no upload gate, but the maintenance switch pauses them too
  // (lib/uploadsPaused.jsx). Pause any playing media, close the dropdown, ask,
  // then navigate.
  const go = async (e, to) => {
    e.preventDefault();
    pauseAllMedia();
    if (onClick) onClick(e);
    if (await blockIfMaintenance()) return;
    navigate(to);
  };

  // Gate every upload entry at click: a creator with canUpload === false sees
  // the "contact support" modal immediately instead of opening the studio /
  // recorder. Fails open if the check errors (never blocks on a failed check).
  const gatedGo = async (e, action) => {
    e.preventDefault();
    pauseAllMedia();
    if (onClick) onClick(e); // close the dropdown/menu either way
    if (await blockIfUploadsPausedNow()) return;
    const { user: hiveUser, incubationHandle } = useAppStore.getState();
    const settings = await getCreatorSettings(creatorKey(hiveUser, incubationHandle));
    if (isUploadBlocked(settings)) {
      const note = settings?.uploadBlockedReason;
      useSupportBlock.getState().showSupportBlock('upload', note ? { note } : undefined);
      return;
    }
    action();
  };
  const toPage = (to) => ({ to, gated: true });
  const fire = (name) => ({ event: name, gated: true });
  const sub = (key) => ({ label: t(`misc.uploadLinks.${key}`), sub: t(`misc.uploadLinks.subtitles.${key}`) });

  const challenge = useCurrentChallenge();
  const streams = openpodsEnabledFor(user);

  const primary = [
    // Video, Short or Story: one uploader, which offers the switch.
    { key: 'upload', icon: 'smart_display', tone: 'accent', label: t('misc.uploadLinks.upload'), sub: t(storiesEnabledFor(user) ? 'misc.uploadLinks.subtitles.upload' : 'misc.uploadLinks.subtitles.uploadNoStory'), ...toPage('/embed-studio') },
    { key: 'musicAudio', icon: 'graphic_eq', tone: 'cyan', ...sub('musicAudio'), ...fire('open-audio-upload') },
    // OpenPods live streaming: gated behind VITE_ENABLE_OPENPODS plus an
    // always-on allowlist of test accounts (see openpodsEnabledFor). One entry
    // for a solo stream and a group chat: the form opens on Solo and has a
    // Solo / Group picker on top (LiveModePicker).
    streams && { key: 'goLiveNow', icon: 'sensors', tone: 'accent', ...sub('goLiveNow'), to: '/openpods?create=1&mode=standalone' },
    // Your own videos from YouTube & co. (also on upload step 1, per mode).
    VIDEO_IMPORT_ENABLED && canImport && { key: 'import', icon: 'move_to_inbox', tone: 'muted', label: t('ytimport.menuEntry'), sub: t('misc.uploadLinks.subtitles.import'), to: '/import' },
  ].filter(Boolean);

  const sections = [
    // Plan first (Scripts: ideas, scripts, shot lists, storyboards). Planning
    // uploads nothing, so neither the upload gate nor maintenance stops it.
    user && {
      key: 'plan',
      heading: t('scripts.menu.heading'),
      items: [{ key: 'scripts', icon: 'edit_note', label: t('scripts.menu.label'), sub: t('scripts.menu.sub'), to: '/scripts', free: true }],
    },
    // Edit first, then post: each editor hands its render to the uploader.
    FEATURE_EDITOR && {
      key: 'edit',
      heading: t('misc.uploadLinks.headings.edit'),
      items: [
        { key: 'shortsEditor', icon: 'movie_edit', ...sub('shortsEditor'), ...fire('open-shorts-editor') },
        // The same editor as a landscape project (up to 10 minutes), posted as a
        // normal video (hooks/useEditorLauncher.js, open-video-editor).
        { key: 'videoEditor', icon: 'content_cut', label: t('editorFormat.videoEditor'), sub: t('editorFormat.videoEditorSub'), ...fire('open-video-editor'), proLocked: videoEditorLocked },
        // The video editor in audio mode: cut, clean up and level a podcast or
        // song, then hand it to the audio upload (App.jsx, open-audio-editor).
        { key: 'audioEditor', icon: 'tune', ...sub('audioEditor'), ...fire('open-audio-editor') },
      ],
    },
    {
      key: 'others',
      heading: t('misc.uploadLinks.headings.others'),
      items: [
        // This week's Shorts challenge (lib/shortsChallenge.js): its theme as the subtitle
        challenge && { key: 'challenge', icon: 'emoji_events', label: t('challenges.menuEntry'), sub: challengeText(challenge, 'title'), to: '/challenge' },
        // Signed-in Hive accounts only: both live on the user's channel.
        user && { key: 'communitySnap', icon: 'bolt', ...sub('communitySnap'), to: `/@${user}?tab=community` },
        user && { key: 'playlist', icon: 'playlist_add', ...sub('playlist'), to: '/profile?tab=playlists&create=playlist' },
      ].filter(Boolean),
    },
  ].filter((sec) => sec && sec.items.length > 0);

  // A primary tile (icon well, label, subtitle) or a compact row (small icon
  // and label, the subtitle as its tooltip).
  const entry = (it, compact) => {
    const badge = it.proLocked ? <ProLockBadge /> : null;
    const body = compact
      ? <><Icon name={it.icon} size={20} className="share-menu-row__icon" /><span className="share-menu-row__label">{it.label}{badge && <> {badge}</>}</span></>
      : <><ItemIcon name={it.icon} tone={it.tone} className={iconClass} /><ItemText label={it.label} sub={it.sub} badge={badge} /></>;
    const className = `${linkClass} ${compact ? 'share-menu-row' : 'share-menu-tile'}`;
    const title = compact && it.sub ? `${it.label}: ${it.sub}` : it.label;
    if (it.event) {
      return (
        <a key={it.key} href="#" className={className} title={title} data-entry={it.key}
          onClick={(e) => gatedGo(e, () => window.dispatchEvent(new CustomEvent(it.event)))}>
          {body}
        </a>
      );
    }
    return (
      <Link key={it.key} to={it.to} className={className} title={title} data-entry={it.key}
        onClick={it.gated ? (e) => gatedGo(e, () => navigate(it.to)) : it.free ? (e) => { pauseAllMedia(); onClick?.(e); } : (e) => go(e, it.to)}>
        {body}
      </Link>
    );
  };

  return (
    <div className="share-menu-layout" data-view="create">
      <div className="share-menu-grid">
        {primary.map((it) => entry(it, false))}
      </div>
      {sections.map((sec) => (
        <div key={sec.key} className="share-menu-section" data-section={sec.key}>
          <span className="share-menu-heading share-menu-subheading">{sec.heading}</span>
          <div className="share-menu-rows">
            {sec.items.map((it) => entry(it, true))}
          </div>
        </div>
      ))}
    </div>
  );
}
