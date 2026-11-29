import { useTranslation } from 'react-i18next';

/**
 * Loading rows for the watch history and the curator page: the list card of
 * WatchedView.scss with each row's thumbnail and two text lines empty, so the
 * real rows take the same places. `stats`: the curator page's three stat tiles
 * above the list.
 */
export default function WatchedRowsSkeleton({ count = 6, stats = false, short = false }) {
  const { t } = useTranslation();
  return (
    <div className="watched-skeleton" aria-busy="true" aria-label={t('common.status.loading')}>
      {stats && (
        <section className="curation-page__stats" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div className="v2-stat" key={i}>
              <span className="watched-skel-line watched-skel-line--label" />
              <span className="watched-skel-line watched-skel-line--value" />
            </div>
          ))}
        </section>
      )}
      <ul className="watched-list" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <li className="watched-row" key={i}>
            <span className="watched-row__main">
              <span className={`watched-row__thumb${short ? ' is-short' : ''}`} />
              <span className="watched-row__text">
                <span className="watched-skel-line watched-skel-line--title" />
                <span className="watched-skel-line" />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
