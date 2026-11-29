import { useTranslation } from 'react-i18next';
import CardSkeleton from '../Cards/CardSkeleton';
import { ProfileStatsSkeleton } from '../ProfileHeader/ProfileStats';
import '../ProfileHeader/ProfileHeader.scss';
import './ProfileActions.scss';
import './ProfileSkeleton.scss';

/**
 * A profile while we still look the account up: the header's own boxes (cover,
 * avatar, name, handle, stat chips, the Follow button and its tiles), the tab
 * track and a grid of cards, in the
 * classes of the real page (ProfileHeader, ProfileTabs, container-video), so
 * the profile replaces it without anything moving.
 */
export default function ProfileSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="profile-page-container profile-skeleton" aria-busy="true" aria-label={t('common.status.loading')}>
      <div className="profile-card" aria-hidden="true">
        <div className="profile-header" />
        <div className="profile-body">
          <div className="top-section">
            <div className="avatar">
              <div className="avatar__inner" />
            </div>
            <div className="user-meta">
              <div className="profile-skel-name" />
              <div className="profile-skel-line" />
              <ProfileStatsSkeleton />
            </div>
            <div className="name-actions">
              <span className="profile-skel-action profile-skel-action--main" />
              {[0, 1, 2, 3].map((i) => <span className="profile-skel-action" key={i} />)}
            </div>
          </div>
        </div>
      </div>
      <div className="ph-tabs" aria-hidden="true">
        <div className="profile-skel-tabs" />
      </div>
      <div className="container-video">
        <CardSkeleton count={6} />
      </div>
    </div>
  );
}
