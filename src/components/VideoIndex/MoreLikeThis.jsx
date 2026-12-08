import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useSafetyParams, INDEX_TOPIC_SLUGS } from '../../lib/videoIndex';
import { fetchRelated } from '../../lib/relatedVideos';
import IndexFeed, { useIndexVideos } from './IndexFeed';
import './MoreLikeThis.scss';

const SHOW = 6;
const NONE = [];

/**
 * "More like this" under a video: the video index searched for what the
 * analysis says the video is about (lib/relatedVideos.js), the video itself
 * left out. Nothing when the video was never analysed or nothing comes back.
 */
export default function MoreLikeThis({ author, permlink, title, analysis }) {
  const { t } = useTranslation();
  const safety = useSafetyParams();
  const topic = (analysis?.classification?.topics || []).find((x) => INDEX_TOPIC_SLUGS.has(x)) || null;
  const q = String(title || '').trim().slice(0, 200);
  const { data: hits = NONE } = useQuery({
    queryKey: ['video-index-related', 2, author, permlink, q, topic, safety],
    queryFn: ({ signal }) => fetchRelated({ author, permlink, title: q, analysis, topic, safety }, { signal }),
    enabled: !!analysis,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const list = useMemo(
    // Each hit costs a card lookup on the checker: the best few are plenty.
    () => hits.filter((h) => !(h.author === author && (h.permlink === permlink || h.hive_permlink === permlink))).slice(0, SHOW * 3),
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
