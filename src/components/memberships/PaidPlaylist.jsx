import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import DialogShell from '../modal/DialogShell';
import { Button } from '../v2/ui';
import MountWhenOpened from '../common/LazyMount';
import { useAppStore } from '../../lib/store';
import { formatNumber } from '../../i18n';
import { assetLabel, fetchEntitled, savePaidPlaylist } from '../../lib/memberships';
import { usePaidPlaylists, useMembershipCheck, useMembershipSettings, useRefreshMemberships } from '../../hooks/useMemberships';
import OneTimePriceEditor from './OneTimePriceEditor';
import UnlockDialog from './UnlockDialog';
import JoinMembershipButton from './JoinMembershipButton';
import './memberships.scss';

/** This playlist's sale, if it is for sale: { playlistId, offerId, asset, price } or null. */
export function usePlaylistSale(owner, playlistId) {
  const { data: list = [] } = usePaidPlaylists(owner);
  return list.find((p) => String(p.playlistId) === String(playlistId)) || null;
}

/**
 * The creator's "Sell this playlist" dialog: a one-time price members pay once
 * to keep the playlist for good. The offer's name and description are stored
 * on Magi, so they stay English like every other data we send.
 */
export function PaidPlaylistDialog({ open, onClose, owner, playlistId, playlistName }) {
  const { t } = useTranslation();
  const sale = usePlaylistSale(owner, playlistId);
  const refresh = useRefreshMemberships();
  return (
    <DialogShell open={open} onClose={onClose} title={t('memberships.playlist.paidTitle')} sub={t('memberships.playlist.paidSub')} width={440} tone="cyan">
      <OneTimePriceEditor
        current={sale}
        offerName={`Playlist: ${playlistName || playlistId}`}
        offerDescription={`Paid playlist by @${owner} on 3Speak`}
        savedText={t('memberships.playlist.saved')}
        save={(offerId, asset, price) => savePaidPlaylist(owner, playlistId, { offerId, asset, price })}
        stop={sale ? () => savePaidPlaylist(owner, playlistId, { ...sale, enabled: false }) : null}
        onDone={() => { refresh(); onClose?.(); }}
      />
    </DialogShell>
  );
}

/** "Paid playlist" for the owner: opens the price dialog. Only when the channel offers memberships. */
export function PaidPlaylistOwnerButton({ owner, playlistId, playlistName, className }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data: settings } = useMembershipSettings(owner);
  if (!settings?.enabled) return null;
  return (
    <>
      <Button variant="secondary" size={40} icon="sell" className={className} onClick={() => setOpen(true)}>
        {t('memberships.playlist.paid')}
      </Button>
      <MountWhenOpened when={open} name="paid playlist">
        <PaidPlaylistDialog open={open} onClose={() => setOpen(false)} owner={owner} playlistId={playlistId} playlistName={playlistName} />
      </MountWhenOpened>
    </>
  );
}

/**
 * "Buy for 5 HBD" on a paid playlist for everyone else. Only an active member
 * of the channel may buy (the checker records any payment, so the rule lives
 * in the buy flows); a non-member gets Join first. A buyer sees "Bought".
 */
export function BuyPlaylistButton({ owner, playlistId, className }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const sale = usePlaylistSale(owner, playlistId);
  const { data: membership } = useMembershipCheck(sale ? owner : null, user);
  const refresh = useRefreshMemberships();
  const bought = useQuery({
    queryKey: ['memberships', 'entitled', user, owner, playlistId],
    queryFn: () => fetchEntitled({ user, channel: owner, playlist: playlistId }),
    enabled: !!sale && !!user,
    staleTime: 60_000,
  });
  if (!sale || (user && user === owner)) return null;
  if (bought.data?.allowed && bought.data.via === 'playlist') {
    return <Button variant="secondary" size={40} icon="check_circle" className={className} disabled>{t('memberships.playlist.bought')}</Button>;
  }
  const price = formatNumber(sale.price, { maximumFractionDigits: 3 });
  if (user && membership && !membership.member) {
    return (
      <span className="mbuy">
        <JoinMembershipButton channel={owner} variant="secondary" size={40} className={className} />
        <span className="v2-field__hint">{t('memberships.playlist.membersOnly', { channel: owner })}</span>
      </span>
    );
  }
  return (
    <>
      <Button variant="primary" size={40} icon="sell" className={className} onClick={() => setOpen(true)}>
        {t('memberships.playlist.buy', { price, asset: assetLabel(sale.asset) })}
      </Button>
      <MountWhenOpened when={open} name="buy playlist">
        <UnlockDialog
          open={open}
          onClose={() => setOpen(false)}
          title={t('memberships.playlist.buyTitle')}
          sub={`@${owner}`}
          sale={sale}
          target={{ playlistId, channel: owner }}
          doneText={t('memberships.playlist.boughtToast')}
          onDone={() => { setOpen(false); refresh(); }}
        />
      </MountWhenOpened>
    </>
  );
}
