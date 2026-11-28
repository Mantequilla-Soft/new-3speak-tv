import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import DialogShell from '../modal/DialogShell';
import { Banner, Button } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { useAppStore } from '../../lib/store';
import { useHangoutOptional } from '../../context/HangoutContext';
import { formatNumber } from '../../i18n';
import { toastIn } from '../../utils/toast';
import {
  assetLabel,
  uiAsset,
  payOfferNative,
  buyPostWithPoints,
  buyPlaylistWithPoints,
  payFailText,
} from '../../lib/memberships';
import './memberships.scss';

const toast = toastIn('Memberships');

/**
 * Pay once for one thing: the unlock of a single post (`target.permlink`) or a
 * paid playlist (`target.playlistId`). `sale` = { offerId, asset, price }.
 * HBD/HIVE pay the creator's one-time offer like 3Speak Pro; 3SP goes through
 * the points server (409 token_required until the token pays for it).
 * `onDone()` runs after it went through (re-ask the gate, show "Bought").
 */
export default function UnlockDialog({ open, onClose, title, sub, sale, target, doneText, onDone }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const hangout = useHangoutOptional();
  const login = hangout?.pointsLogin || hangout?.retryLogin;
  const [phase, setPhase] = useState('idle'); // idle | approve | confirming | pending | done | error
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);
  const busy = phase === 'approve' || phase === 'confirming';
  const asset = uiAsset(sale?.asset);
  const price = formatNumber(sale?.price, { maximumFractionDigits: 3 });

  const pay = async () => {
    if (!user || !sale || busy) return;
    setError(null);
    setPhase('approve');
    try {
      if (asset === '3sp') {
        const args = { login, user, onPending: () => setPhase('pending') };
        const out = target?.playlistId
          ? await buyPlaylistWithPoints({ ...args, channel: target.channel, playlistId: target.playlistId })
          : await buyPostWithPoints({ ...args, author: target.author, permlink: target.permlink });
        if (!out.ok) {
          const why = payFailText(out);
          setPhase(why ? 'error' : 'idle');
          setError(why);
          return;
        }
      } else {
        await payOfferNative({
          user, offerId: sale.offerId, interval: null, price: sale.price, asset,
          onProgress: ({ elapsed }) => { setPhase('confirming'); setSeconds(elapsed); },
        });
      }
      setPhase('done');
      toast.success(doneText);
      onDone?.();
    } catch (err) {
      const why = payFailText({ message: err?.message });
      setPhase(why ? 'error' : 'idle');
      setError(why);
    }
  };

  const footer = user && sale && phase !== 'done' ? (
    <div className="mjoin__foot">
      <Button variant="primary" size={44} icon="lock_open" onClick={pay} loading={busy} disabled={busy}>
        {t('memberships.unlock.pay', { price, asset: assetLabel(asset) })}
      </Button>
    </div>
  ) : null;

  return (
    <DialogShell open={open} onClose={onClose} busy={busy} title={title} sub={sub} footer={footer} width={440} tone="cyan">
      <div className="mjoin">
        {!user && <Banner tone="info">{t('memberships.unlock.loginRequired')}</Banner>}
        {sale && (
          <div className="mjoin__status">
            <Icon name="lock_open" size={24} />
            <div>
              <b className="mjoin__price">{price} {assetLabel(asset)}</b>
              <span>{t('memberships.unlock.forever')}</span>
            </div>
          </div>
        )}
        <p className="mjoin__note">{asset === '3sp' ? t('memberships.join.pointsNote') : t('memberships.join.nativeNote')}</p>
        {phase === 'approve' && <div className="mjoin__progress" role="status"><Icon name="progress_activity" size={16} className="v2-spin" />{t('memberships.join.approve')}</div>}
        {phase === 'confirming' && <div className="mjoin__progress" role="status"><Icon name="progress_activity" size={16} className="v2-spin" />{t('memberships.join.confirming', { seconds })}</div>}
        {phase === 'pending' && <Banner tone="info">{t('memberships.join.pending')}</Banner>}
        {phase === 'done' && <Banner tone="info" icon="check_circle">{doneText}</Banner>}
        {phase === 'error' && error && <Banner tone="warn">{error}</Banner>}
      </div>
    </DialogShell>
  );
}
