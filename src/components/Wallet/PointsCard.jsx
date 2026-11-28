import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { formatDate, formatNumber } from '../../i18n';
import { usePointsAwardsConfig } from './channelPoints';
import { buildEarnGroups } from './pointsEarn';
import './PointsCard.scss';

/**
 * The wallet's channel points card: the balance (one across all 3Speak
 * streams), until when it is kept and how points are earned. The movements are
 * in the Activity list (its Points filter, PointsHistory); the button here
 * opens it. `info` comes from usePointsInfo; nothing shows without it. With
 * 3Speak Points on Magi, `info.token` says how many are on chain already. The
 * "How to earn" list (collapsed) is grouped and reads the award amounts from
 * the live server (usePointsAwardsConfig, pointsEarn.js). The ways to spend
 * them are on the points row under the balances (PointsTile.jsx).
 */
export default function PointsCard({ info, own, onShowHistory }) {
  const { t } = useTranslation();
  const awardsConfig = usePointsAwardsConfig(!!info);
  if (!info) return null;
  // The ways to earn, grouped, with what the live server pays for each.
  const groups = buildEarnGroups(t, info.earn, awardsConfig);
  // 3Speak Points (3SP) on Magi: what is there now, and earnings on the way.
  const token = info.token && typeof info.token.onChain === 'number' ? info.token : null;

  return (
    <div className="wallet-v2__card points-card">
      <div className="wallet-v2__card-head">
        <b>{t('wallet.points.title')}</b>
        <span className="points-card__balance num">{formatNumber(info.balance)}</span>
      </div>
      <div className="wallet-v2__card-sub">
        {t('wallet.points.subAll')}
        {own && (
          <> {info.expiresAt
            ? t('wallet.points.keptUntil', { date: formatDate(info.expiresAt) })
            : t('wallet.points.startsAt', { count: info.start, n: formatNumber(info.start) })}</>
        )}
      </div>

      {token && (
        <div className="points-card__token">
          {t('wallet.points.token.onChain', { n: formatNumber(token.onChain) })}
          {token.unminted > 0 && <> {t('wallet.points.token.onTheWay', { n: formatNumber(token.unminted) })}</>}
        </div>
      )}

      <details className="points-card__earn">
        <summary>{t('wallet.points.earnTitle')}</summary>
        {groups.map((g) => (
          <section key={g.id} className="points-card__group" aria-label={g.title}>
            <h4>{g.title}</h4>
            <dl>
              {g.rows.map((r) => (
                <div key={r.key}><dt>{r.label}</dt><dd className="num">{r.rate}</dd></div>
              ))}
            </dl>
            {g.note && <p className="points-card__note">{g.note}</p>}
          </section>
        ))}
      </details>

      {onShowHistory && (
        <Button variant="ghost" size={36} icon="history" onClick={onShowHistory} className="points-card__more">
          {t('wallet.points.historyTitle')}
        </Button>
      )}
    </div>
  );
}
