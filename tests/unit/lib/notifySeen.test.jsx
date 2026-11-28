// @vitest-environment jsdom
// "Seen until" for the bell's sections on the checker (src/lib/notifySeen.js):
// both calls carry the session vouch, cursors only count forward, this
// browser's older values go up once, and the bell's open/close cycle sends the
// newest of each section in one POST and shows them seen only once it closes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test' }))
const v = vi.hoisted(() => ({ vouch: async (user) => ({ user, signature: 'SIG', timestamp: 7 }) }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: (...a) => v.vouch(...a) }))

const lib = await import('../../../src/lib/notifySeen.js')

const T1 = '2026-11-28T10:00:00.000Z'
const T2 = '2026-11-28T11:00:00.000Z'
const ms = (iso) => Date.parse(iso)

let server
let fetchMock
const posts = (path) => fetchMock.mock.calls.filter(([url]) => url === `https://checker.test${path}`).map(([, init]) => JSON.parse(init.body))

beforeEach(() => {
  localStorage.clear()
  server = { stories: null, podcasts: null, checker: null, points: null }
  fetchMock = vi.fn(async (url, init) => {
    const body = JSON.parse(init.body)
    if (url.endsWith('/notify/seen')) {
      for (const [k, val] of Object.entries(body.sections)) {
        if (!server[k] || ms(val) > ms(server[k])) server[k] = val
      }
    }
    return { ok: true, status: 200, json: async () => ({ success: true, sections: { ...server } }) }
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals() })

const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }) => createElement(QueryClientProvider, { client: qc }, children)
}

describe('the checker calls', () => {
  it('reads all four cursors with the vouch, in ms (null = never)', async () => {
    server.points = T1
    expect(await lib.fetchNotifySeen('fan')).toEqual({ stories: 0, podcasts: 0, checker: 0, points: ms(T1) })
    expect(posts('/notify/seen/get')).toEqual([{ user: 'fan', signature: 'SIG', timestamp: 7 }])
  })

  it('sends only known sections with a time, as ISO, and nothing at all for none', async () => {
    expect(await lib.sendNotifySeen('fan', { points: 0, junk: ms(T1) })).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    await lib.sendNotifySeen('fan', { points: ms(T2), stories: T1, junk: ms(T1) })
    expect(posts('/notify/seen')).toEqual([{ user: 'fan', signature: 'SIG', timestamp: 7, sections: { stories: T1, points: T2 } }])
  })

  it('without a vouch it throws (the hooks treat that as offline)', async () => {
    v.vouch = async () => null
    await expect(lib.fetchNotifySeen('fan')).rejects.toThrow()
    v.vouch = async (user) => ({ user, signature: 'SIG', timestamp: 7 })
  })
})

describe('newest per section', () => {
  it('splits stories from the checker feed riding in the same list', () => {
    const out = lib.newestBySection({
      stories: [{ posted_at: T1 }, { posted_at: T2 }, { _checker: true, at: T1 }],
      episodes: [{ first_seen_at: T2 }],
      points: [{ at: T1 }, { at: 'junk' }],
    })
    expect(out).toEqual({ stories: ms(T2), checker: ms(T1), podcasts: ms(T2), points: ms(T1) })
    expect(lib.newestBySection()).toEqual({ stories: 0, checker: 0, podcasts: 0, points: 0 })
  })
})

describe('this browser, and the move up', () => {
  it('reads the older podcast and checker-feed keys too', () => {
    localStorage.setItem('podcast-notifs-seen:fan', String(ms(T1)))
    localStorage.setItem('checker-notifs-seen:fan', String(ms(T2)))
    expect(lib.readLocalSeen('fan')).toEqual({ stories: 0, podcasts: ms(T1), checker: ms(T2), points: 0 })
    expect(lib.readLocalSeen(null)).toEqual({})
  })

  it('sends what is newer here than on the server, once per account', async () => {
    localStorage.setItem('podcast-notifs-seen:fan', String(ms(T2)))
    localStorage.setItem('checker-notifs-seen:fan', String(ms(T1)))
    await lib.migrateLocalSeen('fan', { stories: 0, podcasts: ms(T1), checker: ms(T2), points: 0 })
    expect(posts('/notify/seen')).toEqual([expect.objectContaining({ sections: { podcasts: T2 } })])
    await lib.migrateLocalSeen('fan', { stories: 0, podcasts: 0, checker: 0, points: 0 })
    expect(posts('/notify/seen')).toHaveLength(1)
  })

  it('a failed move up is tried again next time', async () => {
    localStorage.setItem('podcast-notifs-seen:fan', String(ms(T2)))
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await lib.migrateLocalSeen('fan', {})).toBeNull()
    await lib.migrateLocalSeen('fan', {})
    expect(posts('/notify/seen')).toHaveLength(2)
  })
})

