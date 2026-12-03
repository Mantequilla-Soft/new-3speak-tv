import { useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState } from '../v2/ui';
import {
  blacklistedUserInLocation, blacklistVersion, subscribeBlacklist,
} from '../../utils/hiveBlacklist';

// Same box as the profile page's "not available" state (.profile-missing), but
// inline: that stylesheet comes with the lazy profile chunk.
const BOX = { display: 'grid', placeItems: 'center', minHeight: 360, padding: '48px 16px' };

/**
 * A page whose address names an account on @hiveio's blacklist (a profile, a
 * video, an audio post, a wallet, ...) is replaced with "not available" before
 * the page mounts, so it never even loads. Lists are filtered on the way in
 * (utils/hiveBlacklist.js); this covers what a URL points at directly.
 */
export default function BlacklistGate({ children }) {
  // Re-check when the list arrives or changes.
  useSyncExternalStore(subscribeBlacklist, blacklistVersion, blacklistVersion);
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  if (!blacklistedUserInLocation(location.pathname, location.search)) return children;
  return (
    <div style={BOX}>
      <div style={{ width: 'min(440px, 100%)' }}>
        <EmptyState
          icon="visibility_off"
          title={t('profile.page.notAvailable')}
          action={<Button variant="secondary" next onClick={() => navigate('/')}>{t('profile.page.goHome')}</Button>}
        />
      </div>
    </div>
  );
}
