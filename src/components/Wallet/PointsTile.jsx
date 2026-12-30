import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Icon, IconButton, Progress, Segmented } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatDate, formatNumber } from '../../i18n';
import { POINTS_KIND, splitPoints, usePointsAwardsConfig, usePointsPromoteQuote, usePointsShop } from './channelPoints';
import { SPEND_GROUPS, buildSpendRows } from './pointsSpend';
import { buildEarnGroups } from './pointsEarn';
import ShopDialog from '../Shop/ShopDialog';
import { SHOP_ICON } from '../../lib/shopItems';
import './PointsTile.scss';

/** The icon of a spend row: the shop item's, or the boost, prediction, promote, send and tip ones. */
const ROW_ICON = { boost: 'rocket_launch', predict: 'casino', promote: 'campaign', send: 'send', tip: 'volunteer_activism' };
const spendIcon = (key) => (key.startsWith('shop:') ? SHOP_ICON[key.slice(5)] : ROW_ICON[key]) || 'toll';
/** An earn row's icon: the one its movements carry in the points history. */
const earnIcon = (key) => POINTS_KIND[key]?.icon || 'toll';

/** Group tabs over a grid of tiles: one tab per group, the tiles of the picked one. */
function TileTabs({ label, groups, value, onChange, children }) {
  return (
    <>
      {groups.length > 1 && (
        <Segmented scroll size={28} label={label} value={value} onChange={onChange}
          options={groups.map((g) => ({ value: g.id, label: g.title, count: g.count }))} />
      )}
      <ul className="points-shop__grid">{children}</ul>
    </>
  );
}

/**
 * The points balance as one more asset row under the Hive balances. A tap
 * opens it to two tabs of tiles:
 *   Spend  every way to spend them (own wallet only), one tab per group (in
 *          live streams, your channel, you and others), each tile with what
 *          it costs and a button where the balance covers it, else a bar of
 *          how far the balance is (pointsSpend.js). Shop tiles open the points
 *          shop window (ShopDialog) on the right tab; with `onSend` (the
 *          points server sends points) a send button and a "Send points" tile
 *          open the wallet's Send window on Points, and with `onReceive` a
 *          receive button opens the Receive window on Points.
 *   Earn   every way to earn them, one tab per group, with what each pays
 *          (pointsEarn.js, the amounts from the live server's awards config).
 * Above the tabs: until when the points are kept, the 3SP line once points are
 * on Magi, and "Points history" (`onShowHistory`, the Activity list's Points
 * tab). Someone else's wallet opens to Earn only. `defaultOpen` starts it
 * open and in view (the wallet's `?points=open`). `info` comes from
 * usePointsInfo; nothing shows without it, except a skeleton row of the same
 * size while `loading` (the first read is still out).
 */
