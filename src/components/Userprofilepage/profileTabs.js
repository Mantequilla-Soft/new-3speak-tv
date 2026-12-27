/**
 * The channel's tabs (page/ProfilePage, your own channel and everyone else's).
 *
 * A VIEW is what the page shows and what `?tab=` names: every value that ever
 * worked there still does, so shared links and the app's own deep links
 * (?tab=shorts, ?tab=stats, ?tab=wall...) keep landing where they did. The tab
 * BAR is shorter: Content holds Videos, Shorts, Audio and Streams as chips
 * (its view `video` is written `?tab=content`; `video`, `videos` still open
 * it), Community
 * holds Posts, the members Wall and the Members shelf. Analytics, the comment
 * inbox and Curation are not in the bar: the account menu opens them for the
 * owner, More does for a visitor; one shows in the bar only while it is open.
 */

export const PROFILE_VIEWS = [
  'overview', 'video', 'shorts', 'audio', 'streams', 'playlists', 'moments',
  'community', 'wall', 'members', 'supports', 'links', 'stats', 'comments', 'curation',
];

// Other names for a view. `supporters` was the members-only shelf's old id; it
// now means tippers.
const ALIASES = {
  supporters: 'supports',
  videos: 'video',
  // The Content tab's own name for its first view (profileTabParam).
  content: 'video',
  analytics: 'stats',
  inbox: 'comments',
  posts: 'community',
  snaps: 'community',
};

/** The view a `?tab=` value asks for; Overview, the landing tab, for none or an unknown one. */
export function parseProfileTab(value) {
  const k = String(value || '').trim().toLowerCase();
  if (PROFILE_VIEWS.includes(k)) return k;
  return ALIASES[k] || 'overview';
}

/**
 * The `?tab=` value written for a view: its own name, except the Content tab's
 * first view, which is written by the tab's name. parseProfileTab reads both.
 */
export function profileTabParam(view) {
  return view === 'video' ? 'content' : view;
}

// The tabs that hold more than one view, first view = what the tab opens on.
// Content holds audio as well as video, hence its name (the owner, 2026-12-09).
export const PROFILE_GROUPS = {
  content: ['video', 'shorts', 'audio', 'streams'],
  community: ['community', 'wall', 'members'],
};

/** The tab of the bar a view belongs to. */
export function profileGroupOf(view) {
  for (const [group, views] of Object.entries(PROFILE_GROUPS)) {
    if (views.includes(view)) return group;
  }
  return view;
}

/** What picking a tab of the bar opens: the tab's first view. */
export function profileViewForTab(tab) {
  return PROFILE_GROUPS[tab]?.[0] || tab;
}

// The views that are reached from a menu rather than the bar.
const OFF_BAR = ['stats', 'comments', 'curation'];

/**
 * The tab bar and the active tab's chips for one profile.
 *
 * @param t        i18n
 * @param view     the view on screen
 * @param has      which optional views this channel has: { streams, members,
 *                 wall, moments, supports, links }. A view that is open is offered even
 *                 without, so a deep link never lands on an unmarked page.
 *                 The menu's views (stats, comments, curation) count as there
 *                 unless set to false: this viewer may not open that one here.
 * @returns { tabs, tab, chips } in ProfileTabs' { value, label } shape; the chip list
 *          is empty unless the tab holds more than one view.
 */
export function buildProfileTabs({ t, view, has = {} }) {
  const shows = (v, cond) => !!cond || view === v;
  // The order of the boards (37a): what a channel makes first, then the
  // people around it, then the owner's own pages. No counts on the tabs (20b).
  const tabs = [
    { value: 'overview', label: t('profile.tabs.overview') },
    { value: 'content', label: t('profile.tabs.content') },
    { value: 'playlists', label: t('profile.tabs.playlists') },
    // Stashes it made, or parts others saved from its videos (lib/moments.js).
    shows('moments', has.moments) && { value: 'moments', label: t('moments.title') },
    { value: 'community', label: t('profile.tabs.community') },
    shows('supports', has.supports) && { value: 'supports', label: t('profile.tabs.supporters') },
    shows('links', has.links) && { value: 'links', label: t('profile.tabs.links') },
  ].filter(Boolean);
  // One of the menu's views is open: it shows at the end of the bar meanwhile.
  if (OFF_BAR.includes(view) && has[view] !== false) {
    const label = {
      stats: t('profile.tabs.analytics'),
      comments: t('creator.inbox.tab'),
      curation: t('curation.page.title'),
    }[view];
    tabs.push({ value: view, label });
  }

  const tab = profileGroupOf(view);
  let chips = [];
  if (tab === 'content') {
    chips = [
      { value: 'video', label: t('profile.tabs.videos') },
      { value: 'shorts', label: t('profile.tabs.shorts') },
      { value: 'audio', label: t('profile.tabs.audio') },
      shows('streams', has.streams) && { value: 'streams', label: t('profile.tabs.streams') },
    ].filter(Boolean);
  } else if (tab === 'community') {
    chips = [
      { value: 'community', label: t('profile.tabs.posts') },
      shows('wall', has.wall) && { value: 'wall', label: t('memberships.wall.tab') },
      shows('members', has.members) && { value: 'members', label: t('profile.tabs.members') },
    ].filter(Boolean);
  }
  return { tabs, tab, chips: chips.length > 1 ? chips : [] };
}
