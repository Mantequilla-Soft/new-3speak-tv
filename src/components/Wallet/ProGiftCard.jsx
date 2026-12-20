import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { formatDate } from '../../i18n';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { pointsAuthedFetch } from '../../utils/pointsApi';
import { POINTS_ACCOUNT_RE } from '../../lib/pointsTransfer';
import { giftAccount } from '../Shop/GiftFor';
import { toastIn } from '../../utils/toast';
import './ProGiftCard.scss';

// Every toast from this module is headed "Wallet"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Wallet');

const GIFT_PATH = '/points/pro/gift';

/**
 * The checker's GET /points/pro/gift answer, cleaned, or null when it is not
 * one (an older checker without the route answers 404, which never gets here).
 * `{ canGift, reason: null|'not_pro'|'not_subscriber'|'used', nextAt, last }`.
 */
export function parseGiftStatus(r) {
  if (!r || typeof r !== 'object' || typeof r.canGift !== 'boolean') return null;
  const nextAt = Number(r.nextAt) > 0 ? Number(r.nextAt) : null;
  const last = r.last && typeof r.last.to === 'string' && r.last.to
    ? { to: r.last.to, at: Number(r.last.at) > 0 ? Number(r.last.at) : null }
    : null;
  return { canGift: r.canGift, reason: typeof r.reason === 'string' ? r.reason : null, nextAt, last };
}

// The checker's error codes for POST /points/pro/gift, as the text shown.
const ERROR_KEYS = {
  invalid: 'wallet.proGift.errors.invalid',
  self: 'wallet.proGift.errors.self',
  not_pro: 'wallet.proGift.errors.notPro',
  not_subscriber: 'wallet.proGift.subscriberOnly',
  used: 'wallet.proGift.errors.used',
  no_account: 'wallet.proGift.errors.noAccount',
  already_pro: 'wallet.proGift.errors.alreadyPro',
  banned: 'wallet.proGift.errors.banned',
  unavailable: 'wallet.proGift.errors.unavailable',
  session: 'ads.promote.pointsSignInFailed',
};

/** The message for a failed gift to `to`: by the server's code, else a general one. */
export function giftErrorText(t, err, to) {
  const key = ERROR_KEYS[err?.code];
  if (key) return t(key, { user: to });
  return t('wallet.proGift.errors.failed');
}

const when = (ms) => formatDate(ms, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Gift a Pro day (owner 2026-12-20): a paying 3Speak Pro member gives a friend
 * 24 hours of Pro once a month (checker GET/POST /points/pro/gift). Shown under
 * the plans in the wallet's Pro panel, for the signed-in member only:
 *   canGift          a Hive account field and Send, then a confirm step
 *   used             when the next gift comes, and who got the last one
 *   not_subscriber   one line: gifts come with a paid subscription
 * Not Pro (or Pro still loading), a checker without the route or with gifts
 * switched off (404 `off`), or any error reading it: nothing at all.
 */
export default function ProGiftCard({ user }) {
  const { t } = useTranslation();
  const premium = usePremiumStatus(user || null);
  const isPro = premium?.premium === true;
  const [status, setStatus] = useState(null);
  const [to, setTo] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return null;
    try {
      return parseGiftStatus(await pointsAuthedFetch({ user, path: GIFT_PATH }));
    } catch {
      return null; // no route yet, no session, the checker down: nothing shows
    }
  }, [user]);

  useEffect(() => {
    setStatus(null);
    if (!isPro) return undefined;
    let gone = false;
    load().then((s) => { if (!gone) setStatus(s); });
    return () => { gone = true; };
  }, [isPro, load]);

  if (!isPro || !status) return null;
  if (!status.canGift && status.reason !== 'used' && status.reason !== 'not_subscriber') return null;

  const who = giftAccount(to);

  const ask = () => {
    setError('');
    if (!POINTS_ACCOUNT_RE.test(who)) { setError(t('wallet.proGift.errors.invalid')); return; }
    if (who === String(user).toLowerCase()) { setError(t('wallet.proGift.errors.self')); return; }
    setConfirming(true);
  };

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await pointsAuthedFetch({ user, path: GIFT_PATH, method: 'POST', body: { to: who }, signIn: true });
      toast.success(t('wallet.proGift.done', { user: out?.to || who }));
      setTo('');
      setConfirming(false);
      // The card turns into "your next gift" from the checker's own answer.
      const next = await load();
      setStatus(next || { canGift: false, reason: 'used', nextAt: null, last: { to: out?.to || who, at: Date.now() } });
    } catch (err) {
      setConfirming(false);
      // Gifts switched off on the checker (404 `off`): as if it had no route.
      if (err?.code === 'off') { setStatus(null); return; }
      setError(giftErrorText(t, err, who));
      // The server knows better now (used, no longer Pro or subscribed).
      if (['used', 'not_pro', 'not_subscriber'].includes(err?.code)) {
        const next = await load();
        if (next) setStatus(next);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pro-gift" aria-labelledby="pro-gift-title">
      <div className="pro-gift__head">
        <Icon name="redeem" size={22} className="pro-gift__icon" />
        <div>
          <h3 id="pro-gift-title" className="pro-gift__title">{t('wallet.proGift.title')}</h3>
          <p className="pro-gift__sub">{t('wallet.proGift.sub')}</p>
        </div>
      </div>

      {status.canGift ? (
        confirming ? (
          <div className="pro-gift__confirm" role="group" aria-label={t('wallet.proGift.title')}>
            <p>{t('wallet.proGift.confirm', { user: who })}</p>
            <div className="pro-gift__actions">
              <Button variant="secondary" size={40} disabled={busy} onClick={() => setConfirming(false)}>{t('common.actions.cancel')}</Button>
              <Button variant="primary" size={40} icon="redeem" loading={busy} disabled={busy} onClick={send}>{t('wallet.proGift.confirmYes')}</Button>
            </div>
          </div>
        ) : (
          <form className="pro-gift__form" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <Field
              id="pro-gift-to"
              label={t('wallet.proGift.to')}
              placeholder="badadib"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={to}
              error={error || undefined}
              onChange={(e) => { setTo(e.target.value); setError(''); }}
            />
            <Button type="submit" variant="secondary" size={40} icon="send" disabled={busy || !who}>{t('wallet.proGift.send')}</Button>
          </form>
        )
      ) : status.reason === 'used' ? (
        <div className="pro-gift__used">
          {status.nextAt && <p>{t('wallet.proGift.next', { date: when(status.nextAt) })}</p>}
          {status.last && (
            <p className="pro-gift__last">
              {status.last.at
                ? t('wallet.proGift.lastOn', { user: status.last.to, date: when(status.last.at) })
                : t('wallet.proGift.last', { user: status.last.to })}
            </p>
          )}
          {error && <p className="v2-field__err" role="alert">{error}</p>}
        </div>
      ) : (
        <p className="pro-gift__note">{t('wallet.proGift.subscriberOnly')}</p>
      )}
    </section>
  );
}
