// Spending 3Speak Points on the points server (src/lib/pointsSpend.js): done at
// once, a 428 the wallet signs and the request goes again with burnTx, a 202
// followed on GET /points/spends/:id, and errors as { ok: false, message, code }.
import { describe, it, expect, vi, afterEach } from 'vitest'

// The session vouch (utils/pointsApi.js pointsAuthHeaders reads it).
const vouch = vi.hoisted(() => ({ fn: async (user) => ({ user, signature: 'SIG', timestamp: 7 }) }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: (...a) => vouch.fn(...a), forgetFailedVouch: () => {} }))
// A wallet sign-in (hive-api/aioha establishWalletSession), when no vouch could be had.
const wallet = vi.hoisted(() => ({ signIn: vi.fn(async () => false) }))
vi.mock('../../../src/hive-api/aioha', () => ({ establishWalletSession: (...a) => wallet.signIn(...a) }))
// The 15-minute spend vouch from our API (lib/sessionVouch.js): none unless a test gives one.
const spendVouch = vi.hoisted(() => ({ fn: async () => null }))
vi.mock('../../../src/lib/sessionVouch', () => ({ fetchSessionVouch: (...a) => spendVouch.fn(...a) }))
// The "can take up to a minute" note on the slow path (owner 2026-12-02).
const toasts = vi.hoisted(() => ({ message: vi.fn(), dismiss: vi.fn() }))
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => toasts }))

import { pointsWaitText, spendPoints, spendPointsAs, walletSigner, SLOW_SPEND_MS } from '../../../src/lib/pointsSpend.js'

const API = 'https://live.example'
const answer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function fetchQueue(...answers) {
  const f = vi.fn(async () => {
    const next = answers.shift()
    if (!next) throw new Error('no more answers')
    return next
  })
  vi.stubGlobal('fetch', f)
  return f
}

const spend = (extra = {}) => spendPoints({
  apiBaseUrl: API,
  url: `${API}/points/promote`,
  body: { author: 'badadib', permlink: 'abc', days: 2 },
  headers: () => ({ Authorization: 'Bearer tok' }),
  pollMs: 1,
  ...extra,
})

