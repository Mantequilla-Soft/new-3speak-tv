import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { searchIndex, useSafetyParams, INDEX_TOPIC_SLUGS } from '../../lib/videoIndex';
import IndexFeed, { useIndexVideos } from './IndexFeed';
import './MoreLikeThis.scss';

const SHOW = 6;
const NONE = [];

/**
 * "More like this" under a video: the video index searched with the video's
 * title in its first topic, the video itself left out. Nothing when the video
 * was never analysed or nothing comes back.
 */
export default function MoreLikeThis({ author, permlink, title, analysis }) {
  const { t } = useTranslation();
  const safety = useSafetyParams();
  const topic = (analysis?.classification?.topics || []).find((x) => INDEX_TOPIC_SLUGS.has(x)) || null;
  const q = String(title || '').trim().slice(0, 200);
  const { data: hits = NONE } = useQuery({
    queryKey: ['video-index-related', author, permlink, q, topic, safety],
    queryFn: ({ signal }) => searchIndex({ q, topic, ...safety }, { limit: SHOW * 2, signal }).then((d) => d.hits),
    enabled: !!analysis && !!q,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const list = useMemo(
    () => hits.filter((h) => !(h.author === author && (h.permlink === permlink || h.hive_permlink === permlink))),
    [hits, author, permlink],
  );
  const { videos } = useIndexVideos(list, { exclude: `${author}/${permlink}`, max: SHOW });
  if (!videos.length) return null;

  return (
    <section className="vi-related" aria-label={t('watch.about.related')}>
      <div className="vi-related__head">
        <h2>{t('watch.about.related')}</h2>
        {topic && <Link to={`/topic/${topic}`} className="vi-related__more">{t('feeds.videoIndex.moreOnTopic')}</Link>}
      </div>
      <IndexFeed videos={videos} surface="related" />
    </section>
  );
}
