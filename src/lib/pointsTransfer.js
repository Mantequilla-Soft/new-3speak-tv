import { spendPoints, walletSigner } from './pointsSpend';
import { pointsApiBase, notifyPointsChanged } from '../utils/pointsApi';

export const POINTS_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/;

/**
 * Send `amount` points to `to` (hangouts POST /points/transfer), as a points
 * tip on one of their posts when `post` ('<to>/<permlink>') is given.
 * `login(user, { interactive })` resolves a points session token (HangoutContext
 * pointsLogin): silently first, then with the wallet. `sign(ops)` broadcasts
 * the Magi transfer when the server may not sign it (a 428). Resolves
 * spendPoints()'s outcome, or { ok: false, code: 'session' } without a session.
 */
export async function sendPoints({ login, user, to, amount, post, sign, onPending }) {
  const token = (await login(user, { interactive: false })) || (await login(user, { interactive: true }));
  if (!token) return { ok: false, code: 'session' };
  const api = pointsApiBase();
  const outcome = await spendPoints({
    apiBaseUrl: api,
    url: `${api}/points/transfer`,
    body: { to, amount, ...(post ? { post } : {}) },
    headers: () => ({ Authorization: `Bearer ${token}` }),
    sign: walletSigner(sign),
    onPending,
  });
  if (outcome.ok) notifyPointsChanged();
  return outcome;
}
