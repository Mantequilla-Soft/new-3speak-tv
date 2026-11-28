import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card } from '../v2/ui';
import { Icon } from '../v2/Icon';
import MountWhenOpened from '../common/LazyMount';
import { formatNumber } from '../../i18n';
import { assetLabel, fetchPaidPost, forgetMemberships, savePaidPost } from '../../lib/memberships';
import UnlockDialog from './UnlockDialog';
import OneTimePriceEditor from './OneTimePriceEditor';
import './memberships.scss';

/** Whether this post can be unlocked once (checker GET /memberships/posts/:author/:permlink). */
export function usePaidPost(author, permlink, enabled = true) {
  return useQuery({
    queryKey: ['memberships', 'post', author, permlink],
    queryFn: () => fetchPaidPost(author, permlink),
    enabled: enabled && !!author && !!permlink,
    staleTime: 60_000,
    retry: 1,
  });
}

/**
 * "Unlock this video for 2 HBD" on the paywall of a members-only post whose
 * creator allows a one-time payment. No membership needed. `onUnlocked` re-asks
 * the gate so playback starts.
 */
export function PostUnlockButton({ author, permlink, size = 36, block, className, onUnlocked }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data: sale } = usePaidPost(author, permlink);
  if (!sale?.oneTime) return null;
  const price = formatNumber(sale.price, { maximumFractionDigits: 3 });
  return (
    <>
      <Button variant="secondary" size={size} block={block} icon="lock_open" className={className} onClick={() => setOpen(true)}>
        {t('memberships.unlock.button', { price, asset: assetLabel(sale.asset) })}
      </Button>
      <MountWhenOpened when={open} name="unlock dialog">
        <UnlockDialog
          open={open}
          onClose={() => setOpen(false)}
          title={t('memberships.unlock.title')}
          sub={`@${author}`}
          sale={sale}
          target={{ author, permlink }}
          doneText={t('memberships.unlock.done')}
          onDone={() => { setOpen(false); onUnlocked?.(); }}
        />
      </MountWhenOpened>
    </>
  );
}

/**
 * The creator's "Allow one-time payment" card on their own members-only post
 * (watch page, next to the guest list and early access).
 */
export function PostOneTimeEditor({ author, permlink, videoId }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data: sale } = usePaidPost(author, permlink);
  const current = sale?.oneTime ? sale : null;
  const refresh = () => { forgetMemberships(); qc.invalidateQueries({ queryKey: ['memberships', 'post', author, permlink] }); };
  return (
    <Card className="mearly" dense>
      <div className="mearly__head">
        <Icon name="lock_open" size={18} />
        <span>{t('memberships.unlock.allow')}</span>
        <span className="v2-field__hint">
          {current
            ? t('memberships.studio.playlistPrice', { price: formatNumber(current.price, { maximumFractionDigits: 3 }), asset: assetLabel(current.asset) })
            : t('memberships.unlock.allowHint')}
        </span>
      </div>
      <div style={{ flex: '1 1 100%' }}>
        <OneTimePriceEditor
          current={current}
          offerName={`Unlock ${permlink}`}
          offerDescription={`One-time unlock of @${author}/${permlink} on 3Speak`}
          savedText={t('memberships.unlock.saved')}
          stoppedText={t('memberships.unlock.stopped')}
          save={(offerId, asset, price) => savePaidPost(author, permlink, { offerId, asset, price, videoId })}
          stop={current ? () => savePaidPost(author, permlink, { ...current, videoId, enabled: false }) : null}
          onDone={refresh}
        />
      </div>
    </Card>
  );
}
