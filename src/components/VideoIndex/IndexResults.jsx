import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Chip, Segmented, EmptyState, Button } from '../v2/ui';
import {
  searchIndex, cleanParams, useSafetyParams, displayName, sameLanguage,
  PAGE_SIZE, MAX_OFFSET, INDEX_TOPIC_SLUGS, INDEX_FORMATS,
} from '../../lib/videoIndex';
import { formatNumber } from '../../i18n';
import IndexFeed, { useIndexVideos } from './IndexFeed';
import './IndexResults.scss';

// The filters a viewer can pick, read from and written to the page's URL so a
// filtered list can be linked (a country chip on the watch page opens
// /explore?country=JP). `fixed` params belong to the page (the topic of
// /topic/music, the term typed on the search page) and are never offered.
const URL_FILTERS = ['topic', 'format', 'lang', 'country', 'genre', 'author', 'has_chapters', 'since', 'until', 'sort'];
const MAX_CHIPS = 12;
// Pages in a row that may bring no card (all audio snaps, say) before the list
// stops asking for more by itself.
const MAX_EMPTY_PAGES = 3;

/** The filters in the URL, minus the ones the page fixes. */
export function urlFilters(searchParams, fixed = {}) {
  const out = {};
  for (const k of URL_FILTERS) {
    if (k in fixed) continue;
    const v = (searchParams.get(k) || '').trim();
    if (v) out[k] = v;
  }
  return out;
}

/** Pages of hits for a set of params (shared by the full list and the preview). */
export function useIndexPages(params, { enabled = true } = {}) {
  const safety = useSafetyParams();
  const all = useMemo(() => cleanParams({ ...params, ...safety }), [params, safety]);
  return useInfiniteQuery({
    queryKey: ['video-index', all],
    queryFn: ({ pageParam = 0, signal }) => searchIndex(all, { offset: pageParam, signal }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const next = pages.length * PAGE_SIZE;
      const total = Math.min(Number(last?.total) || 0, MAX_OFFSET + PAGE_SIZE);
      if ((last?.hits?.length || 0) < PAGE_SIZE || next >= total || next > MAX_OFFSET) return undefined;
      return next;
    },
    enabled,
    staleTime: 60 * 1000,
    retry: (n, err) => n < 1 && !/must be|invalid|unknown/i.test(String(err?.message || '')),
  });
}

/** Counts per topic, format, language and country for the page's own params. */
function useFacets(params) {
  const safety = useSafetyParams();
  const all = useMemo(() => cleanParams({ ...params, ...safety }), [params, safety]);
  return useQuery({
    queryKey: ['video-index-facets', all],
    queryFn: ({ signal }) => searchIndex(all, { limit: 1, facets: true, signal }).then((d) => d.facets || {}),
    staleTime: 5 * 60 * 1000,
    retry: false,
  }).data;
}

const topEntries = (obj, n, first) => {
  const list = Object.entries(obj || {}).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  if (first) {
    const at = list.findIndex(([k]) => sameLanguage(k, first));
    if (at > 0) list.unshift(list.splice(at, 1)[0]);
  }
  return list.slice(0, n);
};

/**
 * Hits from the video index for the page's `fixed` params plus the filters in
 * the URL, with filter chips (topic, format, language, country, chapters) built
 * from the index's own counts, a sort, and "Load more" until the index's
 * paging ends, in the feeds' card grid (IndexFeed). `variant` only names the
 * layout around it: 'row' (the search page) or 'tile' (topic pages).
 */
