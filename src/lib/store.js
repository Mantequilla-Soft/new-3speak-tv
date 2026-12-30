import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAuthUserSlice } from './slices/createAuthStore';
import { createStudioSlice } from './slices/createStudioSlice';
import { createUserDetailsSlice } from './slices/createUserStore';
import { createVideoSlice } from './slices/createVideoSlice';
import {createPostProcessingSlice} from "./slices/createPostProcessingSlice"
import { createThemeSlice } from './slices/createThemeSlice';
import { createMiniPlayerSlice } from './slices/createMiniPlayerSlice';
import { createAudioPlayerSlice } from './slices/createAudioPlayerSlice';
import { markStartPromptAnswered } from './lastPage';
import { nextFeedSeen } from './feedSeen';

// Someone opening 3Speak for the very first time in this browser: nothing any
// earlier visit leaves behind (the saved settings, the app-version marker, the
// cookie answer). Read once, when the store is created, before any of them is
// written. "Continue where I left off" starts ON for them (owner 2026-11-16);
// everyone who used 3Speak before keeps it off until they say yes
// (components/StartPrompt asks once).
const FIRST_VISIT = (() => {
  try {
    return ['user-store', '3speak_app_version', '3speak_cookie_consent'].every((k) => localStorage.getItem(k) == null);
  } catch {
    return false;
  }
})();

