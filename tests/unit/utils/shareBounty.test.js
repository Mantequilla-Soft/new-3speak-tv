// @vitest-environment jsdom
// Share & earn links (src/utils/shareBounty.js): the sharer in `&s=` is kept for
// the video the link pointed at, in this tab only; the personal link is built the
// one way; and a watch session carries the sharer (plus a token for a signed-in
// viewer) only when a link brought the viewer to that video.
import { describe, it, expect, vi, beforeEach } from 'vitest'
vi.mock('../../../src/utils/playerUrl', () => ({ getPlayerUrl: () => 'https://player.test' }))
import {
  normaliseSharer, captureShare, captureShareFromSearch, shareFor, shareForAny, shareLink, shareStartFields, earnsFromSharing, canFundShare, fundShareLabels,
  fetchShareTicket,
} from '../../../src/utils/shareBounty.js'

beforeEach(() => sessionStorage.clear())

describe('capturing the sharer', () => {
  it('keeps a lower-case Hive name without the @, for that video only', () => {
    expect(captureShare('BadAdib', 'p1', '@Alice.Bob')).toBe('alice.bob')
    expect(shareFor('badadib', 'p1')).toBe('alice.bob')
    expect(shareFor('@badadib', 'p1')).toBe('alice.bob')
    expect(shareFor('badadib', 'p2')).toBeNull()
    expect(shareFor('someone', 'p1')).toBeNull()
  })

  it('ignores something that is not a Hive name and keeps what was there', () => {
    captureShare('badadib', 'p1', 'alice')
    expect(captureShare('badadib', 'p1', 'no spaces allowed')).toBe('alice')
    expect(captureShare('badadib', 'p1', '')).toBe('alice')
    expect(normaliseSharer('a')).toBeNull()
    expect(normaliseSharer('x'.repeat(17))).toBeNull()
    expect(normaliseSharer('<script>')).toBeNull()
  })

  it('a newer link to the same video replaces the older one', () => {
    captureShare('badadib', 'p1', 'alice')
    captureShare('badadib', 'p1', 'bob')
    expect(shareFor('badadib', 'p1')).toBe('bob')
  })

  it('keeps nothing for an unknown video', () => {
    expect(captureShare('unknown', 'unknown', 'alice')).toBeNull()
    expect(captureShare('badadib', '', 'alice')).toBeNull()
    expect(sessionStorage.length).toBe(0)
  })

  it('reads v= and s= off a query string (the Shorts page)', () => {
    expect(captureShareFromSearch('?v=badadib/short-1&s=Carol')).toBe('carol')
    expect(shareFor('badadib', 'short-1')).toBe('carol')
    expect(captureShareFromSearch('?v=badadib/short-2')).toBeNull()
  })

  it('finds a short under either of its permlinks', () => {
    captureShare('badadib', 'hive-perm', 'alice')
    expect(shareForAny('badadib', ['asset-perm', 'hive-perm'])).toBe('alice')
    expect(shareForAny('badadib', ['asset-perm'])).toBeNull()
  })

  it('blocked storage loses the share quietly', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => captureShare('badadib', 'p1', 'alice')).not.toThrow()
    expect(shareFor('badadib', 'p1')).toBeNull()
  })
})

describe('the personal link', () => {
  it('watch page and Shorts, with the sharer as s=', () => {
    expect(shareLink('watch', 'badadib', 'p1', '@Alice', 'https://3speak.tv')).toBe('https://3speak.tv/watch?v=badadib/p1&s=alice')
    expect(shareLink('short', 'badadib', 's1', 'alice', 'https://3speak.tv')).toBe('https://3speak.tv/shorts?v=badadib/s1&s=alice')
  })

  it('is the plain link without a sharer', () => {
    expect(shareLink('watch', 'badadib', 'p1', null, 'https://3speak.tv')).toBe('https://3speak.tv/watch?v=badadib/p1')
  })
})

describe('the watch-session fields', () => {
  it('nothing, and no token asked for, when no link brought the viewer', async () => {
    const getToken = vi.fn(async () => 'tok')
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'dave', getToken })).toEqual({})
    expect(getToken).not.toHaveBeenCalled()
  })

  it('a signed-out viewer sends the sharer and no token', async () => {
    captureShare('badadib', 'p1', 'alice')
    const getToken = vi.fn(async () => 'tok')
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: null, getToken })).toEqual({ share: 'alice' })
    expect(getToken).not.toHaveBeenCalled()
  })

  it('a signed-in viewer sends the sharer and a token proving who watched', async () => {
    captureShare('badadib', 'p1', 'alice')
    const getToken = vi.fn(async () => 'tok')
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'Dave', getToken })).toEqual({ share: 'alice', shareViewerToken: 'tok' })
    expect(getToken).toHaveBeenCalledTimes(1)
  })

  it('the sharer watching their own link sends nothing', async () => {
    captureShare('badadib', 'p1', 'alice')
    const getToken = vi.fn(async () => 'tok')
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'alice', getToken })).toEqual({})
    expect(getToken).not.toHaveBeenCalled()
  })

  it('a token that cannot be had still sends the sharer', async () => {
    captureShare('badadib', 'p1', 'alice')
    const failing = vi.fn(async () => { throw new Error('401') })
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'dave', getToken: failing })).toEqual({ share: 'alice' })
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'dave', getToken: async () => null })).toEqual({ share: 'alice' })
  })

  it('carries the player\'s share ticket when one is had, signed in or not, and asks for it only with a share', async () => {
    const getTicket = vi.fn(async (share) => `ticket-for-${share}`)
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: null, getTicket })).toEqual({})
    expect(getTicket).not.toHaveBeenCalled()
    captureShare('badadib', 'p1', 'alice')
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: null, getTicket })).toEqual({ share: 'alice', shareTicket: 'ticket-for-alice' })
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: 'dave', getToken: async () => 'tok', getTicket }))
      .toEqual({ share: 'alice', shareViewerToken: 'tok', shareTicket: 'ticket-for-alice' })
    // None to be had: the sharer still goes.
    expect(await shareStartFields({ author: 'badadib', permlinks: 'p1', viewer: null, getTicket: async () => { throw new Error('429') } })).toEqual({ share: 'alice' })
  })
})

