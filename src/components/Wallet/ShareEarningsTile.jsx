import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { useSharerEarnings } from '../../lib/shareBountyApi';
import { formatNumber } from '../../i18n';

const hbd = (n) => formatNumber(Number(n) || 0, { maximumFractionDigits: 3 });

/**
 * The wallet's "Share earnings" card (Share & earn): HBD pending from pools that
 * are still running and HBD already paid for your links. The whole card opens
 * /share-earn. Same card shape as the earnings and RC cards beside it
 * (Wallet.scss .wallet-v2__card).
 */
export default function ShareEarningsTile({ user }) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useSharerEarnings(user);
  const amount = (n) => (isError ? '–' : t('shareEarn.hbd', { amount: hbd(n) }));
  return (
    <Link to="/share-earn" className="wallet-v2__card wallet-v2__share-earn">
      <div className="wallet-v2__card-head">
        <b>{t('shareEarn.wallet.title')}</b>
        <Icon name="chevron_right" size={20} />
      </div>
      {isLoading ? (
        <div className="wallet-v2__card-sub" aria-busy="true" aria-label={t('common.status.loading')}><span className="v2-skeleton is-line" /></div>
      ) : (
        <dl className="wallet-v2__share-earn-rows">
          <div><dt>{t('shareEarn.earnings.pending')}</dt><dd className="money">{amount(data?.totals?.pending)}</dd></div>
          <div><dt>{t('shareEarn.earnings.paid')}</dt><dd className="money">{amount(data?.totals?.paid)}</dd></div>
        </dl>
      )}
      <div className="wallet-v2__card-sub">{t('shareEarn.wallet.sub')}</div>
    </Link>
  );
}
