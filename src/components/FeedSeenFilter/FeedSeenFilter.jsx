import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { hideSeenIn } from '../../lib/feedSeen';
import { Icon } from '../v2/Icon';
import './FeedSeenFilter.scss';

/**
 * The "Watched videos" filter for a Home feed (For you, Following): Hide watched
 * or Show watched, for this feed only. It opens on the Settings switch ("Hide
 * watched videos") and overrides it once changed (lib/feedSeen). Sits in the Home
 * tab row beside Zapping and Customize and looks like them; icon only on phones.
 */
export default function FeedSeenFilter({ feed, className = '' }) {
  const { t } = useTranslation();
  const hideWatched = useAppStore((s) => s.hideWatched);
  const feedSeen = useAppStore((s) => s.feedSeen);
  const setFeedSeen = useAppStore((s) => s.setFeedSeen);
  const hide = hideSeenIn({ hideWatched, feedSeen }, feed);
  return (
    <label className={`feed-seen ${className}`.trim()} title={t('misc.feedSeen.hint')}>
      <Icon name={hide ? 'visibility_off' : 'visibility'} size={18} />
      <span className="feed-seen-label">{t('misc.feedSeen.label')}</span>
      <select className="v2-input is-select" value={hide ? 'hide' : 'show'} onChange={(e) => setFeedSeen(feed, e.target.value)}>
        <option value="hide">{t('misc.feedSeen.hide')}</option>
        <option value="show">{t('misc.feedSeen.show')}</option>
      </select>
    </label>
  );
}
