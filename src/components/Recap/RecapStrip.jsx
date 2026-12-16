import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import { useAppStore } from '../../lib/store';
import { fetchUserLeaderboardStats } from '../../lib/leaderboardData';
import { hideRecapCard, recapCardHidden, recapSeasonOpen } from '../../lib/recapSeason';
import '../NewFromFollowing/NewFromFollowing.scss';
import './RecapStrip.scss';

/**
 * "Your year on 3Speak is ready" as a Home strip, beside "New from following"
 * and the Shorts challenge (HomeGrouped .home-strips): the same shape, in the
 * neutral tone, "Show" to /recap and "Hide". No popup (owner 2026-12-16).
 *
 * Only in the recap season (lib/recapSeason.js), only signed in, and only for
 * accounts that uploaded in the last 12 months (the recap is empty otherwise).
 * The upload count comes from the same query the recap page reads first, so
 * opening it starts with that already in.
 */
export default function RecapStrip() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const [hidden, setHidden] = useState(recapCardHidden);
  const open = !!user && !hidden && recapSeasonOpen();
  const { data } = useQuery({
    queryKey: ['recap-lb', user],
    queryFn: () => fetchUserLeaderboardStats(user, '365d'),
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });
  const stats = data?.stats || {};
  if (!open || !((stats.video_uploads || 0) + (stats.short_uploads || 0))) return null;

  const hide = () => {
    hideRecapCard();
    setHidden(true);
  };

  return (
    <section className="new-from-following recap-strip" aria-label={t('recap.strip.aria')}>
      <div className="nff-head">
        <span className="recap-strip__icon" aria-hidden="true"><Icon name="celebration" size={20} /></span>
        <p className="nff-summary">
          <Trans i18nKey="recap.strip.text" components={{ b: <b /> }} />
        </p>
        <button
          type="button"
          className="nff-seen"
          onClick={hide}
          title={t('recap.strip.hideTitle')}
          aria-label={t('recap.strip.hideTitle')}
        >
          <Icon name="visibility_off" size={18} />
          <span className="nff-seen-label">{t('recap.strip.hide')}</span>
        </button>
        <Link to="/recap" className="nff-toggle recap-strip__action">{t('recap.strip.show')}</Link>
      </div>
    </section>
  );
}
