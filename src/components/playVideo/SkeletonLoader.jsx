import { useTranslation } from 'react-i18next';
import "./SkeletonLoader.scss"

// The watch page (02) while the post loads: the same grid as PlayVideo (player,
// side panel, title, meta, dock, description, credits card) as empty boxes, so
// nothing jumps when the details land. utils/ditherSkeleton.js animates them.
function SkeletonLoader() {
  const { t } = useTranslation();
  return (
    <div className="play-video wv2 skeleton-loader" aria-busy="true" aria-label={t('common.status.loading')}>
      <div className="skeleton-video" />
      <div className="skeleton-side" />
      <div className="skeleton-main">
        <div className="skeleton-head">
          <div className="skeleton-title" />
          <div className="skeleton-title is-short" />
          <div className="skeleton-meta">
            <div /><div /><div /><div />
          </div>
        </div>
        <div className="skeleton-dock">
          {Array.from({ length: 5 }, (_, i) => <div key={i} />)}
        </div>
        <div className="skeleton-description">
          <div /><div /><div className="is-short" />
        </div>
      </div>
      <div className="skeleton-aside" />
    </div>
  )
}

export default SkeletonLoader
