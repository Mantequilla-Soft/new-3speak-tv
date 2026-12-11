// Onboarding from the ingest service: /onboard's info proxy, the token kept
// through the Butter Auth flow, and the link-complete call made during the
// code exchange.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { startApi, configuredEnv } from './helpers/server.js'

const INGEST = 'https://ingest.test.invalid'
const TOKEN = 'eyJzIjoib25ib2FyZCIsInYiOjF9AAAA.' + 'a'.repeat(43)
const PUBKEY = 'ab'.repeat(32)
let api

const env = { ...configuredEnv(), INGEST_URL: INGEST, INGEST_LINK_SECRET: 'link-secret-for-tests' }
const tokenFixture = (extra = {}) => ({
  url: 'https://butrauth.test.invalid/api/oauth/token', method: 'POST',
  json: { access_token: 'at', refresh_token: 'rt', username: 'alice', incubation: false, handle: null, nostr_pubkey: PUBKEY, ...extra },
})

beforeAll(async () => { api = await startApi({ env, fixtures: { accounts: {}, fetch: [] } }) })
afterAll(async () => { await api?.stop() })

const post = (p, json, opts = {}) => api.request(p, { method: 'POST', json, ...opts })
const cookieNamed = (r, name) => r.cookies.find((c) => c.startsWith(name + '='))

describe('onboard info', () => {
  it('passes the ingest answer through and refuses malformed tokens', async () => {
    api.setFixtures({ accounts: {}, fetch: [{ url: `${INGEST}/onboard/info?t=${encodeURIComponent(TOKEN)}`, json: { provider: 'nostr', requires_nostr_pubkey: PUBKEY, can_create_account: true } }] })
    const r = await api.request(`/api/onboard/info?t=${encodeURIComponent(TOKEN)}`)
    expect(r.status).toBe(200)
    expect(r.body.requires_nostr_pubkey).toBe(PUBKEY)
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect((await api.request('/api/onboard/info?t=nope')).status).toBe(400)
  })
})

describe('start with an onboarding token', () => {
  it('keeps the token in an httpOnly cookie scoped to the auth routes and adds login_hint=nostr', async () => {
    const r = await post('/api/manteauth/start', { redirect_uri: 'https://3speak.tv/callback', signup: true, onboard: TOKEN, nostr: true })
    expect(r.status).toBe(200)
    expect(new URL(r.body.url).searchParams.get('login_hint')).toBe('nostr')
    const c = cookieNamed(r, 'threespeak_onboard')
    expect(c).toMatch(/HttpOnly/)
    expect(c).toMatch(/Path=\/api\/manteauth/)
  })

  it('ignores a malformed token', async () => {
    const r = await post('/api/manteauth/start', { redirect_uri: 'https://3speak.tv/callback', onboard: 'x.y', nostr: true })
    expect(r.status).toBe(200)
    expect(cookieNamed(r, 'threespeak_onboard')).toBeUndefined()
    expect(new URL(r.body.url).searchParams.get('login_hint')).toBeNull()
  })
})

describe('exchange completes the onboarding', () => {
  it('sends token, username and nostr_pubkey to link/complete and reports the result', async () => {
    api.setFixtures({ accounts: {}, fetch: [
      tokenFixture(),
      { url: `${INGEST}/link/complete`, method: 'POST', body: { onboard_token: TOKEN, butrauth: { username: 'alice', nostr_pubkey: PUBKEY } },
        json: { ok: true, hive_account: 'alice', released: [{ id: 'u1' }] } },
    ] })
    const r = await post('/api/manteauth/exchange', { code: 'c', redirect_uri: 'https://3speak.tv/callback' },
      { cookies: { manteauth_pkce: 'v'.repeat(43), threespeak_onboard: TOKEN } })
    expect(r.status).toBe(200)
    expect(r.body.username).toBe('alice')
    expect(r.body.onboarding).toEqual({ ok: true, hive_account: 'alice', released: 1 })
    expect(cookieNamed(r, 'threespeak_onboard')).toMatch(/threespeak_onboard=;/)
  })

  it('keeps the token when the user has no Hive account yet', async () => {
    api.setFixtures({ accounts: {}, fetch: [
      tokenFixture({ username: null, incubation: true, handle: 'newbie' }),
      { url: `${INGEST}/link/complete`, method: 'POST', status: 422, json: { error: 'no Hive account', code: 'no_hive_account' } },
    ] })
    const r = await post('/api/manteauth/exchange', { code: 'c', redirect_uri: 'https://3speak.tv/callback' },
      { cookies: { manteauth_pkce: 'v'.repeat(43), threespeak_onboard: TOKEN } })
    expect(r.status).toBe(200)
    expect(r.body.onboarding).toEqual({ ok: false, status: 422, code: 'no_hive_account' })
    expect(cookieNamed(r, 'threespeak_onboard')).toBeUndefined()
  })

  it('an exchange without the cookie does not call the ingest service', async () => {
    api.setFixtures({ accounts: {}, fetch: [tokenFixture()] })
    api.clearNetLog()
    const r = await post('/api/manteauth/exchange', { code: 'c', redirect_uri: 'https://3speak.tv/callback' }, { cookies: { manteauth_pkce: 'v'.repeat(43) } })
    expect(r.status).toBe(200)
    expect(r.body.onboarding).toBeUndefined()
    expect(api.netLog().some((e) => String(e.url || '').startsWith(INGEST))).toBe(false)
  })
})