export default function PointsTile({ info, own, onSend, onReceive, onShowHistory, defaultOpen = false, loading = false }) {
  const { t } = useTranslation();
  const promoteQuote = usePointsPromoteQuote(!!info && !!own);
  const [shopTry, setShopTry] = useState(0);
  const shop = usePointsShop(!!info && !!own, shopTry);
  const awardsConfig = usePointsAwardsConfig(!!info);
  const [open, setOpen] = useState(defaultOpen);
  // Opened from a link (the points intro's "Open my points"): bring it into view.
  const boxRef = useRef(null);
  useEffect(() => {
    if (defaultOpen && info) boxRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultOpen, !!info]);
  const [mode, setMode] = useState('spend');
  const [shopTab, setShopTab] = useState(null);
  const [spendGroup, setSpendGroup] = useState(SPEND_GROUPS[0]);
  const [earnGroup, setEarnGroup] = useState(null);
  const panelId = useId();
  if (!info) {
    if (!loading) return null;
    return (
      <div className="wallet-v2__coin points-tile points-tile-skel" aria-busy="true" aria-label={t('common.status.loading')}>
        <div className="points-tile__head">
          <div className="points-tile__row">
            <span className="points-tile-skel__sym" />
            <span className="points-tile__name"><span className="v2-skeleton is-line points-tile-skel__name" /></span>
            <span className="v2-skeleton is-line points-tile-skel__balance" />
          </div>
        </div>
      </div>
    );
  }
  const transfers = !!own && !!onSend;
  const spend = own ? buildSpendRows(t, { balance: info.balance, boostMin: info.boostMin, promote: promoteQuote, transfers, shop }) : [];
  const earn = buildEarnGroups(t, info.earn, awardsConfig);
  const modes = [...(spend.length ? ['spend'] : []), ...(earn.length ? ['earn'] : [])];
  const canOpen = modes.length > 0;
  const canSend = transfers && info.balance > 0;
  const shownMode = modes.includes(mode) ? mode : modes[0];
  // 3Speak Points (3SP) on Magi: what is there now, and earnings on the way.
  const token = info.token && typeof info.token.onChain === 'number' ? info.token : null;

  const split = splitPoints(info);

  const row = (
    <>
      <span className="wallet-v2__sym"><Icon name="toll" size={18} /></span>
      <span className="points-tile__name">
        <b>{t('wallet.points.title')}</b>
        {canOpen && <span className="points-tile__hint">{t(own ? 'wallet.points.spend.title' : 'wallet.points.earnTitle')}</span>}
      </span>
      <span className="points-tile__amount">
        <span className="points-tile__balance num">{formatNumber(info.balance)}</span>
        {split && (
          <span className="points-tile__split num">
            <span>{t('wallet.points.ready', { n: formatNumber(split.ready) })}</span>
            <span className="is-waiting">{t('wallet.points.confirming', { n: formatNumber(split.waiting) })}</span>
          </span>
        )}
      </span>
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

  const spendGroups = SPEND_GROUPS
    .map((g) => ({ id: g, title: t(`shop.groups.${g}`), count: spend.filter((r) => r.group === g).length }))
    .filter((g) => g.count > 0);
  const shownSpend = spendGroups.some((g) => g.id === spendGroup) ? spendGroup : spendGroups[0]?.id;
  const earnGroups = earn.map((g) => ({ id: g.id, title: g.title, count: g.rows.length }));
  const shownEarn = earn.find((g) => g.id === earnGroup) || earn[0];

  return (
    <div ref={boxRef} className={cx('wallet-v2__coin points-tile', open && 'is-open')}>
      <div className="points-tile__head">
        {canOpen
          ? <button type="button" className="points-tile__row" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>{row}</button>
          : <div className="points-tile__row">{row}</div>}
        {/* The shop, left of Send (owner 2026-12-01): always there on your own
            wallet, even before (or without) the catalog; the window waits for it
            and asks again when the first read failed. */}
        {own && (
          <IconButton icon="storefront" size={40} variant="ghost" label={t('shop.title')} className="points-tile__shop"
            onClick={() => { setShopTab('pro'); if (!shop) setShopTry((n) => n + 1); }} />
        )}
        {/* Send and Receive (owner 2026-12-20): icon buttons here, on a phone a
            second line of two labelled buttons, like the HIVE and HBD tiles. */}
        {(canSend || (own && onReceive)) && (
          <div className="points-tile__acts">
            {canSend && (
              <Button variant="ghost" size={40} icon="send" title={t('wallet.points.send.title')} onClick={onSend}
                className="wallet-v2__coin-send points-tile__send">{t('wallet.points.send.title')}</Button>
            )}
            {own && onReceive && (
              <Button variant="ghost" size={40} icon="qr_code_2" title={t('wallet.points.receive')} onClick={onReceive}
                className="points-tile__receive">{t('wallet.points.receive')}</Button>
            )}
          </div>
        )}
      </div>
      {canOpen && open && (
        <section id={panelId} className="points-tile__spend points-shop" aria-label={t('wallet.points.title')}>
          <div className="points-shop__info">
            <p>
              {t('wallet.points.subAll')}
              {/* New accounts start at 0 since 2026-11-30, so there is no
                  "everyone starts with" line any more; only an expiry date. */}
              {own && info.expiresAt && (
                <> {t('wallet.points.keptUntil', { date: formatDate(info.expiresAt) })}</>
              )}
              {token && (
                <> {t('wallet.points.token.onChain', { n: formatNumber(token.onChain) })}
                  {token.unminted > 0 && <> {t('wallet.points.token.onTheWay', { n: formatNumber(token.unminted) })}</>}</>
              )}
            </p>
            {onShowHistory && (
              <Button variant="ghost" size={32} icon="history" onClick={onShowHistory} className="points-shop__history">
                {t('wallet.points.historyTitle')}
              </Button>
            )}
          </div>

          {modes.length > 1 && (
            <Segmented label={t('wallet.points.title')} value={shownMode} onChange={setMode}
              options={modes.map((m) => ({ value: m, label: t(`shop.mode.${m}`), icon: m === 'spend' ? 'shopping_bag' : 'savings' }))} />
          )}

          {shownMode === 'spend' && (
            <TileTabs label={t('wallet.points.spend.title')} groups={spendGroups} value={shownSpend} onChange={setSpendGroup}>
              {spend.filter((r) => r.group === shownSpend).map((r) => (
                <li key={r.key} className={cx('points-shop__tile', r.missing > 0 && 'is-locked')}>
                  <span className="points-shop__icon"><Icon name={spendIcon(r.key)} size={22} /></span>
                  <b className="points-shop__name">{r.label}</b>
                  <span className="points-shop__rate num">{r.rate}</span>
                  <div className="points-shop__foot">{action(r)}</div>
                </li>
              ))}
            </TileTabs>
          )}

          {shownMode === 'earn' && shownEarn && (
            <>
              <TileTabs label={t('wallet.points.earnTitle')} groups={earnGroups} value={shownEarn.id} onChange={setEarnGroup}>
                {shownEarn.rows.map((r) => (
                  <li key={r.key} className="points-shop__tile is-earn">
                    <span className="points-shop__icon"><Icon name={earnIcon(r.key)} size={22} /></span>
                    <b className="points-shop__name">{r.label}</b>
                    <span className="points-shop__rate num">{r.rate}</span>
                  </li>
                ))}
              </TileTabs>
              {shownEarn.note && <p className="points-shop__note">{shownEarn.note}</p>}
            </>
          )}
        </section>
      )}
      {own && <ShopDialog open={!!shopTab} tab={shopTab || 'pro'} onClose={() => setShopTab(null)} shop={shop} balance={info.balance} />}
    </div>
  );
}
