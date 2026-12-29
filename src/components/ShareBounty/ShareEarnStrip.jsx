import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import { useAppStore } from '../../lib/store';
import { useReminderOn } from '../../lib/homeReminders';
import { useShareBounties, useSharerEarnings, fundedBy } from '../../lib/shareBountyApi';
import { poolKey, pruneShareJoined, readShareJoined } from '../../lib/shareJoined';
import { readHiddenPools, writeHiddenPools } from './shareStripHidden';
import '../NewFromFollowing/NewFromFollowing.scss';
import './ShareEarnStrip.scss';

/**
 * Share & earn as a Home card, beside "New from following", "Continue watching"
 * and the Shorts challenge (HomeGrouped .home-strips): the follow card's shape,
 * the creators who funded a pool where it shows the people you follow, how many
 * videos pay for sharing, "Hide" and "See all" to /share-earn.
 *
 * Signed in only (owner 2026-12-01), and only while Share & earn is switched on at
 * the checker. The viewer's own videos do not count: sharing them earns nothing.
 * Reads the shared bounty list (lib/shareBountyApi.js), so it costs no request of
 * its own.
 *
 * Pools the viewer already joined are left out too (owner 2026-12-01): ones they
 * copied or shared their link for (lib/shareJoined.js) and ones the checker
 * already counted views from their link for. Joined every pool: no card.
 *
 * "Hide" keeps it away until a NEW video gets a pool (owner 2026-12-01): it
 * remembers the pools shown at that moment, per account, and comes back as soon
 * as one it has not seen is in the list. A top-up of a pool already shown does
 * not bring it back.
 */
const poolId = (b) => String(b.id || `${b.author}/${b.permlink}`);

function ShareEarnCard() {
  const { t } = useTranslation();
  const authenticated = useAppStore((s) => s.authenticated);
  const user = useAppStore((s) => s.user);
  const signedIn = !!(authenticated && user);
  const list = useShareBounties(signedIn);
  // What this card's own Hide just stored, for the account it was pressed on;
  // otherwise whatever is stored for the account signed in now.
  const [justHidden, setJustHidden] = useState(null);
  const hidden = justHidden && justHidden.user === user ? justHidden.ids : readHiddenPools(user);

  const open = list.loaded && !list.error && list.meta?.enabled === true;
  const earnings = useSharerEarnings(user, signedIn && open);

  // Forget joined pools that have ended, once the running list is known.
  const running = (list.bounties || []).map((b) => poolKey(b.author, b.permlink));
  const runningSig = running.slice().sort().join(',');
  useEffect(() => {
    if (signedIn && open) pruneShareJoined(user, new Set(runningSig ? runningSig.split(',') : []));
  }, [signedIn, open, user, runningSig]);

  if (!signedIn || !open) return null;

  const me = String(user).toLowerCase();
  const joined = new Set([
    ...readShareJoined(user),
    ...((earnings.data && earnings.data.active) || []).map((a) => poolKey(a.author, a.permlink)),
  ]);
  // Not the viewer's own videos, not pools they joined, and not pools they put
  // money into (a funder earns nothing from sharing it).
  const pools = (list.bounties || []).filter((b) => String(b.author || '').toLowerCase().replace(/^@/, '') !== me
    && !joined.has(poolKey(b.author, b.permlink))
    && !fundedBy(b, me));
  if (!pools.length || pools.every((b) => hidden.has(poolId(b)))) return null;

  const hide = () => {
    const ids = pools.map(poolId);
    writeHiddenPools(user, ids);
    setJustHidden({ user, ids: new Set(ids) });
  };
  const creators = [...new Set(pools.map((b) => String(b.author || '').replace(/^@/, '')).filter(Boolean))];

  return (
    <section className="new-from-following share-earn-strip" aria-label={t('shareEarn.strip.aria')}>
      <div className="nff-head">
        <div className="nff-stack" aria-hidden="true">
          {creators.slice(0, 4).map((name) => (
            <HiveAvatar key={name} username={name} size="small" alt="" badgeSize={0} className="nff-stack-avatar" />
          ))}
        </div>
        <p className="nff-summary">
          <Trans i18nKey="shareEarn.strip.summary" count={pools.length} values={{ count: pools.length }} components={{ b: <b /> }} />
        </p>
        <button
          type="button"
          className="nff-seen"
          onClick={hide}
          title={t('shareEarn.strip.hideTitle')}
          aria-label={t('shareEarn.strip.hideTitle')}
        >
          <Icon name="visibility_off" size={18} />
          <span className="nff-seen-label">{t('shareEarn.strip.hide')}</span>
        </button>
        <Link to="/share-earn" className="nff-toggle share-earn-strip__action">{t('shareEarn.strip.seeAll')}</Link>
      </div>
    </section>
  );
}

// Switched off in Settings (lib/homeReminders.js): nothing at all, and nothing
// fetched for it either.
export default function ShareEarnStrip() {
  const on = useReminderOn('shareEarn');
  return on ? <ShareEarnCard /> : null;
}
