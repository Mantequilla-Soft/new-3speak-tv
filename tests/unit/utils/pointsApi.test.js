// Where 3Speak Points live (src/utils/pointsApi.js): the checker unless
// VITE_POINTS_API_URL says otherwise, and who asks is the session vouch sent as
// the X-Points-* headers (never a points session, never a wallet popup).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const vouch = vi.hoisted(() => ({ fn: null }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: (...a) => vouch.fn(...a) }))

const api = await import('../../../src/utils/pointsApi.js')

const AUTH = { 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' }
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

beforeEach(() => {
  vouch.fn = vi.fn(async (user) => ({ user, signature: 'SIG', timestamp: 7 }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('pointsApiBase', () => {
  it('is VITE_POINTS_API_URL, else the checker, without a trailing slash', () => {
    vi.stubEnv('VITE_POINTS_API_URL', 'https://points.test//')
    expect(api.pointsApiBase()).toBe('https://points.test')
    vi.stubEnv('VITE_POINTS_API_URL', '')
    vi.stubEnv('VITE_CHECKER_URL', 'https://checker.test/')
    expect(api.pointsApiBase()).toBe('https://checker.test')
    vi.stubEnv('VITE_CHECKER_URL', '')
    expect(api.pointsApiBase()).toBe('https://checker.3speak.tv')
  })
})

describe('pointsAuthHeaders', () => {
  it('names the user, the vouch signature and its timestamp', async () => {
    expect(await api.pointsAuthHeaders('badadib')).toEqual(AUTH)
    expect(vouch.fn).toHaveBeenCalledWith('badadib')
  })

  it('concurrent callers each get their headers', async () => {
    const [a, b] = await Promise.all([api.pointsAuthHeaders('badadib'), api.pointsAuthHeaders('alice')])
    expect(a).toEqual(AUTH)
    expect(b).toMatchObject({ 'X-Points-User': 'alice' })
  })

  it('is null signed out or without a vouch', async () => {
    expect(await api.pointsAuthHeaders('')).toBeNull()
    expect(vouch.fn).not.toHaveBeenCalled()
    vouch.fn = vi.fn(async () => null)
    expect(await api.pointsAuthHeaders('badadib')).toBeNull()
  })
})

describe('pointsAuthedFetch', () => {
  it('sends the vouch headers (and JSON when there is a body), resolves the body', async () => {
    vi.stubEnv('VITE_POINTS_API_URL', 'https://points.test')
    const f = vi.fn(async () => reply(200, { run: 3 }))
    vi.stubGlobal('fetch', f)
    expect(await api.pointsAuthedFetch({ user: 'badadib', path: '/points/streak' })).toEqual({ run: 3 })
    expect(f).toHaveBeenCalledWith('https://points.test/points/streak', { method: 'GET', headers: AUTH })
    await api.pointsAuthedFetch({ user: 'badadib', path: '/points/cosmetics', method: 'PUT', body: { color: null } })
    expect(f.mock.calls[1][1]).toEqual({ method: 'PUT', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: '{"color":null}' })
  })

  it("throws the server's message and code, or code session without a vouch", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(409, { code: 'busy', message: 'Try later.' })))
    await expect(api.pointsAuthedFetch({ user: 'badadib', path: '/points/requests' })).rejects.toMatchObject({ message: 'Try later.', code: 'busy', status: 409 })
    vouch.fn = vi.fn(async () => null)
    await expect(api.pointsAuthedFetch({ user: 'badadib', path: '/points/requests' })).rejects.toMatchObject({ code: 'session' })
  })
})
