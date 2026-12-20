import { Suspense, useEffect, useState } from 'react';
import lazyRoute from '../../utils/lazyRoute';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { fetchIncubationProfile } from '../../lib/incubation';
import { useAppStore } from '../../lib/store';
import { creatorKey, getCreatorSettings, isBanned } from '../../utils/creatorSettings';
import { Button, EmptyState } from '../v2/ui';
import IncubatingProfile from './IncubatingProfile';
import ProfileSkeleton from '../Userprofilepage/ProfileSkeleton';

// lazyRoute, not lazy: a tab left open across a deploy reloads once onto the
// new build instead of showing the route error panel.
// The channel page, the same one as /profile: it tells a visitor from the owner.
const ProfilePage = lazyRoute(() => import('../../page/ProfilePage'), '../../page/ProfilePage');

// A warm-up handle is not a reservation on Hive (see HandleTakenPrompt): the
// claim refuses names that exist on chain THEN, but the same name can be
// registered on Hive later, by somebody else or by the warm-up user themselves
// through another app (Ecency, a friend). Once that happens the Hive account
// wins the URL: /@name is a Hive address, the account there is real and posting,
// and the warm-up page would show it as "not on Hive yet".
//
// Cached for the session because a profile is often opened repeatedly (comment
// thread, back button, author badge) and the answer cannot change without a
// full page load anyway.
const cache = new Map();

/**
 * Sends a profile URL to the right page.
 *
 * Wraps ProfilePage rather than modifying it: that component is 900 lines
 * with a dozen effects built around a Hive account existing, and teaching it to
 * render a user who has none would be a far larger change than this, with more
 * ways to break profiles that work today.
 *
 * The incubation lookup runs first and costs one cached request. Rendering the
 * Hive page optimistically would be faster for the common case but would flash
 * a "no such account" error at every visitor arriving from a comment thread,
 * which is precisely the audience this exists for.
 */
export default function ProfileRouter({ user: userProp }) {
  // A prop on /@user (see App.jsx), the route param on /p/:user and /user/:user.
  const { user: routeUser } = useParams();
  const user = userProp || routeUser;
  const handle = String(user || '').toLowerCase();
  const myHandle = useAppStore((s) => s.incubationHandle);
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [verdict, setVerdict] = useState(() => cache.get(handle) ?? null);

  useEffect(() => {
    if (cache.has(handle)) { setVerdict(cache.get(handle)); return undefined; }
    let alive = true;
    setVerdict(null);
    fetchIncubationProfile(handle)
      .then(async (p) => {
        // 'graduated' goes to the normal Hive profile: they have a real account
        // now, and that page is richer than anything here.
        if (p?.status !== 'incubating') return 'hive';
        // Still warming up as far as the warm-up service knows. Only a definite
        // "taken" on chain overrides that; a failed lookup keeps the warm-up page.
        // Asked alongside: whether 3Speak banned this warm-up account (its
        // contentcreators row `~handle`). Then the page is not shown at all, the
        // same "not available" a hidden Hive creator gets. A failed check is null,
        // so it fails open.
        const { handleStateOnHive } = await import('../../hive-api/api');
        const [onHive, settings] = await Promise.all([
          handleStateOnHive(handle),
          getCreatorSettings(creatorKey(null, handle)),
        ]);
        if (onHive === 'taken') return 'hive';
        return isBanned(settings) ? 'banned' : 'incubating';
      })
      .then((v) => {
        cache.set(handle, v);
        if (alive) setVerdict(v);
      })
      .catch(() => {
        // 404 is the ordinary answer for a real Hive user. Any other failure
        // also lands here, and defaulting to the Hive page is the safe side:
        // worst case someone sees the profile they asked for.
        cache.set(handle, 'hive');
        if (alive) setVerdict('hive');
      });
    return () => { alive = false; };
  }, [handle]);

  // Your own handle is your own profile: /profile is the same page with the
  // owner's half of it, so land there rather than on the visitor's view of
  // yourself. `replace` so Back does not bounce between the two.
  if (myHandle && handle === String(myHandle).toLowerCase()) {
    return <Navigate to="/profile" replace />;
  }

  // Still asking whether this is a warm-up account (or the profile page's code is
  // still loading): the profile skeleton, not a blank page.
  if (verdict === null) return <ProfileSkeleton />;
  if (verdict === 'incubating') return <IncubatingProfile handle={handle} />;
  if (verdict === 'banned') {
    return (
      <div className="inc-profile-missing">
        <EmptyState
          icon="visibility_off"
          title={t('profile.page.notAvailable')}
          action={<Button variant="secondary" next onClick={() => navigate('/')}>{t('profile.page.goHome')}</Button>}
        />
      </div>
    );
  }
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePage user={user} />
    </Suspense>
  );
}
