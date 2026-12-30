import React, { useState } from 'react'
import "./TransferModal.scss"
import {isAccountValid} from "../../hive-api/api"
import { transferWithAioha, isLoggedIn, broadcastWithAioha } from "../../hive-api/aioha"
import { toastIn } from '../../utils/toast';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../i18n';
import { Button, Field, Icon, IconButton, Avatar } from '../v2/ui';
import { parseScannedRecipient } from '../../lib/scannedRecipient';
import QrScanSheet from './QrScanSheet';
import { cx } from '../v2/helpers';
import AvatarBadge from '../HiveAvatar/AvatarBadge';
import DialogShell from '../modal/DialogShell';
import { POINTS_ACCOUNT_RE, sendPoints } from '../../lib/pointsTransfer';
import { pointsWaitText } from '../../lib/pointsSpend';

// Every toast from this module is headed "Wallet"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Wallet');

const COINS = ['HBD', 'HIVE'];

/**
 * Send HIVE or HBD (design 17f): recent recipients, a big amount, the coin,
 * the memo, and one button that says exactly what will be sent to whom.
 * `recent` (optional) is a list of account names this wallet sent to lately,
 * `prices` (optional) the USD price per coin ({ HIVE, HBD }).
 * With `points` ({ balance, split } (splitPoints), when the points server sends points) a Points
 * chip sends 3Speak Points through 3Speak instead (lib/pointsTransfer.js):
 * whole points, no memo, no active key. `user` sends; `initial` ({ to,
 * amount }) fills in a points request opened from a Receive link.
 */
