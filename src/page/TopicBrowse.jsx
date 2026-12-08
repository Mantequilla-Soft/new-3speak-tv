import { useMemo } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../components/v2/Icon';
import IndexResults, { urlFilters } from '../components/VideoIndex/IndexResults';
import { INDEX_TOPICS, INDEX_TOPIC_SLUGS, displayName } from '../lib/videoIndex';
import './TopicBrowse.scss';

/**
 * Browse the video index (lib/videoIndex.js) without a search term.
 *   /topic/:slug   one of the index's 29 topics, newest first
 *   /explore       any filter in the URL: ?country=JP, ?lang=es, ?format=tutorial,
 *                  ?author=… (where the watch page's country chips lead)
 * Each video comes with its short AI summary. The topic row on top switches
 * topics; the filters under it narrow the list (format, language, country).
 */
export default function TopicBrowse() {
  const { t, i18n } = useTranslation();
  const uiLang = i18n.resolvedLanguage || i18n.language;
  const { slug: rawSlug } = useParams();
  const [searchParams] = useSearchParams();
  const slug = rawSlug ? String(rawSlug).toLowerCase() : null;
  const fixed = useMemo(() => (slug ? { topic: slug } : {}), [slug]);

  if (slug && !INDEX_TOPIC_SLUGS.has(slug)) return <Navigate to="/explore" replace />;

  const filters = urlFilters(searchParams, fixed);
  const topicName = slug ? t(`tags.labels.${slug}`, { defaultValue: slug }) : null;
  const icon = slug ? INDEX_TOPICS.find((x) => x.slug === slug)?.icon : 'explore';

  // The heading says what the list is: the topic, else the one filter that
  // shapes /explore (a country, a language, a format, a creator).
  let title;
  if (topicName) title = t('feeds.videoIndex.topicPage.title', { topic: topicName });
  else if (filters.country) title = t('feeds.videoIndex.explore.country', { country: displayName(filters.country, 'region', uiLang) });
  else if (filters.lang) title = t('feeds.videoIndex.explore.language', { language: displayName(filters.lang, 'language', uiLang) });
  else if (filters.format) title = t(`feeds.videoIndex.formats.${filters.format}`, { defaultValue: filters.format });
  else if (filters.author) title = t('feeds.videoIndex.explore.author', { author: filters.author });
  else title = t('feeds.videoIndex.explore.title');
  const intro = topicName
    ? t('feeds.videoIndex.topicPage.intro', { topic: topicName })
    : t('feeds.videoIndex.explore.intro');

  return (
    <div className="topic-browse">
      <header className="topic-browse__head">
        <span className="topic-browse__icon" aria-hidden="true"><Icon name={icon || 'tag'} size={32} /></span>
        <div className="topic-browse__text">
          <h1>{title}</h1>
          <p>{intro}</p>
        </div>
      </header>

      <nav className="topic-browse__topics" aria-label={t('feeds.videoIndex.topicPage.otherTopics')}>
        {INDEX_TOPICS.map((x) => (
          <Link
            key={x.slug}
            to={`/topic/${x.slug}`}
            className={`topic-browse__topic${x.slug === slug ? ' is-on' : ''}`}
            aria-current={x.slug === slug ? 'page' : undefined}
          >
            <Icon name={x.icon} size={18} />
            <span>{t(`tags.labels.${x.slug}`, { defaultValue: x.slug })}</span>
          </Link>
        ))}
      </nav>

      <IndexResults key={slug || 'explore'} fixed={fixed} variant="tile" defaultSort="newest" showTopics={!slug} source="tag" />
    </div>
  );
}
