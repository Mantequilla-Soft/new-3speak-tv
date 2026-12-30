import { pressable } from '../../lib/pressable';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PointsShopActions, useStreamContext } from '@snapie/hangouts-react';
import { useAppStore } from '../../lib/store';
import { withHiveAuthWaiting } from '../../hive-api/aioha';
import { DockTile, Icon } from '../v2/ui';
import { useShopLabels } from './shopLabels';
import './StreamBoostButton.scss';

/**
 * "Use points" in a live stream: highlight a chat message, a read-aloud
 * message, suggest a poll, redeem the host's channel rewards, back a bounty,
 * unlock the channel's stickers (the SDK's PointsShopActions, paid from the
 * points shop). The site draws its own tile (rail or dock, like the boost
 * button) and opens the SDK's menu on it; the SDK's own trigger stays hidden.
 *
 * MUST be rendered inside <StandaloneWatch> (the room and its host come from
 * the stream context, the session from the Hangouts provider).
 */
export default function StreamPointsButton({ variant = 'button' }) {
  const { t } = useTranslation();
  const { roomName, isGuest, hostIdentity } = useStreamContext();
  const authenticated = useAppStore((s) => s.authenticated);
  const user = useAppStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const labels = useShopLabels();

  // Points belong to a signed-in Hive account; the host has nothing to buy here.
  if (!authenticated || isGuest) return null;
  if (hostIdentity && user && hostIdentity === user) return null;

  const label = t('liveShop.usePoints');
  return (
    <>
      {variant === 'rail' ? (
        <div className="actionItem" {...pressable(() => setOpen(true))} aria-haspopup="dialog">
          <div className="actionButton"><Icon name="toll" size={24} /></div>
          <span className="actionLabel">{label}</span>
        </div>
      ) : (
        <DockTile icon="toll" label={label} className="stream-points-btn" onClick={() => setOpen(true)} />
      )}
      {open && (
        <PointsShopActions
          roomName={roomName}
          host={hostIdentity || roomName.replace(/-[a-z0-9]{7}$/, '')}
          labels={labels}
          signWrapper={withHiveAuthWaiting}
          defaultOpen
          buttonClassName="stream-points-btn__sdk"
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
