import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useAppStore } from '../lib/store';
import { cardQueryKey, fetchCardDetails, hitToFeedVideo } from '../lib/videoIndex';
import useHideAiFilter from './useHideAiFilter';

// The keys the checker may know a hit's video by: its Hive post, its upload.
const hitAiKeys = (v) => [[v.author, v.permlink], v._hit.split('/')];

/**
 * Hits from the video index as feed videos. Each hit needs the checker's record
 * (thumbnail, length, short or not, its Hive post); a hit the checker does not
 * know (an audio snap) has no card to show and stays out, so do hidden ones,
 * NSFW ones unless the viewer shows NSFW, AI-generated ones when the viewer
 * hides them, and `exclude` ('author/permlink' of
 * the video being watched). The list stops at the first hit still loading, so
 * cards are only ever added at the end and never jump. `pending`: records
 * still on the way. Each video's `_hit` is the 'author/permlink' of its hit.
 */
export function useIndexVideos(hits, { exclude = null, max = Infinity } = {}) {
  const showNsfw = useAppStore((s) => s.showNsfw);
  const results = useQueries({
    queries: hits.map((hit) => ({
      queryKey: cardQueryKey(hit),
      queryFn: () => fetchCardDetails(hit.author, hit.permlink),
      staleTime: 60 * 60 * 1000,
      retry: false,
    })),
  });
  const states = results.map((r) => (r.isPending ? undefined : r.data || null));
  // A loading record must not key the same as a missing one (JSON makes both null).
  const statesKey = JSON.stringify(states.map((d) => (d === undefined ? 0 : d)));
  const resolved = useMemo(() => {
    const videos = [];
    let pending = false;
    for (let i = 0; i < hits.length; i++) {
      const details = states[i];
      if (details === undefined) { pending = true; break; }
      if (!details || details.hidden || (details.nsfw && !showNsfw) || !details.thumbnail) continue;
      const video = { ...hitToFeedVideo(hits[i], details), _hit: `${hits[i].author}/${hits[i].permlink}` };
      if (exclude && `${video.author}/${video.permlink}` === exclude) continue;
      videos.push(video);
    }
    return { videos, pending };
    // statesKey stands for `states`, rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits, statesKey, showNsfw, exclude]);
  // "Hide AI-generated" before the list is cut to `max`.
  const ai = useHideAiFilter(resolved.videos, hitAiKeys);
  return useMemo(() => {
    const videos = ai.items.slice(0, max);
    return { videos, pending: videos.length < max && (resolved.pending || ai.pending) };
  }, [ai, resolved.pending, max]);
}
