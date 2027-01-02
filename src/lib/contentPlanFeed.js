/**
 * Everything already fixed around the content plan (lib/contentPlan.js) for a
 * Hive account: its scheduled posts, premieres, and the videos and Shorts that
 * went out, as plan entries. Each source that fails is left out. Used by the
 * /plan page and the Home strip (components/PlanToday), which counts them for
 * the posting rhythm.
 */
import axios from 'axios';
import { fetchScheduledPosts } from '../utils/scheduledPosts';
import { fetchUpcomingPremieres } from './premieres';
import { fetchUserShortsList } from '../hive-api/hiveApi';
import { CHECKER_URL } from '../utils/config';
import { premiereEntry, publishedShortEntry, publishedVideoEntry, scheduledEntry } from './contentPlan';

export async function loadFixed(owner) {
  if (!owner) return [];
  const safe = (p) => p.catch(() => []);
  const [scheduled, premieres, videos, shorts] = await Promise.all([
    safe(fetchScheduledPosts(owner)),
    safe(fetchUpcomingPremieres({ owner, limit: 50 }).then((r) => r.premieres)),
    safe(axios.get(`${CHECKER_URL}/api/my-videos`, { params: { username: owner, limit: 100, status: 'published' }, timeout: 15000 })
      .then((r) => r.data?.data?.videos || [])),
    safe(fetchUserShortsList(owner, 1, 60).then((r) => r?.shorts || [])),
  ]);
  return [
    ...(scheduled || []).map(scheduledEntry),
    ...(premieres || []).filter((p) => p.owner === owner).map(premiereEntry),
    ...(videos || []).map(publishedVideoEntry),
    ...(shorts || []).map((s) => publishedShortEntry({ ...s, owner: s.owner || owner })),
  ].filter(Boolean);
}
