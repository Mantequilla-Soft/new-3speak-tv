import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n';
import { formatNotifTime } from '../../utils/notificationHelpers';
import { POINTS_HISTORY_PATH, pointsNotifIcon, pointsNotifLabel } from './pointsNotifLabel';
import TimelineRow, { RowMeta } from './TimelineRow';
import { Icon } from '../v2/Icon';
import './StoryNotifications.scss';
import './PointsNotifications.scss';

/**
 * One channel points notification (lib/pointsNotifications.js): the kind's
 * icon, "+300 points: <the wallet history label>", its age, the unseen look;
 * a click opens the points history in the wallet. The same row in the points
 * section and among the Hive rows (TimelineRow.jsx variants), so labels and
 * icons never differ.
 */
export default function PointsRow({ item, onOpen, variant = 'section' }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const points = Number(item.points) || 0;
  const label = pointsNotifLabel(t, i18n, item);
  const times = item.kind !== 'activity' && Number(item.count) > 1 ? ` (×${formatNumber(Number(item.count))})` : '';
  const open = () => {
    onOpen?.();
    navigate(POINTS_HISTORY_PATH);
  };

  return (
    <TimelineRow
      variant={variant}
      kind="points"
      unseen={!item.seen}
      onOpen={open}
      media={(
        <span className={`points-notif-icon${variant === 'page' ? ' points-notif-icon--page' : ''}`} aria-hidden="true">
          <Icon name={pointsNotifIcon(item)} size={variant === 'page' ? 20 : 22} />
        </span>
      )}
      msg={(
        <>
          <b>{t('nav.notifications.points.amount', { count: points, n: formatNumber(points) })}</b>
          {label ? `: ${label}` : ''}{times}
        </>
      )}
      meta={<RowMeta variant={variant} label={t('nav.notifications.tabs.points')} time={formatNotifTime(item.at)} />}
    />
  );
}