describe('spendPoints', () => {
  it('posts the body with the session token and returns what the server said', async () => {
    const f = fetchQueue(answer(201, { promotedUntil: '2026-12-01T00:00:00Z', balance: 100 }))
    const out = await spend()
    expect(out).toEqual({ ok: true, body: { promotedUntil: '2026-12-01T00:00:00Z', balance: 100 } })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe(`${API}/points/promote`)
    expect(init.method).toBe('POST')
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' })
    expect(JSON.parse(init.body)).toEqual({ author: 'badadib', permlink: 'abc', days: 2 })
  })

  it('a 428 has the wallet sign the op, then sends the same request with burnTx', async () => {
    const op = ['custom_json', { id: 'magi', required_posting_auths: ['badadib'], json: '{}' }]
    const f = fetchQueue(answer(428, { code: 'sign', op }), answer(201, { promotedUntil: 'x' }))
    const sign = vi.fn(async () => 'tx123')
    const out = await spend({ sign })
    expect(sign).toHaveBeenCalledWith([op])
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ author: 'badadib', permlink: 'abc', days: 2, burnTx: 'tx123' })
    expect(out).toEqual({ ok: true, body: { promotedUntil: 'x' } })
  })

  it('two 428s (approve, then pay) put each txid in the field the server names', async () => {
    const approve = ['custom_json', { id: 'vsc.call', json: '{"action":"approve"}' }]
    const pay = ['custom_json', { id: 'vsc.call', json: '{"action":"pay_offer"}' }]
    const f = fetchQueue(
      answer(428, { code: 'sign', op: approve, txField: 'approveTx', step: 'approve' }),
      answer(428, { code: 'sign', op: pay, txField: 'payTx', step: 'pay' }),
      answer(201, { payment: { kind: 'join' }, balance: 5 }),
    )
    const sign = vi.fn().mockResolvedValueOnce('txA').mockResolvedValueOnce('txB')
    const out = await spend({ sign })
    expect(sign.mock.calls).toEqual([[[approve]], [[pay]]])
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ author: 'badadib', permlink: 'abc', days: 2, approveTx: 'txA' })
    expect(JSON.parse(f.mock.calls[2][1].body)).toEqual({ author: 'badadib', permlink: 'abc', days: 2, approveTx: 'txA', payTx: 'txB' })
    expect(out).toEqual({ ok: true, body: { payment: { kind: 'join' }, balance: 5 } })
  })

  it('a 428 without a signer, or a wallet that refuses, is a sign error', async () => {
    fetchQueue(answer(428, { code: 'sign', op: ['custom_json', {}], message: 'Sign it.' }))
    expect(await spend()).toEqual({ ok: false, code: 'sign', message: 'Sign it.' })
    fetchQueue(answer(428, { code: 'sign', op: ['custom_json', {}] }))
    const out = await spend({ sign: async () => { throw new Error('User cancelled') } })
    expect(out).toEqual({ ok: false, code: 'sign', message: 'User cancelled' })
  })

  it('a 202 is followed until the spend is ok, skipping "sent" and failed looks', async () => {
    const f = fetchQueue(
      answer(202, { pending: true, spendId: 'sp/1' }),
      answer(500, {}),
      answer(200, { status: 'sent' }),
      answer(200, { status: 'ok', promotedUntil: 'until' }),
    )
    const onPending = vi.fn()
    const out = await spend({ onPending })
    expect(onPending).toHaveBeenCalledTimes(1)
    expect(out).toEqual({ ok: true, body: { status: 'ok', promotedUntil: 'until' } })
    expect(f.mock.calls[1][0]).toBe(`${API}/points/spends/sp%2F1`)
    expect(f.mock.calls[1][1].headers).toEqual({ Authorization: 'Bearer tok' })
  })

  it('a pending spend that fails or never confirms says so', async () => {
    fetchQueue(answer(202, { pending: true, spendId: 's1' }), answer(200, { status: 'failed', message: 'Your points are back.' }))
    expect(await spend()).toEqual({ ok: false, code: 'failed', message: 'Your points are back.' })
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.endsWith('/points/promote') ? answer(202, { pending: true, spendId: 's2' }) : answer(200, { status: 'sent' }))))
    const out = await spend({ timeoutMs: 20 })
    expect(out.ok).toBe(false)
    expect(out.code).toBe('timeout')
  })

  it('an error answer keeps its code and message, or names the status', async () => {
    fetchQueue(answer(409, { code: 'insufficient', message: 'Not enough points.' }))
    expect(await spend()).toEqual({ ok: false, code: 'insufficient', message: 'Not enough points.' })
    fetchQueue({ ok: false, status: 503, json: async () => { throw new Error('not json') } })
    expect(await spend()).toEqual({ ok: false, code: undefined, message: 'Failed (503)' })
  })
})

describe('the slow path (onSlow)', () => {
  afterEach(() => { vi.useRealTimers() })
  // A fetch that answers after `ms` (fake timers).
  const lateAnswer = (ms, res) => new Promise((r) => setTimeout(() => r(res), ms))

  it('a quick answer is not slow', async () => {
    fetchQueue(answer(201, { balance: 1 }))
    const onSlow = vi.fn()
    await spend({ onSlow })
    expect(onSlow).not.toHaveBeenCalled()
  })

  it('a request unanswered after SLOW_SPEND_MS is slow, once', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => lateAnswer(SLOW_SPEND_MS + 5000, answer(201, { balance: 1 }))))
    const onSlow = vi.fn()
    const p = spend({ onSlow })
    await vi.advanceTimersByTimeAsync(SLOW_SPEND_MS - 1)
    expect(onSlow).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6000)
    await expect(p).resolves.toEqual({ ok: true, body: { balance: 1 } })
    expect(onSlow).toHaveBeenCalledTimes(1)
  })

  it('the time the wallet takes to sign does not count', async () => {
    vi.useFakeTimers()
    const op = ['custom_json', { id: 'magi', json: '{}' }]
    fetchQueue(answer(428, { code: 'sign', op }), answer(201, { ok: 1 }))
    const sign = () => lateAnswer(SLOW_SPEND_MS * 4, 'tx1')
    const onSlow = vi.fn()
    const p = spend({ sign, onSlow })
    await vi.advanceTimersByTimeAsync(SLOW_SPEND_MS * 5)
    await p
    expect(onSlow).not.toHaveBeenCalled()
  })

  it('a 202 (the burn waits for Magi) is slow at once', async () => {
    fetchQueue(answer(202, { pending: true, spendId: 'sp1' }), answer(200, { status: 'ok' }))
    const onSlow = vi.fn()
    const onPending = vi.fn()
    await spend({ onSlow, onPending })
    expect(onSlow).toHaveBeenCalledTimes(1)
    expect(onPending).toHaveBeenCalledTimes(1)
  })

  it('spendPointsAs shows "This can take up to a minute." while slow and takes it away when done', async () => {
    toasts.message.mockClear(); toasts.dismiss.mockClear()
    fetchQueue(answer(202, { pending: true, spendId: 'sp1' }), answer(200, { status: 'ok' }))
    const out = await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: { to: 'tibfox', amount: 5 } })
    expect(out.ok).toBe(true)
    expect(toasts.message).toHaveBeenCalledTimes(1)
    expect(toasts.message.mock.calls[0][0]).toBe('This can take up to a minute.')
    expect(toasts.dismiss).toHaveBeenCalledWith(toasts.message.mock.calls[0][1].id)
  })

  it('spendPointsAs shows nothing for a quick spend', async () => {
    toasts.message.mockClear(); toasts.dismiss.mockClear()
    fetchQueue(answer(201, { balance: 3 }))
    await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: { to: 'tibfox', amount: 5 } })
    expect(toasts.message).not.toHaveBeenCalled()
    expect(toasts.dismiss).not.toHaveBeenCalled()
  })
})

