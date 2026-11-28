import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, Segmented } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { SHOP_ICON } from '../../lib/shopItems';
import { useShopAction } from './useShopAction';

/** One thing to buy: an icon, what it is, what it costs, the button. */
export function ShopRow({ id, title, sub, price, balance, busy, onBuy, disabled, children }) {
  const { t } = useTranslation();
  return (
    <div className="shop-row">
      <Icon name={SHOP_ICON[id] || 'toll'} size={22} />
      <div className="shop-row__body">
        <b>{title}</b>
        {sub && <span>{sub}</span>}
        {children}
      </div>
      <Button size={36} variant="secondary" loading={busy === id} disabled={!!busy || balance < price || disabled} onClick={onBuy}
        aria-label={t('shop.buyNamed', { name: title, n: formatNumber(price) })}>
        <span className="num">{formatNumber(price)}</span>
      </Button>
    </div>
  );
}

/**
 * Creator extras: one more publish today (`publishslot`, the checker raises
 * the daily limit), one free audio upload 20 minutes longer (`audiolong`), and
 * 30 more minutes of streaming today (`minutes`).
 */
export default function CreatorPanel({ shop, balance }) {
  const { t } = useTranslation();
  const items = shop.items;
  const { user, call, run, busy, error } = useShopAction();
  const [kind, setKind] = useState('video');
  const [grants, setGrants] = useState(null);
  const [extraMs, setExtraMs] = useState(null);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (!user) return;
    if (items.audiolong?.enabled) call('/points/audio-grants').then((b) => setGrants(b.grants || [])).catch(() => setGrants(null));
    if (items.minutes?.enabled) call('/points/stream-extra').then((b) => setExtraMs(b.extraMs || 0)).catch(() => setExtraMs(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, rev]);

  const done = () => setRev((n) => n + 1);

  return (
    <div className="shop-panel">
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      {items.publishslot?.enabled && (
        <ShopRow id="publishslot" title={t('shop.creator.publishslot')} sub={t('shop.creator.publishslotSub')} price={items.publishslot.price}
          balance={balance} busy={busy} onBuy={() => run('publishslot', { kind }, t('shop.creator.publishslotDone')).then(done)}>
          <Segmented size={28} block={false} label={t('shop.creator.publishslot')} value={kind} onChange={setKind}
            options={[{ value: 'video', label: t('shop.creator.video') }, { value: 'short', label: t('shop.creator.short') }]} />
        </ShopRow>
      )}
      {items.audiolong?.enabled && (
        <ShopRow id="audiolong" title={t('shop.creator.audiolong', { n: items.audiolong.minutes ?? 20 })}
          sub={grants?.length ? t('shop.creator.audiolongHave', { n: grants.length }) : t('shop.creator.audiolongSub', { days: items.audiolong.days ?? 30 })}
          price={items.audiolong.price} balance={balance} busy={busy}
          onBuy={() => run('audiolong', {}, t('shop.creator.audiolongDone')).then(done)} />
      )}
      {items.minutes?.enabled && (
        <ShopRow id="minutes" title={t('shop.creator.minutes', { n: items.minutes.minutes ?? 30 })}
          sub={extraMs > 0 ? t('shop.creator.minutesHave', { n: Math.round(extraMs / 60_000) }) : t('shop.creator.minutesSub')}
          price={items.minutes.price} balance={balance} busy={busy}
          onBuy={() => run('minutes', {}, t('shop.creator.minutesDone')).then(done)} />
      )}
    </div>
  );
}
