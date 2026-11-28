import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Icon, IconButton, Progress, Segmented } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { usePointsPromoteQuote, usePointsShop } from './channelPoints';
import { SPEND_GROUPS, buildSpendRows } from './pointsSpend';
import ShopDialog from '../Shop/ShopDialog';
import { SHOP_ICON } from '../../lib/shopItems';
import './PointsTile.scss';

/** The icon of a spend row: the shop item's, or the boost, prediction, promote, send and tip ones. */
const ROW_ICON = { boost: 'rocket_launch', predict: 'casino', promote: 'campaign', send: 'send', tip: 'volunteer_activism' };
const rowIcon = (key) => (key.startsWith('shop:') ? SHOP_ICON[key.slice(5)] : ROW_ICON[key]) || 'toll';

/**
 * The points balance as one more asset row under the Hive balances. On your
 * own wallet a tap opens it to "What you can do with your points": every way to
 * spend them as tiles, one tab per group (in live streams, your channel, you
 * and others), each tile with what it costs and a button where the balance
 * covers it, else a bar of how far the balance is (pointsSpend.js). Rows of the points shop open its window (ShopDialog) on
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
  const [group, setGroup] = useState(SPEND_GROUPS[0]);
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
    if (r.missing > 0) {
      return (
        <>
          <Progress thin tone="cyan" value={(info.balance / r.cost) * 100} label={r.missingText} />
          <span className="points-shop__missing num">{r.missingText}</span>
        </>
      );
    }
    if (r.hint) return <span className="points-shop__hint">{r.hint}</span>;
    if (r.to) return <Button as={Link} to={r.to} variant="secondary" size={36} block>{r.action}</Button>;
    if (r.shop) return <Button variant="secondary" size={36} block onClick={() => setShopTab(r.shop)}>{r.action}</Button>;
    return <Button variant="secondary" size={36} block onClick={onSend}>{r.action}</Button>;
  };
  const groups = SPEND_GROUPS.filter((g) => spend.some((r) => r.group === g));
  const shown = groups.includes(group) ? group : groups[0];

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
        <section id={panelId} className="points-tile__spend points-shop" aria-label={t('wallet.points.spend.title')}>
          {groups.length > 1 && (
            <Segmented scroll label={t('wallet.points.spend.title')} value={shown} onChange={setGroup}
              options={groups.map((g) => ({ value: g, label: t(`shop.groups.${g}`), count: spend.filter((r) => r.group === g).length }))} />
          )}
          <ul className="points-shop__grid">
            {spend.filter((r) => r.group === shown).map((r) => (
              <li key={r.key} className={cx('points-shop__tile', r.missing > 0 && 'is-locked')}>
                <span className="points-shop__icon"><Icon name={rowIcon(r.key)} size={22} /></span>
                <b className="points-shop__name">{r.label}</b>
                <span className="points-shop__rate num">{r.rate}</span>
                <div className="points-shop__foot">{action(r)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {own && shop && <ShopDialog open={!!shopTab} tab={shopTab || 'pro'} onClose={() => setShopTab(null)} shop={shop} balance={info.balance} />}
    </div>
  );
}
