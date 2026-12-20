import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { Dialog, Field } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { pointsReceiveCode, receiveCode } from '../../lib/scannedRecipient';

const COINS = ['HIVE', 'HBD'];
const origin = () => (typeof window !== 'undefined' && window.location?.origin) || 'https://3speak.tv';

/**
 * Receive (the wallet page): a QR code of the account, and optionally an
 * amount, a coin and a memo to ask for (owner 2026-11-12). With none of them
 * the code is the plain account name, which every Hive wallet reads; with any,
 * it is a Hive transfer request (lib/scannedRecipient receiveCode) that 3Speak's
 * Scan and Hive wallets that read payment codes fill in. With `points` (the
 * points server sends points) a Points chip asks for 3Speak Points instead:
 * the code is a 3Speak link that opens the Send window on Points
 * (pointsReceiveCode), whole points and no memo. `coin` is the chip it opens
 * on (the wallet's coin tiles open it on their own coin).
 */
export default function ReceiveDialog({ open, onClose, user, points = false, coin: startCoin = 'HBD' }) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [coin, setCoin] = useState(startCoin === 'POINTS' && !points ? 'HBD' : startCoin);
  const [memo, setMemo] = useState('');

  const isPoints = points && coin === 'POINTS';
  const coins = points ? [...COINS, 'POINTS'] : COINS;
  const n = isPoints ? Math.floor(Number(amount)) : Number(amount);
  const asksAmount = n > 0;
  const asksMemo = !isPoints && memo.trim() !== '';
  const code = isPoints ? pointsReceiveCode(user || '', amount, origin()) : receiveCode(user || '', amount, coin, memo);
  const close = () => { setAmount(''); setMemo(''); onClose(); };

  const sub = isPoints
    ? (asksAmount ? t('wallet.receive.subPointsRequest', { n: formatNumber(n) }) : t('wallet.receive.subPoints'))
    : asksAmount
      ? t('wallet.receive.subRequest', { amount: formatNumber(n, { minimumFractionDigits: 3, maximumFractionDigits: 3 }), coin })
      : asksMemo ? t('wallet.receive.subMemo') : t('wallet.receive.sub');

  return (
    <Dialog open={open} onClose={close} title={t('wallet.receive.title')} closeLabel={t('common.actions.close')} width={400}>
      <div className="wallet-v2__receive">
        <div className="wallet-v2__qr"><QRCodeSVG value={code} size={168} bgColor="white" fgColor="black" includeMargin /></div>
        <div className="v2-well wallet-v2__receive-name num">@{user}</div>
        <p className="v2-meta">{sub}</p>

        <div className="wallet-v2__receive-ask">
          <label className="v2-eyebrow" htmlFor="receive-amount">{t('wallet.receive.amountLabel')}</label>
          <div className="wallet-v2__receive-row">
            <input
              id="receive-amount"
              className="v2-input num"
              type="number"
              inputMode="decimal"
              min="0"
              step={isPoints ? '1' : '0.001'}
              placeholder={isPoints ? '0' : '0.000'}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <div className="wallet-v2__receive-coins" role="radiogroup" aria-label={t('engagement.tip.currencyLabel').replace(/:\s*$/, '')}>
              {coins.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={coin === c} className={cx('v2-chip', coin === c && 'is-on')} onClick={() => setCoin(c)}>
                  {c === 'POINTS' ? t('engagement.tip.methodPoints') : c}
                </button>
              ))}
            </div>
          </div>
        </div>
        {!isPoints && <Field
          className="wallet-v2__receive-memo"
          label={t('wallet.receive.memoLabel')}
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={t('wallet.receive.memoPlaceholder')}
          maxLength={200}
        />}
      </div>
    </Dialog>
  );
}
