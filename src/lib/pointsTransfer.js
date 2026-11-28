import { spendPointsAs, walletSigner } from './pointsSpend';
import { notifyPointsChanged } from '../utils/pointsApi';

export const POINTS_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/;

/**
 * Send `amount` points to `to` (checker POST /points/transfer), as a points
 * tip on one of their posts when `post` ('<to>/<permlink>') is given, as
 * `user` (the session vouch, never a wallet prompt to prove who). `sign(ops)`
 * broadcasts the Magi transfer when the server may not sign it (a 428).
 * Resolves spendPoints()'s outcome, or { ok: false, code: 'session' } when the
 * session can't be proven.
 */
export async function sendPoints({ user, to, amount, post, sign, onPending }) {
  const outcome = await spendPointsAs({
    user,
    path: '/points/transfer',
    body: { to, amount, ...(post ? { post } : {}) },
    sign: walletSigner(sign),
    onPending,
  });
  if (outcome.ok) notifyPointsChanged();
  return outcome;
}