function TransferModal({showModal, selectedCoin, balances, recent = [], prices, points = null, user, initial}) {
    const { t } = useTranslation();
    const coins = points ? [...COINS, 'POINTS'] : COINS;
    const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : '');
    const [recipient, setRecipient] = useState(initial?.to || '');
    const [memo, setMemo] = useState('');
    const [coin, setCoin] = useState(points && selectedCoin?.name === 'POINTS' ? 'POINTS' : selectedCoin?.name === 'HBD' ? 'HBD' : 'HIVE');
    const isPoints = coin === 'POINTS';
    const coinLabel = (c) => (c === 'POINTS' ? t('engagement.tip.methodPoints') : c);
    const unit = isPoints ? t('engagement.tip.points.unit') : coin;
    const [error, setError] = useState("")
    const [balErr, setBalErr] = useState("")
    const [sending, setSending] = useState(false)
    // Scan the other person's QR code (owner 2026-11-12): where the browser can
    // open a camera at all (a secure page with mediaDevices).
    const canScan = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
    const [scanning, setScanning] = useState(false);
    const [scanNote, setScanNote] = useState('');
    const onScanned = (text) => {
        const found = parseScannedRecipient(text);
        // Not an account (a link, a Wi-Fi code): say so and keep the camera on.
        if (!found) { setScanNote(t('wallet.transferModal.scanNoAccount')); return; }
        setScanning(false);
        setScanNote('');
        setRecipient(found.to);
        setError('');
        // A Hive transfer request can ask for an amount, a coin and a memo too.
        if (found.amount) setAmount(found.amount);
        if (found.coin && coins.includes(found.coin)) setCoin(found.coin);
        if (found.memo) setMemo(found.memo);
    };

    const balance = isPoints ? (points?.balance || 0) : coin === "HIVE" ? balances.hive : balances.hbd;
    // Points earned lately can't be sent until they are confirmed: Max is what can go now.
    const split = isPoints ? points?.split : null;
    const usdPrice = isPoints ? null : prices?.[coin] ?? (coin === selectedCoin?.name ? selectedCoin?.usdPrice : (coin === 'HBD' ? 1 : null));

    // Points go through 3Speak with the session vouch, never more than the
    // balance; the wallet is asked to sign only when 3Speak may not.
    const handleSendPoints = async () => {
        const name = recipient.trim().toLowerCase().replace(/^@/, '');
        const n = Math.floor(Number(amount));
        setError(''); setBalErr('');
        if (!POINTS_ACCOUNT_RE.test(name)) { setError(t('wallet.points.send.badName')); return; }
        if (name === user) { setError(t('wallet.points.send.notYourself')); return; }
        if (!(n >= 1)) { setBalErr(t('wallet.points.send.badAmount')); return; }
        if (n > balance) { setBalErr(t('wallet.points.send.tooMany', { n: formatNumber(balance) })); return; }
        if (!user) { toast.error(t('wallet.transferModal.loginRequired')); return; }
        setSending(true);
        try {
            if (!(await isAccountValid(name))) { setError(t('wallet.points.send.noAccount', { user: name })); return; }
            const outcome = await sendPoints({
                user, to: name, amount: n,
                sign: (ops) => broadcastWithAioha(ops, 'posting'),
            });
            if (!outcome.ok) {
                if (outcome.code === 'sign' && /cancel|reject|denied/i.test(outcome.message || '')) return;
                // About the amount, not the recipient.
                if (outcome.code === 'insufficient') { setBalErr(pointsWaitText(outcome) || t('wallet.points.send.tooMany', { n: formatNumber(balance) })); return; }
                const byCode = {
                    session: t('ads.promote.pointsSignInFailed'),
                    timeout: t('wallet.points.send.pending'),
                };
                setError(byCode[outcome.code] || outcome.message || t('wallet.points.send.failed'));
                return;
            }
            toast.success(t('wallet.points.send.done', { n: formatNumber(n), user: name }));
            showModal(false);
        } catch (err) {
            setError(err?.message || t('wallet.points.send.failed'));
        } finally {
            setSending(false);
        }
    };

    const handleSubmitTransfer = async (coinType) => {
        if (!amount || !recipient || !coinType) return;

        if (!isLoggedIn()) {
            toast.error(t('wallet.transferModal.loginRequired'));
            return;
        }

        if (parseFloat(amount) > balance) {
            setBalErr(t('wallet.transferModal.insufficient'));
            return;
        } else {
            setBalErr("");
        }

        const valid = await isAccountValid(recipient);
        if (!valid) {
            setError(t('wallet.transferModal.invalidUsername'));
            return;
        } else {
            setError("");
        }

        try {
            setSending(true);
            await transferWithAioha(recipient, parseFloat(amount), coinType, memo || '');
            toast.success(t('wallet.transferModal.success'));
            showModal(false);
        } catch (error) {
            console.error('Transfer failed:', error);
            toast.error(t('wallet.transferModal.failed', { error: error.message }));
        } finally {
            setSending(false);
        }
    };

    const fmt = (n) => formatNumber(n || 0, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    const shownAmount = amount && parseFloat(amount) > 0 ? formatNumber(isPoints ? Math.floor(parseFloat(amount)) : parseFloat(amount), { maximumFractionDigits: 3 }) : null;
    const to = recipient.replace(/^@/, '').trim();
    const label = shownAmount
      ? (to ? t('wallet.transferModal.sendTo', { amount: shownAmount, coin: unit, to }) : t('wallet.transferModal.sendAmount', { amount: shownAmount, coin: unit }))
      : t('wallet.transferModal.confirm');
    const recents = [...new Set(recent.filter(Boolean))].slice(0, 5);

  return (
    <DialogShell
      open
      onClose={() => showModal(false)}
      side
      tone="text"
      title={t('common.actions.send')}
      width={420}
      className="transfer-v2"
      footer={(
        <>
          <div className={cx('dlg-note transfer-v2__key', isPoints && 'is-points')}>
            <span><Icon name={isPoints ? 'toll' : 'key'} size={16} />{t(isPoints ? 'wallet.transferModal.pointsNote' : 'wallet.transferModal.activeKey')}</span>
          </div>
          <Button
            variant="inverse"
            size={48}
            block
            className="dlg-main"
            trailing="send"
            loading={sending}
            disabled={sending || !amount || !to}
            onClick={() => (isPoints ? handleSendPoints() : handleSubmitTransfer(coin))}
          >
            {label}
          </Button>
        </>
      )}
    >
      {recents.length > 0 && (
        <div className="transfer-v2__recent">
          <div className="v2-eyebrow">{t('wallet.transferModal.recent')}</div>
          <div className="transfer-v2__people">
            {recents.map((name) => (
              <button key={name} type="button" className={cx('transfer-v2__person', to === name && 'is-on')} onClick={() => { setRecipient(name); setError(''); }}>
                {/* The name under the face is too narrow for a mark, so it sits on the face. */}
                <span className="avatar-badge-host">
                  <Avatar src={`/img/u/${name}/avatar/small`} name={name} size={52} />
                  <AvatarBadge username={name} size={11} />
                </span>
                <span>{name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <Field id="transfer-recipient" label={t('wallet.transferModal.recipientLabel')} error={error || undefined}>
        <div className="transfer-v2__to">
          <input
            id="transfer-recipient"
            className="v2-input"
            aria-invalid={!!error}
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder={t('wallet.transferModal.recipientPlaceholder')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          {canScan && (
            <IconButton icon="qr_code_scanner" label={t('wallet.transferModal.scan')} size={44} onClick={() => { setScanNote(''); setScanning(true); }} />
          )}
        </div>
      </Field>
      {scanning && <QrScanSheet onResult={onScanned} onClose={() => setScanning(false)} note={scanNote} />}

      <div className={cx('transfer-v2__amount', balErr && 'is-error')}>
        <label className="v2-eyebrow" htmlFor="transfer-amount">{t('wallet.transferModal.amountLabel', { coin: coinLabel(coin) })}</label>
        <input
          id="transfer-amount"
          type="number"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={isPoints ? '0' : '0.000'}
          step={isPoints ? '1' : '0.001'}
          min="0"
          aria-invalid={!!balErr}
        />
      </div>

      <div className="transfer-v2__coins" role="radiogroup" aria-label={t('engagement.tip.currencyLabel').replace(/:\s*$/, '')}>
        {coins.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={coin === c} className={cx('v2-chip', coin === c && 'is-on')} onClick={() => { setCoin(c); setBalErr(''); }}>
            {coinLabel(c)}
          </button>
        ))}
      </div>

      <div className="transfer-v2__meta">
        {usdPrice && shownAmount ? <span>≈ {formatNumber(parseFloat(amount) * usdPrice, { style: 'currency', currency: 'USD' })} · </span> : null}
        <span>{t('wallet.transferModal.available', { balance: isPoints ? `${formatNumber(balance)} ${unit}` : `${fmt(balance)} ${coin}` })}</span>
        <button type="button" className="transfer-v2__max" onClick={() => setAmount(split?.ready > 0 ? split.ready : balance)}>{t('wallet.transferModal.max')}</button>
      </div>
      {split && (
        <div className="transfer-v2__split num">
          <span>{t('wallet.points.ready', { n: formatNumber(split.ready) })}</span>
          <span>{t('wallet.points.confirming', { n: formatNumber(split.waiting) })}</span>
        </div>
      )}
      {balErr && <div className="v2-field__err" role="alert">{balErr}</div>}

      {!isPoints && <Field
        label={t('wallet.transferModal.memoLabel')}
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder={t('wallet.transferModal.memoPlaceholder')}
      />}
    </DialogShell>
  )
}

export default TransferModal
