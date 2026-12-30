import { pressable } from '../../lib/pressable';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SendBoostDialog, useStreamContext } from '@snapie/hangouts-react';
import { useAppStore } from '../../lib/store';
import { withHiveAuthWaiting } from '../../hive-api/aioha';
import { fetchBalances } from '../../hive-api/api';
import { DockTile, Icon } from '../v2/ui';
import { useBoostLabels } from './boostLabels';
import './StreamBoostButton.scss';

// The goal bar on the picture (the SDK's, or StreamBoostGoalBar) opens the dialog
// too. Marked on <body> while there is a boost button, for its pointer cursor.
const GOAL = '.hh-boost-goal--overlay';
const GOAL_CLASS = 'can-boost-goal';

// Signing in to the room re-joins it, which mounts this button anew: the room
// whose dialog should open once the viewer is in.
let openAfterSignIn = null;

/** What the viewer is about to send, read off the SDK's dialog. */
function dialogAmount() {
  const box = document.querySelector('.hh-boost-dialog');
  return {
    amount: parseFloat(box?.querySelector('.hh-boost-dialog__amount')?.value),
    asset: box?.querySelector('.hh-boost-dialog__asset')?.value,
  };
}

/**
 * Send a boost to a live streamer.
 *
 * The receiving half of boosts was already wired — <StreamVideo> renders
 * <BoostOverlay>, so boosts played over the stream — but nothing ever mounted
 * the SEND dialog, which made the feature look broken: viewers could see boosts
 * but had no way to send one.
 *
 * MUST be rendered inside <StandaloneWatch>: the room's boost config and guest
 * flag come from the stream context, and SendBoostDialog reads the API base and
 * signing wallet from the Hangouts provider above it.
 *
 * `variant` picks the shape for the surface it sits on:
 *   - `rail`    shorts-style action rail (mobile stream page)
 *   - `button`  a tile in the stream page's dock (v2 DockTile)
 *   - `overlay` floats over the player, next to the viewer count
 *
 * A viewer who is not in the room under their own name yet still sees it: the
 * tap signs them in first (`onSignIn`). Signed out of 3Speak: no button.
 */
export default function StreamBoostButton({ variant = 'button', onSignIn = null, signingIn = false }) {
  const { t } = useTranslation();
  const { roomName, boostConfig, isGuest, hostIdentity } = useStreamContext();
  const authenticated = useAppStore((s) => s.authenticated);
  const user = useAppStore((s) => s.user);
  const [open, setOpen] = useState(false);
  // The dialog (with its goal bar and top supporters) in the site language.
  const labels = useBoostLabels();

  // The host watching their own stream has nobody to boost.
  const canBoost = authenticated && boostConfig?.enabled !== false && !(hostIdentity && user && hostIdentity === user);
  const ready = !isGuest;

  const press = useCallback(() => {
    if (isGuest) {
      if (signingIn || !onSignIn) return;
      openAfterSignIn = roomName;
      Promise.resolve(onSignIn())
        .then((ok) => { if (!ok) openAfterSignIn = null; })
        .catch(() => { openAfterSignIn = null; });
      return;
    }
    // The dialog hangs on <body>: a fullscreen player box would hide it.
    const full = document.fullscreenElement;
    if (full && full !== document.documentElement) document.exitFullscreen?.()?.catch?.(() => { /* already left */ });
    setOpen(true);
  }, [isGuest, onSignIn, roomName, signingIn]);

  useEffect(() => {
    if (!ready || !canBoost || openAfterSignIn !== roomName) return;
    openAfterSignIn = null;
    setOpen(true);
  }, [ready, canBoost, roomName]);

  // A tap on the goal bar. Caught before the player's own tap handling.
  useEffect(() => {
    if (!canBoost) return undefined;
    const onClick = (e) => {
      if (!(e.target instanceof Element) || !e.target.closest(GOAL)) return;
      e.preventDefault();
      e.stopPropagation();
      press();
    };
    document.body.classList.add(GOAL_CLASS);
    document.addEventListener('click', onClick, true);
    return () => {
      document.body.classList.remove(GOAL_CLASS);
      document.removeEventListener('click', onClick, true);
    };
  }, [canBoost, press]);

  // The wallet balance: shown in the dialog, and read again right before the
  // wallet is asked. Unknown (the node did not answer) never blocks a boost.
  const [balances, setBalances] = useState(null);
  const userRef = useRef(user);
  userRef.current = user;
  const loadBalances = useCallback(async () => {
    const who = user;
    const b = who ? await fetchBalances(who).catch(() => null) : null;
    if (userRef.current !== who) return null;
    if (b) setBalances(b);
    return b || null;
  }, [user]);
  useEffect(() => { if (open) { setBalances(null); void loadBalances(); } }, [open, loadBalances]);

  const dialogLabels = useMemo(() => {
    if (!balances) return labels;
    const line = (asset, n, rest) => `${t('ads.promote.yourBalance')}: ${Number(n || 0).toFixed(3)} ${asset}${rest ? ` · ${rest}` : ''}`;
    return { ...labels, rateHbd: line('HBD', balances.hbd, labels.rateHbd), rateHive: line('HIVE', balances.hive, labels.rateHive) };
  }, [balances, labels, t]);

  // An error thrown here shows in the dialog, and nothing is signed.
  const signBoost = useCallback(async (op, message) => {
    const { amount, asset } = dialogAmount();
    const now = await loadBalances();
    const have = now && (asset === 'HIVE' ? now.hive : now.hbd);
    if (Number.isFinite(have) && amount > have) {
      throw new Error(t('ads.promote.notEnoughBalance', { currency: asset, balance: have.toFixed(3) }));
    }
    return withHiveAuthWaiting(op, message);
  }, [loadBalances, t]);

  if (!canBoost) return null;

  const label = t('live.boost.label');
  return (
    <>
      {variant === 'rail' ? (
        <div className="actionItem" {...pressable(press)} aria-haspopup="dialog">
          <div className="actionButton"><Icon name="rocket_launch" size={24} /></div>
          <span className="actionLabel">{label}</span>
        </div>
      ) : variant === 'overlay' ? (
        <button
          type="button"
          className="stream-boost-btn stream-boost-btn--overlay"
          onClick={press}
          title={t('live.boost.sendTo', { user: roomName.split('-')[0] })}
        >
          <Icon name="rocket_launch" size={16} /><span>{label}</span>
        </button>
      ) : (
        <DockTile icon="rocket_launch" label={label} className="stream-boost-btn" onClick={press} title={t('live.boost.send')} />
      )}

      {open && (
        <SendBoostDialog
          roomName={roomName}
          /* Show 3Speak's HiveAuth waiting overlay while the tx is pending, so a
             HiveAuth user knows to open their app and sign. No-op for other
             providers (the wrapper checks the current provider itself). */
          signWrapper={signBoost}
          // A room created before boosts were configurable has no block at all;
          // treat that as enabled with no minimum rather than refusing to open.
          boostConfig={boostConfig ?? { enabled: true, minBoostUsd: 0 }}
          labels={dialogLabels}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
