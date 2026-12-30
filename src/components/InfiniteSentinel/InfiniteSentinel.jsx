import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSimpleLayout } from '../../lib/simpleLayout';
import { Button } from '../v2/ui';
import './InfiniteSentinel.scss';

// Bottom-of-list sentinel: fires onLoadMore when it scrolls into view (600px
// early) so the next page is fetched before the user hits the actual end. A
// hidden list (display: none) never intersects, so it never loads.
// Simple layout: a "Show more" button instead, so a page has an end and what
// is under the list can be reached.
export default function InfiniteSentinel({ hasMore, loading, onLoadMore }) {
  const { t } = useTranslation();
  const simple = useSimpleLayout();
  const ref = useRef(null);
  useEffect(() => {
    if (!hasMore || simple) return undefined;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !loading) onLoadMore();
    }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, onLoadMore, simple]);
  if (!hasMore) return null;
  if (simple) {
    return (
      <div className="infinite-sentinel is-simple">
        <Button variant="secondary" size={56} loading={loading} onClick={() => onLoadMore()}>{t('common.actions.showMore')}</Button>
      </div>
    );
  }
  return <div ref={ref} className="infinite-sentinel">{loading && <span className="infinite-sentinel__loading">{t('feeds.loadingMore')}</span>}</div>;
}
