/**
 * What sits over a Short in the player (page/Short.jsx): the actions behind the
 * rail's More tile, and the one status card the caption shows.
 */

/**
 * The caption's status card, most important first. Only ONE shows at a time,
 * so the caption stays short on a phone and never runs under the rail:
 *
 * - story: a live 24h story ("Story · 5h left", and on the poster's own the
 *   Seen by / Keep tools). It is gone within hours, so it comes first.
 * - challenge: posted for a weekly Shorts challenge (a week the checker knows).
 * - poll: a poll on the Short; the pill is the only way to open it.
 * - series: a part of the creator's series, or of the virtual series of the
 *   post it was cut from ("Part 2 of 4" and Next part).
 * - replyTo: a video reaction: the comment, Short or video it answers.
 * - source: made from a longer post: the full video or episode.
 * - curated: picked by Mantequilla.
 *
 * Title, author, date and payout are the caption itself, not status cards.
 */
export const SHORT_STATUS_ORDER = ['story', 'challenge', 'poll', 'series', 'replyTo', 'source', 'curated'];

/** The status card to show for these flags ({ story: true, poll: false, ... }), or null. */
export function pickShortStatus(flags = {}) {
  return SHORT_STATUS_ORDER.find((kind) => !!flags[kind]) || null;
}

/**
 * The rail's More sheet (the watch page's WatchMoreMenu shape): the actions
 * used now and then, so the rail keeps Vote, Comments, Reblog, Hype, Share and
 * Save. Each keeps the rule it had as a rail tile:
 *
 * - Share: always, first; it is on the rail too, so the sheet holds everything.
 * - Tip: somebody else's Short with a Hive post (a warm-up creator has no Hive
 *   account to receive it). Signed out, the tip window opens on Lightning.
 * - Remix: canRemix (showRemixButton in page/Short.jsx).
 * - Promote and Edit: your own Short, signed in, with a Hive post.
 * - Report: always, as the last row; active once you reported it.
 */
export function shortMoreActions({
  t, user, author, authenticated, hivePostMissing, canRemix, reported,
  onShare, onTip, onRemix, onPromote, onEdit, onReport,
}) {
  const mine = !!authenticated && !!user && user === author;
  const tiles = [
    { id: 'share', icon: 'ios_share', label: t('common.actions.share'), onClick: onShare },
    user !== author && !hivePostMissing && { id: 'tip', icon: 'volunteer_activism', label: t('watch.actions.tip'), onClick: onTip },
    canRemix && { id: 'remix', icon: 'movie_edit', label: t('shorts.actions.remix'), onClick: onRemix },
    mine && !hivePostMissing && { id: 'promote', icon: 'campaign', label: t('shorts.actions.promote'), onClick: onPromote },
    mine && !hivePostMissing && { id: 'edit', icon: 'edit', label: t('common.actions.edit'), onClick: onEdit },
  ].filter(Boolean);
  const rows = [
    { id: 'report', icon: 'flag', label: t('common.actions.report'), danger: true, active: !!reported, onClick: onReport },
  ];
  return { tiles, rows };
}
