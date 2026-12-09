import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { Icon } from '../v2/Icon';
import './FollowFeedSort.scss';

/**
 * The follow feed's "Sort by" select: Recommended is the checker's ranking,
 * Newest first is date order (?chrono=1). The choice is kept in the persisted
 * app store, so the next visit opens on it.
 */
export default function FollowFeedSort({ className = '' }) {
  const { t } = useTranslation();
  const followFeedSort = useAppStore((s) => s.followFeedSort);
  const setFollowFeedSort = useAppStore((s) => s.setFollowFeedSort);
  return (
    <label className={`feed-sort ${className}`.trim()}>
      <Icon name="sort" size={16} />
      <span className="feed-sort-label">{t('misc.followFeed.sortBy')}</span>
      <select className="v2-input is-select h32" value={followFeedSort} onChange={(e) => setFollowFeedSort(e.target.value)}>
        <option value="recommended">{t('misc.followFeed.sortRecommended')}</option>
        <option value="newest">{t('misc.followFeed.sortNewest')}</option>
      </select>
    </label>
  );
}
