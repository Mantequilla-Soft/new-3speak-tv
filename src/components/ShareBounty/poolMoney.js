import { formatNumber } from '../../i18n';
import { SHARE_CURRENCIES, poolPots } from '../../lib/shareBountyApi';

/**
 * Share & earn amounts as text: "2 HBD", "50 HIVE", "1,000 points", and a pool's
 * pots together, "2 HBD + 50 HIVE + 1,000 points" (owner 2026-12-20: pools take
 * HBD, HIVE and 3Speak Points). Points are whole numbers; `compact` shortens them
 * for tight places (a card pill: "1.2K points").
 */
export function moneyText(t, amount, symbol = 'HBD', { compact = false } = {}) {
  const n = Number(amount) || 0;
  if (symbol === 'POINTS') {
    const whole = Math.floor(n);
    return t('ads.promote.pointsAmount', { count: whole, n: formatNumber(whole, compact ? { compact: true } : { maximumFractionDigits: 0 }) });
  }
  return t(symbol === 'HIVE' ? 'shareEarn.hive' : 'shareEarn.hbd', { amount: formatNumber(n, { maximumFractionDigits: 3 }) });
}

const join = (parts) => parts.join(' + ');

/**
 * Every pot of a pool that has something in `field` ('funded', 'estRemaining',
 * 'myEstimate'), joined. Nothing anywhere: zero in the pool's first currency.
 */
export function potsText(t, bounty, field = 'funded', opts) {
  const pots = poolPots(bounty);
  const parts = pots.filter((p) => Number(p[field]) > 0).map((p) => moneyText(t, p[field], p.symbol, opts));
  return parts.length ? join(parts) : moneyText(t, 0, pots[0]?.symbol || 'HBD', opts);
}

/**
 * A sharer's totals in every currency, `{ pending, paid }` as text, from the
 * checker's `totalsBy`; an older checker gives HBD `totals` only. (Read by
 * property: a quoted field name that is also an icon name would pull its glyph
 * into the icon font, scripts/icons/scan.mjs.)
 */
export function sharerTotalsText(t, data) {
  const by = data?.totalsBy && typeof data.totalsBy === 'object' ? data.totalsBy : null;
  const text = (get) => {
    const parts = by ? SHARE_CURRENCIES.filter((s) => Number(get(by[s])) > 0).map((s) => moneyText(t, get(by[s]), s)) : [];
    return parts.length ? join(parts) : moneyText(t, get(data?.totals), 'HBD');
  };
  return { pending: text((x) => x?.pending), paid: text((x) => x?.paid) };
}
