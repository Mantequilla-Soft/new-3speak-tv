import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AccountImg from '../HiveAvatar/AccountImg';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { formatNumber } from '../../i18n';
import { pointsApiBase } from '../../utils/pointsApi';
import './Supporters.scss';

/**
 * A channel's top supporters in 3Speak Points this month (checker GET
 * /channels/:owner/supporters): points boosts, points tips and points sent,
 * and what viewers spent in its streams. Nothing shows without any.
 */
export default function PointsSupporters({ channel }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  useEffect(() => {
    let gone = false;
    const api = pointsApiBase();
    if (!api || !channel) return undefined;
    fetch(`${api}/channels/${encodeURIComponent(channel)}/supporters`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (!gone) setData(d); });
    return () => { gone = true; };
  }, [channel]);

  const top = data?.top || [];
  if (!top.length) return null;
  return (
    <section className="sp-points" aria-label={t('shop.supporters.title')}>
      <div className="v2-eyebrow">{t('shop.supporters.title')}</div>
      <ol className="sp-points__list">
        {top.slice(0, 10).map((s, i) => (
          <li key={s.user}>
            <span className="sp-points__rank num">{i + 1}</span>
            <AccountImg account={s.user} className="sp-points__avatar" />
            <Link to={`/@${s.user}`}>@{s.user}</Link>
            <PremiumBadge username={s.user} size={12} />
            {data.badges?.includes(s.user) && <span className="sp-points__badge" title={t('shop.supporters.badge')}>{t('shop.supporters.badgeShort')}</span>}
            <span className="sp-points__n num">{formatNumber(s.points)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The monthly board of who spent the most 3Speak Points on other people's
 * channels (checker GET /points/supporters), for the leaderboard page.
 */
export function PointsSupportersBoard() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  useEffect(() => {
    let gone = false;
    const api = pointsApiBase();
    if (!api) return undefined;
    fetch(`${api}/points/supporters`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (!gone) setData(d); });
    return () => { gone = true; };
  }, []);
  const top = data?.top || [];
  if (!top.length) return null;
  return (
    <section className="sp-points sp-points--board" aria-label={t('shop.supporters.board')}>
      <div className="v2-eyebrow">{t('shop.supporters.board')}</div>
      <p className="v2-meta">{t('shop.supporters.boardSub')}</p>
      <ol className="sp-points__list">
        {top.slice(0, 20).map((s, i) => (
          <li key={s.user}>
            <span className="sp-points__rank num">{i + 1}</span>
            <AccountImg account={s.user} className="sp-points__avatar" />
            <Link to={`/@${s.user}`}>@{s.user}</Link>
            <PremiumBadge username={s.user} size={12} />
            <span className="v2-meta">{t('shop.supporters.channels', { n: formatNumber(s.channels) })}</span>
            <span className="sp-points__n num">{formatNumber(s.points)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
