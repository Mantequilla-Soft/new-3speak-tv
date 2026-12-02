import { useTranslation } from 'react-i18next';
import './PodcastsTab.scss';
import './PodSkeletons.scss';

// Loading placeholders for the podcast app and the 3Speak audio pages. Each one
// uses the classes of what it stands in for (rails, tiles, rows, a show, an
// episode), so nothing jumps when the data arrives. The wrappers carry "skel"
// in their class and the boxes inside are empty with a background: the global
// driver (utils/ditherSkeleton.js) animates them.

const repeat = (n) => [...Array(n).keys()];

/** Props for a skeleton's wrapper: busy, and named "Loading" for screen readers. */
function useBusy() {
  const { t } = useTranslation();
  return { 'aria-busy': 'true', 'aria-label': t('common.status.loading') };
}

const Line = ({ className = '' }) => <div className={`v2-skeleton is-line${className ? ` ${className}` : ''}`} />;

/** One cover card of a rail: the square art and two text lines. */
function CardSkeleton() {
  return (
    <div className="pod-card pod-skel-card">
      <div className="pod-card-art" />
      <Line />
      <Line className="pod-skel-w60" />
    </div>
  );
}

/** Just the row of covers (a section that already has its own heading, e.g. Trends). */
export function PodCardsSkeleton({ count = 5, five = true }) {
  const busy = useBusy();
  return (
    <div className={`pod-rail${five ? ' pod-rail--five' : ''} pod-skel`} {...busy}>
      {repeat(count).map((i) => <CardSkeleton key={i} />)}
    </div>
  );
}

/** A whole rail (ShowRail): the heading line and the covers. */
export function PodRailSkeleton({ count = 5, five = true, eyebrow = false }) {
  const busy = useBusy();
  return (
    <section className="pod-section pod-skel" {...busy}>
      <Line className={eyebrow ? 'pod-skel-eyebrow' : 'pod-skel-title'} />
      <div className={`pod-rail${five ? ' pod-rail--five' : ''}`}>
        {repeat(count).map((i) => <CardSkeleton key={i} />)}
      </div>
    </section>
  );
}

/** One episode tile (EpisodeTile): the 64px cover, three lines, the summary, the actions. */
export function PodTileSkeleton() {
  return (
    <li className="pod-tile pod-skel-tile">
      <div className="pod-tile-top">
        <div className="pod-tile-cover" />
        <div className="pod-tile-head">
          <Line className="pod-skel-w40" />
          <Line />
          <Line className="pod-skel-w60" />
        </div>
      </div>
      <div className="pod-skel-summary">
        <Line />
        <Line className="pod-skel-w80" />
      </div>
      <div className="pod-tile-actions">
        <div className="v2-skeleton pod-skel-btn" />
        <div className="v2-skeleton pod-skel-btn" />
      </div>
    </li>
  );
}

/** A grid of episode tiles (Mine's Latest, a playlist with outside shows). */
export function PodTileGridSkeleton({ count = 4 }) {
  const busy = useBusy();
  return (
    <ul className="pod-tile-grid pod-skel" {...busy}>
      {repeat(count).map((i) => <PodTileSkeleton key={i} />)}
    </ul>
  );
}

/** Mine's Latest while it loads: the eyebrow heading and a few tiles. */
export function PodLatestSkeleton({ count = 4 }) {
  const busy = useBusy();
  return (
    <section className="pod-section pod-skel" {...busy}>
      <Line className="pod-skel-eyebrow" />
      <ul className="pod-tile-grid">
        {repeat(count).map((i) => <PodTileSkeleton key={i} />)}
      </ul>
    </section>
  );
}

