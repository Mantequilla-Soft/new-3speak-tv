import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { useAppStore } from '../../lib/store';
import { usePointsInfo, usePointsShop } from '../Wallet/channelPoints';
import { useShopAction } from './useShopAction';

/**
 * A one-tap points shop buy where the limit it lifts shows (an extra publish
 * under the daily limit, a longer audio upload under the length cap, a Story
 * kept 48 hours, a video encoded first, a premiere front-row seat): "<label>
 * for N points". Renders nothing when the item is off, nobody is signed in,
 * or the balance does not cover it. `onDone(order)` runs after it went through.
 */
export default function BuyWithPoints({ item, fields, label, doneText, onDone, size = 40, variant = 'secondary', className }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const info = usePointsInfo(user || null);
  const shop = usePointsShop(!!info);
  const { run, busy, error } = useShopAction();
  const quote = shop?.items?.[item];
  if (!user || !info || !quote?.enabled || !quote.price || info.balance < quote.price) return null;
  const buy = async () => {
    const order = await run(item, fields, doneText);
    if (order) onDone?.(order);
  };
  return (
    <span className={['buy-points', className].filter(Boolean).join(' ')}>
      <Button variant={variant} size={size} icon="toll" loading={busy === item} disabled={!!busy} onClick={buy}>
        {t('shop.withPoints', { label, n: formatNumber(quote.price) })}
      </Button>
      {error && <span className="v2-field__err" role="alert">{error}</span>}
    </span>
  );
}
