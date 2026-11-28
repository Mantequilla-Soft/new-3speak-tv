import { useCallback } from 'react';
import { spendPoints, walletSigner } from './pointsSpend';
import { pointsApiBase, notifyPointsChanged } from '../utils/pointsApi';
import { broadcastWithAioha } from '../hive-api/aioha';
import { useHangoutOptional } from '../context/HangoutContext';
import { useAppStore } from './store';

/**
 * Buying from the points shop (hangouts POST /points/shop/buy): Pro days,
 * cosmetics, an extra publish, a longer audio upload, a streak freeze, a
 * spotlight bid, a video request, and the rest. Every item goes through the
 * same spend flow as a points boost (lib/pointsSpend.js: a wallet signature
 * when the server may not sign, a pending burn followed until confirmed).
 *
 * Resolves { ok: true, order, balance } or { ok: false, code, message }.
 * `code` 'session' means no points session could be opened.
 */
export async function buyShopItem({ login, user, item, fields = {}, sign, onPending }) {
  const token = (await login(user, { interactive: false })) || (await login(user, { interactive: true }));
  if (!token) return { ok: false, code: 'session' };
  const api = pointsApiBase();
  const out = await spendPoints({
    apiBaseUrl: api,
    url: `${api}/points/shop/buy`,
    body: { item, ...fields },
    headers: () => ({ Authorization: `Bearer ${token}` }),
    sign: walletSigner(sign || ((ops) => broadcastWithAioha(ops, 'posting'))),
    onPending,
  });
  if (!out.ok) return out;
  notifyPointsChanged();
  return { ok: true, order: out.body?.order ?? null, balance: out.body?.balance };
}

/**
 * Signed-in GET/POST/PUT on the points server with the points session (the
 * shop's own lists: requests, the streak, cosmetics you wear). Resolves the
 * JSON body, or throws an Error with the server's message.
 */
export async function pointsSessionFetch({ login, user, path, method = 'GET', body }) {
  const token = (await login(user, { interactive: false })) || (await login(user, { interactive: true }));
  if (!token) throw Object.assign(new Error('session'), { code: 'session' });
  const res = await fetch(`${pointsApiBase()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json?.message || `Failed (${res.status})`), { code: json?.code, status: res.status });
  return json;
}

/**
 * `{ user, buy(item, fields, opts), call(path, opts), ready }` for the signed-in
 * account: buy() as buyShopItem, call() as pointsSessionFetch. `ready` is
 * false when nobody is signed in or there is no points session to open.
 */
export function useShopBuyer() {
  const user = useAppStore((s) => s.user);
  const hangout = useHangoutOptional();
  const login = hangout?.pointsLogin || hangout?.retryLogin;
  const buy = useCallback(
    (item, fields, opts = {}) => buyShopItem({ login, user, item, fields, ...opts }),
    [login, user],
  );
  const call = useCallback((path, opts = {}) => pointsSessionFetch({ login, user, path, ...opts }), [login, user]);
  return { user, buy, call, ready: !!user && !!login };
}

/** The message to show for a failed buy, or null when the user just cancelled the wallet. */
export function shopFailText(t, out) {
  if (out?.code === 'sign' && /cancel|reject|denied/i.test(out.message || '')) return null;
  if (out?.code === 'session') return t('ads.promote.pointsSignInFailed');
  if (out?.code === 'timeout') return t('wallet.points.send.pending');
  return out?.message || t('shop.failed');
}
