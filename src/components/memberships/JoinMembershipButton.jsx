import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { ProfileTile } from '../Userprofilepage/ProfileActions';
import MountWhenOpened from '../common/LazyMount';
import { useAppStore } from '../../lib/store';
import { offersMemberships } from '../../lib/memberships';
import { useMembershipSettings, useMembershipCheck } from '../../hooks/useMemberships';
import JoinMembershipDialog from './JoinMembershipDialog';

/**
 * "Join" for a channel: a 64px tile on the channel header (`variant="tile"`),
 * or a v2 button anywhere else. Renders nothing while the channel takes no
 * members, and nothing on your own channel, unless `always` (the paywall's
 * "Join to watch", which must offer a way forward even then).
 */
export default function JoinMembershipButton({ channel, variant = 'secondary', size = 44, label, always = false, block, className }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const [open, setOpen] = useState(false);
  const { data: settings } = useMembershipSettings(channel);
  const { data: membership } = useMembershipCheck(channel, user);
  const isMember = membership?.member === true;
  const own = !!user && user === channel;
  if (!always && (own || !offersMemberships(settings))) return null;

  const text = label || (isMember ? t('memberships.join.member') : t('memberships.join.button'));
  const button = variant === 'tile' ? (
    <ProfileTile icon="stars" label={text} className={className} onClick={() => setOpen(true)} active={isMember || undefined} tone="cyan" />
  ) : (
    <Button variant={variant} size={size} icon="stars" block={block} className={className} onClick={() => setOpen(true)}>
      {text}
    </Button>
  );
  return (
    <>
      {button}
      <MountWhenOpened when={open} name="join dialog">
        <JoinMembershipDialog open={open} onClose={() => setOpen(false)} channel={channel} />
      </MountWhenOpened>
    </>
  );
}
