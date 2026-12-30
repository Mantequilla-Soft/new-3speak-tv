/**
 * A request that spends 3Speak Points on the points server (the checker,
 * utils/pointsApi.js), for example promoting a video. Mirrors spendPoints()
 * of the hangouts React SDK (packages/sdk-react/src/lib/pointsSpend.ts),
 * which the SDK does not export.
 *
 * With 3Speak Points on Magi the server burns the points first and only then
 * does the thing, so besides "done" or an error it can answer:
 *
 *   428 { code: 'sign', op, txField? }  the server may not sign for this
 *                              account: the user's wallet signs `op` (a posting
 *                              key custom_json) and the same request goes again
 *                              with the txid in `txField` (default `burnTx`);
 *                              up to three rounds (approve, then pay).
 *   202 { pending, spendId }   the burn is not confirmed yet: poll
 *                              GET /points/spends/:id until it is.
 *
 * Servers without the token answer as before (200/201 or an error).
 *
 * Resolves { ok: true, body } or { ok: false, message, code } (code
 * 'insufficient' also carries `ready` and `waiting` when points are on their
 * way, see pointsWaitText). It never throws
 * for an HTTP answer; a network error on the first request does throw.
 */

import { pointsApiBase, pointsAuthHeaders, dayVouchBesides } from '../utils/pointsApi';
import { toastIn } from '../utils/toast';
import { t, formatNumber } from '../i18n';

const toast = toastIn('Wallet');

/** A spend still unanswered after this is on the slow path (Magi confirms it
 *  first, up to a minute): the fast path answers well within it. */
export const SLOW_SPEND_MS = 2500;
const SLOW_TOAST_ID = 'points-spend-slow';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The txid in what a broadcast resolved: a string (aioha) or { id } (dhive). */
function txidOf(result) {
  if (typeof result === 'string') return result;
  return result?.id || result?.tx_id || result?.trx_id || '';
}

/**
 * A wallet signer from a broadcast function `(ops) => { success, result }`,
 * e.g. `(ops) => broadcastWithAioha(ops, 'posting')`. Resolves the txid.
 */
export function walletSigner(broadcast) {
  if (typeof broadcast !== 'function') return undefined;
  return async (ops) => {
    const res = await broadcast(ops);
    const tx = res?.success ? txidOf(res.result) : '';
    if (!tx) throw new Error(res?.error || 'The wallet did not sign.');
    return tx;
  };
}

/**
 * @param {object} opts
 * @param {string} opts.apiBaseUrl  the points server, for GET /points/spends/:id
 * @param {string} opts.url         the spend route (POST)
 * @param {object} opts.body        its JSON body
 * @param {() => object} opts.headers  e.g. the session vouch (pointsAuthHeaders)
 * @param {(ops: any[]) => Promise<string>} [opts.sign]  signs and broadcasts, resolves the txid
 * @param {() => void} [opts.onPending]  the burn waits for Magi
 * @param {() => void} [opts.onSlow]  once: a request has gone SLOW_SPEND_MS
 *                                    unanswered, or the burn waits for Magi
 * @param {number} [opts.timeoutMs]  how long to follow a pending spend (10 minutes)
 * @param {number} [opts.pollMs]     between two looks (3 s)
 */
