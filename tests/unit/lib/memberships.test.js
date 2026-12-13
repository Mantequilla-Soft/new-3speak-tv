// Channel memberships, the client side (src/lib/memberships.js): the shapes sent
// to the subs contract and the checker, the batched member looks, the signed PUT,
// and the points route's answers. Network and wallet are stand-ins.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'node:crypto'

vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule({
  KeyTypes: { Posting: 'posting', Active: 'active' },
  getCurrentProvider: vi.fn(() => 'hivesigner'),
}))
vi.mock('../../../src/utils/vscContract', () => ({
  IS_VSC_TESTNET: false,
  callSubsContract: vi.fn(async () => ({ success: true, result: 'tx1' })),
  pollTxStatus: vi.fn(async () => ({ status: 'success', result: 'offer created with ID: 7' })),
  buildTransferIntent: vi.fn((limit, token) => ({ type: 'transfer.allow', args: { limit, token } })),
  getVscBalance: vi.fn(async () => ({ hive: 0, hbd: 2 })),
  depositAndCallContract: vi.fn(async () => ({ success: true, result: 'tx2' })),
}))

// The session vouch the points server reads (utils/pointsApi.js pointsAuthHeaders).
const vouch = vi.hoisted(() => ({ fn: null }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: (...a) => vouch.fn(...a) }))
// The 15-minute spend vouch from our API (lib/sessionVouch.js), asked for before a spend.
const spendVouch = vi.hoisted(() => ({ fn: null }))
vi.mock('../../../src/lib/sessionVouch', () => ({ fetchSessionVouch: (...a) => spendVouch.fn(...a) }))

const M = await import('../../../src/lib/memberships.js')
const vsc = await import('../../../src/utils/vscContract')

const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

beforeEach(() => {
  M.forgetMemberships()
  vi.unstubAllGlobals()
  vouch.fn = vi.fn(async (user) => ({ user, signature: 'SIG', timestamp: 7 }))
  spendVouch.fn = vi.fn(async () => null)
})

describe('assets and prices', () => {
  it('maps 3SP to the token contract and back', () => {
    expect(M.contractAsset('3sp')).toBe('token:vsc1BjSH1ed6mATyc9gCeJSuHW9PERd2x1Bv7p')
    expect(M.contractAsset('hbd')).toBe('hbd')
    expect(M.uiAsset('token:vsc1abc')).toBe('3sp')
    expect(M.uiAsset('HIVE')).toBe('hive')
    expect(M.uiAsset('doge')).toBeNull()
    expect(M.assetLabel('token:x')).toBe('3SP')
  })

  it('writes 3 decimals for HIVE/HBD and whole units for 3SP', () => {
    expect(M.contractPrice('hbd', '5')).toBe('5.000')
    expect(M.contractPrice('hive', 0.0005)).toBeNull()
    expect(M.contractPrice('3sp', '500')).toBe('500')
    expect(M.contractPrice('3sp', '1.5')).toBeNull()
    expect(M.contractPrice('hbd', '-1')).toBeNull()
  })

  it('builds create_offer payloads the contract parses', () => {
    expect(M.buildOfferPayload({
      name: 'Membership of @badadib', description: 'Channel membership on 3Speak', asset: 'hbd',
      intervals: [{ interval: 'monthly', price: 5 }, { interval: 'yearly', price: 50 }],
    })).toBe('Membership of @badadib|subscription|monthly=5.000,yearly=50.000|hbd|Channel membership on 3Speak')
    expect(M.buildOfferPayload({ name: 'Playlist: a|b', description: 'x', asset: '3sp', oneTimePrice: 200 }))
      .toBe('Playlist: a b|one_time|200|token:vsc1BjSH1ed6mATyc9gCeJSuHW9PERd2x1Bv7p|x')
    expect(() => M.buildOfferPayload({ name: 'n', description: 'd', asset: '3sp', intervals: [{ interval: 'monthly', price: 1.5 }] })).toThrow()
    expect(() => M.buildOfferPayload({ name: 'n', description: 'd', asset: 'hbd', intervals: [] })).toThrow()
  })

  it('reads the new offer id from the contract answer', () => {
    expect(M.parseOfferId('offer created with ID: 12')).toBe(12)
    expect(M.parseOfferId('nope')).toBeNull()
  })

  it('createOffer signs create_offer with the active key and resolves the id', async () => {
    const id = await M.createOffer({ name: 'n', description: 'd', asset: 'hive', intervals: [{ interval: 'monthly', price: 1 }] })
    expect(id).toBe(7)
    expect(vsc.callSubsContract).toHaveBeenCalledWith('create_offer', 'n|subscription|monthly=1.000|hive|d', [], 'active')
  })

  it('payOfferNative deposits only the gap, in the same signature', async () => {
    await M.payOfferNative({ user: 'badadib', offerId: 3, interval: 'monthly', price: 5, asset: 'hbd' })
    expect(vsc.depositAndCallContract).toHaveBeenCalledWith('3.000', 'hbd', 'badadib', 'pay_offer', '3|monthly', [{ type: 'transfer.allow', args: { limit: '5.000', token: 'hbd' } }])
    vsc.callSubsContract.mockClear()
    await M.payOfferNative({ user: 'badadib', offerId: 9, interval: null, price: 1, asset: 'hbd' })
    expect(vsc.callSubsContract).toHaveBeenCalledWith('pay_offer', '9', [{ type: 'transfer.allow', args: { limit: '1.000', token: 'hbd' } }], 'active')
  })
})

