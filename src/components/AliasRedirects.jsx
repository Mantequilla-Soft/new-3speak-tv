import { Navigate, useLocation, useParams } from 'react-router-dom';
import { profilePath } from '../utils/urls';

/**
 * Old or second addresses of a page, moved to its one address in place
 * (replace, query and state kept) so shared links keep working and what gets
 * copied from the bar is the canonical one.
 */

/** /curation/:user: the Curation view of that profile (your own lands on /profile). */
export function CurationRedirect() {
  const { user } = useParams();
  const location = useLocation();
  const name = String(user || '').replace(/^@/, '').toLowerCase();
  const params = new URLSearchParams(location.search);
  params.set('tab', 'curation');
  return <Navigate to={profilePath(name, params.toString())} state={location.state} replace />;
}

/** /badge/:account, the spelled-out alias: /b/:account, the path PeakD uses for a badge. */
export function BadgeAliasRedirect() {
  const { account } = useParams();
  const location = useLocation();
  return <Navigate to={`/b/${encodeURIComponent(String(account || '').replace(/^@/, ''))}${location.search}`} state={location.state} replace />;
}

/** /@handle/links (and /handle/links): the links page's canonical /links/handle. */
export function LinksAliasRedirect() {
  const { handle } = useParams();
  const location = useLocation();
  return <Navigate to={`/links/${encodeURIComponent(String(handle || '').replace(/^@/, ''))}${location.search}`} state={location.state} replace />;
}
