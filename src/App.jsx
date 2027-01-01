import { Route, Routes, useLocation, useNavigate, useParams, useSearchParams, Navigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useRef, Suspense, lazy } from "react";
import "./App.css";
// import Home from './page/Home'
// import Treanding from './page/Treanding'
import Nav from "./components/nav/Nav";
import { useState } from "react";
import HomeGrouped from "./page/HomeGrouped";
import { useAppStore } from "./lib/store";
import { useSupportBlock } from "./lib/supportBlockStore";
import { blockIfUploadsPausedNow, uploadRoute, uploadEntryRoute, maintenanceRoute } from "./lib/uploadsPaused";
import { creatorKey, getCreatorSettings, isBanned } from "./utils/creatorSettings";
import SupportModal from "./components/SupportModal/SupportModal";
import UploadBlockNotice from "./components/UploadBlockNotice/UploadBlockNotice";
import CookieConsent from "./components/CookieConsent/CookieConsent";
import WelcomeTour from "./components/WelcomeTour/WelcomeTour";
import { GlobalReviewModal } from "./components/ReviewModal/ReviewModal";
import ReviewFab from "./components/ReviewModal/ReviewFab";
import { useEffect } from "react";
import { readAppVersion } from "./utils/appVersion";
import { captureReferralFromUrl } from "./utils/referral";
import AnnouncementModal from "./components/Announcement/AnnouncementModal";
import EmbedCodeHost from "./components/Embed/EmbedCodeModal";
import PageAnnouncer, { SkipLink } from "./components/PageAnnouncer/PageAnnouncer";
import ProfileNav from "./components/nav/ProfileNav";
import { useSimpleLayout, useSimpleUi } from "./lib/simpleLayout";
import { LayoutDialog } from "./components/Simple/LayoutChoice";
import { useEyeControl } from "./lib/eyeControl/store";
// Legacy studio is retired: /studio routes now redirect to /embed-studio
// (the embed-studio uploader in non-short mode is the only video upload flow).
// import StudioPage from "./components/legacy-studio/StudioPage";
import ScrollToTop from "./components/ScrollToTop";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import BlacklistGate from "./components/BlacklistGate/BlacklistGate";
import lazyRoute from "./utils/lazyRoute";
import { parseHivePath, profilePath, watchPath, lowercaseAccountPath, bareAccountName } from "./utils/urls";
import BareAccountRedirect from "./components/BareAccountRedirect";
import { ensure3SpeakStatus, getCachedPost } from "./utils/threeSpeakDetection";
import { fetchPlaySource } from "./lib/videoData";
import { useQueryClient } from "@tanstack/react-query";
import RouteTitle from "./components/RouteTitle";
import ResumeLastPage from "./components/ResumeLastPage";
import { SettingsRoute } from "./components/SettingsModal/SettingsLink";
import GlobalPullToRefresh from "./components/PullToRefresh/GlobalPullToRefresh";
import RouteFallback from "./components/RouteFallback";
import { Toaster } from 'sonner';
import { InFullscreen } from './utils/portalDocument';
import { toastIn } from './utils/toast';
import { useTranslation } from 'react-i18next';
import { t } from './i18n';
import { Icon } from './components/v2/Icon'
import './toast.css'
import { fetchNewerVersion } from './utils/checkLatestVersion'
import UpdateNotice from './components/UpdateNotice/UpdateNotice'
// Retired alongside the legacy /studio flow — kept here as comments for ease of
// roll-back; the embed-studio equivalents at /embed-studio/{thumbnail,details,preview}
// are what users hit now.
// import Thumbnail from "./components/legacy-studio/Thumbnail";
// import Details from "./components/legacy-studio/Details";
// import Preview from "./components/legacy-studio/Preview";
import ShortsPreloader from "./components/ShortsPreloader";
// import Email from "./page/Login/Email"
// // import {AUTH_JWT_SECRET} from "../src/utils/config";


import { jwtDecode } from "jwt-decode";
import NotFound from "./page/NotFound";
import { EmbedUploadProvider } from "./context/EmbedUploadContext";
import { HiveAuthProvider } from "./context/HiveAuthContext";
import { HangoutContextProvider, useHangout } from "./context/HangoutContext";
import { ChatProvider } from "./context/ChatContext";
import ChatOverlay from "./components/Chat/ChatOverlay";
import ChatAutoOpen from "./components/Chat/ChatAutoOpen";
const OpenPodModal = lazyRoute(() => import("./components/OpenPod/OpenPodModal"), "./components/OpenPod/OpenPodModal");
const ObsOverlay = lazyRoute(() => import("./page/ObsOverlay"), "./page/ObsOverlay");
const UiPlayground = lazyRoute(() => import("./components/v2/UiPlayground"), "./components/v2/UiPlayground");
const ObsChatOverlay = lazyRoute(() => import("./page/ObsChatOverlay"), "./page/ObsChatOverlay");

