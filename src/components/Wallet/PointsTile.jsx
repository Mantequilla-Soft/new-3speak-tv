import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Icon, IconButton } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { usePointsPromoteQuote, usePointsShop } from './channelPoints';
import { SPEND_GROUPS, buildSpendRows } from './pointsSpend';
import ShopDialog from '../Shop/ShopDialog';
import './PointsTile.scss';

/**
 * The points balance as one more asset row under the Hive balances. On your
 * own wallet a tap opens it to "What you can do with your points": every way to
 * spend them, in groups, with a button for each one the balance covers
 * (pointsSpend.js). Rows of the points shop open its window (ShopDialog) on
 * the right tab; with `onSend` (the points server sends points) a send button
 * and a "Send points" row open the wallet's Send window on Points. Someone
 * else's wallet shows the balance only. `info` comes from usePointsInfo;
 * nothing shows without it.
 */
export default function PointsTile({ info, own, onSend }) {
  const { t } = useTranslation();
  const promoteQuote = usePointsPromoteQuote(!!info && !!own);
  const shop = usePointsShop(!!info && !!own);
  const [open, setOpen] = useState(false);
  const [shopTab, setShopTab] = useState(null);
  const panelId = useId();
  if (!info) return null;
  const transfers = !!own && !!onSend;
  const spend = own ? buildSpendRows(t, { balance: info.balance, boostMin: info.boostMin, promote: promoteQuote, transfers, shop }) : [];
  const canOpen = spend.length > 0;
  const canSend = transfers && info.balance > 0;

  const row = (
    <>
      <span className="wallet-v2__sym"><Icon name="toll" size={18} /></span>
      <span className="points-tile__name">
        <b>{t('wallet.points.title')}</b>
        {canOpen && <span className="points-tile__hint">{t('wallet.points.spend.title')}</span>}
      </span>
      <span className="points-tile__balance num">{formatNumber(info.balance)}</span>
      {canOpen && <Icon name="expand_more" size={20} className={cx('points-tile__chev', open && 'is-open')} />}
    </>
  );

  const action = (r) => {
    if (r.missing > 0) return <span className="points-tile__spend-missing num">{r.missingText}</span>;
    if (r.hint) return <span className="points-tile__spend-missing">{r.hint}</span>;
    if (r.to) return <Button as={Link} to={r.to} variant="secondary" size={36}>{r.action}</Button>;
    if (r.shop) return <Button variant="secondary" size={36} onClick={() => setShopTab(r.shop)}>{r.action}</Button>;
    return <Button variant="secondary" size={36} onClick={onSend}>{r.action}</Button>;
  };

  return (
    <div className={cx('wallet-v2__coin points-tile', open && 'is-open')}>
      <div className="points-tile__head">
        {canOpen
          ? <button type="button" className="points-tile__row" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>{row}</button>
          : <div className="points-tile__row">{row}</div>}
        {canSend && (
          <IconButton icon="send" size={32} variant="ghost" label={t('wallet.points.send.title')} onClick={onSend} className="wallet-v2__coin-send" />
        )}
      </div>
      {canOpen && open && (
        <section id={panelId} className="points-tile__spend" aria-label={t('wallet.points.spend.title')}>
          {SPEND_GROUPS.map((g) => {
            const list = spend.filter((r) => r.group === g);
            if (!list.length) return null;
            return (
              <div key={g} className="points-tile__group">
                <div className="v2-eyebrow">{t(`shop.groups.${g}`)}</div>
                <ul>
                  {list.map((r) => (
                    <li key={r.key} className={r.missing > 0 ? 'is-locked' : undefined}>
                      <span className="points-tile__spend-text">
                        <span>{r.label}</span>
                        <span className="num">{r.rate}</span>
                      </span>
                      {action(r)}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      )}
      {own && shop && <ShopDialog open={!!shopTab} tab={shopTab || 'pro'} onClose={() => setShopTab(null)} shop={shop} balance={info.balance} />}
    </div>
  );
}