describe('fetchShareTicket', () => {
  it('asks the player from this browser, uncached, and gives the ticket', async () => {
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ ticket: 'T1', expiresIn: 3600 }) }))
    vi.stubGlobal('fetch', f)
    expect(await fetchShareTicket('badadib', 'asset-1', 'alice')).toBe('T1')
    expect(f).toHaveBeenCalledWith('https://player.test/api/share/ticket?v=badadib%2Fasset-1&s=alice', { cache: 'no-store' })
    vi.unstubAllGlobals()
  })

  it('is null without the three values, on a refusal, a ticketless answer or no network', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect(await fetchShareTicket('badadib', 'asset-1', '')).toBeNull()
    expect(f).not.toHaveBeenCalled()
    f.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })
    expect(await fetchShareTicket('badadib', 'asset-1', 'alice')).toBeNull()
    f.mockResolvedValueOnce({ ok: true, json: async () => ({ ticket: null, expiresIn: 0 }) })
    expect(await fetchShareTicket('badadib', 'asset-1', 'alice')).toBeNull()
    f.mockRejectedValueOnce(new TypeError('offline'))
    expect(await fetchShareTicket('badadib', 'asset-1', 'alice')).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('earnsFromSharing', () => {
  const pool = { id: 'a', author: 'badadib', permlink: 'lake' }
  it('is yes for a video with a pool, signed in or not', () => {
    expect(earnsFromSharing(pool, 'fan', 'badadib')).toBe(true)
    expect(earnsFromSharing(pool, null, 'badadib')).toBe(true)
  })
  it('is no for its creator, however the name is written, and without a pool', () => {
    expect(earnsFromSharing(pool, 'BadAdib', '@badadib')).toBe(false)
    expect(earnsFromSharing(null, 'fan', 'badadib')).toBe(false)
  })
  it('is no for anyone who funded the pool, and yes for everybody else', () => {
    const funded = { ...pool, funder: 'mallory', funders: [{ name: 'mallory', amount: 2 }, { name: 'Carol', amount: 1 }] }
    expect(earnsFromSharing(funded, 'mallory', 'badadib')).toBe(false)
    expect(earnsFromSharing(funded, '@carol', 'badadib')).toBe(false)
    expect(earnsFromSharing(funded, 'fan', 'badadib')).toBe(true)
    // An older answer without `funders`: the opener.
    expect(earnsFromSharing({ ...pool, funder: 'mallory' }, 'mallory', 'badadib')).toBe(false)
    expect(earnsFromSharing({ ...pool, funders: ['zed'] }, 'zed', 'badadib')).toBe(false)
  })
})

describe('canFundShare', () => {
  const base = { open: true, onChain: true, isOwner: false, othersMayFund: true, isLive: false, scheduled: false, offChain: false }
  it('anyone signed in with a wallet may fund a published video that takes pools from others', () => {
    expect(canFundShare(base)).toBe(true)
  })
  it('the creator always may, even when they refuse others', () => {
    expect(canFundShare({ ...base, isOwner: true, othersMayFund: false })).toBe(true)
  })
  it('nobody else when the creator refuses, and nobody while switched off, signed out, live, scheduled or off chain', () => {
    expect(canFundShare({ ...base, othersMayFund: false })).toBe(false)
    for (const k of ['open', 'onChain']) expect(canFundShare({ ...base, isOwner: true, [k]: false })).toBe(false)
    for (const k of ['isLive', 'scheduled', 'offChain']) expect(canFundShare({ ...base, isOwner: true, [k]: true })).toBe(false)
  })
})

describe('fundShareLabels', () => {
  it('is "Share & earn" while the video has no pool', () => {
    expect(fundShareLabels(null)).toEqual({ label: 'watch.shareAndEarn', title: 'fund.actionTitle' })
  })
  it('is "Add to the pool" while a pool runs, so it never repeats the share tile', () => {
    expect(fundShareLabels({ author: 'badadib', permlink: 'p' })).toEqual({ label: 'watch.addToPool', title: 'fund.addTitle' })
  })
})
