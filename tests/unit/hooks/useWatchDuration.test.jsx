// The watch-time heartbeat (src/hooks/useWatchDuration.js): a measured session
// opened on the first real play (embed first, then legacy), beats while the video
// plays in the front tab, a final beat on pause, tab-hide, page-hide and unmount,
// nothing counted for a short video in a background tab, long-form kept counting
// there, and ad seconds kept out of the position.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

vi.mock('../../../src/utils/playerUrl', () => ({ getPlayerUrl: () => 'https://player.test' }))
const store = vi.hoisted(() => ({ privateMode: false }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: { getState: () => store } }))
const deps = vi.hoisted(() => ({ meta: null, rewardName: null, token: null, handle: null }))
vi.mock('../../../src/lib/videoMetaCache', () => ({ resolveVideoMeta: async () => deps.meta }))
vi.mock('../../../src/utils/viewerRewards', () => ({ viewerRewardsName: async () => deps.rewardName }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchWatchToken: async (...a) => { deps.tokenArgs = a; return deps.token } }))
vi.mock('../../../src/lib/incubation', () => ({ currentHandle: () => deps.handle }))
vi.mock('../../../src/lib/sessionVouch', () => ({ fetchSessionVouch: async (...a) => { deps.vouchAsks.push(a); return deps.vouch } }))
const { default: useWatchDuration } = await import('../../../src/hooks/useWatchDuration.js')
const { captureShare } = await import('../../../src/utils/shareBounty.js')

let fetchMock
let startAnswers
const bodies = (path) => fetchMock.mock.calls.filter(([u]) => u === `https://player.test${path}`).map(([, o]) => JSON.parse(o.body))
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
const setHidden = (hidden) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  act(() => { document.dispatchEvent(new Event('visibilitychange')) })
}

function mount(initial = {}, props = {}) {
  const base = { api: {}, author: 'badadib', permlink: 'p1', ...props }
  const hook = renderHook(({ state, extra }) => useWatchDuration({ ...base, ...extra, playerState: state }), {
    initialProps: { state: { paused: true, currentTime: 0, duration: 120, ...initial }, extra: {} },
  })
  let state = { paused: true, currentTime: 0, duration: 120, ...initial }
  const update = (patch, extra = {}) => { state = { ...state, ...patch }; hook.rerender({ state, extra }) }
  return { ...hook, update }
}

