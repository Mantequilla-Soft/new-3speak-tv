import { Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import NotFound from '../page/NotFound';
import { profilePath } from '../utils/urls';

/**
 * Asks Hive whether the account exists. A failed lookup counts as no: a
 * missing page must never turn into somebody's profile. (hive-api/api.js
 * accountExists() answers yes on errors on purpose, for sign-up; not here.)
 * Loaded on demand, so the first download does not grow.
 */
async function accountExists(name) {
  const { getAccounts } = await import('../hive-api/hiveApi');
  const list = await getAccounts([name]);
  return Array.isArray(list) && list.some((a) => a?.name === name);
}

/**
 * A bare one-segment address that is no page of the app (/tibfox): when a
 * Hive account by that name exists, its profile (/@tibfox), moved in place
 * with the query kept; otherwise the not-found page. Nothing shows while Hive
 * answers. `name` comes lowercased and checked from utils/urls bareAccountName().
 */
export default function BareAccountRedirect({ name }) {
  const location = useLocation();
  const { data: exists, isPending } = useQuery({
    queryKey: ['bare-account', name],
    queryFn: () => accountExists(name),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  if (isPending) return null;
  if (exists) {
    return <Navigate to={`${profilePath(name, location.search)}${location.hash}`} state={location.state} replace />;
  }
  return <NotFound />;
}