describe('settings', () => {
  it('normalizes what the checker returns', () => {
    const s = M.normalizeSettings({
      enabled: true, color: '#FF0055', badgeName: 'Fox Den', shopDiscountPct: 80,
      offers: [{ offerId: 4, asset: 'token:vsc1x', intervals: [{ interval: 'monthly', price: 500 }, { interval: 'hourly', price: 1 }] }],
      perks: { wall: true }, paidPlaylists: [{ playlistId: 'p1', offerId: 9, asset: 'hbd', price: 3 }],
    }, 'badadib')
    expect(s).toMatchObject({ channel: 'badadib', enabled: true, color: '#ff0055', shopDiscountPct: 50 })
    expect(s.offers).toEqual([{ offerId: 4, asset: '3sp', intervals: [{ interval: 'monthly', price: 500 }] }])
    expect(s.perks).toEqual({ chatOnly: false, earlyAccess: false, polls: false, stories: false, emotes: false, newMemberAlert: false, wall: true })
    expect(s.paidPlaylists).toHaveLength(1)
    expect(M.offersMemberships(s)).toBe(true)
    expect(M.offersMemberships({ ...s, enabled: false })).toBe(false)
  })

  it('validates and builds the body the checker stores', () => {
    const s = M.normalizeSettings({ enabled: true, offers: [] })
    expect(M.validateSettings(s)).toContain('memberships.studio.errors.noOffer')
    expect(M.validateSettings({ ...s, enabled: false, badgeName: 'x'.repeat(30) })).toContain('memberships.studio.errors.badgeName')
    const body = M.settingsBody({ ...s, offers: [{ offerId: 5, asset: '3sp', intervals: [{ interval: 'yearly', price: 5000 }] }], badgeName: ' ' })
    expect(body.offers[0].asset).toMatch(/^token:/)
    expect(body.badgeName).toBe('Member')
    expect(Object.keys(body).sort()).toEqual(['badgeName', 'color', 'enabled', 'offers', 'perks', 'shopDiscountPct'])
  })

  it('reads settings, and a 404 (feature off) as none', async () => {
    const fetch = vi.fn(async () => json({ success: true, enabled: true, offers: [{ offerId: 1, asset: 'hbd', intervals: [{ interval: 'monthly', price: 2 }] }], paidPlaylists: [] }))
    vi.stubGlobal('fetch', fetch)
    expect((await M.fetchMembershipSettings('BadAdib')).enabled).toBe(true)
    expect(fetch.mock.calls[0][0]).toMatch(/\/memberships\/badadib$/)
    await M.fetchMembershipSettings('badadib')
    expect(fetch).toHaveBeenCalledTimes(1) // cached a minute
    M.forgetMemberships()
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, error: 'memberships are not enabled' }, 404)))
    expect(await M.fetchMembershipSettings('badadib')).toBeNull()
  })

  it('reads a wall that is switched off as empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: true, wall: false, members: [] })))
    expect(await M.fetchMembersWall('badadib')).toEqual([])
  })
})

