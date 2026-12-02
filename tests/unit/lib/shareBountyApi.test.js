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
