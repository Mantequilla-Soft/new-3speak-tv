import { useTranslation } from 'react-i18next';
import PodcastRow from './PodcastRow';
import './StoryNotifications.scss';
import './PodcastNotifications.scss';

/**
 * New episodes of outside podcasts the user follows ("External" on /audio) as
 * a section of their own: the bell's Pods tab. Under All the same rows
 * (PodcastRow.jsx) sit among the Hive ones by their time instead. Injected by
 * 3Speak, nothing on chain: the checker lists what arrived after each follow.
 * What was seen is the checker's `podcasts` cursor, moved by the bell when it
 * is opened with a click and by /notifications (lib/notifySeen.js
 * useSeenWhileOpen), so the unseen highlight stays while the person reads it.
 *
 * Props: episodes (from usePodcastNotifications), onOpen, variant.
 */
export default function PodcastNotifications({ episodes, onOpen, variant = 'dropdown' }) {
  const { t } = useTranslation();
  if (!episodes?.length) return null;

  return (
    <section className={`story-notifs-section podcast-notifs-section story-notifs-section--${variant}`}>
    <ul className={`story-notifs story-notifs--${variant}`} aria-label={t('nav.notifications.podcasts.heading')}>
      {episodes.map((ep) => <PodcastRow key={ep.id} episode={ep} onOpen={onOpen} />)}
    </ul>
    </section>
  );
}
