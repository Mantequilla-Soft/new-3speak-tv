import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Field, Segmented } from '../v2/ui';
import { toastIn } from '../../utils/toast';
import { MEMBER_ASSETS, assetLabel, contractPrice, createOneTimeSale, uiAsset } from '../../lib/memberships';
import './memberships.scss';

const toast = toastIn('Memberships');

/**
 * The creator's one-time price for something they sell: a paid playlist or
 * the unlock of one members-only post. Saving creates a subs `one_time` offer
 * (one wallet signature) and then hands its id to `save(offerId, asset, price)`,
 * the signed checker PUT. `stop()` takes it off sale (buyers keep it).
 *
 * `current` = { offerId, asset, price } while it is for sale, else null.
 */
export default function OneTimePriceEditor({ current, offerName, offerDescription, save, stop, savedText, stoppedText, onDone }) {
  const { t } = useTranslation();
  const [asset, setAsset] = useState(uiAsset(current?.asset) || 'hbd');
  const [price, setPrice] = useState(current?.price ? String(current.price) : '');
  const [phase, setPhase] = useState('idle'); // idle | approve | confirming
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);
  const busy = phase !== 'idle';
  const valid = !!contractPrice(asset, price);
  const unchanged = current && uiAsset(current.asset) === asset && Number(current.price) === Number(price);

  const submit = async () => {
    if (!valid || busy) return;
    setError(null);
    setPhase('approve');
    try {
      await createOneTimeSale({
        name: offerName,
        description: offerDescription,
        asset,
        price: Number(price),
        save: (offerId) => save(offerId, asset, Number(price)),
        onProgress: ({ elapsed }) => { setPhase('confirming'); setSeconds(elapsed); },
      });
      toast.success(savedText);
      onDone?.();
    } catch (err) {
      if (!/cancel|reject|denied/i.test(err?.message || '')) setError(err?.message || t('memberships.errors.saveFailed'));
    } finally {
      setPhase('idle');
    }
  };

  const takeOff = async () => {
    if (!stop || busy) return;
    setError(null);
    setPhase('approve');
    try {
      await stop();
      toast.success(stoppedText || t('memberships.playlist.stopped'));
      onDone?.();
    } catch (err) {
      setError(err?.message || t('memberships.errors.saveFailed'));
    } finally {
      setPhase('idle');
    }
  };

  return (
    <div className="mpaid">
      <Segmented
        label={t('memberships.join.payWith')}
        value={asset}
        onChange={(a) => { setAsset(a); setError(null); }}
        options={MEMBER_ASSETS.map((a) => ({ value: a, label: assetLabel(a), disabled: busy }))}
      />
      <div className="mpaid__row">
        <Field
          label={t('memberships.playlist.price')}
          type="number"
          inputMode="decimal"
          min={asset === '3sp' ? 1 : 0.001}
          step={asset === '3sp' ? 1 : 0.001}
          value={price}
          disabled={busy}
          onChange={(e) => setPrice(e.target.value)}
          hint={asset === '3sp' ? t('memberships.studio.wholePoints') : null}
          error={price && !valid ? t('memberships.errors.price') : null}
        />
        <Button variant="cyan" size={40} onClick={submit} disabled={!valid || busy || unchanged} loading={busy}>
          {t('common.actions.save')}
        </Button>
        {current && stop && (
          <Button variant="danger" size={40} onClick={takeOff} disabled={busy}>{t('memberships.playlist.stopSelling')}</Button>
        )}
      </div>
      {phase === 'approve' && <p className="mjoin__note" role="status">{t('memberships.join.approve')}</p>}
      {phase === 'confirming' && <p className="mjoin__note" role="status">{t('memberships.join.confirming', { seconds })}</p>}
      {error && <Banner tone="warn">{error}</Banner>}
    </div>
  );
}
