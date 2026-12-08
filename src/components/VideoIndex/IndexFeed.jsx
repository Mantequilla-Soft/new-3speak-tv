import { useContentBatch } from '../../hooks/useContentBatch';
import { useWatchHistory } from '../../hooks/useWatchHistory';
import useViewCounts from '../../hooks/useViewCounts';
import Card3 from '../Cards/Card3';

// Kept here too for the pages that import both from one place.
export { useIndexVideos } from '../../hooks/useIndexVideos';

/**
 * Videos in the feeds' own card grid (Card3), with its votes, views and
 * watched marks: hits of the video index (useIndexVideos) or the checker's
 * search results. Other props go to Card3 (`shortsGrid`, `linkPrefix`).
 */
export default function IndexFeed({ videos, loading = false, surface = 'search', ...rest }) {
  const { getContentForVideo } = useContentBatch(videos);
  const { isWatched } = useWatchHistory(videos);
  const { getViewCount } = useViewCounts(videos);
  return (
    <Card3
      videos={videos}
      loading={loading}
      surface={surface}
      getContentForVideo={getContentForVideo}
      isWatched={isWatched}
      getViewCount={getViewCount}
      {...rest}
    />
  );
}
