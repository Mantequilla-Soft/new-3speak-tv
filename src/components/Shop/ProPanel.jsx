import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { POINTS_ACCOUNT_RE } from '../../lib/pointsTransfer';
import GiftFor, { giftAccount } from './GiftFor';
import { useShopAction } from './useShopAction';

/** A day of 3Speak Pro for points, for yourself or as a gift (shop item `proday`). */
export default function ProPanel({ shop, balance }) {
  const { t } = useTranslation();
  const item = shop.items.proday;
  const { run, busy, error, setError } = useShopAction();
  const [gift, setGift] = useState(false);
  const [to, setTo] = useState('');
  const who = giftAccount(to);

  const buy = () => {
    if (gift && !POINTS_ACCOUNT_RE.test(who)) { setError(t('wallet.points.send.badName')); return; }
    run('proday', gift ? { to: who } : {}, gift ? t('shop.pro.gifted', { user: who }) : t('shop.pro.done'));
  };

  return (
    <div className="shop-panel">
      <div className="shop-hero">
        <Icon name="workspace_premium" size={28} />
        <div>
          <b>{t('shop.pro.title', { hours: item.hours ?? 24 })}</b>
          <span>{t('shop.pro.sub')}</span>
        </div>
      </div>
      <GiftFor gift={gift} onGift={setGift} to={to} onTo={setTo} />
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      <Button variant="primary" size={48} block icon="workspace_premium" loading={busy === 'proday'} disabled={!!busy || balance < item.price} onClick={buy}>
        {t('shop.buyFor', { n: formatNumber(item.price) })}
      </Button>
      {balance < item.price && <p className="v2-meta">{t('wallet.points.spend.needMore', { n: formatNumber(item.price - balance) })}</p>}
    </div>
  );
}
