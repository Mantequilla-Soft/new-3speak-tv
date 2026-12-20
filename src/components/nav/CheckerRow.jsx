import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import { Icon } from '../v2/Icon';
import { formatNotifTime } from '../../utils/notificationHelpers';
import { respondToCollab } from '../../lib/collabs';
import { moneyText } from '../ShareBounty/poolMoney';
import { proPlansPath } from '../../lib/uploadQuota';
import { toastIn } from '../../utils/toast';
import TimelineRow, { RowMeta } from './TimelineRow';
import './StoryNotifications.scss';
import './PodcastNotifications.scss';
import './CheckerNotifications.scss';

const toast = toastIn('Notifications');

// Icon chip and tone per type; a new type (premiere reminders, say) is one line
// here and one string in social.json.
const TYPES = {
  live: { icon: 'sensors', tone: 'accent' },
  collab_invite: { icon: 'group_add', tone: 'cyan' },
  premiere: { icon: 'live_tv', tone: 'accent' },
  // A stream's clips are cut and ready to post as Shorts (H13); opens /clips.
  stream_clips: { icon: 'content_cut', tone: 'accent' },
  // Someone else put HBD on one of your videos for Share & earn; opens the video.
  share_funded: { icon: 'payments', tone: 'accent' },
  // A 3Speak Pro member gave you a Pro day (checker POST /points/pro/gift);
  // opens your wallet's Pro panel.
  pro_gift: { icon: 'redeem', tone: 'accent' },
};

function message(n, t) {
  if (n.type === 'live') return n.live ? t('social.notifs.liveNow', { user: n.actor }) : t('social.notifs.wasLive', { user: n.actor });
  if (n.type === 'collab_invite') return t('social.notifs.collabInvite', { user: n.actor });
  if (n.type === 'premiere') return t('social.notifs.premiereStarted', { user: n.actor });
  if (n.type === 'stream_clips') {
    return n.role === 'host'
      ? t('streamClips.notif.host', { count: n.count || 1 })
      : t('streamClips.notif.clipper', { user: n.actor, count: n.count || 1 });
  }
  if (n.type === 'pro_gift') return t('social.notifs.proGift', { user: n.actor });
  if (n.type === 'share_funded') {
    return t('shareEarn.notif.fundedOf', { user: n.actor, amount: moneyText(t, n.amount, n.symbol || 'HBD') });
  }
  return `@${n.actor}`;
}

/** Accept / Decline on a collab invite, right in the row. */
function CollabActions({ n, user }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const answer = async (e, accept) => {
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      await respondToCollab(user, n.author, n.permlink, accept);
      toast.success(accept ? t('social.collab.acceptedToast', { user: n.actor }) : t('social.collab.declinedToast'));
      qc.invalidateQueries({ queryKey: ['checker-notifications', user] });
      qc.invalidateQueries({ queryKey: ['collab-invites', user] });
    } catch {
      toast.error(t('social.collab.answerFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    // Enter on a focused button must not also open the row (the bell's rows
    // open on Enter).
    <span className="checker-notif-actions" onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" className="v2-btn v2-btn--primary h32" disabled={busy} onClick={(e) => answer(e, true)}>
        {t('social.collab.accept')}
      </button>
      <button type="button" className="v2-btn v2-btn--secondary h32" disabled={busy} onClick={(e) => answer(e, false)}>
        {t('social.collab.decline')}
      </button>
    </span>
  );
}

/**
 * One of the checker's own notifications (lib/notifyLevels.js
 * useCheckerNotifications, riding in the stories list as `_checker` items):
 * someone you follow went live, a premiere started, clips are ready, a collab
 * invite (answered in place). `user` is who answers an invite. The same row in
 * the checker section and among the Hive rows (TimelineRow.jsx variants).
 */
export default function CheckerRow({ item: n, user, onOpen, variant = 'section' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const kind = TYPES[n.type] || { icon: 'notifications', tone: 'muted' };

  // A Pro day gift opens the receiver's own Pro panel (/wallet/<user>#pro).
  const viewer = user ?? n._viewer;
  const target = n.type === 'pro_gift' && viewer ? proPlansPath(viewer) : n.url;
  const open = () => {
    onOpen?.();
    if (target) navigate(target);
  };
  const imgClass = variant === 'bell' ? 'notif-avatar' : variant === 'page' ? 'notifications-avatar' : 'podcast-notif-cover';
  // The page's Hive rows show the Pro badge on their avatars; the bell's and the
  // section's do not.
  const avatar = <HiveAvatar username={n.actor} size={null} alt="" imgClassName={imgClass} badgeSize={variant === 'page' ? 10 : 0} />;
  const chip = <span className={`notif-kind is-${kind.tone}`} aria-hidden="true"><Icon name={kind.icon} size={13} fill /></span>;
  const liveTag = (n.type === 'live' || n.type === 'premiere') && n.live
    ? <span className="checker-notif-live">{t('social.live.badge')}</span>
    : null;

  return (
    <TimelineRow
      variant={variant}
      kind="checker"
      className={`checker-notif--${n.type}`}
      unseen={!n.seen}
      onOpen={open}
      media={variant === 'section' ? <span className="podcast-notif-art">{avatar}{chip}</span> : <>{avatar}{chip}</>}
      msg={<><b>{message(n, t)}</b>{n.title && n.type !== 'pro_gift' ? `: ${n.title}` : ''}</>}
      meta={<RowMeta variant={variant} label={t('social.notifs.heading')} time={formatNotifTime(n.at)}>{liveTag}</RowMeta>}
      extra={n.type === 'collab_invite' ? <CollabActions n={n} user={user ?? n._viewer} /> : null}
    />
  );
}
