/**
 * The order of a channel's Content tab (page/ProfilePage): `?sort=` in the URL,
 * newest first when there is none.
 *
 * Videos, Shorts and Streams are sorted by the checker over the whole channel
 * (/api/my-videos and /shorts/:username take the same `?sort=`), so a later page
 * continues the order. Audio is all loaded at once (UserAudioList), so it is
 * sorted here, and it has no votes, rewards or comments to sort by: its "views"
 * are plays.
 */

export const CHANNEL_SORTS = ['newest', 'oldest', 'views', 'votes', 'rewards', 'comments', 'title'];
const AUDIO_SORTS = ['newest', 'oldest', 'views', 'title'];

// The Content tab's views (components/Userprofilepage/profileTabs PROFILE_GROUPS.content).
const CONTENT_VIEWS = ['video', 'shorts', 'audio', 'streams'];

/** The orders a view of the Content tab offers. */
export function channelSortsFor(view) {
  return view === 'audio' ? AUDIO_SORTS : CHANNEL_SORTS;
}

/**
 * The order a view is shown in: the `?sort=` value when this view offers it,
 * otherwise newest first (also for every view outside the Content tab, the
 * Overview included).
 */
export function channelSortFor(view, value) {
  if (!CONTENT_VIEWS.includes(view)) return 'newest';
  const s = String(value || '').trim().toLowerCase();
  return channelSortsFor(view).includes(s) ? s : 'newest';
}

/** The label key of an order, in `profile.sort.*`. Audio's views are plays. */
export function channelSortLabelKey(sort, view) {
  if (sort === 'views' && view === 'audio') return 'profile.sort.plays';
  return `profile.sort.${sort}`;
}

const collator = typeof Intl !== 'undefined'
  ? new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
  : null;
const time = (a) => new Date(a.createdAt || a.created_at || 0).getTime() || 0;

/**
 * A channel's audio in the order asked (a new array). Ties, and tracks with no
 * title, keep newest first.
 */
export function sortAudioList(list, sort) {
  const out = [...(list || [])];
  const byDate = (a, b) => time(b) - time(a);
  if (sort === 'oldest') return out.sort((a, b) => time(a) - time(b));
  if (sort === 'views') return out.sort((a, b) => (Number(b.plays) || 0) - (Number(a.plays) || 0) || byDate(a, b));
  if (sort === 'title') {
    return out.sort((a, b) => {
      const ta = String(a.title || '').trim();
      const tb = String(b.title || '').trim();
      if (!ta !== !tb) return ta ? -1 : 1;
      return (collator ? collator.compare(ta, tb) : ta.localeCompare(tb)) || byDate(a, b);
    });
  }
  return out.sort(byDate);
}