export default function IndexResults({ fixed = {}, variant = 'row', defaultSort = 'relevance', showTopics = true, source = 'search' }) {
  const { t, i18n } = useTranslation();
  const uiLang = i18n.resolvedLanguage || i18n.language;
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = urlFilters(searchParams, fixed);
  const hasQuery = !!fixed.q;
  const sort = filters.sort || (hasQuery ? defaultSort : (defaultSort === 'relevance' ? 'newest' : defaultSort));
  // Keyed on the values, not the objects: both are rebuilt every render.
  const fixedKey = JSON.stringify(fixed);
  const filtersKey = JSON.stringify(filters);
  const params = useMemo(() => ({ ...JSON.parse(fixedKey), ...JSON.parse(filtersKey), sort }), [fixedKey, filtersKey, sort]);
  const fixedParams = useMemo(() => JSON.parse(fixedKey), [fixedKey]);
  const facets = useFacets(fixedParams);
  const q = useIndexPages(params);
  const hits = useMemo(() => {
    const seen = new Set();
    return (q.data?.pages || []).flatMap((p) => p.hits || []).filter((h) => {
      const k = `${h.author}/${h.permlink}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [q.data]);
  const { videos, pending } = useIndexVideos(hits);
  // Pages at the end that brought no card at all, once every record is in.
  const emptyRun = useMemo(() => {
    if (pending) return 0;
    const shown = new Set(videos.map((v) => v._hit));
    const pages = q.data?.pages || [];
    let n = 0;
    for (let i = pages.length - 1; i >= 0; i--) {
      if ((pages[i].hits || []).some((h) => shown.has(`${h.author}/${h.permlink}`))) break;
      n++;
    }
    return n;
  }, [q.data, videos, pending]);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    if (emptyRun > 0 && emptyRun < MAX_EMPTY_PAGES && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [emptyRun, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const gaveUp = emptyRun >= MAX_EMPTY_PAGES;

  const setFilter = (key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value == null || value === '' || next.get(key) === String(value)) next.delete(key);
      else next.set(key, String(value));
      return next;
    }, { replace: true });
  };
  const clearFilters = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const k of URL_FILTERS) if (k !== 'sort' && !(k in fixed)) next.delete(k);
      return next;
    }, { replace: true });
  };
  const anyFilter = Object.keys(filters).some((k) => k !== 'sort');
  const pickedCount = Object.keys(filters).filter((k) => k !== 'sort' && k !== 'has_chapters').length;
  // Phones: the facet rows fold behind a Filters chip so the videos start on
  // the first screen (CSS shows the rows on wider screens either way).
  const [filtersOpen, setFiltersOpen] = useState(false);

  const sortOptions = [
    hasQuery && { value: 'relevance', label: t('feeds.videoIndex.sort.relevance') },
    { value: 'newest', label: t('feeds.videoIndex.sort.newest') },
    { value: 'oldest', label: t('feeds.videoIndex.sort.oldest') },
  ].filter(Boolean);

  const topics = showTopics && !('topic' in fixed)
    ? topEntries(facets?.taxonomy, MAX_CHIPS).filter(([k]) => INDEX_TOPIC_SLUGS.has(k)) : [];
  const formats = !('format' in fixed)
    ? topEntries(facets?.format, MAX_CHIPS).filter(([k]) => INDEX_FORMATS.includes(k)) : [];
  const langs = !('lang' in fixed) ? topEntries(facets?.language, 8, uiLang) : [];
  const countries = !('country' in fixed) ? topEntries(facets?.countries, 10) : [];

  // A value picked through a link that the counts do not list (a rare country)
  // still shows as a chip, so it can be switched off.
  const withPicked = (list, key) => (filters[key] && !list.some(([k]) => k === filters[key]) ? [[filters[key], null], ...list] : list);

  const chipRow = (key, list, label, nameOf) => {
    const rows = withPicked(list, key);
    if (!rows.length) return null;
    return (
      <div className="vi-filters__row" role="group" aria-label={label}>
        <span className="vi-filters__label">{label}</span>
        <div className="vi-filters__chips">
          {rows.map(([value, count]) => (
            <Chip
              key={value}
              size={32}
              selected={filters[key] === value}
              count={count != null ? formatNumber(count, { compact: true }) : undefined}
              onClick={() => setFilter(key, value)}
            >
              {nameOf(value)}
            </Chip>
          ))}
        </div>
      </div>
    );
  };

  const errMsg = String(q.error?.message || '');
  const rateLimited = /429|too many/i.test(errMsg);
  // Still loading while the first page's checker records are on the way and
  // no card is ready yet (hits the checker does not know never become cards).
  const loadingFirst = q.isLoading || (!videos.length && (pending || (q.hasNextPage && !gaveUp && !q.isError)));
  const capped = !q.hasNextPage && videos.length > 0 && (q.data?.pages?.length || 0) * PAGE_SIZE > MAX_OFFSET;

  return (
    <div className={`vi-results is-${variant}`}>
      <div className={`vi-filters${filtersOpen ? ' is-open' : ''}`}>
        <div className="vi-filters__top">
          <Segmented
            size={32}
            block={false}
            value={sort}
            onChange={(v) => setFilter('sort', v === (hasQuery ? 'relevance' : 'newest') ? '' : v)}
            label={t('feeds.videoIndex.sort.label')}
            options={sortOptions}
          />
          <Chip size={32} icon="list" selected={filters.has_chapters === '1'} onClick={() => setFilter('has_chapters', '1')}>
            {t('feeds.videoIndex.filters.chapters')}
          </Chip>
          <Chip
            size={32}
            icon="tune"
            className="vi-filters__toggle"
            selected={filtersOpen}
            count={pickedCount || undefined}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            {t('feeds.discover.filters')}
          </Chip>
          {anyFilter && (
            <button type="button" className="vi-filters__clear" onClick={clearFilters}>{t('feeds.videoIndex.filters.clear')}</button>
          )}
        </div>
        {chipRow('topic', topics, t('feeds.videoIndex.filters.topic'), (v) => t(`tags.labels.${v}`, { defaultValue: v }))}
        {chipRow('format', formats, t('feeds.videoIndex.filters.format'), (v) => t(`feeds.videoIndex.formats.${v}`, { defaultValue: v }))}
        {chipRow('lang', langs, t('feeds.videoIndex.filters.language'), (v) => displayName(v, 'language', uiLang))}
        {chipRow('country', countries, t('feeds.videoIndex.filters.country'), (v) => displayName(v, 'region', uiLang))}
      </div>

      {(loadingFirst || videos.length > 0) && <IndexFeed videos={videos} loading={loadingFirst} surface={source} />}

      {!loadingFirst && q.isError && !videos.length && (
        <EmptyState
          icon={rateLimited ? 'hourglass_top' : 'cloud_off'}
          title={rateLimited ? t('feeds.videoIndex.rateLimited') : t('feeds.videoIndex.error')}
          className="vi-results__empty"
          action={<Button size={36} onClick={() => q.refetch()}>{t('common.actions.retry')}</Button>}
        />
      )}
      {!loadingFirst && !q.isError && !videos.length && (
        <EmptyState
          icon="search_off"
          title={t('feeds.videoIndex.empty')}
          className="vi-results__empty"
          action={anyFilter ? <Button size={36} onClick={clearFilters}>{t('feeds.videoIndex.filters.clear')}</Button> : null}
        />
      )}

      {q.hasNextPage && videos.length > 0 && !gaveUp && (
        <div className="vi-results__more">
          <Button size={40} loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('common.actions.loadMore')}</Button>
        </div>
      )}
      {capped && <p className="vi-results__end">{t('feeds.videoIndex.endOfList')}</p>}
    </div>
  );
}