describe('member looks', () => {
  it('asks once for a whole thread, and only for names it has not seen', async () => {
    const fetch = vi.fn(async (url) => {
      const users = new URL(url).searchParams.get('users').split(',')
      return json({ success: true, users: Object.fromEntries(users.filter((u) => u !== 'nobody').map((u) => [u, { color: '#123456', badgeName: 'Den', months: 2 }])) })
    })
    vi.stubGlobal('fetch', fetch)
    const a = await M.fetchMemberLooks('badadib', ['alice', 'BOB', 'alice', 'nobody', 'not a name'])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('users')).toBe('alice,bob,nobody')
    expect(a).toEqual({ alice: { color: '#123456', badgeName: 'Den', months: 2 }, bob: { color: '#123456', badgeName: 'Den', months: 2 } })
    const b = await M.fetchMemberLooks('badadib', ['alice', 'nobody', 'carol'])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(new URL(fetch.mock.calls[1][0]).searchParams.get('users')).toBe('carol')
    expect(Object.keys(b).sort()).toEqual(['alice', 'carol'])
  })

  it('splits more than 100 names into requests of 100 and shares one in flight', async () => {
    const fetch = vi.fn(async () => json({ success: true, users: {} }))
    vi.stubGlobal('fetch', fetch)
    const names = Array.from({ length: 150 }, (_, i) => `user${i}`)
    await Promise.all([M.fetchMemberLooks('badadib', names), M.fetchMemberLooks('badadib', names.slice(0, 10))])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('users').split(',')).toHaveLength(100)
  })

  it('the member colour wins over a bought one', () => {
    expect(M.pickNameColor({ color: '#111111' }, { color: '#f5b400' })).toBe('#111111')
    expect(M.pickNameColor(null, { color: '#f5b400' })).toBe('#f5b400')
    expect(M.pickNameColor(null, {})).toBeNull()
  })
})

describe('signed saves', () => {
  it('canonical JSON sorts keys, so the hash matches the checker', () => {
    expect(M.canonicalJson({ b: 1, a: [{ d: 2, c: undefined }], e: 'x' })).toBe('{"a":[{"d":2}],"b":1,"e":"x"}')
    expect(M.membershipMessage({ kind: 'post', channel: 'badadib', hash: 'ab', timestamp: 5 })).toBe('3speak-memberships|post|badadib|ab|5')
  })

  it('signs through the preview API, then PUTs the same object', async () => {
    const fetch = vi.fn(async (url) => (String(url).includes('/memberships/sign')
      ? json({ success: true, signature: 'SIG', timestamp: 111, username: 'badadib' })
      : json({ success: true })))
    vi.stubGlobal('fetch', fetch)
    const s = M.normalizeSettings({ enabled: true, offers: [{ offerId: 2, asset: 'hbd', intervals: [{ interval: 'monthly', price: 5 }] }] }, 'badadib')
    await M.saveMembershipSettings('badadib', s)
    const [signUrl, signInit] = fetch.mock.calls[0]
    expect(signUrl).toMatch(/\/memberships\/sign$/)
    const signBody = JSON.parse(signInit.body)
    expect(signBody).toMatchObject({ kind: 'settings', username: 'badadib' })
    const [putUrl, putInit] = fetch.mock.calls[1]
    expect(putUrl).toMatch(/\/memberships\/badadib\/settings$/)
    expect(putInit.method).toBe('PUT')
    const put = JSON.parse(putInit.body)
    expect(put).toEqual({ settings: signBody.body, signature: 'SIG', timestamp: 111 })
    // What the checker would hash is the same bytes either way.
    const h = createHash('sha256').update(M.canonicalJson(put.settings)).digest('hex')
    expect(h).toBe(await M.sha256Hex(M.canonicalJson(signBody.body)))
  })

  it('a non-Pro creator gets the Pro message', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).includes('/memberships/sign')
      ? json({ success: true, signature: 'S', timestamp: 1, username: 'badadib' })
      : json({ success: false, error: 'pro_required' }, 403))))
    await expect(M.saveMembershipSettings('badadib', M.normalizeSettings({}, 'badadib'))).rejects.toMatchObject({ code: 'pro_required' })
  })

  it('a paid playlist and a paid post carry the checker fields', async () => {
    const fetch = vi.fn(async (url) => (String(url).includes('/memberships/sign')
      ? json({ success: true, signature: 'S', timestamp: 1, username: 'badadib' })
      : json({ success: true })))
    vi.stubGlobal('fetch', fetch)
    await M.savePaidPlaylist('badadib', 'pl_1', { offerId: 20, asset: 'hbd', price: 3 })
    expect(JSON.parse(fetch.mock.calls[1][1].body).playlist).toEqual({ playlistId: 'pl_1', offerId: 20, asset: 'hbd', price: 3, enabled: true })
    await M.savePaidPost('badadib', 'my-video', { offerId: 21, asset: '3sp', price: 100, enabled: false })
    expect(fetch.mock.calls[2][1].body).toContain('"kind":"post"')
    expect(fetch.mock.calls[3][0]).toMatch(/\/memberships\/badadib\/posts\/my-video$/)
    expect(JSON.parse(fetch.mock.calls[3][1].body).post).toEqual({ permlink: 'my-video', offerId: 21, asset: 'token:vsc1BjSH1ed6mATyc9gCeJSuHW9PERd2x1Bv7p', price: 100, enabled: false })
  })

  it('reads whether a post can be unlocked once', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: true, oneTime: true, offerId: 8, asset: 'hive', price: 2 })))
    expect(await M.fetchPaidPost('badadib', 'v')).toEqual({ oneTime: true, offerId: 8, asset: 'hive', price: 2 })
    M.forgetMemberships()
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: true, oneTime: false })))
    expect(await M.fetchPaidPost('badadib', 'v')).toEqual({ oneTime: false })
  })
})

