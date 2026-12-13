import { useCallback } from 'react';
import { spendPointsAs, walletSigner } from './pointsSpend';
import { notifyPointsChanged, pointsAuthedFetch } from '../utils/pointsApi';
import { broadcastWithAioha } from '../hive-api/aioha';
import { useAppStore } from './store';

/**
 * Buying from the points shop (checker POST /points/shop/buy): Pro days,
 * cosmetics, an extra publish, a longer audio upload, a streak freeze, a
 * spotlight bid, a video request, and the rest. Every item goes through the
 * same spend flow as a points boost (lib/pointsSpend.js: a wallet signature
 * when the server may not sign, a pending burn followed until confirmed).
 *
 * Resolves { ok: true, order, balance } or { ok: false, code, message }.
 * `code` 'session' means the session vouch could not be had.
 */
export async function buyShopItem({ user, item, fields = {}, sign, onPending }) {
  const out = await spendPointsAs({
    user,
    path: '/points/shop/buy',
    body: { item, ...fields },
    sign: walletSigner(sign || ((ops) => broadcastWithAioha(ops, 'posting'))),
    onPending,
  });
  if (!out.ok) return out;
  notifyPointsChanged();
  return { ok: true, order: out.body?.order ?? null, balance: out.body?.balance };
}

/**
 * Signed-in GET/POST/PUT on the points server as `user` (the shop's own lists:
 * requests, the streak, cosmetics you wear). Resolves the JSON body, or throws
 * an Error with the server's message.
 */
export function pointsSessionFetch({ user, path, method = 'GET', body, signIn = false, spend = false }) {
  return pointsAuthedFetch({ user, path, method, body, signIn, spend });
}

/**
 * `{ user, buy(item, fields, opts), call(path, opts), ready }` for the signed-in
 * account: buy() as buyShopItem, call() as pointsSessionFetch. `ready` is
 * false when nobody is signed in.
 */
export function useShopBuyer() {
  const user = useAppStore((s) => s.user);
  const buy = useCallback(
    (item, fields, opts = {}) => buyShopItem({ user, item, fields, ...opts }),
    [user],
  );
  const call = useCallback((path, opts = {}) => pointsSessionFetch({ user, path, ...opts }), [user]);
  return { user, buy, call, ready: !!user };
}

/** The message to show for a failed buy, or null when the user just cancelled the wallet. */
export function shopFailText(t, out) {
  if (out?.code === 'sign' && /cancel|reject|denied/i.test(out.message || '')) return null;
  if (out?.code === 'session') return t('ads.promote.pointsSignInFailed');
  if (out?.code === 'timeout') return t('wallet.points.send.pending');
  return out?.message || t('shop.failed');
}