export const useAppStore = create(
  persist(
    (...a) => ({
      ...createAuthUserSlice(...a),
      ...createStudioSlice(...a),
      ...createUserDetailsSlice(...a),
      ...createVideoSlice(...a),
      ...createPostProcessingSlice(...a),
      ...createThemeSlice(...a),
      ...createMiniPlayerSlice(...a),
      ...createAudioPlayerSlice(...a),
      watchHistoryEnabled: true,
      setWatchHistoryEnabled: (enabled) => a[0]({ watchHistoryEnabled: enabled }),
      showNsfw: false,
      setShowNsfw: (val) => a[0]({ showNsfw: typeof val === 'function' ? val(a[1]().showNsfw) : val }),
      // Safe search for the video index (lib/videoIndex.js): leave out videos
      // it flags sensitive, or keep only those it rates safe for kids.
      searchHideSensitive: false,
      setSearchHideSensitive: (val) => a[0]({ searchHideSensitive: !!val }),
      searchKidsSafe: false,
      setSearchKidsSafe: (val) => a[0]({ searchKidsSafe: !!val }),
      // Video card size on a phone: 'small' (two per row) | 'large' (one per
      // row). Default large since store v3, as design 20a draws the phone feed;
      // desktop always uses small ones (hooks/useCardSize). Drives home, profile
      // and playlist card grids.
      homeCardSize: 'large',
      setHomeCardSize: (val) => a[0]({ homeCardSize: typeof val === 'function' ? val(a[1]().homeCardSize) : val }),
      // Spotlight card width on the Discover tab: 'small' | 'medium' (2 / 3 cards
      // wide). Not used in large-card mode, which keeps 2.
      spotlightSize: 'small',
      setSpotlightSize: (val) => a[0]({ spotlightSize: val }),
      // 'full' (the usual pages) or 'simple' (lib/simpleLayout.js).
      layout: 'full',
      setLayout: (layout) => a[0]({ layout: layout === 'simple' ? 'simple' : 'full' }),
      // Hover/scroll video previews on cards (default on).
      previewEnabled: true,
      setPreviewEnabled: (val) => a[0]({ previewEnabled: typeof val === 'function' ? val(a[1]().previewEnabled) : val }),
      // Data saver (lib/dataSaver.js): true / false is the viewer's choice,
      // null follows the connection (Save-Data or 2G).
      dataSaver: null,
      setDataSaver: (val) => a[0]({ dataSaver: val === true ? true : val === false ? false : null }),
      // The Spotlight's muted clips (owner 2026-11-12); off = pictures only.
      heroPreviewEnabled: true,
      setHeroPreviewEnabled: (val) => a[0]({ heroPreviewEnabled: typeof val === 'function' ? val(a[1]().heroPreviewEnabled) : val }),
      // Selected content interests (ids from utils/interests.js). Canonical copy
      // lives in the user's Hive posting_json_metadata; this is a local cache for
      // instant UI, hydrated from Hive on load. Used later to bias served content.
      interests: [],
      setInterests: (val) => a[0]({ interests: typeof val === 'function' ? val(a[1]().interests) : val }),
      // Shorts feed mode: 'discover' (everything, interests only BOOST the ranking)
      // vs 'interests' (ONLY shorts whose winning topic is one of my interests).
      // Applies to the main shorts feed only — a creator's shorts (?user=…) always
      // stay their own date-sorted feed.
      shortsFeedMode: 'discover',
      setShortsFeedMode: (val) => a[0]({ shortsFeedMode: val === 'interests' || val === 'ideas' ? val : 'discover' }),
      // The Ideas tab narrowed to one topic ('photography'), to the viewer's own
      // interests ('mine'), or not at all ('all'), as picked from an idea short's
      // topic chip; null = not picked (lib/ideaShorts activeIdeasTopic). For this
      // visit to the tab only, so not persisted.
      ideasTopic: null,
      setIdeasTopic: (val) => a[0]({ ideasTopic: val || null }),
      // Show the comment input bar under a short. Off by default — it eats vertical
      // space and the comments panel is a tap away.
      shortsCommentBar: false,
      setShortsCommentBar: (val) => a[0]({ shortsCommentBar: !!(typeof val === 'function' ? val(a[1]().shortsCommentBar) : val) }),
      // Shorts rails interleaved into the video feeds and the watch page's
      // recommendations. ON by default; turning it off skips the shorts request
      // entirely, it doesn't just hide the rows.
      inlineShorts: true,
      setInlineShorts: (val) => a[0]({ inlineShorts: !!(typeof val === 'function' ? val(a[1]().inlineShorts) : val) }),
      // Open 3Speak on the page it was last on (components/ResumeLastPage). On for a
      // first visit, off for anyone who used 3Speak before (FIRST_VISIT above).
      resumeLastPage: FIRST_VISIT,
      setResumeLastPage: (val) => {
        markStartPromptAnswered(); // a choice made in Settings: the popup does not ask
        a[0]({ resumeLastPage: !!(typeof val === 'function' ? val(a[1]().resumeLastPage) : val) });
      },
      // Hide videos the user has already watched from discovery feeds (default ON).
      hideWatched: true,
      // Changing the switch also drops the per-feed overrides below: Settings is
      // the default for every feed again until a feed's own filter is used.
      setHideWatched: (val) => {
        const prev = a[1]().hideWatched;
        const next = typeof val === 'function' ? val(prev) : val;
        a[0](next === prev ? { hideWatched: next } : { hideWatched: next, feedSeen: {} });
      },
      // The "Watched videos" filter on Home's For you ('discover') and Following
      // ('home') tabs: 'show' or 'hide' for that feed only, overriding hideWatched
      // (lib/feedSeen). Absent = follow Settings. Default empty, so no migration.
      feedSeen: {},
      setFeedSeen: (feed, value) => a[0]({ feedSeen: nextFeedSeen(a[1](), feed, value) }),
      // The Follow Feed's order (page/FollowFeed): 'recommended' is the checker's
      // ranking (recency, comments, interests, retention), 'newest' is strictly by
      // date (?chrono=1). Hide-watched applies to both.
      followFeedSort: 'recommended',
      setFollowFeedSort: (val) => a[0]({ followFeedSort: val === 'newest' ? 'newest' : 'recommended' }),
      // Leave out videos + shorts the pipeline flagged AI-generated, in every feed
      // (Card3, the shorts rails, the shorts swipe feed). Default ON since store v2;
      // turned off, flagged content just carries an AI pill. Filtered client-side,
      // see utils/aiFlags.
      hideAi: true,
      setHideAi: (val) => a[0]({ hideAi: !!(typeof val === 'function' ? val(a[1]().hideAi) : val) }),
      // Leave out posts from warm-up users (on 3Speak, not on Hive yet): the warm-up
      // videos mixed into the home sections (hooks/useWarmupVideos) and the warm-up
      // shorts in the swipe feed (page/Short withWarmupShorts). Their profiles and
      // single posts still open. Default OFF, so no store migration: a store saved
      // before this existed simply has no value and gets the default.
      hideWarmup: false,
      setHideWarmup: (val) => a[0]({ hideWarmup: !!(typeof val === 'function' ? val(a[1]().hideWarmup) : val) }),
      // Leave idea shorts out of the regular Shorts feed (Discover, My interests);
      // the Ideas tab and a shared ?idea= link still play them (lib/ideaShorts
      // mixIdeasInFeed). Default OFF, so no store migration (owner 2026-12-29).
      hideIdeasInFeed: false,
      setHideIdeasInFeed: (val) => a[0]({ hideIdeasInFeed: !!(typeof val === 'function' ? val(a[1]().hideIdeasInFeed) : val) }),
      // The reminder strips on Home (lib/homeReminders.js) switched off in
      // Settings, as { following: true, ... }. Absent = on, so the default is an
      // empty map and no store migration is needed.
      remindersOff: {},
      setReminderOn: (key, on) => {
        const next = { ...(a[1]().remindersOff || {}) };
        if (on) delete next[key]; else next[key] = true;
        a[0]({ remindersOff: next });
      },
      // Private mode: suppresses the COUNTRY on this viewer's watch sessions.
      //
      // It is no longer about the IP. As of 2026-07-14 no viewer IP is stored for
      // ANYONE — the player resolves it to an ISO country on ingest and throws it away
      // inside the request — and the persistent per-browser viewer id is gone too.
      // Private mode now drops that last coarse signal as well, so these sessions
      // appear in no creator's country breakdown. Default OFF.
      privateMode: false,
      setPrivateMode: (val) => a[0]({ privateMode: typeof val === 'function' ? val(a[1]().privateMode) : val }),
      // Simple feeds: when ON, discovery feeds skip the ranking algorithm and are
      // just sorted newest-first (chronological). Default OFF (algo on).
      // Set on startup to the previous app version when the user upgraded (null = first
      // visit or no change). A future changelog / "what's new" prompt reads this.
      // Deliberately NOT persisted — recomputed each load by checkAppVersion().
      appUpdatedFrom: null,
      setAppUpdatedFrom: (v) => a[0]({ appUpdatedFrom: v }),
    }),
    {
      name: 'user-store', // The storage key for persisting user data
      // Bump when a persisted default changes and existing stores must be migrated.
      // v1: "Hide watched" flipped to default-ON — turn it on for everyone whose
      // store predates the change (they had the old default `false` saved).
      // v2: "Hide AI-generated" flipped to default-ON, same reason. A saved `false`
      // was nearly always the untouched old default, since the setting started OFF:
      // the only one it overrides is someone who turned it on and back off again.
      // v3: phone cards default to large (one per row, design 20a). A saved 'small'
      // was the untouched old default for nearly everyone (the switch started off),
      // so it becomes 'large'; a saved 'large' was picked and stays.
      // v4 (owner 2026-11-12): "Simple feeds" is gone; a saved value is dropped,
      // so everyone is back on the recommended feeds.
      // v5 (owner 2026-11-16): "Open Shorts on start" is gone; a saved value is dropped.
      version: 5,
      migrate: (persistedState, version) => {
        if (version < 1 && persistedState) persistedState.hideWatched = true;
        if (version < 2 && persistedState) persistedState.hideAi = true;
        if (version < 3 && persistedState && persistedState.homeCardSize !== 'large') persistedState.homeCardSize = 'large';
        if (version < 4 && persistedState) delete persistedState.simpleFeed;
        if (version < 5 && persistedState) delete persistedState.openShortsOnStart;
        return persistedState;
      },
      partialize: (state) => ({
        user: state.user, // Persist only the `user` slice
        isProcessing: state.isProcessing,
        theme: state.theme, // Persist theme preference
        watchHistoryEnabled: state.watchHistoryEnabled,
        showNsfw: state.showNsfw,
        searchHideSensitive: state.searchHideSensitive,
        searchKidsSafe: state.searchKidsSafe,
        layout: state.layout,
        homeCardSize: state.homeCardSize,
        spotlightSize: state.spotlightSize,
        previewEnabled: state.previewEnabled,
        heroPreviewEnabled: state.heroPreviewEnabled,
        dataSaver: state.dataSaver,
        interests: state.interests,
        shortsFeedMode: state.shortsFeedMode,
        shortsCommentBar: state.shortsCommentBar,
        resumeLastPage: state.resumeLastPage,
        inlineShorts: state.inlineShorts,
        hideWatched: state.hideWatched,
        feedSeen: state.feedSeen,
        followFeedSort: state.followFeedSort,
        hideAi: state.hideAi,
        hideWarmup: state.hideWarmup,
        hideIdeasInFeed: state.hideIdeasInFeed,
        remindersOff: state.remindersOff,
        privateMode: state.privateMode,
      }),
    }
  )
);

// Save the first visit's default at once: the next visit reads it before React
// starts (lib/lastPage resumeOnStart), and by then this no longer counts as a
// first visit (the app-version marker is written on the first load).
if (FIRST_VISIT) useAppStore.setState({ resumeLastPage: true });

// The layout is on <html> before the first paint and follows the store
// (lib/simpleLayout.js, styles/simple-layout.scss).
const reflectLayout = (layout) => {
  if (typeof document === 'undefined') return;
  if (layout === 'simple') document.documentElement.setAttribute('data-layout', 'simple');
  else document.documentElement.removeAttribute('data-layout');
};
reflectLayout(useAppStore.getState().layout);
useAppStore.subscribe((s, prev) => { if (s.layout !== prev.layout) reflectLayout(s.layout); });