describe('points and early access', () => {
  it('a 409 token_required becomes the clear message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ code: 'token_required', message: 'token off' }, 409)))
    const out = await M.joinWithPoints({ user: 'badadib', channel: 'someone', offerId: 3, interval: 'monthly' })
    expect(out).toMatchObject({ ok: false, code: 'token_required' })
    expect(M.payFailText(out)).toBe('Paying with 3Speak Points opens soon. Use HBD or HIVE for now.')
    expect(M.payFailText({ code: 'sign', message: 'User cancelled' })).toBeNull()
  })

  it('posts the join and the post unlock to the points routes', async () => {
    const fetch = vi.fn(async () => json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    expect((await M.joinWithPoints({ user: 'badadib', channel: 'Creator', offerId: '3', interval: 'yearly' })).ok).toBe(true)
    expect(fetch.mock.calls[0][0]).toMatch(/\/points\/memberships\/join$/)
    // As the signed-in account, with the session vouch (no points session).
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' })
    expect(vouch.fn).toHaveBeenCalledWith('badadib')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ channel: 'creator', offerId: 3, interval: 'yearly' })
    await M.buyPostWithPoints({ user: 'badadib', author: 'creator', permlink: 'v1' })
    expect(fetch.mock.calls[1][0]).toMatch(/\/points\/posts\/buy$/)
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ author: 'creator', permlink: 'v1' })
  })

  it('pays with the spend vouch when our API gives one', async () => {
    spendVouch.fn = vi.fn(async (action, user) => ({ user, signature: 'SPEND', timestamp: 9 }))
    const fetch = vi.fn(async () => json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    expect((await M.joinWithPoints({ user: 'badadib', channel: 'c', offerId: 1, interval: 'monthly' })).ok).toBe(true)
    expect(spendVouch.fn).toHaveBeenCalledWith('spend', 'badadib', { named: true })
    expect(fetch.mock.calls[0][1].headers).toMatchObject({ 'X-Points-User': 'badadib', 'X-Points-Signature': 'SPEND', 'X-Points-Timestamp': '9' })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('no session vouch is its own answer, and asks the points server nothing', async () => {
    vouch.fn = vi.fn(async () => null)
    const fetch = vi.fn(async () => json({ ok: true }))
    vi.stubGlobal('fetch', fetch)
    const out = await M.joinWithPoints({ user: 'badadib', channel: 'c', offerId: 1, interval: 'monthly' })
    expect(out).toEqual({ ok: false, code: 'session' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sends public_at only on a members-only upload with a valid date', () => {
    const now = Date.parse('2026-11-28T12:00:00Z')
    expect(M.earlyAccessBody(true, '2026-12-05T12:00:00Z', now)).toEqual({ public_at: '2026-12-05T12:00:00.000Z' })
    expect(M.earlyAccessBody(false, '2026-12-05T12:00:00Z', now)).toEqual({})
    expect(M.earlyAccessBody(true, '2026-11-01T12:00:00Z', now)).toEqual({})
    expect(M.earlyAccessBody(true, '2028-01-01T00:00:00Z', now)).toEqual({})
    expect(M.earlyAccessBody(true, '', now)).toEqual({})
  })
})
