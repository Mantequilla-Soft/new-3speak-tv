import { Navigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../lib/store';
import { homeTabPath } from '../lib/homeTabs';

/**
 * The old standalone feed pages (/home-feed, /follow-feed, /new, /firstupload)
 * showed the same feeds as the Home tabs, so they now open the matching tab.
 * Replace, with the query and state kept, so a shared link keeps working and
 * Back does not bounce through the old address.
 */
export function FeedTabRedirect({ tab }) {
  const location = useLocation();
  return <Navigate to={homeTabPath(tab, location.search)} state={location.state} replace />;
}

/**
 * /trend: signed out, the Home Trending tab; signed in, Home has no trending
 * tab (that slot is the follow feed), so the Discover page with its trending
 * list. Before sign-in is known Home resolves "trending" itself.
 */
export function TrendRedirect() {
  const location = useLocation();
  const authenticated = useAppStore((s) => s.authenticated);
  if (authenticated) return <Navigate to={`/discover${location.search}`} state={location.state} replace />;
  return <Navigate to={homeTabPath('trending', location.search)} state={location.state} replace />;
}

export default FeedTabRedirect;