export async function spendPoints(opts) {
  const value = (v) => (typeof v === 'function' ? v() : v);
  let retried = null;
  const headers = () => retried || value(opts.headers) || {};
  // Following a pending spend is a read: `pollHeaders` when given (the day-long vouch).
  const pollHeaders = () => value(opts.pollHeaders) || headers();
  let slow = false;
  const markSlow = () => {
    if (slow) return;
    slow = true;
    opts.onSlow?.();
  };
  // Only the requests count, not the time the wallet takes to sign.
  const post = async (body) => {
    const timer = setTimeout(markSlow, SLOW_SPEND_MS);
    try {
      return await fetch(opts.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers() },
        body: JSON.stringify(body),
      });
    } finally {
      clearTimeout(timer);
    }
  };
  const read = (res) => res.json().catch(() => ({}));
  const text = (v, fallback) => (typeof v === 'string' && v ? v : fallback);

  let body = opts.body;
  let res = await post(body);
  let json = await read(res);
  // Refused as who it came from (401): once more with `retryHeaders`, when given (a
  // points server that does not take the spend vouch yet takes the day-long one).
  if (res.status === 401 && value(opts.retryHeaders)) {
    retried = value(opts.retryHeaders);
    res = await post(body);
    json = await read(res);
  }

  // A spend is one signature (`burnTx`). Paying a membership, a playlist or a
  // post with points is two (the token approve, then the pay): each 428 names
  // the field its txid goes in (`txField`), and the request goes again with
  // every txid so far. Same as the SDK's spendPoints (0.29).
  for (let round = 0; round < 3 && res.status === 428 && json?.code === 'sign' && Array.isArray(json.op); round += 1) {
    if (!opts.sign) return { ok: false, code: 'sign', message: text(json.message, 'Sign in with a wallet to spend points.') };
    let txid;
    try {
      txid = await opts.sign([json.op]);
    } catch (err) {
      return { ok: false, code: 'sign', message: text(err?.message, 'The wallet did not sign.') };
    }
    const field = typeof json.txField === 'string' && /^[a-zA-Z]{2,20}$/.test(json.txField) ? json.txField : 'burnTx';
    body = { ...body, [field]: txid };
    try {
      res = await post(body);
    } catch (err) {
      return { ok: false, code: 'network', message: text(err?.message, 'Could not reach the server.') };
    }
    json = await read(res);
  }

  if (res.status === 202 && json?.pending && typeof json.spendId === 'string') {
    markSlow();
    opts.onPending?.();
    const deadline = Date.now() + (opts.timeoutMs ?? 10 * 60_000);
    while (Date.now() < deadline) {
      await sleep(opts.pollMs ?? 3000);
      const s = await fetch(`${opts.apiBaseUrl}/points/spends/${encodeURIComponent(json.spendId)}`, { headers: pollHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (!s || s.status === 'sent') continue;
      if (s.status === 'ok') return { ok: true, body: s };
      return { ok: false, code: String(s.status), message: text(s.message, 'The spend did not go through.') };
    }
    return { ok: false, code: 'timeout', message: 'Still not confirmed. Check your points in a few minutes.' };
  }

  if (!res.ok) {
    return {
      ok: false,
      code: typeof json?.code === 'string' ? json.code : undefined,
      message: text(json?.message, `Failed (${res.status})`),
      ...(json?.code === 'insufficient' && json.unminted > 0 ? { ready: Number(json.onChain) || 0, waiting: Number(json.unminted) } : {}),
    };
  }
  return { ok: true, body: json || {} };
}

/**
 * Why a spend was refused although the balance covers it: points earned lately
 * count in the balance at once, but can be spent only when they are confirmed
 * (the refused spend asks the server to do that now). Null when nothing is on
 * its way, so the points really are too few.
 */
export function pointsWaitText(outcome) {
  if (outcome?.code !== 'insufficient' || !(outcome.waiting > 0)) return null;
  return t('wallet.points.notReady', { ready: formatNumber(outcome.ready || 0), waiting: formatNumber(outcome.waiting) });
}

/**
 * spendPoints() on the points server's route `path` as `user`, with the
 * session vouch (the wallet only signs a 428, or signs in once when this
 * browser holds no session for `user`, pointsAuthHeaders signIn). Resolves
 * spendPoints()'s outcome, or { ok: false, code: 'session' } when the session
 * can't be proven.
 */
export async function spendPointsAs({ user, path, body, sign, onPending }) {
  const auth = await pointsAuthHeaders(user, { signIn: true, spend: true });
  if (!auth) return { ok: false, code: 'session' };
  // The day-long vouch, when a spend vouch went: for following a pending spend
  // (a read), and for a points server that does not take the spend vouch yet.
  const day = await dayVouchBesides(user, auth);
  const api = pointsApiBase();
  // Owner 2026-12-02: on the slow path (Magi confirms first) say it can take
  // up to a minute, until the spend is through.
  let shown = false;
  try {
    return await spendPoints({
      apiBaseUrl: api,
      url: `${api}${path}`,
      body,
      headers: () => auth,
      pollHeaders: day || undefined,
      retryHeaders: day || undefined,
      sign,
      onPending,
      onSlow: () => {
        shown = true;
        toast.message(t('wallet.points.slow'), { id: SLOW_TOAST_ID, duration: Infinity });
      },
    });
  } finally {
    if (shown) toast.dismiss(SLOW_TOAST_ID);
  }
}