async function playing(initial, props) {
  const h = mount(initial, props)
  h.update({ paused: false })
  await flush()
  return h
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  Object.assign(deps, { meta: null, rewardName: null, token: null, handle: null, tokenArgs: null, vouch: null, vouchAsks: [] })
  store.privateMode = false
  store.user = null
  sessionStorage.clear()
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  startAnswers = [{ ok: true, json: async () => ({ sid: 's1', token: 't1', beatSeconds: 10 }) }]
  fetchMock = vi.fn(async (url) => (url.endsWith('/start') ? startAnswers.shift() || { ok: false } : { ok: true }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.useRealTimers())

describe('opening a session', () => {
  it('waits for real playback, then opens one with the video and viewer facts', async () => {
    const h = mount()
    await flush()
    expect(bodies('/api/watch/start')).toHaveLength(0)
    h.update({ paused: false })
    await flush()
    expect(bodies('/api/watch/start')).toEqual([{
      owner: 'badadib', permlink: 'p1', type: 'embed', duration: 120, position: 0, source: '3speak',
      premium: false, private: false, viewer: null, incubationViewer: null,
    }])
  })

  it('uses the embed asset owner, permlink and stored duration from the metadata', async () => {
    deps.meta = { owner: 'asset-owner', permlink: 'asset-perm', duration: 3600 }
    await playing({ duration: 6 })
    expect(bodies('/api/watch/start')[0]).toMatchObject({ owner: 'asset-owner', permlink: 'asset-perm', duration: 3600 })
  })

  it('names an opted-in viewer with a token proving it, a premium and private viewer as such', async () => {
    deps.rewardName = 'badadib'
    deps.token = 'signed-proof'
    deps.handle = 'sunny-otter'
    store.privateMode = true
    await playing({}, { premium: true })
    expect(deps.tokenArgs).toEqual(['badadib', 'p1'])
    expect(bodies('/api/watch/start')[0]).toMatchObject({ viewer: 'badadib', viewerToken: 'signed-proof', premium: true, private: true, incubationViewer: 'sunny-otter' })
  })

  it('an incubating viewer proves the handle with the API\'s ~handle vouch, asked once and kept', async () => {
    deps.handle = 'Calm-Heron'
    deps.vouch = { user: '~calm-heron', signature: 'SIG', timestamp: 999_000 }
    await playing()
    expect(deps.vouchAsks).toEqual([['progress', '~calm-heron']])
    expect(bodies('/api/watch/start')[0]).toMatchObject({ incubationViewer: 'Calm-Heron', incubationVouch: { signature: 'SIG', timestamp: 999_000 } })
    startAnswers = [{ ok: true, json: async () => ({ sid: 's2', token: 't2' }) }]
    await playing({}, { permlink: 'p2' })
    expect(deps.vouchAsks).toHaveLength(1)
    expect(bodies('/api/watch/start')[1].incubationVouch).toEqual({ signature: 'SIG', timestamp: 999_000 })
  })

  it('an incubating viewer without a vouch still sends the handle, without proof', async () => {
    deps.handle = 'lone-wren'
    await playing()
    expect(bodies('/api/watch/start')[0]).toMatchObject({ incubationViewer: 'lone-wren' })
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('incubationVouch')
  })

  it('tries the legacy collection when the embed one does not have the video', async () => {
    startAnswers = [{ ok: false, status: 404 }, { ok: true, json: async () => ({ sid: 's2', token: 't2' }) }]
    const h = await playing()
    expect(bodies('/api/watch/start').map((b) => b.type)).toEqual(['embed', 'legacy'])
    h.update({ paused: true })
    expect(bodies('/api/watch/beat').at(-1)).toMatchObject({ sid: 's2', token: 't2' })
  })

  it('a video without a measurable duration opens nothing and does not try legacy', async () => {
    startAnswers = [{ ok: true, json: async () => ({ tracked: false }) }]
    const h = await playing()
    expect(bodies('/api/watch/start')).toHaveLength(1)
    h.update({ paused: true })
    expect(bodies('/api/watch/beat')).toHaveLength(0)
  })

  it('opens one session per video, and a new one for the next video', async () => {
    startAnswers.push({ ok: true, json: async () => ({ sid: 's9', token: 't9' }) })
    const h = await playing()
    h.update({ paused: true }); h.update({ paused: false })
    await flush()
    expect(bodies('/api/watch/start')).toHaveLength(1)
    h.rerender({ state: { paused: true, currentTime: 0 }, extra: { permlink: 'p2' } })
    h.rerender({ state: { paused: false, currentTime: 0 }, extra: { permlink: 'p2' } })
    await flush()
    expect(bodies('/api/watch/start').map((b) => b.permlink)).toEqual(['p1', 'p2'])
  })

  it.each([
    ['disabled', {}, { enabled: false }],
    ['an unknown author', {}, { author: 'unknown' }],
    ['no permlink', {}, { permlink: '' }],
  ])('%s opens nothing', async (_label, initial, props) => {
    await playing(initial, props)
    expect(bodies('/api/watch/start')).toHaveLength(0)
  })

  it('network errors on both collections leave it quietly unmeasured', async () => {
    fetchMock.mockImplementation(async () => { throw new TypeError('Failed to fetch') })
    const h = await playing()
    expect(() => h.update({ paused: true })).not.toThrow()
  })
})

// Share & earn: a share link (&s=) opened this video. The share is kept under the
// URL's author/permlink (utils/shareBounty.js) and looked up with those, even
// though the session itself opens on the embed asset.
describe('a session opened from a share link', () => {
  it('sends the sharer, and no token for a signed-out viewer', async () => {
    captureShare('badadib', 'p1', 'alice')
    deps.meta = { owner: 'asset-owner', permlink: 'asset-perm' }
    await playing()
    expect(bodies('/api/watch/start')[0]).toMatchObject({ owner: 'asset-owner', permlink: 'asset-perm', share: 'alice' })
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('shareViewerToken')
    expect(deps.tokenArgs).toBeNull()
  })

  it('sends the player\'s share ticket for the asset, fetched by this browser', async () => {
    captureShare('badadib', 'p1', 'alice')
    deps.meta = { owner: 'asset-owner', permlink: 'asset-perm' }
    const base = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, init) => (String(url).includes('/api/share/ticket')
      ? { ok: true, json: async () => ({ ticket: 'TICKET', expiresIn: 3600 }) }
      : base(url, init)))
    await playing()
    expect(fetchMock.mock.calls.map(([u]) => u)).toContain('https://player.test/api/share/ticket?v=asset-owner%2Fasset-perm&s=alice')
    expect(bodies('/api/watch/start')[0]).toMatchObject({ share: 'alice', shareTicket: 'TICKET' })
  })

  it('a signed-in viewer also proves who watched, with a token for the asset', async () => {
    captureShare('badadib', 'p1', 'alice')
    deps.meta = { owner: 'asset-owner', permlink: 'asset-perm' }
    store.user = 'dave'
    deps.token = 'dave-proof'
    await playing()
    expect(deps.tokenArgs).toEqual(['asset-owner', 'asset-perm'])
    expect(bodies('/api/watch/start')[0]).toMatchObject({ share: 'alice', shareViewerToken: 'dave-proof', viewer: null })
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('viewerToken')
  })

  it('the sharer watching their own link sends no share at all', async () => {
    captureShare('badadib', 'p1', 'alice')
    store.user = 'alice'
    deps.token = 'alice-proof'
    await playing()
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('share')
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('shareViewerToken')
    expect(deps.tokenArgs).toBeNull()
  })

  it('no share link: no share fields and no token asked for a signed-in viewer', async () => {
    store.user = 'dave'
    deps.token = 'dave-proof'
    await playing()
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('share')
    expect(deps.tokenArgs).toBeNull()
  })

  it('a share kept for another video does not count for this one', async () => {
    captureShare('badadib', 'other', 'alice')
    await playing()
    expect(bodies('/api/watch/start')[0]).not.toHaveProperty('share')
  })
})

