import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { useReviewModal } from '../../lib/reviewStore';
import { useAppStore } from '../../lib/store';
import { useSimpleLayout } from '../../lib/simpleLayout';
import './ReviewModal.scss';

// Placeholder trigger for the review popup (area: 'global'). Shown ONLY on the
// main/home page ('/') for now; later it is replaced by the one-time "initial
// review" auto-prompt for every user.
export default function ReviewFab() {
  const { t } = useTranslation();
  const location = useLocation();
  const openReview = useReviewModal((s) => s.openReview);
  const user = useAppStore((s) => s.user);
  // On mobile the mini-player ("history bar") sits on top of the bottom nav, so lift
  // the FAB above it while it's showing (else the FAB covers that bar).
  const miniPlayer = useAppStore((s) => s.miniPlayer);

  // The simple layout has Feedback in its menu instead of a floating button.
  const simple = useSimpleLayout();
  if (simple || location.pathname !== '/') return null;

  return (
    <button
      type="button"
      className={`review-fab${miniPlayer ? ' review-fab--mini' : ''}`}
      onClick={() => openReview({ area: 'global', username: user || null, permlink: null })}
      aria-label={t('comments.review.fabAria')}
    >
      <Icon name="rate_review" size={20} />
      <span>{t('comments.review.fab')}</span>
    </button>
  );
}
