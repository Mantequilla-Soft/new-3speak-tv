import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n';
import { formatNotifTime } from '../../utils/notificationHelpers';
import { POINTS_HISTORY_PATH, pointsNotifIcon, pointsNotifLabel } from './pointsNotifLabel';
import { Icon } from '../v2/Icon';
import './StoryNotifications.scss';
import './PointsNotifications.scss';

/**
 * Channel points earned (lib/pointsNotifications.js), a section of the bell and
 * of /notifications next to stories and podcast episodes. Not on Hive: the
 * points server lists them, and "seen" is the checker's `points` cursor, which
 * the bell moves when it opens (lib/notifySeen.js). A row opens the points
 * history in the wallet.
 */
export default function PointsNotifications({ items, onOpen, variant = 'dropdown' }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  if (!items?.length) return null;

  const open = () => {
    onOpen?.();
    navigate(POINTS_HISTORY_PATH);
  };

  return (
    <section className={`story-notifs-section podcast-notifs-section points-notifs-section story-notifs-section--${variant}`}>
      <div className="story-notifs-head points-notifs-head">
        <span>{t('nav.notifications.points.heading')}</span>
        <Link to={POINTS_HISTORY_PATH} onClick={() => onOpen?.()} className="points-notifs-link">
          {t('nav.notifications.points.history')}
        </Link>
      </div>
      <ul className={`story-notifs story-notifs--${variant}`} aria-label={t('nav.notifications.points.heading')}>
        {items.map((it) => {
          const points = Number(it.points) || 0;
          const label = pointsNotifLabel(t, i18n, it);
          const times = it.kind !== 'activity' && Number(it.count) > 1 ? ` (×${formatNumber(Number(it.count))})` : '';
          return (
            <li key={it.id} className={`podcast-notif points-notif${it.seen ? '' : ' podcast-notif--unseen'}`} onClick={open}>
              <span className="points-notif-icon" aria-hidden="true"><Icon name={pointsNotifIcon(it)} size={22} /></span>
              <div className="podcast-notif-body">
                <div className="podcast-notif-msg">
                  <b>{t('nav.notifications.points.amount', { count: points, n: formatNumber(points) })}</b>
                  {label ? `: ${label}` : ''}{times}
                </div>
                <div className="podcast-notif-age">{formatNotifTime(it.at)}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