describe('beating', () => {
  it('beats once per interval while playing, with the position and rate', async () => {
    const h = await playing()
    vi.setSystemTime(1_000_000 + 5_000); h.update({ currentTime: 5 })
    expect(bodies('/api/watch/beat')).toHaveLength(0)
    vi.setSystemTime(1_000_000 + 10_000); h.update({ currentTime: 10, playbackRate: 1.5 })
    expect(bodies('/api/watch/beat')).toEqual([{ sid: 's1', token: 't1', position: 10, rate: 1.5 }])
    const [, init] = fetchMock.mock.calls.find(([u]) => u.endsWith('/beat'))
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
  })

  it('keeps stitched ad seconds out of the position', async () => {
    const h = await playing({}, { mapPosition: (t) => Math.max(0, t - 30) })
    vi.setSystemTime(1_000_000 + 10_000); h.update({ currentTime: 40 }, { mapPosition: (t) => Math.max(0, t - 30) })
    expect(bodies('/api/watch/beat')[0].position).toBe(10)
  })

  it('sends a final beat on pause', async () => {
    const h = await playing()
    h.update({ paused: true, currentTime: 3 })
    expect(bodies('/api/watch/beat')).toEqual([expect.objectContaining({ position: 3 })])
  })

  it('sends a final beat on page hide and on unmount', async () => {
    const h = await playing()
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(bodies('/api/watch/beat')).toHaveLength(1)
    h.unmount()
    expect(bodies('/api/watch/beat')).toHaveLength(2)
  })

  it('nothing is sent before a session exists', () => {
    const h = mount()
    h.update({ paused: true, currentTime: 9 })
    h.unmount()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('a background tab', () => {
  it('a short video: the hide flushes a beat, then nothing counts until it is back', async () => {
    const h = await playing()
    setHidden(true)
    expect(bodies('/api/watch/beat')).toHaveLength(1)
    vi.setSystemTime(1_000_000 + 60_000); h.update({ currentTime: 60 })
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
    expect(bodies('/api/watch/beat')).toHaveLength(1)

    // Coming back re-anchors: the next beat is a full interval later, no gap credited.
    setHidden(false)
    expect(bodies('/api/watch/beat')).toHaveLength(1)
    h.update({ currentTime: 61 })
    expect(bodies('/api/watch/beat')).toHaveLength(1)
    vi.setSystemTime(Date.now() + 10_000); h.update({ currentTime: 71 })
    expect(bodies('/api/watch/beat')).toHaveLength(2)
  })

  it('long-form (20 min or more) keeps beating on a timer while hidden', async () => {
    deps.meta = { duration: 20 * 60 }
    await playing()
    setHidden(true)
    const afterHide = bodies('/api/watch/beat').length
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(bodies('/api/watch/beat').length).toBe(afterHide + 1)
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(bodies('/api/watch/beat').length).toBe(afterHide + 2)
  })

  it('long-form beats on updates while visible, not on the timer', async () => {
    deps.meta = { duration: 3600 }
    await playing()
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
    expect(bodies('/api/watch/beat')).toHaveLength(0)
  })
})
