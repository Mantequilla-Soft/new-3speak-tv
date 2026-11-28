import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Dialog, Field } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { toastIn } from '../../utils/toast';
import { isAccountValid } from '../../hive-api/api';
import { broadcastWithAioha } from '../../hive-api/aioha';
import { useHangoutOptional } from '../../context/HangoutContext';
import { POINTS_ACCOUNT_RE, sendPoints } from '../../lib/pointsTransfer';

const toast = toastIn('Wallet');
const PRESETS = [100, 500, 1000, 5000];

/**
 * Send points to another Hive account (the wallet's points row). The points
 * server moves them (lib/pointsTransfer.js); with 3Speak Points on Magi a
 * wallet may be asked to sign the transfer. `user` sends, never more than
 * their balance.
 */
export default function SendPointsDialog({ open, onClose, user, balance = 0 }) {
  const { t } = useTranslation();
  const id = useId();
  const hangout = useHangoutOptional();
  const login = hangout?.pointsLogin || hangout?.retryLogin;
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const name = to.trim().toLowerCase().replace(/^@/, '');
  const n = Math.floor(Number(amount));
  const close = () => { if (busy) return; setTo(''); setAmount(''); setError(null); onClose(); };

  const submit = async () => {
    setError(null);
    if (!POINTS_ACCOUNT_RE.test(name)) { setError(t('wallet.points.send.badName')); return; }
    if (name === user) { setError(t('wallet.points.send.notYourself')); return; }
    if (!(n >= 1)) { setError(t('wallet.points.send.badAmount')); return; }
    if (n > balance) { setError(t('wallet.points.send.tooMany', { n: formatNumber(balance) })); return; }
    if (!login) { setError(t('ads.promote.loginRequired')); return; }
    setBusy(true);
    try {
      if (!(await isAccountValid(name))) { setError(t('wallet.points.send.noAccount', { user: name })); return; }
      const outcome = await sendPoints({
        login, user, to: name, amount: n,
        sign: (ops) => broadcastWithAioha(ops, 'posting'),
        onPending: () => toast.message(t('wallet.points.send.pending')),
      });
      if (!outcome.ok) {
        if (outcome.code === 'sign' && /cancel|reject|denied/i.test(outcome.message || '')) return;
        const byCode = {
          insufficient: t('wallet.points.send.tooMany', { n: formatNumber(balance) }),
          session: t('ads.promote.pointsSignInFailed'),
          timeout: t('wallet.points.send.pending'),
        };
        setError(byCode[outcome.code] || outcome.message || t('wallet.points.send.failed'));
        return;
      }
      toast.success(t('wallet.points.send.done', { n: formatNumber(n), user: name }));
      setTo(''); setAmount('');
      onClose();
    } catch (err) {
      setError(err?.message || t('wallet.points.send.failed'));
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <Button variant="primary" size={48} block icon="send" loading={busy} disabled={busy} onClick={submit}>
      {n >= 1 ? t('wallet.points.send.button', { n: formatNumber(n) }) : t('wallet.points.send.title')}
    </Button>
  );

  return (
    <Dialog open={open} onClose={close} title={t('wallet.points.send.title')} sub={t('wallet.points.send.sub', { n: formatNumber(balance) })}
      closeLabel={t('common.actions.close')} width={420} footer={footer}>
      <div className="points-send">
        <Field
          id={`${id}-to`}
          label={t('wallet.points.send.toLabel')}
          placeholder="badadib"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <div className="v2-field">
          <label className="v2-eyebrow" htmlFor={`${id}-amount`}>{t('wallet.points.send.amountLabel')}</label>
          <div className="v2-chips points-send__presets">
            {PRESETS.filter((p) => p <= balance).map((p) => (
              <Chip key={p} selected={String(p) === amount} onClick={() => setAmount(String(p))}>{formatNumber(p)}</Chip>
            ))}
          </div>
          <input
            id={`${id}-amount`}
            className="v2-input h48 num"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        {error && <div className="v2-field__err" role="alert">{error}</div>}
      </div>
    </Dialog>
  );
}
