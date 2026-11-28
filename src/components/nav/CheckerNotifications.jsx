import { useTranslation } from 'react-i18next';
import CheckerRow from './CheckerRow';
import './StoryNotifications.scss';
import './PodcastNotifications.scss';
import './CheckerNotifications.scss';

/**
 * The checker's own notifications (lib/notifyLevels.js useCheckerNotifications):
 * someone you follow went live, a collab invite. They ride in the stories list
 * (`_checker` items) and StoryNotifications hands them here as a section (the
 * bell's Uploads tab); under All the same rows (CheckerRow.jsx) sit among the
 * Hive ones by their time instead. Seen state is one "seen until" in this browser.
 */
export default function CheckerNotifications({ items, user, onOpen, variant = 'dropdown' }) {
  const { t } = useTranslation();
  if (!items?.length) return null;

  return (
    <section className={`story-notifs-section podcast-notifs-section checker-notifs-section story-notifs-section--${variant}`}>
      <ul className={`story-notifs story-notifs--${variant}`} aria-label={t('social.notifs.heading')}>
        {items.map((n) => <CheckerRow key={n.id} item={n} user={user} onOpen={onOpen} />)}
      </ul>
    </section>
  );
}
