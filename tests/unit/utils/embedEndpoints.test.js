// Embed-upload server pick (src/utils/embedEndpoints.js): the fastest primary
// host that is not full, a slower one only when the fast ones are full, the
// fallback tier only when no primary is usable, and never a blocked upload.
import { describe, it, expect, vi, afterEach } from 'vitest'

async function load({ hosts = [], fallback = [], api = 'https://embed2.3speak.tv/' } = {}) {
  vi.resetModules()
  vi.doMock('../../../src/utils/config', () => ({
    EMBED_UPLOAD_HOSTS: hosts, EMBED_UPLOAD_FALLBACK_HOSTS: fallback, EMBED_API_URL: api,
  }))
  return import('../../../src/utils/embedEndpoints.js')
}

// delays: ms per host, a number for every request or an array per request in
// order (the pick asks each host twice: health, then a timed second request).
const health = (byHost, delays = {}) => {
  const calls = {}
  return vi.fn((url) => {
    const base = url.replace(/\/health$/, '')
    const n = (calls[base] = (calls[base] || 0) + 1) - 1
    const d = delays[base]
    const ms = Array.isArray(d) ? (d[n] ?? d[d.length - 1]) : (d || 0)
    const r = byHost[base]
    const answer = () => {
      if (r instanceof Error) return Promise.reject(r)
      if (!r) return Promise.resolve({ ok: false, status: 502, json: async () => ({}) })
      return Promise.resolve({ ok: true, status: 200, json: async () => (r === 'not-json' ? JSON.parse('<html>') : r) })
    }
    return ms ? new Promise((res) => setTimeout(res, ms)).then(answer) : answer()
  })
}

afterEach(() => vi.doUnmock('../../../src/utils/config'))

describe('getEmbedHosts', () => {
  it('uses the configured pool, or the single API host without a trailing slash', async () => {
    expect((await load({ hosts: ['https://a', 'https://b'] })).getEmbedHosts()).toEqual(['https://a', 'https://b'])
    expect((await load({ api: 'https://embed2.3speak.tv///' })).getEmbedHosts()).toEqual(['https://embed2.3speak.tv'])
    expect((await load({ api: '' })).getEmbedHosts()).toEqual([])
  })
})

