import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { hideSeenIn } from '../../lib/feedSeen';
import { Icon } from '../v2/Icon';
import '../FollowFeedSort/FollowFeedSort.scss';

/**
 * The "Watched videos" filter beside a Home feed (For you, Following): Hide
 * watched or Show watched, for this feed only. It opens on the Settings switch
 * ("Hide watched videos") and overrides it once changed (lib/feedSeen). Same look
 * as the follow feed's sort select.
 */
export default function FeedSeenFilter({ feed, className = '' }) {
  const { t } = useTranslation();
  const hideWatched = useAppStore((s) => s.hideWatched);
  const feedSeen = useAppStore((s) => s.feedSeen);
  const setFeedSeen = useAppStore((s) => s.setFeedSeen);
  const hide = hideSeenIn({ hideWatched, feedSeen }, feed);
  return (
    <label className={`feed-sort ${className}`.trim()} title={t('misc.feedSeen.hint')}>
      <Icon name={hide ? 'visibility_off' : 'visibility'} size={16} />
      <span className="feed-sort-label">{t('misc.feedSeen.label')}</span>
      <select className="v2-input is-select h32" value={hide ? 'hide' : 'show'} onChange={(e) => setFeedSeen(feed, e.target.value)}>
        <option value="hide">{t('misc.feedSeen.hide')}</option>
        <option value="show">{t('misc.feedSeen.show')}</option>
      </select>
    </label>
  );
}
