// Who may have 3Speak upload an image as @threespeak, and how often
// (server/image-upload-guard.cjs): the image host's weekly quota is shared by
// everyone, so each account and each address gets a share a day.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import { startApi, configuredEnv } from './helpers/server.js'
import { walletSession } from './helpers/hive.js'

const require = createRequire(import.meta.url)
const { createImageUploadGuard, imageUploadProofMode, DEFAULT_PER_ACCOUNT_DAY, DEFAULT_PER_IP_DAY } = require('../../server/image-upload-guard.cjs')

describe('the daily share', () => {
  it('an account gets its share a day, then a new day starts over', () => {
    let t = Date.parse('2026-12-13T10:00:00Z')
    const guard = createImageUploadGuard({ env: {}, now: () => t })
    for (let i = 0; i < DEFAULT_PER_ACCOUNT_DAY; i += 1) expect(guard.take({ account: 'alice', ip: `10.0.0.${i}` }).ok).toBe(true)
    expect(guard.take({ account: 'alice', ip: '10.0.1.1' })).toEqual({ ok: false, limit: 'account' })
    expect(guard.take({ account: 'bob', ip: '10.0.1.1' }).ok).toBe(true)
    t = Date.parse('2026-12-14T00:00:01Z')
    expect(guard.take({ account: 'alice', ip: '10.0.1.2' }).ok).toBe(true)
  })

  it('an address gets its share too, signed in or not, and a refusal costs nothing', () => {
    const guard = createImageUploadGuard({ env: { IMAGE_UPLOADS_PER_IP_DAY: '2', IMAGE_UPLOADS_PER_ACCOUNT_DAY: '5' } })
    expect(guard.take({ account: null, ip: '1.2.3.4' }).ok).toBe(true)
    expect(guard.take({ account: 'carol', ip: '1.2.3.4' }).ok).toBe(true)
    expect(guard.take({ account: 'carol', ip: '1.2.3.4' })).toEqual({ ok: false, limit: 'ip' })
    // The refused one was not counted for carol: 4 more elsewhere still fit.
    for (let i = 0; i < 4; i += 1) expect(guard.take({ account: 'carol', ip: `5.6.7.${i}` }).ok).toBe(true)
    expect(guard.take({ account: 'carol', ip: '5.6.7.9' })).toEqual({ ok: false, limit: 'account' })
  })

  it('defaults for missing or nonsense limits; the mode is log unless it says enforce', () => {
    expect(DEFAULT_PER_IP_DAY).toBeGreaterThan(DEFAULT_PER_ACCOUNT_DAY)
    const guard = createImageUploadGuard({ env: { IMAGE_UPLOADS_PER_ACCOUNT_DAY: 'lots', IMAGE_UPLOADS_PER_IP_DAY: '-3' } })
    for (let i = 0; i < DEFAULT_PER_ACCOUNT_DAY; i += 1) expect(guard.take({ account: 'dan', ip: null }).ok).toBe(true)
    expect(guard.take({ account: 'dan', ip: null }).ok).toBe(false)
    expect(imageUploadProofMode({})).toBe('log')
    expect(imageUploadProofMode({ IMAGE_UPLOAD_PROOF: ' Enforce ' })).toBe('enforce')
    expect(imageUploadProofMode({ IMAGE_UPLOAD_PROOF: 'refuse' })).toBe('log')
  })
})

describe('POST /api/upload-image', () => {
  let api
  beforeAll(async () => {
    api = await startApi({ env: { ...configuredEnv(), IMAGE_UPLOAD_PROOF: 'enforce', IMAGE_UPLOADS_PER_ACCOUNT_DAY: '1' } })
  })
  afterAll(async () => { await api?.stop() })

  const upload = (extra = {}) => api.request('/api/upload-image', {
    method: 'POST',
    headers: { 'X-API-Key': api.env.EMBED_API_KEY, 'Content-Type': 'image/png', ...(extra.headers || {}) },
    body: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    ...(extra.cookies ? { cookies: extra.cookies } : {}),
  })
  const as = (user) => ({ threespeak_wsession: walletSession(api.env.SESSION_SIGNING_SECRET, user) })

  it('enforced: without a signed-in account it is refused before anything is uploaded', async () => {
    const r = await upload()
    expect(r.status).toBe(401)
    expect(r.body).toEqual({ error: 'Please log in to upload images.', code: 'login_required' })
  })

  it('a signed-in account goes on to the image host, once a day here', async () => {
    const first = await upload({ cookies: as('alice'), headers: { 'X-Hive-User': 'Alice' } })
    // The test network refuses the image host: the request got past the guard.
    expect(first.status).toBe(500)
    const second = await upload({ cookies: as('alice') })
    expect(second.status).toBe(429)
    expect(second.body).toEqual({ error: 'Too many image uploads today. Please try again tomorrow.', code: 'daily_limit' })
  })

  it('naming an account the request is not signed in as does not use that account', async () => {
    const r = await upload({ cookies: as('bob'), headers: { 'X-Hive-User': 'alice' } })
    // Counted for bob (signed in), not refused as alice (who used hers).
    expect(r.status).toBe(500)
  })
})
