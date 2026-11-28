import { POINTS_KIND, pointsKindLabel, pointsPromoteRef, pointsRefUser } from '../Wallet/channelPoints';

// What a points notification (lib/pointsNotifications.js) says and shows; the
// rows are drawn by PointsNotifications.jsx.

export const POINTS_HISTORY_PATH = '/wallet?points=open';

// Kinds whose history label names another account ("Raided @x"): without
// that account (a merged row of several) the row shows the amount alone.
const NEEDS_USER = new Set(['raid', 'battle', 'remix', 'collab', 'clip', 'reply', 'tip', 'raided', 'referral', 'invited']);

const senderOf = (item) => (Array.isArray(item?.from) ? item.from[0] : item?.from) || '';

/**
 * What a points notification says after its amount, or '' for nothing more:
 * the wallet history's label of its kind; for the day's `activity` (watching,
 * chatting, streaming, signing in) the labels of what it is made of, largest
 * first; for a transfer who sent it.
 */
export function pointsNotifLabel(t, i18n, item) {
  if (item.kind === 'activity') {
    const parts = Object.entries(item.kinds || {})
      .filter(([k, pts]) => POINTS_KIND[k] && Number(pts) > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => t(`wallet.points.history.${POINTS_KIND[k].key}`));
    return parts.length ? parts.join(', ') : t('nav.notifications.points.activity');
  }
  if (!POINTS_KIND[item.kind]) return '';
  if (item.kind === 'transfer') {
    const user = senderOf(item);
    return user ? t('wallet.points.history.received', { user }) : '';
  }
  const row = { kind: item.kind, ref: item.ref ?? (senderOf(item) || undefined), delta: Number(item.points) || 0 };
  const promo = pointsPromoteRef(row);
  if (promo) return t('wallet.points.history.promoteRefund', { user: promo.author });
  if (NEEDS_USER.has(item.kind) && !pointsRefUser(row)) return '';
  return pointsKindLabel(t, i18n, row);
}

/** The kind's icon (the activity day: its largest part's). */
export function pointsNotifIcon(item) {
  if (item.kind === 'activity') {
    const top = Object.entries(item.kinds || {}).filter(([k]) => POINTS_KIND[k]).sort((a, b) => b[1] - a[1])[0];
    return top ? POINTS_KIND[top[0]].icon : POINTS_KIND.watch.icon;
  }
  const k = POINTS_KIND[item.kind];
  return (k?.iconIn || k?.icon) || 'stars';
}
