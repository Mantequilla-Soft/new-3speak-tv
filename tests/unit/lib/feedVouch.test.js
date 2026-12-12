// lib/feedVouch.js: the vouch private podcast URLs carry, with its own action
// word, asked for the named account, reused, and not re-asked right after a failure.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ fetchVouch: vi.fn() }))
vi.mock('../../../src/lib/sessionVouch', () => ({ fetchSessionVouch: (...a) => h.fetchVouch(...a) }))

const { feedVouch, feedVouchQuery, resetFeedVouch, lastFeedVouchUser } = await import('../../../src/lib/feedVouch.js')

beforeEach(() => {
  resetFeedVouch()
  vi.useRealTimers()
  h.fetchVouch.mockReset().mockImplementation(async (_a, user) => ({ user, signature: 'SIG', timestamp: Date.now() }))
})

describe('feedVouch', () => {
  it("asks our API for the 'feed' vouch of exactly this account, and reuses it", async () => {
    const q = await feedVouchQuery('alice')
    expect(q).toMatch(/^vu=alice&vts=\d+&vsig=SIG$/)
    expect(h.fetchVouch).toHaveBeenCalledWith('feed', 'alice', { named: true })
    await feedVouchQuery('alice')
    expect(h.fetchVouch).toHaveBeenCalledTimes(1)
    expect(lastFeedVouchUser()).toBe('alice')
  })

  it('one request at a time for the same account', async () => {
    await Promise.all([feedVouch('alice'), feedVouch('alice'), feedVouch('alice')])
    expect(h.fetchVouch).toHaveBeenCalledTimes(1)
  })

  it('another account gets its own vouch', async () => {
    await feedVouch('alice')
    expect((await feedVouch('bob')).user).toBe('bob')
    expect(h.fetchVouch).toHaveBeenCalledTimes(2)
  })

  it('no vouch: an empty query, not asked again for 5 minutes', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-12T00:00:00Z') })
    h.fetchVouch.mockResolvedValue(null)
    expect(await feedVouchQuery('alice')).toBe('')
    expect(await feedVouchQuery('alice')).toBe('')
    expect(h.fetchVouch).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-12-12T00:06:00Z'))
    await feedVouchQuery('alice')
    expect(h.fetchVouch).toHaveBeenCalledTimes(2)
  })

  it('signed out: nothing asked', async () => {
    expect(await feedVouch('')).toBeNull()
    expect(await feedVouchQuery(null)).toBe('')
    expect(h.fetchVouch).not.toHaveBeenCalled()
  })
})
