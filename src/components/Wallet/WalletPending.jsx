import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, EmptyState } from '../v2/ui';
import { broadcastWithAioha, KeyTypes } from '../../hive-api/aioha';
import { formatNumber, formatDate } from '../../i18n';
import { toastIn } from '../../utils/toast';
import { cancelPowerDownOp, cancelSavingsWithdrawOp, removeDelegationOp } from '../../lib/walletOps';

const toast = toastIn('Wallet');
const fmt = (n) => formatNumber(Number(n) || 0, { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/**
 * The wallet's "In progress" (a tab of the Activity list, TrxHistory): the
 * running power down, savings withdrawals on their way, conversions and
 * outgoing delegations, each with its undo where Hive has one (stop, cancel,
 * remove), as rows like the transfers. `state` is loadWalletState(); `own`
 * shows the buttons; `onChanged` reloads after one of them went through.
 */
export default function WalletPending({ user, state, own, onChanged }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(null);
  if (!state) return null;
  const { powerDown, withdrawals = [], conversions = [], delegations = [] } = state;
  const date = (d) => (d ? formatDate(d, { dateStyle: 'medium', timeStyle: 'short' }) : '');

  const run = async (key, op, doneText) => {
    setBusy(key);
    try {
      await broadcastWithAioha([op], KeyTypes.Active);
      toast.success(doneText);
      onChanged?.();
    } catch (err) {
      toast.error(t('walletOps.common.failed', { error: err?.message || '' }));
    } finally {
      setBusy(null);
    }
  };
  // The undo button of a row, on your own wallet only.
  const undo = (key, op, doneText, label, variant = 'secondary') => (own ? (
    <Button variant={variant} size={32} loading={busy === key} disabled={!!busy} onClick={() => run(key, op, doneText)}>
      {label}
    </Button>
  ) : null);

  const rows = [
    powerDown && {
      key: 'pd', icon: 'trending_down',
      title: t('walletOps.pending.powerDown', { weekly: fmt(powerDown.weeklyHp), weeks: powerDown.weeksLeft }),
      sub: t('walletOps.pending.nextPayment', { date: date(powerDown.next) }),
      action: undo('pd', cancelPowerDownOp({ account: user }), t('walletOps.powerDown.stopped'), t('walletOps.pending.stop'), 'danger'),
    },
    ...withdrawals.map((w) => ({
      key: `w${w.requestId}`, icon: 'savings',
      title: t('walletOps.pending.withdrawal', { amount: `${fmt(w.amount)} ${w.symbol}` }),
      sub: t('walletOps.pending.arrives', { date: date(w.complete) }),
      action: undo(`w${w.requestId}`, cancelSavingsWithdrawOp({ from: user, requestId: w.requestId }), t('walletOps.pending.cancelled'), t('walletOps.pending.cancel')),
    })),
    ...conversions.map((c) => ({
      key: `c${c.kind}${c.requestId}`, icon: 'swap_horiz',
      title: c.kind === 'hbd'
        ? t('walletOps.pending.convertHbd', { amount: `${fmt(c.amount)} ${c.symbol}` })
        : t('walletOps.pending.convertHive', { amount: `${fmt(c.amount)} ${c.symbol}` }),
      sub: t('walletOps.pending.ready', { date: date(c.date) }),
    })),
    ...delegations.map((d) => ({
      key: `d${d.delegatee}`, icon: 'group_add',
      title: t('walletOps.pending.delegation', { to: d.delegatee, hp: fmt(d.hp) }),
      action: undo(`d${d.delegatee}`, removeDelegationOp({ delegator: user, delegatee: d.delegatee }), t('walletOps.delegate.removed'), t('walletOps.delegate.remove')),
    })),
  ].filter(Boolean);

  if (!rows.length) return <EmptyState icon="hourglass_empty" title={t('walletOps.pending.empty')} />;
  return rows.map((r) => (
    <div key={r.key} className="trx__row wallet-v2__pending">
      <span className="trx__icon"><Icon name={r.icon} size={24} /></span>
      <div className="trx__body">
        <b>{r.title}</b>
        {r.sub && <span>{r.sub}</span>}
      </div>
      {r.action || <span />}
    </div>
  ));
}

/** How many things `state` (loadWalletState) has in progress. */
export function pendingCount(state) {
  if (!state) return 0;
  return (state.powerDown ? 1 : 0) + (state.withdrawals?.length || 0) + (state.conversions?.length || 0) + (state.delegations?.length || 0);
}