describe('pickEmbedEndpoint', () => {
  it('does not probe with a single host and no fallback tier', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const m = await load()
    expect(await m.pickEmbedEndpoint()).toEqual({ base: 'https://embed2.3speak.tv', uploadUrl: 'https://embed2.3speak.tv/uploads' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('picks the fastest host, even when it has a few more uploads running', async () => {
    vi.stubGlobal('fetch', health(
      { 'https://near': { activeUploads: 3 }, 'https://far': { activeUploads: 0 } },
      { 'https://far': 150 },
    ))
    const m = await load({ hosts: ['https://far', 'https://near'] })
    expect(await m.pickEmbedEndpoint()).toEqual({ base: 'https://near', uploadUrl: 'https://near/uploads' })
  })

  it('takes a slower host only when the fast one is full', async () => {
    vi.stubGlobal('fetch', health(
      { 'https://near': { activeUploads: 0, acceptingUploads: false }, 'https://mid': { activeUploads: 0 }, 'https://far': { activeUploads: 0 } },
      { 'https://mid': 100, 'https://far': 250 },
    ))
    const m = await load({ hosts: ['https://near', 'https://mid', 'https://far'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://mid')
  })

  it('passes over a fast host with 4 or more uploads running for the next fastest', async () => {
    vi.stubGlobal('fetch', health(
      { 'https://near': { activeUploads: 4 }, 'https://mid': { activeUploads: 1 }, 'https://far': { activeUploads: 0 } },
      { 'https://mid': 100, 'https://far': 250 },
    ))
    const m = await load({ hosts: ['https://near', 'https://mid', 'https://far'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://mid')
  })

  it('when every host is busy, still takes the fastest', async () => {
    vi.stubGlobal('fetch', health(
      { 'https://near': { activeUploads: 6 }, 'https://far': { activeUploads: 4 } },
      { 'https://far': 200 },
    ))
    const m = await load({ hosts: ['https://far', 'https://near'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://near')
  })

  it('times the second request, so a handshake or an open connection does not decide', async () => {
    // cold: slow first request (DNS + TLS), then fast; warm: no handshake but farther away.
    vi.stubGlobal('fetch', health(
      { 'https://cold': { activeUploads: 0 }, 'https://warm': { activeUploads: 0 } },
      { 'https://cold': [300, 0], 'https://warm': [120, 120] },
    ))
    const m = await load({ hosts: ['https://warm', 'https://cold'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://cold')
  })

  it('among equally fast hosts, picks the one with the fewest active uploads', async () => {
    vi.stubGlobal('fetch', health({ 'https://a': { activeUploads: 3 }, 'https://b': { activeUploads: 1 } }))
    const m = await load({ hosts: ['https://a', 'https://b'] })
    expect(await m.pickEmbedEndpoint()).toEqual({ base: 'https://b', uploadUrl: 'https://b/uploads' })
  })

  it('spreads uploads across hosts that are equally free', async () => {
    vi.stubGlobal('fetch', health({ 'https://a': { activeUploads: 0 }, 'https://b': { activeUploads: 0 }, 'https://c': { activeUploads: 2 } }))
    const m = await load({ hosts: ['https://a', 'https://b', 'https://c'] })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect((await m.pickEmbedEndpoint()).base).toBe('https://a')
    Math.random.mockReturnValue(0.99)
    expect((await m.pickEmbedEndpoint()).base).toBe('https://b')
  })

  it('lets a healthy host that reports no load take part', async () => {
    vi.stubGlobal('fetch', health({ 'https://a': { activeUploads: 5 }, 'https://b': { status: 'ok' } }))
    const m = await load({ hosts: ['https://a', 'https://b'] })
    vi.spyOn(Math, 'random').mockReturnValue(0.99)
    expect((await m.pickEmbedEndpoint()).base).toBe('https://b')
  })

  it('skips a host with almost no free disk, one that refuses uploads, and one that is down', async () => {
    vi.stubGlobal('fetch', health({
      'https://a': { activeUploads: 0, freeDiskPct: 2 },
      'https://b': new Error('down'),
      'https://c': { activeUploads: 9, freeDiskPct: 50 },
      'https://d': { activeUploads: 0, freeDiskPct: 40, acceptingUploads: false },
    }))
    const m = await load({ hosts: ['https://a', 'https://b', 'https://c', 'https://d'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://c')
  })

  it('accepts a health reply that is not json', async () => {
    vi.stubGlobal('fetch', health({ 'https://b': 'not-json' }))
    const m = await load({ hosts: ['https://a', 'https://b'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://b')
  })

  it('uses the fallback tier only when no primary answers', async () => {
    const fetch = health({ 'https://a': { activeUploads: 7 }, 'https://legacy': { activeUploads: 0 } })
    vi.stubGlobal('fetch', fetch)
    let m = await load({ hosts: ['https://a', 'https://b'], fallback: ['https://legacy'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://a')
    expect(fetch.mock.calls.map((c) => c[0])).not.toContain('https://legacy/health')

    vi.stubGlobal('fetch', health({ 'https://legacy': { status: 'ok' } }))
    m = await load({ hosts: ['https://a', 'https://b'], fallback: ['https://legacy'] })
    expect(await m.pickEmbedEndpoint()).toEqual({ base: 'https://legacy', uploadUrl: 'https://legacy/uploads' })

    // Every primary full counts as no primary.
    vi.stubGlobal('fetch', health({ 'https://a': { acceptingUploads: false }, 'https://b': { freeDiskPct: 1 }, 'https://legacy': { status: 'ok' } }))
    m = await load({ hosts: ['https://a', 'https://b'], fallback: ['https://legacy'] })
    expect((await m.pickEmbedEndpoint()).base).toBe('https://legacy')
  })

  it('falls back to the first configured host when nothing answers', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
    const m = await load({ hosts: ['https://a', 'https://b'], fallback: ['https://legacy'] })
    expect(await m.pickEmbedEndpoint()).toEqual({ base: 'https://a', uploadUrl: 'https://a/uploads' })
  })
})
