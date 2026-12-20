// @vitest-environment jsdom
// Share & earn API helpers (src/lib/shareBountyApi.js): who funded a pool, the
// "Funded by" summary, and the creator's setting and "end this pool" calls, which
// go to the checker with the session vouch.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { default: axios } = await import('axios')
const podcastProgress = await import('../../../src/lib/podcastProgress')
const api = await import('../../../src/lib/shareBountyApi.js')

beforeEach(() => { vi.restoreAllMocks() })

describe('funders', () => {
  const pool = { author: 'badadib', funder: 'mallory', funders: [{ name: 'Mallory', amount: 2 }, { name: 'carol', amount: 1 }, { name: '@zed', amount: 0.5 }] }

  it('lists every funder once, lower case, biggest first; an older answer has the opener only', () => {
    expect(api.funderNames(pool)).toEqual(['mallory', 'carol', 'zed'])
    expect(api.funderNames({ funders: ['a', 'A', 'b'] })).toEqual(['a', 'b'])
    expect(api.funderNames({ funder: 'opener' })).toEqual(['opener'])
    expect(api.funderNames(null)).toEqual([])
  })

  it('knows whether an account funded it', () => {
    expect(api.fundedBy(pool, '@Carol')).toBe(true)
    expect(api.fundedBy(pool, 'fan')).toBe(false)
    expect(api.fundedBy(pool, '')).toBe(false)
  })

  it('summarises as the first names and how many more', () => {
    expect(api.fundersSummary(pool)).toEqual({ names: ['@mallory', '@carol'], more: 1 })
    expect(api.fundersSummary({ funders: [{ name: 'solo', amount: 1 }] })).toEqual({ names: ['@solo'], more: 0 })
    expect(api.fundersSummary({})).toBeNull()
  })
})

describe('the creator side', () => {
  it('reads the setting', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({ data: { success: true, account: 'badadib', acceptOthers: false } })
    expect(await api.fetchShareEarnPrefs('badadib')).toMatchObject({ acceptOthers: false })
    expect(axios.get.mock.calls[0][0]).toBe('https://checker.3speak.tv/share-bounties/prefs/badadib')
  })

  it('saves the setting and ends a pool with the session vouch', async () => {
    vi.spyOn(podcastProgress, 'sessionVouch').mockResolvedValue({ user: 'badadib', signature: 'sig', timestamp: 7 })
    vi.spyOn(axios, 'post').mockResolvedValue({ data: { success: true } })
    await api.saveShareEarnPrefs('badadib', false)
    await api.endSharePool('badadib', 'my-video')
    expect(axios.post.mock.calls.map((c) => [c[0], c[1]])).toEqual([
      ['https://checker.3speak.tv/share-bounties/prefs', { acceptOthers: false, user: 'badadib', signature: 'sig', timestamp: 7 }],
      ['https://checker.3speak.tv/share-bounties/end', { permlink: 'my-video', user: 'badadib', signature: 'sig', timestamp: 7 }],
    ])
  })

  it('without a session nothing is sent', async () => {
    vi.spyOn(podcastProgress, 'sessionVouch').mockResolvedValue(null)
    vi.spyOn(axios, 'post')
    await expect(api.saveShareEarnPrefs('badadib', true)).rejects.toThrow('not signed in')
    expect(axios.post).not.toHaveBeenCalled()
  })
})

// Pools take HBD, HIVE and points (owner 2026-12-20). An older checker sends
// neither `pots` nor `currencies`: then it is HBD only, from the flat fields.
describe('currencies', () => {
  it('lists a pool\'s pots in HBD, HIVE, points order, only the ones holding something', () => {
    const b = { funded: 2, estRemaining: 1.5, pots: { POINTS: { funded: 1000, estRemaining: 800 }, HIVE: { funded: 0 }, HBD: { funded: 2, estRemaining: 1.5 } } }
    expect(api.poolPots(b)).toEqual([
      { symbol: 'HBD', funded: 2, estRemaining: 1.5 },
      { symbol: 'POINTS', funded: 1000, estRemaining: 800 },
    ])
    expect(api.poolPots({ funded: 3, estRemaining: 2, myEstimate: 0.1 })).toEqual([{ symbol: 'HBD', funded: 3, estRemaining: 2, myEstimate: 0.1 }])
    expect(api.poolPots(null)).toEqual([])
  })

  it('takes what the checker offers: HIVE only with a price, points only when on', () => {
    expect(api.fundingCurrencies({ minHbd: 2 })).toEqual([{ symbol: 'HBD', minOpen: 2, perView: null }])
    expect(api.fundingCurrencies(null)).toEqual([{ symbol: 'HBD', minOpen: 1, perView: null }])
    const all = { minHbd: 1, currencies: { HBD: { minOpen: 1, perView: 0.005 }, HIVE: { minOpen: 31.25, perView: 0.156 }, POINTS: { minOpen: 1000, perView: 10, enabled: true } } }
    expect(api.fundingCurrencies(all).map((c) => [c.symbol, c.minOpen])).toEqual([['HBD', 1], ['HIVE', 31.25], ['POINTS', 1000]])
    const noPrice = { currencies: { HBD: { minOpen: 1 }, HIVE: { minOpen: null, perView: null }, POINTS: { minOpen: 1000, perView: 10, enabled: false } } }
    expect(api.fundingCurrencies(noPrice).map((c) => c.symbol)).toEqual(['HBD'])
  })
})