describe('walletSigner', () => {
  it('resolves the txid from an aioha string or a dhive { id }', async () => {
    expect(await walletSigner(async () => ({ success: true, result: 'abc' }))([])).toBe('abc')
    expect(await walletSigner(async () => ({ success: true, result: { id: 'def' } }))([])).toBe('def')
  })

  it('throws when nothing was signed, and is undefined without a broadcast', async () => {
    await expect(walletSigner(async () => ({ success: false, error: 'Rejected' }))([])).rejects.toThrow('Rejected')
    await expect(walletSigner(async () => ({ success: true }))([])).rejects.toThrow('The wallet did not sign.')
    expect(walletSigner(undefined)).toBeUndefined()
  })
})

describe('spendPointsAs', () => {
  const AUTH = { 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' }
  afterEach(() => { vi.unstubAllEnvs(); vouch.fn = async (user) => ({ user, signature: 'SIG', timestamp: 7 }) })

  it('posts to the points server as the user, with the vouch headers on the spend and on its poll', async () => {
    vi.stubEnv('VITE_POINTS_API_URL', 'https://points.test/')
    const f = fetchQueue(answer(202, { pending: true, spendId: 's 1' }), answer(200, { status: 'ok', promotedUntil: 'x' }))
    const out = await spendPointsAs({ user: 'badadib', path: '/points/promote', body: { days: 1 } })
    expect(out).toEqual({ ok: true, body: { status: 'ok', promotedUntil: 'x' } })
    expect(f.mock.calls[0][0]).toBe('https://points.test/points/promote')
    expect(f.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', ...AUTH })
    expect(f.mock.calls[1][0]).toBe('https://points.test/points/spends/s%201')
    expect(f.mock.calls[1][1].headers).toEqual(AUTH)
  }, 10000)

  it('without a vouch and no wallet sign-in: code session, nothing sent', async () => {
    vouch.fn = async () => null
    wallet.signIn.mockClear()
    const f = fetchQueue()
    expect(await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: {} })).toEqual({ ok: false, code: 'session' })
    expect(wallet.signIn).toHaveBeenCalledWith('badadib')
    expect(await spendPointsAs({ user: '', path: '/points/transfer', body: {} })).toEqual({ ok: false, code: 'session' })
    expect(f).not.toHaveBeenCalled()
  })

  it('sends the spend vouch when our API gives one, never the day-long vouch', async () => {
    const asked = []
    spendVouch.fn = async (action, user, opts) => { asked.push([action, user, opts]); return { user, signature: 'SPEND', timestamp: 9 } }
    vouch.fn = vi.fn(async () => { throw new Error('the day-long vouch was asked for') })
    const f = fetchQueue(answer(200, { balance: 1 }))
    const out = await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: { to: 'tibfox', amount: 5 } })
    expect(out).toEqual({ ok: true, body: { balance: 1 } })
    expect(asked).toEqual([['spend', 'badadib', { named: true }]])
    expect(f.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', 'X-Points-User': 'badadib', 'X-Points-Signature': 'SPEND', 'X-Points-Timestamp': '9' })
    spendVouch.fn = async () => null
  })

  it('a points server that refuses the spend vouch (401) gets the spend once more with the day-long vouch', async () => {
    spendVouch.fn = async (action, user) => ({ user, signature: 'SPEND', timestamp: 9 })
    vouch.fn = async (user) => ({ user, signature: 'SIG', timestamp: 7 })
    const f = fetchQueue(answer(401, { message: 'Who are you?' }), answer(200, { balance: 4 }))
    expect(await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: { to: 'tibfox', amount: 1 } })).toEqual({ ok: true, body: { balance: 4 } })
    expect(f.mock.calls.map((c) => c[1].headers['X-Points-Signature'])).toEqual(['SPEND', 'SIG'])
    expect(f.mock.calls[1][1].body).toBe(f.mock.calls[0][1].body)
    spendVouch.fn = async () => null
  })

  it('a pending spend is followed with the day-long vouch (a read)', async () => {
    spendVouch.fn = async (action, user) => ({ user, signature: 'SPEND', timestamp: 9 })
    vouch.fn = async (user) => ({ user, signature: 'SIG', timestamp: 7 })
    const f = fetchQueue(answer(202, { pending: true, spendId: 's1' }), answer(200, { status: 'ok', balance: 5 }))
    expect(await spendPointsAs({ user: 'badadib', path: '/points/shop/buy', body: { item: 'x' } })).toEqual({ ok: true, body: { status: 'ok', balance: 5 } })
    expect(f.mock.calls[0][1].headers['X-Points-Signature']).toBe('SPEND')
    expect(f.mock.calls[1][0]).toMatch(/\/points\/spends\/s1$/)
    expect(f.mock.calls[1][1].headers['X-Points-Signature']).toBe('SIG')
    spendVouch.fn = async () => null
  }, 10000)

  it('sent with the day-long vouch already, a 401 is the answer (code spend_proof)', async () => {
    vouch.fn = async (user) => ({ user, signature: 'SIG', timestamp: 7 })
    const f = fetchQueue(answer(401, { message: 'Please confirm it is you again.', code: 'spend_proof' }))
    expect(await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: {} }))
      .toEqual({ ok: false, code: 'spend_proof', message: 'Please confirm it is you again.' })
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('no server session: the wallet signs in once, then the spend vouch goes', async () => {
    let session = false
    spendVouch.fn = async (action, user) => (session ? { user, signature: 'SPEND', timestamp: 9 } : null)
    vouch.fn = async () => null
    wallet.signIn.mockClear()
    wallet.signIn.mockImplementationOnce(async () => { session = true; return true })
    const f = fetchQueue(answer(200, { balance: 2 }))
    expect(await spendPointsAs({ user: 'badadib', path: '/points/shop/buy', body: { item: 'x' } })).toEqual({ ok: true, body: { balance: 2 } })
    expect(wallet.signIn).toHaveBeenCalledTimes(1)
    expect(f.mock.calls[0][1].headers['X-Points-Signature']).toBe('SPEND')
    spendVouch.fn = async () => null
  })

  it('without a vouch, the wallet signs in once and the spend goes through as that user', async () => {
    let session = false
    vouch.fn = async (user) => (session ? { user, signature: 'SIG', timestamp: 7 } : null)
    wallet.signIn.mockImplementationOnce(async () => { session = true; return true })
    const f = fetchQueue(answer(200, { balance: 3311 }))
    const out = await spendPointsAs({ user: 'badadib', path: '/points/transfer', body: { to: 'tibfox', amount: 1000 } })
    expect(out).toEqual({ ok: true, body: { balance: 3311 } })
    expect(wallet.signIn).toHaveBeenCalledWith('badadib')
    expect(f.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', ...AUTH })
  })
})

describe('points in the balance that are not confirmed yet', () => {
  it('a refusal carries both numbers, and the text names them', async () => {
    fetchQueue(answer(400, { code: 'insufficient', message: 'You have 228 points ready to spend.', onChain: 228, unminted: 5644 }))
    const out = await spend()
    expect(out).toMatchObject({ ok: false, code: 'insufficient', ready: 228, waiting: 5644 })
    expect(pointsWaitText(out)).toBe('You can spend 228 points right now. 5,644 more are still being confirmed. Try again in a minute or two.')
  })

  it('says nothing when the points really are too few, or it failed for another reason', async () => {
    fetchQueue(answer(400, { code: 'insufficient', message: 'You do not have that many points.', onChain: 10, unminted: 0 }))
    expect(pointsWaitText(await spend())).toBeNull()
    expect(pointsWaitText({ ok: false, code: 'failed', waiting: 5 })).toBeNull()
  })
})
