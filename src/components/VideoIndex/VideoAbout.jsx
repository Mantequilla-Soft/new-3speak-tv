import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { StatusPill } from '../v2/ui';
import { pickSummary, displayName, sameLanguage, INDEX_TOPIC_SLUGS } from '../../lib/videoIndex';
import './VideoAbout.scss';

const ENTITY_ICONS = {
  person: 'person',
  place: 'location_on',
  work: 'movie',
  org: 'groups',
  organization: 'groups',
  event: 'event',
  product: 'sell',
};
const MAX_ENTITIES = 12;

/**
 * "About this video" on the watch page: the video index's analysis of it
 * (lib/videoIndex.js /meta). Closed: the one-line summary. Open: the full
 * summary, the key points, the topics, and the people, places and works it
 * mentions, each one a way into more videos (a search, a topic page, a
 * country's list). The summary is in the spoken language when the viewer
 * reads that language, else English.
 *
 * `embedded`: the watch page's About tab (next to the transcript), which has
 * the room for all of it: always open, no heading or card of its own.
 */
export default function VideoAbout({ analysis, embedded = false }) {
  const { t, i18n } = useTranslation();
  const uiLang = i18n.resolvedLanguage || i18n.language;
  const [opened, setOpen] = useState(false);
  const open = embedded || opened;
  if (!analysis) return null;

  const short = pickSummary(analysis, uiLang, { short: true });
  const full = pickSummary(analysis, uiLang);
  const own = sameLanguage(analysis.language, uiLang) && (analysis.summary_original || analysis.summary_short_original);
  const takeaways = (Array.isArray(analysis.takeaways) ? analysis.takeaways : []).filter((x) => typeof x === 'string' && x.trim());
  const topics = (analysis.classification?.topics || []).filter((x) => INDEX_TOPIC_SLUGS.has(x));
  const entities = (Array.isArray(analysis.entities) ? analysis.entities : [])
    .filter((e) => e && typeof e.name === 'string' && e.name.trim())
    .slice(0, MAX_ENTITIES);
  const countries = [...new Set((Array.isArray(analysis.countries) ? analysis.countries : [])
    .map((c) => String(c || '').toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c)))];

  if (!short && !full) return null;
  const hasMore = (full && full !== short) || takeaways.length > 0 || entities.length > 0 || countries.length > 0;

  return (
    <section className={`vi-about${open ? ' is-open' : ''}${embedded ? ' is-embedded' : ''}`} aria-label={t('watch.about.title')}>
      <div className="vi-about__head">
        <Icon name="auto_awesome" size={18} className="vi-about__icon" />
        <h2>{t('watch.about.title')}</h2>
        <StatusPill tone="muted">{t('watch.aiBadge.label')}</StatusPill>
      </div>

      <p className="vi-about__summary" lang={own ? analysis.language : 'en'}>{open ? full || short : short || full}</p>

      {topics.length > 0 && (
        <div className="vi-about__chips">
          {topics.map((slug) => (
            <Link key={slug} to={`/topic/${slug}`} className="vi-about__chip is-topic">
              <Icon name="tag" size={14} />{t(`tags.labels.${slug}`, { defaultValue: slug })}
            </Link>
          ))}
        </div>
      )}

      {open && takeaways.length > 0 && (
        <div className="vi-about__block">
          <h3>{t('watch.about.keyPoints')}</h3>
          <ul className="vi-about__points" lang="en">
            {takeaways.map((x, i) => <li key={i}>{x}</li>)}
          </ul>
        </div>
      )}

      {open && entities.length > 0 && (
        <div className="vi-about__block">
          <h3>{t('watch.about.mentioned')}</h3>
          <div className="vi-about__chips">
            {entities.map((e, i) => (
              <Link
                key={`${e.name}-${i}`}
                to={`/discover?q=${encodeURIComponent(e.name.trim())}&tab=smart`}
                className="vi-about__chip"
                title={t('watch.about.searchFor', { name: e.name.trim() })}
              >
                <Icon name={ENTITY_ICONS[String(e.type || '').toLowerCase()] || 'label'} size={14} />{e.name.trim()}
              </Link>
            ))}
          </div>
        </div>
      )}

      {open && countries.length > 0 && (
        <div className="vi-about__block">
          <h3>{t('watch.about.countries')}</h3>
          <div className="vi-about__chips">
            {countries.map((c) => (
              <Link key={c} to={`/explore?country=${c}`} className="vi-about__chip">
                <Icon name="public" size={14} />{displayName(c, 'region', uiLang)}
              </Link>
            ))}
          </div>
        </div>
      )}

      {hasMore && !embedded && (
        <button type="button" className="vi-about__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? t('common.actions.showLess') : t('common.actions.showMore')}
          <Icon name={open ? 'expand_less' : 'expand_more'} size={18} />
        </button>
      )}
      {open && <p className="vi-about__note">{t('watch.summary.disclaimer')}</p>}
    </section>
  );
}