// Route components are code-split: only the route the visitor actually opens is
// downloaded. Everything here used to be a static import, so a first paint pulled
// the studio, wallet, editor and every other page down before rendering anything.
// The index route (HomeGrouped) stays eager - lazying it would only add a waterfall.
const AboutPage = lazyRoute(() => import("./components/LandingPage/AboutPage"), "./components/LandingPage/AboutPage");
const FaqPage = lazyRoute(() => import("./page/Faq"), "./page/Faq");
const AdWizardPage = lazyRoute(() => import("./page/AdWizardPage"), "./page/AdWizardPage");
const Audio = lazyRoute(() => import("./page/Audio"), "./page/Audio");
const AudioPost = lazyRoute(() => import("./page/AudioPost"), "./page/AudioPost");
const Downloads = lazyRoute(() => import("./page/Downloads"), "./page/Downloads");
const SoundPage = lazyRoute(() => import("./page/SoundPage"), "./page/SoundPage");
const Moments = lazyRoute(() => import("./page/Moments"), "./page/Moments");
const ChatPage = lazyRoute(() => import("./components/Chat/ChatPage"), "./components/Chat/ChatPage");
const CommunityPage = lazyRoute(() => import("./components/Communities/CommunityPage"), "./components/Communities/CommunityPage");
const Groups = lazyRoute(() => import("./page/Groups"), "./page/Groups");
const BadgePage = lazyRoute(() => import("./components/Badges/BadgePage"), "./components/Badges/BadgePage");
const Discover = lazyRoute(() => import("./page/Discover"), "./page/Discover");
const TopicBrowse = lazyRoute(() => import("./page/TopicBrowse"), "./page/TopicBrowse");
const ShareEarn = lazyRoute(() => import("./page/ShareEarn"), "./page/ShareEarn");
const ScriptsHome = lazyRoute(() => import("./page/Scripts/ScriptsHome"), "./page/Scripts/ScriptsHome");
const ScriptProject = lazyRoute(() => import("./page/Scripts/ScriptProject"), "./page/Scripts/ScriptProject");
// The content plan: a calendar of what you make and post (page/Plan, lib/contentPlan.js).
const ContentPlan = lazyRoute(() => import("./page/Plan/ContentPlan"), "./page/Plan/ContentPlan");
const Witnesses = lazyRoute(() => import("./page/Witnesses"), "./page/Witnesses");
const DraftStudio = lazyRoute(() => import("./components/studio/DraftStudio"), "./components/studio/DraftStudio");
const EgressStream = lazyRoute(() => import("./page/EgressStream"), "./page/EgressStream");
const EmbedCameraRecord = lazyRoute(() => import("./components/embed-studio/EmbedCameraRecord"), "./components/embed-studio/EmbedCameraRecord");
const EmbedDetails = lazyRoute(() => import("./components/embed-studio/EmbedDetails"), "./components/embed-studio/EmbedDetails");
const EmbedPlayer = lazyRoute(() => import("./page/EmbedPlayer"), "./page/EmbedPlayer");
const EmbedPreview = lazyRoute(() => import("./components/embed-studio/EmbedPreview"), "./components/embed-studio/EmbedPreview");
const EmbedTimeline = lazyRoute(() => import("./components/embed-studio/EmbedTimeline"), "./components/embed-studio/EmbedTimeline");
const EmbedSubtitles = lazyRoute(() => import("./components/embed-studio/EmbedSubtitles"), "./components/embed-studio/EmbedSubtitles");
const EmbedStudioPage = lazyRoute(() => import("./components/embed-studio/EmbedStudioPage"), "./components/embed-studio/EmbedStudioPage");
const EmbedThumbnail = lazyRoute(() => import("./components/embed-studio/EmbedThumbnail"), "./components/embed-studio/EmbedThumbnail");
const YoutubeImportPage = lazyRoute(() => import("./page/YoutubeImportPage"), "./page/YoutubeImportPage");
const Automations = lazyRoute(() => import("./page/Automations"), "./page/Automations");
// Channel memberships: the creator's studio page (prices, colour, perks, paid playlists).
const Memberships = lazyRoute(() => import("./page/Memberships"), "./page/Memberships");
const Narrate = lazyRoute(() => import("./page/Narrate"), "./page/Narrate");
// /youtube-import → /import, keeping ?platform= / ?mode=.
function OldImportRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/import${search}`} replace />;
}
const Leaderboard = lazyRoute(() => import("./page/Leaderboard"), "./page/Leaderboard");
const Recap = lazyRoute(() => import("./page/Recap"), "./page/Recap");
const Galaxy = lazyRoute(() => import("./page/Galaxy"), "./page/Galaxy");
const InvitePage = lazyRoute(() => import("./page/Invite/InvitePage"), "./page/Invite/InvitePage");
import InvitePopup from "./components/InvitePopup/InvitePopup";
import InstallAppPrompt from "./components/InstallAppPrompt/InstallAppPrompt";
import StartPrompt from "./components/StartPrompt/StartPrompt";
const Advertise = lazyRoute(() => import("./page/Advertise"), "./page/Advertise");
const Legal = lazyRoute(() => import("./page/Legal"), "./page/Legal");
const ManteAuthCallback = lazyRoute(() => import("./page/Login/ManteAuthCallback"), "./page/Login/ManteAuthCallback");
const Onboard = lazyRoute(() => import("./page/Onboard/Onboard"), "./page/Onboard/Onboard");
const TipPopup = lazyRoute(() => import("./page/TipPopup"), "./page/TipPopup");
const Notifications = lazyRoute(() => import("./page/Notifications"), "./page/Notifications");
const OpenPodPublish = lazyRoute(() => import("./page/OpenPodPublish"), "./page/OpenPodPublish");
const OpenPods = lazyRoute(() => import("./page/OpenPods"), "./page/OpenPods");
// The top bar's Live tab (20a): what is live right now.
const Live = lazyRoute(() => import("./page/Live"), "./page/Live");
const PlaylistView = lazyRoute(() => import("./page/PlaylistView"), "./page/PlaylistView");
const PostView = lazyRoute(() => import("./page/PostView"), "./page/PostView");
// "My profile": ProfilePage is built around a Hive account, so someone
// incubating gets their own page instead of an empty channel.
const OwnProfileRoute = lazyRoute(() => import("./components/Incubation/OwnProfileRoute"), "./components/Incubation/OwnProfileRoute");
const Short = lazyRoute(() => import("./page/Short"), "./page/Short");
const ShortsStoryFeed = lazyRoute(() => import("./page/ShortsStoryFeed"), "./page/ShortsStoryFeed");
const Spotlight = lazyRoute(() => import("./page/Spotlight"), "./page/Spotlight");
const Surf = lazyRoute(() => import("./page/Surf"), "./page/Surf");
const TagFeed = lazyRoute(() => import("./page/TagFeed"), "./page/TagFeed");
const ShortsChallenge = lazyRoute(() => import("./page/ShortsChallenge"), "./page/ShortsChallenge");
const PublishBacklog = lazyRoute(() => import("./page/PublishBacklog"), "./page/PublishBacklog");
// Routes a profile URL to the Hive page (page/ProfilePage, the same page as
// /profile) or, for someone who has no Hive account yet, to the incubating one.
const ProfileRouter = lazyRoute(() => import("./components/Incubation/ProfileRouter"), "./components/Incubation/ProfileRouter");
const Wallet = lazyRoute(() => import("./page/Wallet"), "./page/Wallet");
// /wallet with no name: the signed-in user's own wallet (keeps ?query and #hash).
const OwnWalletRoute = lazyRoute(() => import("./components/Wallet/OwnWalletRoute"), "./components/Wallet/OwnWalletRoute");
const Watch = lazyRoute(() => import("./page/Watch"), "./page/Watch");
const WatchStream = lazyRoute(() => import("./page/WatchStream"), "./page/WatchStream");
const StreamClipsPage = lazyRoute(() => import("./page/StreamClipsPage"), "./page/StreamClipsPage");
const StreamClipsHome = lazyRoute(() => import("./page/StreamClipsHome"), "./page/StreamClipsHome");
const WatchedView = lazyRoute(() => import("./page/WatchedView"), "./page/WatchedView");
const Translate = lazyRoute(() => import("./page/Translate/Translate"), "./page/Translate/Translate");

function OpenPodModalMounter() {
  const { activeRoom, closeRoom, sessionToken, hangoutsUser } = useHangout();
  const { provider } = useAioha();
  if (!activeRoom) return null;
  // Treat the user as a real hangouts participant (vs. listen-only guest) only
  // when we have a session token, or a wallet that can still hand one over. A
  // stale `authenticated` flag with no signable provider must fall through to
  // guest mode so the modal joins via /listen instead of hanging on
  // "Authenticating with OpenPods…".
  const canParticipate = !!sessionToken || (!!provider && provider !== Providers.HiveSigner);
  return (
    <Suspense fallback={null}>
      <OpenPodModal
        isOpen
        onClose={closeRoom}
        roomName={activeRoom}
        sessionToken={sessionToken}
        username={hangoutsUser}
        isAuthenticated={canParticipate}
      />
    </Suspense>
  );
}

// Embed studio pages
import { useAioha } from "@aioha/react-ui";
import LoginModal from "./components/LoginModal/LoginModal";
import ActiveAuthModal from "./components/ActiveAuthModal/ActiveAuthModal";
import InterestsPrompt from "./components/InterestsPrompt/InterestsPrompt";
import WelcomePrompt from "./components/WelcomePrompt/WelcomePrompt";
import AdsPrompt from "./components/AdsPrompt/AdsPrompt";
import ViewerRewardsPrompt from "./components/AdsPrompt/ViewerRewardsPrompt";
import SocialLinksPrompt from "./components/SocialLinksPrompt/SocialLinksPrompt";
import GraduatedFollowsPrompt from "./components/Incubation/GraduatedFollowsPrompt";
import IncubationSessionSync from "./components/Incubation/IncubationSessionSync";
import AvatarSync from "./components/HiveAvatar/AvatarSync";
import { useEditorLauncher } from "./hooks/useEditorLauncher";
import { FEATURE_EDITOR, VIDEO_IMPORT_ENABLED } from "./utils/config";
import BottomNav from "./components/BottomNav/BottomNav";
import OfflineBanner from "./components/OfflineBanner/OfflineBanner";
import { KeyTypes, Providers } from "@aioha/aioha";
import '@aioha/react-ui/dist/build.css';
import { LOCAL_STORAGE_USER_ID_KEY } from "./hooks/localStorageKeys";
import { endWalletSession, sessionFromLogin } from "./hive-api/aioha";
import { rememberButrauthAccount } from "./utils/butrauthAccounts";
import useCardSize from "./hooks/useCardSize";
import useHoverPeek from "./hooks/useHoverPeek";
import MountWhenOpened, { LazyBoundary } from "./components/common/LazyMount";
import { FeedTabRedirect, TrendRoute, NewRoute } from "./components/FeedTabRedirect";
import { CurationRedirect, BadgeAliasRedirect, LinksAliasRedirect, IdeasRedirect } from "./components/AliasRedirects";

// Kept out of the first download so the home page draws as early as it can.
// Dialogs load when first opened (MountWhenOpened); the rest are always on the
// page but only matter a moment later (the audio player's bar, the popups that
// decide for themselves whether to show), so they load right after the first
// paint (LazyBoundary). See components/common/LazyMount.jsx.
const MiniPlayer = lazy(() => import("./components/MiniPlayer/MiniPlayer"));
const GlobalAudioPlayer = lazy(() => import("./components/GlobalAudioPlayer/GlobalAudioPlayer"));
// "Notify me" for premieres: a toast when one the viewer asked about starts.
const PremiereReminders = lazy(() => import("./components/Premiere/PremiereReminders"));
const AudioUploadModal = lazy(() => import("./components/AudioUploadModal/AudioUploadModal"));
const EditorModal = lazy(() => import("./components/modal/EditorModal"));
// 🔒 What a free account gets instead of the landscape video editor (SDK upsell, lazy)
const LandscapeEditorUpsell = lazy(() => import("./components/ProUpsell/LandscapeEditorUpsell"));
const ChangelogModal = lazy(() => import("./components/Changelog/ChangelogModal"));
const PointsIntro = lazy(() => import("./components/PointsIntro/PointsIntro"));
// Look at things to press them (Settings, General): the camera and models load only when it is on.
const EyeControl = lazy(() => import("./components/EyeControl/EyeControl"));
const SimpleMenu = lazy(() => import("./components/Simple/SimpleMenu"));
const AskBot = lazy(() => import("./components/AskBot/AskBot"));
const GraduationPrompt = lazy(() => import("./components/Incubation/GraduationPrompt"));
const BacklogPrompt = lazy(() => import("./components/Incubation/BacklogPrompt"));
const IncubationWelcome = lazy(() => import("./components/Incubation/IncubationWelcome"));
const IncubationTips = lazy(() => import("./components/Incubation/IncubationTips"));
const HandleTakenPrompt = lazy(() => import("./components/Incubation/HandleTakenPrompt"));
const WitnessVotePrompt = lazy(() => import("./components/WitnessVotePrompt/WitnessVotePrompt"));
const SessionOffer = lazy(() => import("./components/SessionOffer/SessionOffer"));

// Every toast from this module is headed "Sign in"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Sign in');

// Profiles and videos live at Hive-style addresses (see utils/urls.js):
//   /@user                profile          /@user/shorts → its shorts tab
//   /@author/permlink     video, or any other Hive post
// The router cannot match a segment that starts with "@", so this catch-all
// parses the path and hands the names to the pages as props.
const HiveLinkRedirect = () => {
  const location = useLocation();
  // Hive account names are lowercase: /@Vynith is @vynith. Moved in place, so
  // the address bar shows the real one and every lookup below finds the account.
  const lowered = lowercaseAccountPath(location.pathname);
  if (lowered !== location.pathname) {
    return <Navigate to={`${lowered}${location.search}${location.hash}`} state={location.state} replace />;
  }
  const hit = parseHivePath(location.pathname);
  if (!hit) {
    // /tibfox, typed without the @: that profile when the account exists.
    const name = bareAccountName(location.pathname);
    return name ? <BareAccountRedirect name={name} /> : <NotFound />;
  }
  if (hit.kind === 'shorts') {
    return <Navigate to={profilePath(hit.user, 'tab=shorts')} replace />;
  }
  if (hit.kind === 'profile') return <ProfileRouter user={hit.user} />;
  return <HivePostRoute author={hit.author} permlink={hit.permlink} />;
};

// /@author/permlink is nearly always a video (it is the address every video link
// in the app uses), so the watch page renders at once and starts playback
// without waiting on Hive. Alongside, the feeds' post lookup runs; PostView takes
// over only when Hive has the post, its metadata is not a 3Speak video AND the
// player has no source for it (a blog post, a comment, a short's reply; PostView
// also sends shorts on to /shorts). The player check matters: a post written in
// Ecency or PeakD around a 3Speak embed carries no video metadata at all, and
// /watch?v= always played those. No post at all stays on Watch: embed-only and
// scheduled videos have no Hive post yet, and a failed lookup must not hide a
// real video.
const HivePostRoute = ({ author, permlink }) => {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const key = `${author}/${permlink}`;
  const scheduled = searchParams.get('scheduled') === '1';
  const [textPostKey, setTextPostKey] = useState(null);

  useEffect(() => {
    if (scheduled) return undefined;
    let alive = true;
    (async () => {
      if (await ensure3SpeakStatus(key)) return;
      if (!getCachedPost(key)?.author) return;
      // Same key and options as Watch's own play-source query: one request.
      const source = await queryClient.fetchQuery({
        queryKey: ['play-source', author, permlink],
        queryFn: () => fetchPlaySource(author, permlink),
        staleTime: 5 * 60 * 1000,
      }).catch(() => null);
      if (alive && !source) setTextPostKey(key);
    })();
    return () => { alive = false; };
  }, [key, author, permlink, scheduled, queryClient]);

  if (textPostKey === key) {
    return (
      <>
        <Helmet><title>{`3S | ${t('app.routes.postBy', { author })}`}</title></Helmet>
        <PostView author={author} permlink={permlink} />
      </>
    );
  }
  return <Watch v2 routeV={key} />;
};

// The old addresses: /watch?v=author/permlink and /p/user, /user/user. Kept so
// links already shared keep working, and moved to the new address in place
// (replace, state kept) so what gets copied from the bar is the new one.
const LegacyWatchRedirect = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const [author, ...rest] = String(params.get('v') || '').split('/');
  const permlink = rest.join('/');
  if (!author || !permlink) return <Watch v2 />;
  params.delete('v');
  return <Navigate to={watchPath(author, permlink, params.toString())} state={location.state} replace />;
};

const LegacyProfileRedirect = () => {
  const { user } = useParams();
  const location = useLocation();
  return <Navigate to={profilePath(String(user || '').toLowerCase(), location.search)} state={location.state} replace />;
};

// /login and /auth/login open the aioha modal and redirect to home
const LoginRedirect = ({ openLoginModal }) => {
  const navigate = useNavigate();
  useEffect(() => {
    // Replace /login in history with home, then open modal on next tick
    navigate('/', { replace: true });
    setTimeout(() => openLoginModal(), 0);
  }, []);
  return null;
};

// The island toast's parts (toast.css), shared by both <Toaster/>s.
const TOAST_CLASSNAMES = {
  toast: 'ts-toast',
  title: 'ts-toast-title',
  description: 'ts-toast-desc',
  icon: 'ts-toast-icon',
  closeButton: 'ts-toast-close',
};

// Survives StrictMode's double mount and any remount, so the refresh prompt is
// raised at most once per page load.
let updatePromptShown = false;

function App() {
  // Subscribes App to language changes; strings use the module `t` (current
  // language at call time), which also keeps long-lived effect closures fresh.
  useTranslation();
  const location = useLocation();
  const { initializeAuth, initializeTheme, authenticated, LogOut, setUser, user: appUser } = useAppStore();
  const sessionExpired = useAppStore((s) => s.sessionExpired);
  const homeCardSize = useCardSize(); // the saved setting on mobile, always small on desktop

  // Reflect the card-size preference on <html> so the card grids (home, profile,
  // playlists) can size themselves via CSS variables.
  useEffect(() => {
    document.documentElement.setAttribute('data-card-size', homeCardSize || 'small');
  }, [homeCardSize]);
  const clearSessionExpired = useAppStore((s) => s.clearSessionExpired);
  const { aioha, user: aiohaUser } = useAioha();
  // The account menu: a mouse resting on the top bar's avatar peeks at it, a click
  // (or the bottom bar's Profile tap) keeps it open; it fades in and out.
  const profileMenu = useHoverPeek();
  const profileNavVisible = profileMenu.shown;

  const [globalCloseRender, setGlobalCloseRender] = useState(false)
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginIntent, setLoginIntent] = useState(null); // 'login' | 'signup' from the nav
  const [loginProof, setLoginProof] = useState(() => Math.floor(Date.now() / 1000));
  // The login popup's message is a challenge from our API for "any account"
  // (hive-api/aioha sessionFromLogin): the login signature then also opens the
  // server session, so a wallet is never asked a second time for it. Fetched when
  // the popup opens and renewed before it runs out (5 min); the last few are kept
  // because a slow approval may finish after a renewal. If our API cannot be
  // reached the old timestamp message stays and the session waits until needed.
  const loginChallenges = useRef([]);
  // The global editor popup: the shorts editor or, in audio mode, the audio
  // editor, with the file it opens with (hooks/useEditorLauncher.js)
  const editor = useEditorLauncher();
  const miniPlayerOn = useAppStore((s) => Boolean(s.miniPlayer));
  const [audioUploadOpen, setAudioUploadOpen] = useState(false);
  // Carries an in-flight blob handed off from another flow (e.g. an
  // OpenPods recording stop). The AudioUploadModal seeds it as the
  // first track on open with the type its sender chose.
  const [pendingAudioTrack, setPendingAudioTrack] = useState(null);
  const loginInProgress = useRef(false); // Track if login is being processed
  const aiohaUserSeen = useRef(false); // Track if aiohaUser has ever been populated
  const sessionExpiredHandled = useRef(false); // Guard so the expiry prompt shows once (StrictMode-safe)

  // Hide nav on /shorts route on mobile — and on a live stream's watch page,
  // which uses the same full-bleed shorts layout.
  const isShorts = location.pathname.startsWith('/shorts')
    || /^\/(watch|l)\/[^/]+$/.test(location.pathname);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 767);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 767);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const hideNavOnMobile = isShorts && isMobile;
  const simple = useSimpleLayout();
  const simpleMenuOpen = useSimpleUi((s) => s.menuOpen);
  const eyeControlOn = useEyeControl((s) => s.on);
  // Pages that draw edge to edge under the bar instead of in the 1280 column.
  const isBleedRoute = isShorts || /^\/(galaxy|egress-stream)(\/|$)/.test(location.pathname);

  // Apply the saved theme on every route — Nav (which also calls this) isn't
  // rendered on the mobile shorts view, so a fresh /shorts deep link would
  // otherwise load unthemed.
  useEffect(() => { initializeTheme?.(); }, [initializeTheme]);

  // Listen for "open-audio-upload" custom event from UploadLinks. The
  // event may carry a payload with a pre-recorded blob (e.g. handed off
  // from the OpenPods modal) that the modal seeds as its first track.
  useEffect(() => {
    const handleOpenAudioUpload = async (e) => {
      // Paused (lib/uploadsPaused.jsx, incl. the maintenance switch): the popup instead.
      if (await blockIfUploadsPausedNow()) return;
      const detail = e?.detail;
      if (detail?.blob) {
        setPendingAudioTrack({
          blob: detail.blob,
          filename: detail.filename || 'recording.ogg',
          type: detail.type ?? null,
          // 'editor' for audio made in the audio editor (the default: a recording)
          source: detail.source || null,
          musicCredits: Array.isArray(detail.musicCredits) ? detail.musicCredits : null,
          chapters: Array.isArray(detail.chapters) ? detail.chapters : null,
          // audiograms to post as Shorts with it (checked in EditorModal)
          audiograms: Array.isArray(detail.audiograms) ? detail.audiograms : null,
          // An imported podcast episode: its title, notes, tags and cover (lib/youtubeImport.js)
          prefill: detail.prefill && typeof detail.prefill === 'object' ? detail.prefill : null,
        });
      }
      setAudioUploadOpen(true);
    };
    window.addEventListener('open-audio-upload', handleOpenAudioUpload);
    return () => window.removeEventListener('open-audio-upload', handleOpenAudioUpload);
  }, []);

  useEffect(() => {
    initializeAuth();
    tokenVaildation()
  }, []);

  // When initializeAuth clears a stale/expired wallet session (e.g. an expired
  // HiveSigner token with a lingering user_id), it sets `sessionExpired` in the
  // store. Prompt a re-login. Driven by the store flag (not read-before-clear)
  // and ref-guarded so it fires exactly once under React StrictMode.
  useEffect(() => {
    if (sessionExpired && !sessionExpiredHandled.current) {
      sessionExpiredHandled.current = true;
      toast.error(t('app.auth.sessionExpired'));
      setLoginModalOpen(true);
      clearSessionExpired();
    }
  }, [sessionExpired]);

  // On load, decide whether to show the "what's new" popup. For an upgrade we expose
  // the previous version via the store; the stored version is advanced only after the
  // popup is shown (markVersionSeen on close). First-time visitors never see a prompt.
  useEffect(() => {
    const { previousVersion, shouldPrompt } = readAppVersion();
    if (shouldPrompt) useAppStore.getState().setAppUpdatedFrom(previousVersion);
  }, []);

  // Remember a `?ref=` the visitor arrived with, on any route, so the creator
  // who shared the link is credited when they sign up through Butter Auth --
  // which may be several pages and several days later. First touch wins and it
  // expires after 30 days; see utils/referral.js.
  //
  // Keyed on the search string rather than [] because a referral link is often
  // followed INTO the app by client-side navigation (a shared /watch URL, say),
  // and a mount-only effect would miss every one of those.
  const { search } = location;
  useEffect(() => { captureReferralFromUrl(search); }, [search]);

  // Compare the running build against the version the live site serves (only
  // changes once a deploy has swapped the new build in) and prompt the user to refresh if they're on a stale (cached) build — so updates
  // don't require a manual reload. Re-checks on tab focus and every 30 min.
  useEffect(() => {
    const promptIfNewer = async () => {
      // Module-scoped, not a variable inside this effect: StrictMode mounts effects
      // twice in dev, and a per-effect flag let each mount raise its own toast — the
      // reason the prompt appeared as a stacked pair rather than once.
      if (updatePromptShown) return;
      const newer = await fetchNewerVersion();
      if (!newer) return;
      updatePromptShown = true;
      // The cyan notice of 32g/44a: icon, title, line, Refresh (UpdateNotice).
      // It stays until Refresh or close.
      toast.custom(
        (id) => <UpdateNotice version={newer} onDismiss={() => toast.dismiss(id)} />,
        { duration: Infinity, className: 'ts-update-toast' },
      );
    };
    promptIfNewer();
    const onFocus = () => promptIfNewer();
    window.addEventListener('focus', onFocus);
    const id = setInterval(promptIfNewer, 30 * 60 * 1000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(id); };
  }, []);

  // Persist the last visited non-login route so the app can return
  // users to the same page after they sign in.
  useEffect(() => {
    if (!location) return;
    const path = `${location.pathname}${location.search || ''}`;
    // don't overwrite when on login or auth callback routes
    if (path.startsWith('/login') || path.startsWith('/auth/callback')) return;
    try {
      sessionStorage.setItem('preLoginPath', path);
    } catch {
      // ignore storage errors
    }
  }, [location]);

  // Watch for aioha user changes and sync with 3Speak
  useEffect(() => {
    if (loginInProgress.current) return; // handleAiohaLogin is already handling this
    if (aiohaUser) aiohaUserSeen.current = true;
    // A Butter Auth session never depends on aioha: logging in with Butter Auth
    // ends the wallet session, and that must not log the new session out.
    const butrauthSession = localStorage.getItem('manteauth_login') === 'true';
    if (!aiohaUser && appUser && aiohaUserSeen.current && !butrauthSession) {
      // Aioha logged out - log out of 3Speak too
      console.log("Aioha logged out, logging out of 3Speak");
      LogOut(appUser);
      toast.success(t('app.auth.loggedOut'));
    } else if (aiohaUser && aiohaUser !== appUser && loginModalOpen) {
      // Account switch: modal is open and user clicked an existing account
      // Only sync aiohaUser when modal is open — when closed, handleAiohaLogin
      // is the sole authority, preventing aioha's stale user reports from overriding
      console.log("Aioha account switched:", aiohaUser);
      localStorage.removeItem('manteauth_login'); // switching to a wallet account clears any prior Butter Auth flag
      localStorage.setItem(LOCAL_STORAGE_USER_ID_KEY, aiohaUser);
      setUser(aiohaUser);
      setLoginModalOpen(false);
      toast.success(t('app.auth.loginSuccess'));
    }
  }, [aiohaUser]);

  // Reconcile a Butter Auth (ManteAuth) session that's sitting on top of a still-
  // active aioha WALLET session for a different account. Butter Auth login does
  // not log aioha out, so `appUser` can be the Butter Auth name while aioha's
  // current user is still e.g. a Keychain account. In that state "Change account"
  // opens straight into aioha's modal with the wallet account already selected —
  // clicking it is a no-op (aiohaUser never changes) and nothing switches. When
  // the modal is opened in this mismatch, adopt the wallet session so the switch
  // actually lands (and tear down the now-unused Butter Auth backend session).
  useEffect(() => {
    if (!loginModalOpen) return;
    if (localStorage.getItem('manteauth_login') !== 'true') return;
    if (aiohaUser && aiohaUser !== appUser) {
      localStorage.removeItem('manteauth_login');
      localStorage.setItem(LOCAL_STORAGE_USER_ID_KEY, aiohaUser);
      setUser(aiohaUser);
      setLoginModalOpen(false);
      fetch('/api/manteauth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
      toast.success(t('app.auth.switchedTo', { user: aiohaUser }));
    }
  }, [loginModalOpen, aiohaUser]);

  // Finalize a Butter Auth popup login. The popup (ManteAuthCallback) does the
  // token exchange, then writes `butrauth_login_result` to localStorage and
  // closes — which fires a `storage` event here in the opener window.
  useEffect(() => {
    const onStorage = async (e) => {
      if (e.key !== 'butrauth_login_result' || !e.newValue) return;
      let payload;
      try { payload = JSON.parse(e.newValue); } catch { return; }
      localStorage.removeItem('butrauth_login_result');
      // Close the login popup from the opener side — more reliable than the
      // popup closing itself (browsers can block window.close() after the
      // cross-origin auth hop, leaving it stuck on the callback page).
      try { window.__butrauthLoginPopup?.close(); } catch { /* ignore */ }
      window.__butrauthLoginPopup = null;
      if (payload?.error) {
        toast.error(t('app.auth.butrauthFailed', { error: payload.error }));
        return;
      }
      // Logged in on top of a wallet session ("Change account" while signed in
      // with Keychain & co.): end that one first. The modal closes BEFORE aioha
      // logs out, so the account-switch effects (which only act while it is
      // open) leave the new session alone.
      if (payload?.username || (payload?.incubation && payload?.handle)) {
        setLoginModalOpen(false);
        await endWalletSession();
      }
      // An incubating login has NO username by design — that is the whole
      // point of it — so checking only for one dropped the result on the floor:
      // the popup closed and the user was simply never logged in.
      if (payload?.incubation && payload?.handle) {
        useAppStore.getState().setIncubationUser(payload.handle);
        setLoginModalOpen(false);
        toast.success(t('app.auth.signedInAs', { user: payload.handle }));
        return;
      }
      if (payload?.username) {
        useAppStore.getState().setUser(payload.username); // sets user + authenticated
        setLoginModalOpen(false);
        toast.success(t('app.auth.loggedInViaButrauth', { user: payload.username }));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Every Butter Auth account used here joins the "Change account" list
  // (utils/butrauthAccounts), also one that was already signed in before.
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  useEffect(() => {
    if (localStorage.getItem('manteauth_login') !== 'true') return;
    if (appUser) rememberButrauthAccount(appUser);
    else if (incubationHandle) rememberButrauthAccount(incubationHandle, { incubation: true });
  }, [appUser, incubationHandle]);

  // Banned-creator gate. Keyed on the persisted `appUser` (NOT `authenticated`)
  // so it reliably fires on a page refresh too: `user` is restored synchronously
  // from persistence, while `authenticated` only flips true later via
  // initializeAuth. So if a logged-in creator gets banned, refreshing forces a
  // logout + shows the "contact support" modal. Fails open if the check errors.
  // A warm-up user is checked as `~<handle>` (creatorKey).
  useEffect(() => {
    const key = creatorKey(appUser, incubationHandle);
    if (!key) return;
    let cancelled = false;
    (async () => {
      const settings = await getCreatorSettings(key);
      if (cancelled) return;
      if (isBanned(settings)) {
        useSupportBlock.getState().showSupportBlock('banned');
        try { await LogOut(appUser || incubationHandle); } catch { /* ignore */ }
      }
    })();
    return () => { cancelled = true; };
  }, [appUser, incubationHandle]);

  const tokenVaildation = ()=>{
    const token = window.localStorage.getItem("access_token")
    if (token && authenticated){
      try {
    const decoded = jwtDecode(token);
    console.log(decoded)

    // exp is in seconds, Date.now() is in ms
    const isExpired = decoded.exp * 1000 < Date.now();
    if (isExpired) {
          // console.warn("Token expired — logging out user");
          toast.error(t('app.auth.tokenExpired'))
          LogOut(decoded.user_id); // this will already remove the token
          return false;
        }
    return !isExpired;
  } catch (err) {
    console.error("Invalid token:", err);
    return false;
  }
    }

  }

  

  // const closeProfileNav = ()=>{
  //   setProfileNavVisible(!profileNavVisible)
  // }
  const toggleProfileNav = profileMenu.toggle;

  // `mode` is 'login' | 'signup' from the nav buttons (opens the modal straight
  // to that action). Other callers pass no string, so intent stays null.
  const openLoginModal = (mode) => {
    setLoginIntent(typeof mode === 'string' ? mode : null);
    setLoginProof(Math.floor(Date.now() / 1000)); // Fresh timestamp when modal opens
    if (!aioha.isLoggedIn()) {
      loginInProgress.current = true; // Only guard during fresh login, not account switch
    }
    setLoginModalOpen(true);
  }

  useEffect(() => {
    if (!loginModalOpen) return undefined;
    let stopped = false;
    const fetchChallenge = async () => {
      try {
        const r = await fetch(`${import.meta.env.VITE_THREESPEAK_API || '/api'}/auth/wallet/challenge`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
          body: JSON.stringify({ any: true }),
        });
        const { challenge } = await r.json().catch(() => ({}));
        if (stopped || !r.ok || typeof challenge !== 'string') return;
        loginChallenges.current = [challenge, ...loginChallenges.current].slice(0, 3);
        setLoginProof(challenge);
      } catch { /* keep the message we have */ }
    };
    fetchChallenge();
    const renew = setInterval(fetchChallenge, 4 * 60 * 1000);
    return () => { stopped = true; clearInterval(renew); };
  }, [loginModalOpen]);

  const closeLoginModal = () => {
    setLoginModalOpen(false);
    loginInProgress.current = false;
  }

  // Handle login callback from AiohaModal
  const handleAiohaLogin = (loginResult) => {
    console.log("Aioha login result:", loginResult);

    if (!loginResult || loginResult.error) {
      toast.error(t('app.auth.loginFailed', { error: loginResult?.error || t('app.auth.unknownError') }));
      loginInProgress.current = false;
      return;
    }

    // Switching in from a Butter Auth session → tear it down so the new wallet
    // account isn't still treated as a Butter Auth login (stale manteauth flag).
    if (localStorage.getItem('manteauth_login') === 'true') {
      localStorage.removeItem('manteauth_login');
      fetch('/api/manteauth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    }
    localStorage.setItem(LOCAL_STORAGE_USER_ID_KEY, loginResult.username);
    setUser(loginResult.username);
    setLoginModalOpen(false);
    loginInProgress.current = false;
    toast.success(t('app.auth.loginSuccess'));
    // The login signature opens the server session too (no second prompt).
    sessionFromLogin(loginResult, loginChallenges.current).catch(() => {});
    loginChallenges.current = [];
  }

  // Bare, chrome-free player route (iframed by the Spotlight /links page). Rendered
  // WITHOUT the nav / context providers so the iframe is just the player. Wrapped in
  // Routes/Route so EmbedPlayer's useParams() resolves author/permlink.
  if (location.pathname.startsWith('/embed/')) {
    return (
      // EmbedPlayer is lazy now, so it needs its own boundary here — this block
      // returns BEFORE the router's Suspense below. Fallback is a bare black box
      // rather than a spinner: this renders inside an iframe on someone else's
      // page, where a flash of loading chrome is worse than nothing.
      <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: 'var(--media-black)' }} />}>
        <BlacklistGate>
        <Routes>
          <Route path="/embed/:author/:permlink" element={<EmbedPlayer />} />
        </Routes>
        </BlacklistGate>
      </Suspense>
    );
  }

  // The v2 design system playground: every primitive in both themes, to check
  // against design_handoff_3speak_v2/designs. Dev builds only.
  if (import.meta.env.DEV && location.pathname === '/dev/ui') {
    return (
      <Suspense fallback={null}>
        <UiPlayground />
      </Suspense>
    );
  }

  // Bare, chrome-free OBS Browser Source overlay (pasted into OBS by the host).
  // Rendered WITHOUT nav / context providers — StandaloneObsOverlay owns its own
  // LiveKit connection and reads url+token+room+host from the query string.
  if (location.pathname === '/obs') {
    return (
      <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: 'transparent' }} />}>
        <ObsOverlay />
      </Suspense>
    );
  }

  // Same idea for a stream template's live chat (key = the template's chat
  // overlay key, copied from its card in the Stream Studio).
  if (location.pathname === '/obs/chat') {
    return (
      <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: 'transparent' }} />}>
        <ObsChatOverlay />
      </Suspense>
    );
  }

  // The tip window on its own (/tip/@author/permlink): the embeds' Tip button
  // opens it as a popup, so no app shell around it. See page/TipPopup.jsx.
  if (location.pathname.startsWith('/tip/')) {
    return (
      <Suspense fallback={null}>
        <Toaster position="top-center" expand visibleToasts={3} toastOptions={{ classNames: TOAST_CLASSNAMES }} />
        <BlacklistGate>
        <Routes>
          <Route path="/tip/:author/:permlink?" element={<TipPopup />} />
        </Routes>
        </BlacklistGate>
      </Suspense>
    );
  }

  // The Butter Auth login popup: only the callback, no app shell. The full app
  // here would boot as the opener's account (shared storage) and start signing
  // for it (chat sign-in, wallet session): a Keychain prompt for the account
  // being switched away from, and its session minted behind the switch.
  if (location.pathname === '/callback' && new URLSearchParams(location.search).get('state') === 'popup') {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/callback" element={<ManteAuthCallback />} />
        </Routes>
      </Suspense>
    );
  }

  return (
    <HangoutContextProvider tokenStorage={import.meta.env.VITE_HANGOUTS_TOKEN_STORAGE || 'none'}>
    <HiveAuthProvider>
    <EmbedUploadProvider>
    <ChatProvider>
    <div onClick={()=> {setGlobalCloseRender(true)}}>
      {/* Inside the fullscreen player while it is fullscreen, so the toasts its
          action row raises show over the video (utils/portalDocument). */}
      <InFullscreen>
      <Toaster
        /* The island (STYLE_GUIDE §7, designs 07f/17i/34d): top centre, just
           under the top bar, never a corner toast. Centred, it also stays off
           the avatar and the bell at the bar's right end.

           Driven by --nav-top-offset, which Nav.jsx sets from the bar's OWN measured
           height (and 0 when the bar is hidden or unmounted), so this tracks the real
           bar instead of a hardcoded guess that goes wrong the moment it reflows. */
        position="top-center"
        offset={{ top: 'calc(var(--nav-top-offset, 76px) + 8px)' }}
        mobileOffset={{ top: 'calc(var(--nav-top-offset, 56px) + 8px)', right: '16px', left: '16px' }}
        style={{ '--width': '420px' }}
        containerAriaLabel={t('app.toastsRegion')}
        /* Toasts that arrive together stack as a deck (owner 2026-12-08): the
           newest in front, two more peeking out under it, the whole stack
           spreading out on hover or a tap. Offers further back wait their turn
           and are in the bell meanwhile (utils/offerToast.js). */
        visibleToasts={3}
        gap={8}
        closeButton
        swipeDirections={['top', 'left', 'right']}
        /* Material Symbols in a round chip coloured by type (toast.css). */
        icons={{
          success: <Icon name="check" size={20} weight={700} />,
          error: <Icon name="priority_high" size={20} weight={700} />,
          warning: <Icon name="warning" size={18} fill />,
          info: <Icon name="info" size={20} />,
          loading: <Icon name="progress_activity" size={20} className="v2-spin" />,
          close: <Icon name="close" size={16} />,
        }}
        toastOptions={{ classNames: TOAST_CLASSNAMES }}
      />
      </InFullscreen>
      <LazyBoundary name="changelog"><ChangelogModal /></LazyBoundary>
      <AnnouncementModal />
      {/* Once per account: what 3Speak Points are (waits for the popups above). */}
      {authenticated && <LazyBoundary name="points-intro"><PointsIntro /></LazyBoundary>}
      <EmbedCodeHost />
      <SupportModal />
      <CookieConsent />
      {authenticated && <LazyBoundary name="premiere-reminders"><PremiereReminders /></LazyBoundary>}
      <WelcomeTour />
      <GlobalReviewModal />
      <ReviewFab />
      <ShortsPreloader />
      <SkipLink />
      <PageAnnouncer />
      {!hideNavOnMobile && (
        <Nav toggleProfileNav={toggleProfileNav} profileMenuHover={profileMenu.hoverProps} globalClose={globalCloseRender} setGlobalClose={setGlobalCloseRender} openLoginModal={openLoginModal} />
      )}
      <div className="app-shell">
        {/* The content column (App.css): max 1280 wide, page padding, room for
            the bottom bar. There is no left sidebar; the sections live in the
            top bar's tabs and the bottom bar. large-container and
            sidebar-fully-hidden stay only because other stylesheets select on
            them. Full-bleed routes drop the column (is-bleed). */}
        <main id="content" tabIndex={-1} className={`container large-container sidebar-fully-hidden${isBleedRoute ? " is-bleed" : ""}${hideNavOnMobile ? " shorts-mobile-container" : ""}`}>
          <ScrollToTop />
          {/* A creator blocked from uploading: popup once, banner while it lasts.
              No banner over the full-screen mobile shorts player. */}
          <UploadBlockNotice hidden={hideNavOnMobile} />
          {/* Browser-tab title for every route (watch/shorts set their own). */}
          <RouteTitle />
          {/* Continue where I left off: records each page (the jump back is in main.jsx). */}
          <ResumeLastPage />
          <GlobalPullToRefresh />
          {/* <Toaster richColors position="top-right" /> */}
          {/* Every route below the index one is lazy, so the router needs a
              boundary. The fallback is deliberately EMPTY: the nav and
              bottom bar live outside this boundary and keep rendering, so a route
              chunk arriving swaps in just the page body. A spinner here would
              flash on every navigation, which reads worse than the shell holding
              still for a moment. */}
          <Suspense fallback={<RouteFallback />}>
          <RouteErrorBoundary routeKey={location.pathname}>
            <BlacklistGate>
            <Routes>
              <Route path="/" element={<HomeGrouped />} />
              {/* The standalone feed pages were the Home tabs again: they open the tab. */}
              <Route path="/home-feed" element={<FeedTabRedirect tab="home" />} />
              <Route path="/follow-feed" element={<FeedTabRedirect tab="following" />} />
              <Route path="/new" element={<NewRoute />} />
              <Route path="/firstupload" element={<FeedTabRedirect tab="new" />} />
              <Route path="/trend" element={<TrendRoute />} />
              <Route path="/watch" element={<LegacyWatchRedirect />} />
              {/* Live OpenPods stream at /watch/<roomName> (path param, distinct
                  from the ?v= VOD route above). */}
              <Route path="/watch/:streamId" element={<WatchStream />} />
              {/* A stream's clips after it ended (H13). */}
              <Route path="/live/clips/:room" element={<StreamClipsPage />} />
              {/* Your stream clips: made by you, and of your streams; the bell leads here. */}
              <Route path="/clips" element={<StreamClipsHome />} />
              {/* Short alias for stream share links — see buildOpenPodShareUrl. */}
              <Route path="/l/:streamId" element={<WatchStream />} />
              {/* Opened by the LiveKit egress worker, never by a person: a
                  chrome-free full-bleed render of a standalone stream, which is
                  what gets recorded into the VOD. */}
              <Route path="/egress-stream" element={<EgressStream />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/post/:author/:permlink" element={<PostView />} />
              {/* The old upload chooser: the Create menu and the uploader's own
                  Video / Short / Story switch replaced it. */}
              <Route path="/upload" element={<Navigate to="/embed-studio" replace />} />
              {/* Publish the backlog someone made before they had a Hive account. */}
              <Route path="/publish-backlog" element={<PublishBacklog />} />
              {VIDEO_IMPORT_ENABLED && <Route path="/import" element={uploadEntryRoute(<YoutubeImportPage />)} />}
              {/* The importer's old address (until 2026-11-15): links keep working, query included. */}
              {VIDEO_IMPORT_ENABLED && <Route path="/youtube-import" element={<OldImportRedirect />} />}
              {/* 🤖 Automations: closed beta, the page itself says so to anyone outside it. */}
              <Route path="/automations" element={<Automations />} />
              <Route path="/automations/:id" element={<Automations />} />
              <Route path="/memberships" element={<Memberships />} />
              <Route path="/narrate" element={<Narrate />} />
              <Route path="/narrate/:permlink" element={<Narrate />} />
              <Route path="/discover" element={<Discover />} />
              <Route path="/topic/:slug" element={<TopicBrowse />} />
              <Route path="/explore" element={<TopicBrowse />} />
              {/* Share & earn: videos with a pool to share, your links and earnings. */}
              {/* Earn: Share & earn, the referral link and invite links (page/ShareEarn.jsx). */}
              <Route path="/share-earn" element={<ShareEarn openLoginModal={openLoginModal} />} />
              {/* Scripts: ideas, scripts, shot lists and storyboards (page/Scripts). */}
              <Route path="/scripts" element={<ScriptsHome openLoginModal={openLoginModal} />} />
              <Route path="/scripts/:id" element={<ScriptProject openLoginModal={openLoginModal} />} />
              <Route path="/plan" element={<ContentPlan openLoginModal={openLoginModal} />} />
              <Route path="/witnesses" element={<Witnesses openLoginModal={openLoginModal} />} />
              <Route path="/audio" element={<Audio />} />
              <Route path="/audio/:author/:permlink" element={<AudioPost />} />
              <Route path="/downloads" element={<Downloads />} />
              <Route path="/sound/:id" element={<SoundPage />} />
              <Route path="/moments" element={<Moments />} />
              <Route path="/moments/:user" element={<Moments />} />
              <Route path="/moments/:user/:stash" element={<Moments />} />
              <Route path="/login" element={<LoginRedirect openLoginModal={openLoginModal} />} />
              <Route path="/auth/login" element={<LoginRedirect openLoginModal={openLoginModal} />} />
              <Route path="/callback" element={<ManteAuthCallback />} />
              {/* Links from the ingest service: a Nostr or partner uploader gets a Hive account (page/Onboard). */}
              <Route path="/onboard" element={<Onboard />} />
              {/* <Route path="/email" element={<Email/>} />  */}
              {/* Legacy /studio retired — redirect to the embed-studio non-short uploader.
                  The embed-studio defaults to non-short mode when no ?from=stories|shorts
                  query string is present, which is the case for these plain redirects. */}
              <Route path="/studio" element={<Navigate to="/embed-studio" replace />} />
              <Route path="/studio/thumbnail" element={<Navigate to="/embed-studio/thumbnail" replace />} />
              <Route path="/studio/details" element={<Navigate to="/embed-studio/details" replace />} />
              <Route path="/studio/preview" element={<Navigate to="/embed-studio/preview" replace />} />
              {/* Embed studio (uses embed.okinoko.io upload service) */}
              <Route path="/embed-studio" element={uploadEntryRoute(<EmbedStudioPage />)} />
              <Route path="/embed-studio/record" element={uploadEntryRoute(<EmbedCameraRecord />)} />
              <Route path="/embed-studio/thumbnail" element={uploadRoute(<EmbedThumbnail />)} />
              <Route path="/embed-studio/details" element={uploadRoute(<EmbedDetails />)} />
              <Route path="/embed-studio/timeline" element={uploadRoute(<EmbedTimeline />)} />
              <Route path="/embed-studio/subtitles" element={uploadRoute(<EmbedSubtitles />)} />
              <Route path="/embed-studio/preview" element={uploadRoute(<EmbedPreview />)} />
              <Route path="/draft" element={<DraftStudio />} />
              {/* Retired pages: the studio opens both editors as popups now
                  (EditVideoModal, EditScheduledModal). */}
              <Route path="/editvideo/:d" element={<Navigate to="/draft" replace />} />
              <Route path="/edit-scheduled/:permlink" element={<Navigate to="/draft?show=scheduled" replace />} />
              <Route path="/groups" element={<Groups />} />
              {/* Both pages are tabs of /groups now. The old addresses are kept
                  as redirects rather than removed: they are linked from posts,
                  from search results and from our own changelog. */}
              <Route path="/communities" element={<Navigate to="/groups" replace />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/ad-wizard" element={<AdWizardPage />} />
              <Route path="/privacy" element={<Legal />} />
              <Route path="/imprint" element={<Legal />} />
              <Route path="/shorts/stories" element={<ShortsStoryFeed />} />
              <Route path="/shorts" element={<Short />} />
              {/* The Ideas tab of the Shorts feed under an address of its own. */}
              <Route path="/ideas" element={<IdeasRedirect />} />
              <Route
                path="/community/:communityName"
                element={<CommunityPage />}
              />
              <Route path="/badges" element={<Navigate to="/groups?tab=badges" replace />} />
              {/* /b/:account is the path PeakD uses for a badge, so links to a
                  badge page carry over between the two sites unchanged.
                  /badge/:account is the spelled-out alias: it moves there. */}
              <Route path="/b/:account" element={<BadgePage />} />
              <Route path="/badge/:account" element={<BadgeAliasRedirect />} />
              <Route path="/t/:tag" element={<TagFeed />} />
              {/* Weekly Shorts challenge (lib/shortsChallenge.js) */}
              <Route path="/challenge" element={<ShortsChallenge />} />
              <Route path="/challenge/:week" element={<ShortsChallenge />} />
              <Route path="/leaderboard" element={<Leaderboard />} />
              <Route path="/recap" element={<Recap />} />
              <Route path="/recap/:username" element={<Recap />} />
              <Route path="/galaxy" element={<Galaxy />} />
              <Route path="/galaxy/:username" element={<Galaxy />} />
              {/* In-app translation editor; translators only (server-checked). */}
              <Route path="/translate" element={<Translate />} />
              <Route path="/surf" element={<Surf />} />
              <Route path="/advertise" element={<Advertise openLoginModal={openLoginModal} />} />
              {/* Invite links (Butter Auth referral fast-track): the landing page a
                  referrer's link opens. The referrer's own list of links is a
                  section of the Earn page now. */}
              <Route path="/invite/:code" element={<InvitePage />} />
              <Route path="/invite-links" element={<Navigate to={{ pathname: '/share-earn', hash: '#invites' }} replace />} />
              <Route path="/profile" element={<OwnProfileRoute />} />
              {/* Spotlight — creator link page. Canonical: 3speak.tv/links/username (no @).
                  Legacy /@handle/links moves there (nginx 301s it to /links/ in prod). */}
              <Route path="/links/:handle" element={<Spotlight />} />
              <Route path="/:handle/links" element={<LinksAliasRedirect />} />
              <Route path="/p/:user" element={<LegacyProfileRedirect />} />
              <Route path="/user/:user" element={<LegacyProfileRedirect />} />
              <Route path="/playlist/:playlistId" element={<PlaylistView />} />
              <Route path="/watched/:username" element={<WatchedView />} />
              {/* The Curation view of the profile now (profileTabs.js). */}
              <Route path="/curation/:user" element={<CurationRedirect />} />
              <Route path="/wallet" element={<OwnWalletRoute openLoginModal={openLoginModal} />} />
              {/* Settings is a dialog, not a page: a typed or bookmarked /settings goes
                  Home and the nav opens Settings there (issue #579), /settings/<tab>
                  on that tab (lib/settingsLinks.js). */}
              <Route path="/settings/:tab?" element={<SettingsRoute />} />
              <Route path="/wallet/:user" element={<Wallet />} />
              <Route path="/live" element={<Live />} />
              <Route path="/openpods" element={maintenanceRoute(<OpenPods />)} />
              <Route path="/openpods/publish" element={<OpenPodPublish />} />
              {/* Old address of the OBS templates, now the Stream Studio's
                  Templates tab. A static segment, so it wins over /openpods/:roomName. */}
              <Route path="/openpods/templates" element={<Navigate to="/openpods?tab=templates" replace />} />
              <Route path="/openpods/:roomName" element={<OpenPods />} />
              <Route path="/chat" element={<ChatPage />} />
              <Route path="*" element={<HiveLinkRedirect />} />
            </Routes>
            </BlacklistGate>
          </RouteErrorBoundary>
          </Suspense>
          <OpenPodModalMounter />
        </main>
        {/* The simple layout has one menu for everything; the full one its account menu. */}
        {simple && <MountWhenOpened when={simpleMenuOpen} name="simple menu"><SimpleMenu openLoginModal={openLoginModal} /></MountWhenOpened>}
        <LayoutDialog />
        <MountWhenOpened when={eyeControlOn} name="eye control"><EyeControl /></MountWhenOpened>
        {!hideNavOnMobile && !simple && (
          <ProfileNav isVisible={profileMenu.rendered} pinned={profileMenu.open} leaving={profileMenu.leaving} hoverProps={profileMenu.hoverProps} onhold={profileMenu.hold} onclose={profileMenu.close} openLoginModal={openLoginModal} />
        )}
        <MountWhenOpened when={miniPlayerOn} name="mini player"><MiniPlayer /></MountWhenOpened>
        <LazyBoundary name="audio player"><GlobalAudioPlayer /></LazyBoundary>
        <OfflineBanner />
        <MountWhenOpened when={audioUploadOpen} name="audio upload">
          <AudioUploadModal
            isOpen={audioUploadOpen}
            onClose={() => { setAudioUploadOpen(false); setPendingAudioTrack(null); }}
            initialTrack={pendingAudioTrack}
          />
        </MountWhenOpened>
        {!hideNavOnMobile && <BottomNav openLoginModal={openLoginModal} onOpenProfileMenu={toggleProfileNav} profileMenuOpen={profileNavVisible} />}
        {/* Speaky AI chat bot: the corner button, only while the checker has it on. */}
        {!hideNavOnMobile && <LazyBoundary name="ask bot"><AskBot /></LazyBoundary>}
        {/* After a 3speak.tv/invite/<code> link: "@alice invited you" over
            the home page. The code stays for any later sign-up. */}
        <InvitePopup openLoginModal={openLoginModal} />
        {/* Phones: "Install as app", once, when the browser can (or Safari on an iPhone). */}
        <InstallAppPrompt />
        {/* "Pick up where you left off?": once, after the changelog popup. */}
        <StartPrompt />
        <LoginModal
          displayed={loginModalOpen}
          intent={loginIntent}
          onLogin={handleAiohaLogin}
          onClose={closeLoginModal}
          loginTitle={t('app.auth.loginTitle')}
          loginOptions={{
            msg: `${loginProof}`,
            keyType: KeyTypes.Posting
          }}
        />
        <ActiveAuthModal />
        <AvatarSync />
        {/* Welcome first, then interests, then the ads pair. Each claims the modal
            slot while it is up so they never stack (see utils/welcomeGate). */}
        <WelcomePrompt />
        <InterestsPrompt />
        <AdsPrompt />
        <ViewerRewardsPrompt />
        {/* No linked social profiles yet: link YouTube and the others, once. */}
        <SocialLinksPrompt />
        {/* Rep above 60 with votes on inactive witnesses or fewer than 30: check them. */}
        <LazyBoundary name="witness vote prompt"><WitnessVotePrompt /></LazyBoundary>
        {/* A wallet login without a session on our API: offer the one signature that opens it. */}
        <LazyBoundary name="session offer"><SessionOffer /></LazyBoundary>
        {/* Offers an incubating user their own Hive account once BOTH
            butrauth (may they) and our own signal (have they earned it)
            agree. Shares the one-prompt-at-a-time gate with the others. */}
        <LazyBoundary name="graduation prompt"><GraduationPrompt /></LazyBoundary>
        {/* The other side of the same journey: once they HAVE an account,
            tell them the things they made earlier are still here. */}
        <LazyBoundary name="backlog prompt"><BacklogPrompt /></LazyBoundary>
        {/* Speaks through a toast, so it never competes for the modal slot. */}
        <GraduatedFollowsPrompt />
        {/* Both render nothing for anyone who already has a Hive account. */}
        <LazyBoundary name="incubation welcome"><IncubationWelcome /></LazyBoundary>
        <LazyBoundary name="incubation tips"><IncubationTips /></LazyBoundary>
        {/* Last of the incubation prompts, and the only one about something
            being lost rather than gained: it holds the others back while it is
            up (see its setPromptActive). */}
        <LazyBoundary name="handle taken prompt"><HandleTakenPrompt /></LazyBoundary>
        {/* Before the prompts have anything to say: if this device is
            behind and the account already exists, none of them apply. */}
        <IncubationSessionSync />
        {/* Chat as a floating panel on tablet/desktop; renders nothing until
            the nav chat button opens it (phones go to /chat instead). */}
        <ChatOverlay />
        <ChatAutoOpen />
        {FEATURE_EDITOR && (
          <MountWhenOpened when={editor.open} name="editor">
            <EditorModal
              isOpen={editor.open}
              onClose={editor.close}
              mode={editor.mode}
              videoFile={editor.mode === 'video' ? editor.file : null}
              audioFile={editor.mode === 'audio' ? editor.file : null}
              audioTrackId={editor.audioTrackId}
              sound={editor.mode === 'video' ? editor.sound : null}
              aspect={editor.mode === 'video' ? editor.aspect : null}
              episode={editor.mode === 'audio' ? editor.episode : null}
              teaser={editor.mode === 'video' ? editor.teaser : null}
            />
          </MountWhenOpened>
        )}
        {FEATURE_EDITOR && (
          <MountWhenOpened when={editor.upsell} name="editor pro upsell">
            <LandscapeEditorUpsell open={editor.upsell} onClose={editor.closeUpsell} />
          </MountWhenOpened>
        )}
      </div>
    </div>

    </ChatProvider>
    </EmbedUploadProvider>
    </HiveAuthProvider>
    </HangoutContextProvider>
  );
}

export default App;