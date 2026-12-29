import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { fetchUpcomingPremieres } from '../../lib/premieres';
import { watchPath } from '../../utils/urls';
import { Icon, StatusPill } from '../v2/ui';
import { splitCountdown } from './PremiereCountdown';
import { premiereId, readHiddenPremieres, writeHiddenPremieres } from './premieresHidden';
import { useReminderOn } from '../../lib/homeReminders';
import '../NewFromFollowing/NewFromFollowing.scss';
import '../ContinueWatching/ContinueWatching.scss';
import './Premiere.scss';

/** "in 2 d", "in 3 h", "in 12 min", or Live now. */
function useStartsLabel(startAt, skew) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + skew), 30 * 1000);
    return () => clearInterval(id);
  }, [skew]);
  const left = Date.parse(startAt) - now;
  if (left <= 0) return { live: true, label: t('premieres.liveNow') };
  const { days, hours, minutes } = splitCountdown(left);
  if (days > 0) return { live: false, label: t('premieres.inDays', { count: days }) };
  if (hours > 0) return { live: false, label: t('premieres.inHours', { count: hours }) };
  return { live: false, label: t('premieres.inMinutes', { count: Math.max(1, minutes) }) };
}

function PremiereCard({ p, skew, showAuthor }) {
  const { live, label } = useStartsLabel(p.startAt, skew);
  return (
    <div className="cw-card premiere-card">
      <Link className="cw-card-link" to={watchPath(p.owner, p.permlink)} title={p.title}>
        <span className="cw-card-thumb">
          {p.thumbnail && <img src={p.thumbnail} alt="" loading="lazy" />}
          <span className="premiere-card__when">
            <StatusPill tone={live ? 'live' : 'media'} icon="theaters" caps={false}>{label}</StatusPill>
          </span>
        </span>
        <span className="cw-card-text">
          <b>{p.title || p.permlink}</b>
          {showAuthor && <span>@{p.owner}</span>}
          <span>{new Date(p.startAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>
        </span>
      </Link>
    </div>
  );
}

function usePremieres(owner) {
  const { data } = useQuery({
    queryKey: ['premieres-upcoming', owner || ''],
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: 1,
    queryFn: () => fetchUpcomingPremieres({ owner, limit: 12 }),
  });
  return { list: data?.premieres || [], skew: data?.skew || 0 };
}

/**
 * "Upcoming premieres" on a channel (`owner`): a small row of that creator's
 * cards. Nothing at all when there are none.
 */
export default function UpcomingPremieres({ owner = null }) {
  const { t } = useTranslation();
  const { list, skew } = usePremieres(owner);
  if (!list.length) return null;
  return (
    <section className="new-from-following continue-watching upcoming-premieres" aria-label={t('premieres.upcoming')}>
      <div className="nff-head">
        <p className="nff-summary"><b>{t('premieres.upcoming')}</b></p>
      </div>
      <div className="nff-wrapper">
        <div className="nff-rail cw-rail">
          {list.map((p) => <PremiereCard key={premiereId(p)} p={p} skew={skew} showAuthor={!owner} />)}
        </div>
      </div>
    </section>
  );
}

/**
 * Premieres from every creator as a Home strip, beside "New from following",
 * "Continue watching", Share & earn and the Shorts challenge (HomeGrouped
 * .home-strips), drawn like Continue watching: their thumbnails stacked, "2
 * premieres coming up", Show opens the row of cards.
 *
 * "Hide" (owner 2026-12-14) remembers the premieres listed at that moment, per
 * browser, and leaves them out; the strip comes back as soon as a premiere it
 * has not seen is announced, showing only the new ones.
 */
function PremieresStrip() {
  const { t } = useTranslation();
  const { list: all, skew } = usePremieres(null);
  const [hidden, setHidden] = useState(readHiddenPremieres);
  const [open, setOpen] = useState(false);
  const list = all.filter((p) => !hidden.has(premiereId(p)));

  const railRef = useRef(null);
  const [showLeft, setShowLeft] = useState(false);
  const [showRight, setShowRight] = useState(false);
  const checkArrows = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setShowLeft(el.scrollLeft > 10);
    setShowRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 10);
  }, []);
  useEffect(() => {
    const el = railRef.current;
    if (!el) return undefined;
    checkArrows();
    el.addEventListener('scroll', checkArrows);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(checkArrows) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', checkArrows);
      ro?.disconnect();
    };
  }, [checkArrows, list.length, open]);
  const scroll = (direction) => {
    railRef.current?.scrollBy({ left: direction === 'left' ? -240 : 240, behavior: 'smooth' });
  };

  if (!list.length) return null;

  // Every premiere listed now, the ones hidden before included: ended ones drop
  // out of the stored list on the next Hide.
  const hide = () => {
    const ids = all.map(premiereId);
    writeHiddenPremieres(ids);
    setHidden(new Set(ids));
    setOpen(false);
  };

  return (
    <section className="new-from-following continue-watching upcoming-premieres upcoming-premieres--strip" aria-label={t('premieres.upcoming')}>
      <div className="nff-head">
        <div className="nff-stack cw-stack" aria-hidden="true">
          {list.filter((p) => p.thumbnail).slice(0, 3).map((p) => (
            <img key={premiereId(p)} src={p.thumbnail} alt="" className="cw-stack-thumb" loading="lazy" />
          ))}
        </div>
        <p className="nff-summary">
          <Trans i18nKey="premieres.strip.summary" count={list.length} values={{ count: list.length }} components={{ b: <b /> }} />
        </p>
        <button
          type="button"
          className="nff-seen"
          onClick={hide}
          title={t('premieres.strip.hideTitle')}
          aria-label={t('premieres.strip.hideTitle')}
        >
          <Icon name="visibility_off" size={18} />
          {!open && <span className="nff-seen-label">{t('premieres.strip.hide')}</span>}
        </button>
        <button
          type="button"
          className="nff-toggle"
          aria-expanded={open}
          aria-controls="premieres-rail"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? t('feeds.newFromFollowing.hide') : t('feeds.newFromFollowing.show')}
        </button>
      </div>
      {open && (
        <div className="nff-wrapper">
          {showLeft && (
            <button type="button" className="nff-scroll-btn left" onClick={() => scroll('left')} aria-label={t('feeds.scrollLeft')}>
              <Icon name="chevron_left" size={20} />
            </button>
          )}
          {showRight && (
            <button type="button" className="nff-scroll-btn right" onClick={() => scroll('right')} aria-label={t('feeds.scrollRight')}>
              <Icon name="chevron_right" size={20} />
            </button>
          )}
          <div className="nff-rail cw-rail" id="premieres-rail" ref={railRef}>
            {list.map((p) => <PremiereCard key={premiereId(p)} p={p} skew={skew} showAuthor />)}
          </div>
        </div>
      )}
    </section>
  );
}

// Switched off in Settings (lib/homeReminders.js): nothing at all, and nothing
// fetched for it either. The premieres row on a channel has no switch.
export function UpcomingPremieresStrip() {
  const on = useReminderOn('premieres');
  return on ? <PremieresStrip /> : null;
}
