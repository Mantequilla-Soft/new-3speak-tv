import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { shopFailText, useShopBuyer } from '../../lib/pointsShop';

const toast = toastIn('Wallet');

/**
 * Buying one thing in a shop panel: `run(item, fields, doneText)` buys it,
 * toasts `doneText` (or the order's own result through `doneText(order)`),
 * and keeps the error to show under the button. `busy` while it runs.
 * Resolves the order, or null when it did not go through.
 */
export function useShopAction() {
  const { t } = useTranslation();
  const buyer = useShopBuyer();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const run = async (item, fields, doneText) => {
    if (busy) return null;
    setError(null);
    if (!buyer.ready) { setError(t('ads.promote.loginRequired')); return null; }
    setBusy(item);
    try {
      const out = await buyer.buy(item, fields, { onPending: () => toast.message(t('wallet.points.send.pending')) });
      if (!out.ok) {
        const why = shopFailText(t, out);
        if (why) setError(why);
        return null;
      }
      const text = typeof doneText === 'function' ? doneText(out.order) : doneText;
      if (text) toast.success(text);
      return out.order || {};
    } catch (err) {
      setError(err?.message || t('shop.failed'));
      return null;
    } finally {
      setBusy(null);
    }
  };

  return { ...buyer, run, busy, error, setError };
}

/** `author/permlink` from a 3Speak watch link, a Hive post link or the pair itself, or null. */
export function parseVideoRef(text) {
  const s = String(text || '').trim();
  const v = /[?&]v=([a-z0-9.-]{3,16})\/([a-z0-9-]{1,255})/i.exec(s);
  if (v) return { author: v[1].toLowerCase(), permlink: v[2].toLowerCase() };
  const at = /@([a-z0-9.-]{3,16})\/([a-z0-9-]{1,255})/i.exec(s);
  if (at) return { author: at[1].toLowerCase(), permlink: at[2].toLowerCase() };
  const pair = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9-]{1,255})$/i.exec(s);
  return pair ? { author: pair[1].toLowerCase(), permlink: pair[2].toLowerCase() } : null;
}
