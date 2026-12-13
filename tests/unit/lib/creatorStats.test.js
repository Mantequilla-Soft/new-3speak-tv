// Creator stats data layer and its formatting helpers (src/lib/creatorStats.js).
import { describe, it, expect, vi } from 'vitest'

// The signed-in viewer (the creator, or a stats admin), whose session vouch goes along.
vi.mock('../../../src/lib/store', () => ({ useAppStore: { getState: () => ({ user: 'viewer' }) } }))
vi.mock('../../../src/utils/ownDataHeaders', () => ({ ownDataHeaders: async (u) => (u ? { 'X-Points-User': u } : {}) }))

import {
  fetchCreatorFollows,
  fetchCreatorOverview,
  fetchCreatorTimeseries,
  fetchVideoAnalytics,
  fetchVideoHasStats,
  fetchCreatorDemographics,
  fmtDuration,
  timeAgo,
  fmtCount,
  countryFlag,
  countryLatLng,
  countryName,
  fetchCreatorReach,
  fetchCreatorEarnings,
  earnedTotal,
  fmtHbd,
  moneyTile,
} from '../../../src/lib/creatorStats.js'

const C = 'https://checker.3speak.tv'

describe('requests', () => {
  it('builds the query from username, days and content (all = no filter)', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', f)
    await fetchCreatorOverview('a b', { days: 30, content: 'shorts' })
    await fetchCreatorTimeseries('alice', { content: 'all' })
    await fetchCreatorDemographics('alice')
    await fetchVideoAnalytics('alice', 'p/1')
    await fetchVideoHasStats('alice', 'p')
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      `${C}/creator-stats/overview?username=a%20b&days=30&content=shorts`,
      `${C}/creator-stats/timeseries?username=alice`,
      `${C}/creator-stats/demographics?username=alice`,
      `${C}/creator-stats/video?username=alice&permlink=p%2F1`,
      `${C}/creator-stats/has-data?username=alice&permlink=p`,
    ])
  })

  it('reach, earnings and an audio upload\'s detail', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', f)
    await fetchCreatorReach('alice', { days: 28, content: 'streams' })
    await fetchCreatorEarnings('alice', { days: 90 })
    await fetchCreatorEarnings('alice')
    await fetchVideoAnalytics('alice', 'pod1', { kind: 'audio' })
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      `${C}/creator-stats/reach?username=alice&days=28&content=streams`,
      `${C}/creator-stats/earnings?username=alice&days=90`,
      `${C}/creator-stats/earnings?username=alice&days=28`,
      `${C}/creator-stats/video?username=alice&permlink=pod1&kind=audio`,
    ])
  })

  it('sends the signed-in viewer\'s session vouch, except to the follows (Hive\'s public record)', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', f)
    await fetchCreatorOverview('alice', { days: 7 })
    await fetchCreatorEarnings('alice')
    await fetchCreatorFollows('alice')
    expect(f.mock.calls.map((c) => c[1])).toEqual([
      { headers: { 'X-Points-User': 'viewer' } },
      { headers: { 'X-Points-User': 'viewer' } },
      { headers: {} },
    ])
  })

  it('earned total adds the HBD sources, never the sats', () => {
    expect(earnedTotal({ votes: 1, curation: 0.5, tips: 0.25, ads: 0.25, boosts: 1, lightningSats: 5000 })).toBe(3)
    expect(earnedTotal(null)).toBe(0)
    expect(fmtHbd(3)).toBe('$3.00')
  })

  it('the money tile: every source over a range, else the payout of the posts it shows', () => {
    const earnings = { totals: { votes: 2, tips: 1, lightningSats: 900 } }
    expect(moneyTile({ content: 'all', days: 28, earnings, payout: 5 })).toEqual({ kind: 'earned', value: 3 })
    // Filtered to some content: the earnings are channel-wide, so the payout.
    expect(moneyTile({ content: 'shorts', days: 28, earnings, payout: 5 })).toEqual({ kind: 'payout', value: 5 })
    // All time: the earnings reach back 12 months only.
    expect(moneyTile({ content: 'all', days: 0, earnings, payout: 7 })).toEqual({ kind: 'payout', value: 7 })
    // Still loading, or failed.
    expect(moneyTile({ content: 'all', days: 28, earnings: null, payout: '1.5' })).toEqual({ kind: 'payout', value: 1.5 })
    expect(moneyTile({ content: 'all', days: 28, earnings: { error: true }, payout: 0 })).toEqual({ kind: 'payout', value: 0 })
  })

  it('throws on an HTTP error or success:false', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    await expect(fetchCreatorOverview('alice')).rejects.toThrow('500')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: false, error: 'no data' }) }))
    await expect(fetchCreatorOverview('alice')).rejects.toThrow('no data')
  })
})

describe('fmtDuration', () => {
  it('shows hours+minutes, minutes+seconds or seconds', () => {
    expect(fmtDuration(3725)).toBe('1h 2m')
    expect(fmtDuration(125)).toBe('2m 5s')
    expect(fmtDuration(59.6)).toBe('1m 0s')
    expect(fmtDuration(7)).toBe('7s')
  })

  it('treats junk and negatives as zero', () => {
    expect(fmtDuration(-5)).toBe('0s')
    expect(fmtDuration('abc')).toBe('0s')
    expect(fmtDuration(undefined)).toBe('0s')
  })
})

describe('timeAgo', () => {
  it('reads a Hive timestamp without a zone as UTC', () => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.UTC(2026, 9, 22, 12))
    try {
      expect(timeAgo('2026-10-22T09:00:00')).toBe(timeAgo('2026-10-22T09:00:00Z'))
      expect(timeAgo('2026-10-22T09:00:00+02:00')).not.toBe(timeAgo('2026-10-22T09:00:00Z'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('is empty without a date', () => {
    expect(timeAgo('')).toBe('')
    expect(timeAgo(null)).toBe('')
  })
})

describe('country helpers', () => {
  it('turns a 2-letter code into a flag, anything else into a globe', () => {
    expect(countryFlag('de')).toBe('🇩🇪')
    expect(countryFlag('US')).toBe('🇺🇸')
    expect(countryFlag('')).toBe('🌐')
    expect(countryFlag('USA')).toBe('🌐')
  })

  it('looks up a centroid case-insensitively', () => {
    expect(countryLatLng('de')).toEqual([51.2, 10.4])
    expect(countryLatLng('XX')).toBeNull()
    expect(countryLatLng(null)).toBeNull()
  })

  it('names countries in English and falls back to the code', () => {
    expect(countryName('de')).toBe('Germany')
    expect(countryName('')).toBe('Unknown')
    expect(countryName('not-a-code')).toBe('not-a-code')
  })
})

it('fmtCount formats compactly', () => {
  expect(typeof fmtCount(12345)).toBe('string')
  expect(fmtCount(12345)).not.toBe('12345')
})
