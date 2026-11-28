import { useQuery } from '@tanstack/react-query';
import { pointsApiBase, pointsAuthHeaders } from '../utils/pointsApi';
import { useSeenCursor } from './notifySeen';

/**
 * Channel points earned, as a section of the notification bell and of
 * /notifications (like the stories and podcast episodes there). The points
 * server (checker GET /points/notifications) builds the list from the
 * account's ledger: one row per award, quest or incoming transfer, and the
 * small trickles (watching, chatting, streaming, the daily sign-in) summed into
 * one `activity` row a day. What was seen is the checker's `points` cursor
 * (lib/notifySeen.js), shared with the other bell sections and devices.
 *
 * Who asks is the session vouch (utils/pointsApi.js pointsAuthHeaders, never a
 * wallet popup). No vouch, an old server (404) or 401: no section, nothing said.
 */

export const POINTS_NOTIFY_LIMIT = 30;
// Refetched this often while the tab is visible (react-query pauses the
// interval while it is hidden).
export const POINTS_NOTIFY_REFETCH_MS = 2 * 60 * 1000;

const base = (apiUrl) => String(apiUrl || '').replace(/\/+$/, '');

/**
 * The list, or null when the server has none for us (no route, no vouch).
 * `auth` is the headers of pointsAuthHeaders(). Throws on a network error.
 */
export async function fetchPointsNotifications(apiUrl, auth, limit = POINTS_NOTIFY_LIMIT) {
  if (!apiUrl || !auth) return null;
  const res = await fetch(`${base(apiUrl)}/points/notifications?limit=${limit}`, {
    headers: auth,
  });
  // No route (an older server), no session, or not a Hive account (a guest).
  if ([400, 401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error(`points notifications ${res.status}`);
  const data = await res.json();
  return (Array.isArray(data?.items) ? data.items : [])
    .filter((it) => it && Number(it.points) > 0 && Number.isFinite(Date.parse(it.at)));
}

/**
 * `{ items, unseenCount }` for the signed-in account, each item with `seen`
 * (its `at` not after the `points` cursor). No items when points are off here.
 *
 * The day's `activity` row (watching, chatting, streaming, signing in) moves
 * its `at` forward with every trickle, so it never lights the bell's dot on
 * its own: it shows as new in the list, but only awards, quests and incoming
 * points count.
 */
export function usePointsNotifications(user) {
  const apiUrl = pointsApiBase();
  const seenAt = useSeenCursor(user, 'points');

  const { data } = useQuery({
    queryKey: ['points', 'notifications', user, apiUrl],
    enabled: !!(user && apiUrl),
    queryFn: async () => fetchPointsNotifications(apiUrl, await pointsAuthHeaders(user)),
    staleTime: 60 * 1000,
    // An old server or no vouch stops asking until the next load.
    refetchInterval: (query) => (query.state.data === null ? false : POINTS_NOTIFY_REFETCH_MS),
    refetchIntervalInBackground: false,
    retry: false,
  });

  const items = (data || []).map((it) => ({ ...it, seen: Date.parse(it.at) <= seenAt }));
  return { items, unseenCount: items.filter((it) => !it.seen && it.kind !== 'activity').length };
}
