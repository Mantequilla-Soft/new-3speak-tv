import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Icon, IconButton } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { usePointsAwardsConfig, usePointsPromoteQuote } from './channelPoints';
import { buildSpendRows } from './pointsSpend';
import SendPointsDialog from './SendPointsDialog';
import './PointsTile.scss';

/**
 * The points balance as one more asset row under the Hive balances. On your
 * own wallet a tap opens it to "What you can do with your points": every way to
 * spend them, with a button for each one the balance covers (pointsSpend.js),
 * and its send button sends them to another account (SendPointsDialog) once
 * the points server can. Someone else's wallet shows the balance only. `info`
 * comes from usePointsInfo; nothing shows without it.
 */
export default function PointsTile({ info, own, user }) {
  const { t } = useTranslation();
  const promoteQuote = usePointsPromoteQuote(!!info && !!own);
  const awardsConfig = usePointsAwardsConfig(!!info && !!own);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const panelId = useId();
  if (!info) return null;
  const transfers = !!awardsConfig?.transfer;
  const spend = own ? buildSpendRows(t, { balance: info.balance, boostMin: info.boostMin, promote: promoteQuote, transfers }) : [];
  const canOpen = spend.length > 0;
  const canSend = own && transfers && info.balance > 0;

  const row = (
    <>
      <span className="wallet-v2__sym"><Icon name="toll" size={18} /></span>
      <span className="points-tile__name">
        <b>{t('wallet.points.title')}</b>
        {canOpen && <span className="points-tile__hint">{t('wallet.points.spend.title')}</span>}
      </span>
      <span className="points-tile__balance num">{formatNumber(info.balance)}</span>
      {canOpen && <Icon name="expand_more" size={20} className={cx('points-tile__chev', open && 'is-open')} />}
    </>
  );

  return (
    <div className={cx('wallet-v2__coin points-tile', open && 'is-open')}>
      <div className="points-tile__head">
        {canOpen
          ? <button type="button" className="points-tile__row" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>{row}</button>
          : <div className="points-tile__row">{row}</div>}
        {canSend && (
          <IconButton icon="send" size={32} variant="ghost" label={t('wallet.points.send.title')} onClick={() => setSending(true)} className="wallet-v2__coin-send" />
        )}
      </div>
      {canOpen && open && (
        <section id={panelId} className="points-tile__spend" aria-label={t('wallet.points.spend.title')}>
          <ul>
            {spend.map((r) => (
              <li key={r.key} className={r.missing > 0 ? 'is-locked' : undefined}>
                <span className="points-tile__spend-text">
                  <span>{r.label}</span>
                  <span className="num">{r.rate}</span>
                </span>
                {r.missing > 0
                  ? <span className="points-tile__spend-missing num">{r.missingText}</span>
                  : r.to
                    ? <Button as={Link} to={r.to} variant="secondary" size={36}>{r.action}</Button>
                    : <Button variant="secondary" size={36} onClick={() => setSending(true)}>{r.action}</Button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {own && <SendPointsDialog open={sending} onClose={() => setSending(false)} user={user} balance={info.balance} />}
    </div>
  );
}
