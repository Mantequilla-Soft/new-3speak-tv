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
