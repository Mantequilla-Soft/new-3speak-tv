import { Navigate, useLocation } from 'react-router-dom';
import { useAppStore } from '../lib/store';
import { homeTabPath } from '../lib/homeTabs';
import HomeGrouped from '../page/HomeGrouped';

/**
 * The old standalone feed pages (/home-feed, /follow-feed, /firstupload)
 * showed the same feeds as the Home tabs, so they now open the matching tab.
 * Replace, with the query and state kept, so a shared link keeps working and
 * Back does not bounce through the old address.
 */
export function FeedTabRedirect({ tab }) {
  const location = useLocation();
  return <Navigate to={homeTabPath(tab, location.search)} state={location.state} replace />;
}

/**
 * /trend and /new keep their own address (the server gives search engines a
 * real page there and RouteTitle a self canonical) and show Home with that tab.
 * /trend signed in: Home has no trending tab (that slot is the follow feed), so
 * the Discover page with its trending list.
 */
export function TrendRoute() {
  const location = useLocation();
  const authenticated = useAppStore((s) => s.authenticated);
  if (authenticated) return <Navigate to={`/discover${location.search}`} state={location.state} replace />;
  return <HomeGrouped tab="trending" />;
}

export function NewRoute() {
  return <HomeGrouped tab="new" />;
}

export default FeedTabRedirect;
