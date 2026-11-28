import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { formatNotifTime } from '../../utils/notificationHelpers';
import { episodeToTrack, episodePath, artUrl, onArtError, PODCAST_PLACEHOLDER } from '../../lib/podcasts';
import TimelineRow, { RowMeta } from './TimelineRow';
import { Icon } from '../v2/Icon';
import './StoryNotifications.scss';
import './PodcastNotifications.scss';

/**
 * One new episode of an outside podcast the user follows
 * (lib/podcasts.js usePodcastNotifications): its cover with the cyan podcast
 * chip, "New episode of <show>: <title>", the time it arrived. A click plays it
 * and opens its page. The same row in the Pods section and among the Hive rows
 * (TimelineRow.jsx variants).
 */
export default function PodcastRow({ episode: ep, onOpen, variant = 'section' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const audioPlayQueued = useAppStore((s) => s.audioPlayQueued);

  const open = () => {
    audioPlayQueued(episodeToTrack(ep, ep.feed));
    onOpen?.();
    navigate(episodePath(ep.id));
  };
  const art = ep.art || ep.feed?.art;
  const cover = (className) => (
    <img className={className} src={art ? artUrl(art, 64) : PODCAST_PLACEHOLDER} alt="" loading="lazy" onError={onArtError} />
  );
  const chip = <span className="notif-kind is-cyan" aria-hidden="true"><Icon name="podcasts" size={13} fill /></span>;

  return (
    <TimelineRow
      variant={variant}
      kind="podcast"
      unseen={!ep.seen}
      onOpen={open}
      media={variant === 'section'
        ? <span className="podcast-notif-art">{cover('podcast-notif-cover')}{chip}</span>
        : <>{cover(variant === 'bell' ? 'notif-avatar' : 'notifications-avatar notifications-avatar--cover')}{chip}</>}
      msg={<><b>{t('nav.notifications.podcasts.newEpisode', { show: ep.feed?.title || '' })}</b>{ep.title ? `: ${ep.title}` : ''}</>}
      meta={<RowMeta variant={variant} label={t('nav.notifications.podcasts.type')} time={formatNotifTime(ep.first_seen_at)} />}
    />
  );
}
