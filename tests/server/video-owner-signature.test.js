// POST /api/video-owner/signature: the owner's proof for a change to one of their
// own videos on the checker or the upload service. Who may get one, for which
// account, and the exact bytes signed. Signatures come from a throwaway service
// key; nothing is real.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { startApi } from './helpers/server.js'
import { hiveAccount, accounts, serviceKey, walletSession, signerOf } from './helpers/hive.js'

const FIXTURES = {
  // carol gave @threespeak no posting grant: this proof does not need one.
  accounts: accounts(hiveAccount('alice'), hiveAccount('bob'), hiveAccount('carol', { grant: false })),
  fetch: [],
}

let api
beforeAll(async () => { api = await startApi({ fixtures: FIXTURES }) })
afterAll(async () => { await api?.stop() })
beforeEach(() => api.setFixtures(FIXTURES))

const sign = (json, opts = {}) => api.request('/api/video-owner/signature', { method: 'POST', json, ...opts })
const as = (user) => ({ cookies: { threespeak_wsession: walletSession(api.env.SESSION_SIGNING_SECRET, user) } })
const servicePublic = serviceKey.createPublic().toString()

describe('the signed message', () => {
  it.each(['thumbnail', 'nsfw', 'listing', 'rotation', 'reinstate', 'openpod', 'hive', 'replaces', 'upload'])('%s: video-owner|action|owner|permlink|ms', async (action) => {
    const r = await sign({ action, owner: 'alice', permlink: 'abc12345' }, as('alice'))
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(r.body).toMatchObject({ success: true, username: 'alice' })
    expect(Math.abs(r.body.timestamp - Date.now())).toBeLessThan(10000)
    expect(signerOf(r.body.signature, `video-owner|${action}|alice|abc12345|${r.body.timestamp}`)).toBe(servicePublic)
  })

  it('no posting grant is needed: it vouches for who is asking, nothing is published', async () => {
    expect((await sign({ action: 'listing', owner: 'carol', permlink: 'v1' }, as('carol'))).status).toBe(200)
  })

  it('refuses fields that are not exactly an action, an owner and a permlink', async () => {
    const cases = [
      [{ action: 'delete', owner: 'alice', permlink: 'p' }, 'invalid action'],
      [{ owner: 'alice', permlink: 'p' }, 'invalid action'],
      [{ action: 'hive', owner: 'Alice', permlink: 'p' }, 'invalid owner'],
      [{ action: 'hive', owner: 'al|ce', permlink: 'p' }, 'invalid owner'],
      [{ action: 'hive', owner: ['alice'], permlink: 'p' }, 'invalid owner'],
      [{ action: 'hive', owner: 'alice', permlink: '' }, 'invalid permlink'],
      [{ action: 'hive', owner: 'alice', permlink: 'a|b' }, 'invalid permlink'],
      [{ action: 'hive', owner: 'alice', permlink: 'a b' }, 'invalid permlink'],
    ]
    for (const [body, error] of cases) {
      const r = await sign(body, as('alice'))
      expect(r.status, JSON.stringify(body)).toBe(400)
      expect(r.body).toEqual({ error })
    }
  })
})

describe('who it signs for', () => {
  it('only an account this request is signed in as', async () => {
    const r = await sign({ action: 'replaces', owner: 'bob', permlink: 'p' }, as('alice'))
    expect(r.status).toBe(401)
    expect(r.body).toMatchObject({ reason: 'not_signed_in_as' })
  })

  it('never for a signed-out request, whatever it claims', async () => {
    const r = await sign({ action: 'hive', owner: 'alice', permlink: 'p', username: 'alice' })
    expect(r.status).toBe(401)
  })

  it('never on the app key plus a claimed name', async () => {
    const r = await sign({ action: 'hive', owner: 'alice', permlink: 'p', username: 'alice' }, { headers: { 'X-API-Key': api.env.EMBED_API_KEY } })
    expect(r.status).toBe(401)
  })

  it('a forged wallet session proves nothing', async () => {
    const forged = walletSession('not-the-server-secret', 'alice')
    const r = await sign({ action: 'hive', owner: 'alice', permlink: 'p' }, { cookies: { threespeak_wsession: forged } })
    expect(r.status).toBe(401)
  })
})
