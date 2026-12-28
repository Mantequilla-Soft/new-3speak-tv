import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../lib/store';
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

/**
 * /ideas: the Shorts feed on its Ideas tab. The feed keeps its tab in the store,
 * not the address, so the tab is stored first (as the top bar's Shorts menu does)
 * and the page then opens on it with a single load. The topic is cleared, so
 * whoever picked interests starts on My interests and everyone else on all
 * ideas. In an effect: the top bar follows the store, and React does not allow
 * changing it while rendering.
 */
export function IdeasRedirect() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const st = useAppStore.getState();
    st.setIdeasTopic(null);
    st.setShortsFeedMode('ideas');
    navigate(`/shorts${location.search}${location.hash}`, { replace: true, state: location.state });
    // Once, on arrival: the address is gone right after.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
