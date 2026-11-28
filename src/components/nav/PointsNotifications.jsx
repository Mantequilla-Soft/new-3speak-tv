import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { POINTS_HISTORY_PATH } from './pointsNotifLabel';
import PointsRow from './PointsRow';
import './StoryNotifications.scss';
import './PointsNotifications.scss';

/**
 * Channel points earned (lib/pointsNotifications.js) as a section of their
 * own: the 3SP tab of the bell and the 3SP chip of /notifications. Under All
 * the same rows (PointsRow.jsx) sit among the Hive ones by their time instead.
 * Not on Hive: the points server lists them, and "seen" is the checker's
 * `points` cursor, which the bell moves when it opens (lib/notifySeen.js). A
 * row opens the points history in the wallet.
 */
export default function PointsNotifications({ items, onOpen, variant = 'dropdown' }) {
  const { t } = useTranslation();
  if (!items?.length) return null;

  return (
    <section className={`story-notifs-section podcast-notifs-section points-notifs-section story-notifs-section--${variant}`}>
      <div className="story-notifs-head points-notifs-head">
        <span>{t('nav.notifications.points.heading')}</span>
        <Link to={POINTS_HISTORY_PATH} onClick={() => onOpen?.()} className="points-notifs-link">
          {t('nav.notifications.points.history')}
        </Link>
      </div>
      <ul className={`story-notifs story-notifs--${variant}`} aria-label={t('nav.notifications.points.heading')}>
        {items.map((it) => <PointsRow key={it.id} item={it} onOpen={onOpen} />)}
      </ul>
    </section>
  );
}