describe('useNotifySeen', () => {
  it('is the later of the server and this browser', async () => {
    server.points = T2
    localStorage.setItem('notify-seen:fan', JSON.stringify({ points: ms(T1), stories: ms(T1) }))
    const { result } = renderHook(() => lib.useNotifySeen('fan'), { wrapper: wrapper() })
    expect(result.current).toEqual({ stories: ms(T1), podcasts: 0, checker: 0, points: ms(T1) })
    await waitFor(() => expect(result.current.points).toBe(ms(T2)))
    expect(result.current.stories).toBe(ms(T1))
  })

  it('signed out asks nothing', () => {
    const { result } = renderHook(() => lib.useNotifySeen(null), { wrapper: wrapper() })
    expect(result.current).toEqual({ stories: 0, podcasts: 0, checker: 0, points: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('useSeenWhileOpen', () => {
  const newest = { stories: ms(T1), checker: 0, podcasts: ms(T2), points: ms(T2) }
  const run = (props) => renderHook((p) => {
    lib.useSeenWhileOpen('fan', p.open, p.newest)
    return lib.useNotifySeen('fan')
  }, { initialProps: props, wrapper: wrapper() })

  it('closed (a hover peek) sends nothing', async () => {
    run({ open: false, newest })
    await waitFor(() => expect(posts('/notify/seen/get')).toHaveLength(1))
    expect(posts('/notify/seen')).toEqual([])
  })

  it('opening sends every section past its cursor in ONE post; the rows stay new until it closes', async () => {
    server.stories = T1 // already seen elsewhere: not sent again
    const hook = run({ open: false, newest })
    await waitFor(() => expect(hook.result.current.stories).toBe(ms(T1)))
    hook.rerender({ open: true, newest })
    await waitFor(() => expect(posts('/notify/seen')).toHaveLength(1))
    expect(posts('/notify/seen')[0].sections).toEqual({ podcasts: T2, points: T2 })
    // Re-renders while open send nothing more.
    hook.rerender({ open: true, newest: { ...newest } })
    expect(posts('/notify/seen')).toHaveLength(1)
    expect(hook.result.current.points).toBe(0)
    act(() => hook.rerender({ open: false, newest }))
    expect(hook.result.current.points).toBe(ms(T2))
    expect(hook.result.current.podcasts).toBe(ms(T2))
  })

  it('something newer arriving while open goes up too', async () => {
    const hook = run({ open: true, newest: { points: ms(T1) } })
    await waitFor(() => expect(posts('/notify/seen')).toHaveLength(1))
    hook.rerender({ open: true, newest: { points: ms(T2) } })
    await waitFor(() => expect(posts('/notify/seen')).toHaveLength(2))
    expect(posts('/notify/seen')[1].sections).toEqual({ points: T2 })
  })

  it('offline, closing still shows them seen on this device', async () => {
    fetchMock.mockImplementation(async () => { throw new Error('offline') })
    const hook = run({ open: true, newest })
    await act(async () => {})
    act(() => hook.rerender({ open: false, newest }))
    expect(hook.result.current).toMatchObject({ podcasts: ms(T2), points: ms(T2), stories: ms(T1) })
    expect(JSON.parse(localStorage.getItem('notify-seen:fan'))).toMatchObject({ points: ms(T2) })
  })

  it('leaving the page (unmount) settles them as well', async () => {
    const hook = run({ open: true, newest })
    await waitFor(() => expect(posts('/notify/seen')).toHaveLength(1))
    hook.unmount()
    expect(lib.readLocalSeen('fan')).toMatchObject({ podcasts: ms(T2), points: ms(T2) })
  })
})

describe('useMarkNotifySeen', () => {
  it('markAll shows them seen at once and tells the checker', async () => {
    const { result } = renderHook(() => ({ seen: lib.useNotifySeen('fan'), mark: lib.useMarkNotifySeen('fan') }), { wrapper: wrapper() })
    let ok
    await act(async () => { ok = await result.current.mark.markAll({ points: ms(T2) }) })
    expect(ok).toBe(true)
    expect(result.current.seen.points).toBe(ms(T2))
    expect(posts('/notify/seen').at(-1).sections).toEqual({ points: T2 })
  })
})
