// Helper score (src/lib/helperScore.js): one account's score from the checker's
// GET /helper/:username, null whenever the checker can't say, cached for 5 minutes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { fetchHelperScore, clearHelperScoreCache } = await import('../../../src/lib/helperScore.js')

const answer = (body, ok = true) => vi.fn(async () => ({ ok, json: async () => body }))

beforeEach(() => clearHelperScoreCache())
afterEach(() => vi.unstubAllGlobals())

describe('fetchHelperScore', () => {
  it('reads the score and what it is made of', async () => {
    const fetch = answer({ success: true, enabled: true, username: 'fan', percent: 12, max_percent: 33, window_days: 30, helped: 5, comments: 3, remixes: 0, boosts: 1, tags: 2 })
    vi.stubGlobal('fetch', fetch)
    expect(await fetchHelperScore('@Fan')).toEqual({ percent: 12, maxPercent: 33, days: 30, helped: 5, comments: 3, remixes: 0, boosts: 1, tags: 2 })
    expect(fetch.mock.calls[0][0]).toMatch(/\/helper\/fan$/)
  })

  it('asks the checker once per account within five minutes', async () => {
    const fetch = answer({ success: true, percent: 4, helped: 1 })
    vi.stubGlobal('fetch', fetch)
    await fetchHelperScore('fan')
    await fetchHelperScore('fan')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('a checker without the route, a switched-off score or a failure is null', async () => {
    vi.stubGlobal('fetch', answer({}, false))
    expect(await fetchHelperScore('a1')).toBeNull()
    vi.stubGlobal('fetch', answer({ success: true, enabled: false, percent: 0 }))
    expect(await fetchHelperScore('a2')).toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await fetchHelperScore('a3')).toBeNull()
    expect(await fetchHelperScore('')).toBeNull()
  })
})