/** Continue listening while it loads: three cards (ContinueListening). */
export function PodContinueSkeleton({ count = 3 }) {
  const busy = useBusy();
  return (
    <section className="pod-section pod-continue pod-skel" {...busy}>
      <Line className="pod-skel-eyebrow" />
      <div className="pod-continue-rail">
        {repeat(count).map((i) => (
          <div key={i} className="pod-continue-card pod-skel-card">
            <div className="pod-continue-art" />
            <div className="pod-continue-body pod-skel-stack">
              <Line />
              <Line className="pod-skel-w60" />
              <Line className="pod-skel-bar" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Top charts while they load (PiResults): rank, 40px art, two lines. */
export function PodResultsSkeleton({ count = 10 }) {
  const busy = useBusy();
  return (
    <div className="pod-results pod-skel" {...busy}>
      {repeat(count).map((i) => (
        <div key={i} className="pod-result">
          <div className="v2-skeleton pod-skel-rank" />
          <div className="v2-skeleton pod-skel-art40" />
          <div className="pod-result-body pod-skel-stack">
            <Line className="pod-skel-w80" />
            <Line className="pod-skel-w40" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Episode rows of a show (EpisodeRow): play, two lines, the progress, the end button. */
export function PodRowsSkeleton({ count = 5 }) {
  return (
    <ul className="pod-rows pod-skel">
      {repeat(count).map((i) => (
        <li key={i} className="pod-row">
          <div className="v2-skeleton pod-skel-btn44" />
          <div className="pod-row-body pod-skel-stack">
            <Line className="pod-skel-w80" />
            <Line className="pod-skel-w40" />
          </div>
          <div className="pod-row-progress"><Line className="pod-skel-bar" /></div>
          <div className="v2-skeleton pod-skel-btn44" />
        </li>
      ))}
    </ul>
  );
}

/** The back link over a show or an episode. */
const BackSkeleton = () => <div className="v2-skeleton pod-skel-back" />;

/** A show's page while it loads (ShowView): back, the head with the big cover, rows. */
export function PodShowSkeleton() {
  const busy = useBusy();
  return (
    <div className="pod-show pod-show--app pod-skel" {...busy}>
      <BackSkeleton />
      <div className="pod-app">
        <div className="pod-app-main">
          <header className="pod-showhead">
            <div className="pod-showhead-art" />
            <div className="pod-showhead-info pod-skel-stack">
              <Line className="pod-skel-w40" />
              <div className="v2-skeleton pod-skel-heading" />
              <Line className="pod-skel-w60" />
              <div className="pod-showhead-actions">
                <div className="v2-skeleton pod-skel-play" />
                <div className="v2-skeleton pod-skel-btn48" />
                <div className="v2-skeleton pod-skel-btn48" />
              </div>
            </div>
          </header>
          <PodRowsSkeleton />
        </div>
      </div>
    </div>
  );
}

/** The play button and the dock tiles under a show or an episode head (.pod-show-actions). */
function ActionsSkeleton({ tiles = 3 }) {
  return (
    <div className="pod-show-actions">
      <div className="v2-skeleton pod-skel-solid" />
      {repeat(tiles).map((i) => <div key={i} className="v2-skeleton pod-skel-dock" />)}
    </div>
  );
}

/** An outside episode's page while it loads (EpisodeView): back, then the episode card. */
export function PodEpisodeSkeleton() {
  const busy = useBusy();
  return (
    <div className="pod-show pod-episode pod-skel" {...busy}>
      <BackSkeleton />
      <header className="pod-epcard">
        <div className="pod-epcard-art" />
        <div className="pod-epcard-info pod-skel-stack">
          <Line className="pod-skel-w40" />
          <div className="v2-skeleton pod-skel-heading" />
          <Line className="pod-skel-w60" />
          <div className="pod-epcard-actions"><ActionsSkeleton /></div>
        </div>
      </header>
    </div>
  );
}

/** A 3Speak audio's page while it loads (AudioItemView): back, cover, lines, chips, actions. */
export function PodItemSkeleton() {
  const busy = useBusy();
  return (
    <div className="pod-show pod-episode audio-item pod-skel" {...busy}>
      <BackSkeleton />
      <header className="pod-show-head">
        <div className="pod-show-cover" />
        <div className="pod-show-info">
          <Line className="pod-skel-w40" />
          <div className="v2-skeleton pod-skel-heading pod-skel-heading--big" />
          <div className="pod-show-meta">
            <Line className="pod-skel-date" />
            <div className="v2-skeleton pod-skel-chip" />
            <div className="v2-skeleton pod-skel-chip" />
          </div>
          <ActionsSkeleton tiles={4} />
        </div>
      </header>
    </div>
  );
}

/** Chapters while they load (.pod-marks): a few rows of time and title. */
export function PodMarksSkeleton({ count = 3 }) {
  const busy = useBusy();
  return (
    <ol className="pod-marks pod-skel" {...busy}>
      {repeat(count).map((i) => (
        <li key={i} className="pod-mark">
          <div className="pod-skel-mark">
            <Line className="pod-skel-time" />
            <Line className={i % 2 ? 'pod-skel-w40' : 'pod-skel-w60'} />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Text lines (show notes while they load). */
export function PodLinesSkeleton({ count = 3 }) {
  const busy = useBusy();
  const widths = ['', 'pod-skel-w95', 'pod-skel-w80', 'pod-skel-w60'];
  return (
    <div className="pod-skel pod-skel-lines" {...busy}>
      {repeat(count).map((i) => <Line key={i} className={i === count - 1 ? 'pod-skel-w60' : widths[i % 3]} />)}
    </div>
  );
}
