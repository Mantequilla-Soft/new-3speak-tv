// @vitest-environment jsdom
// Channel points in the bell (src/lib/pointsNotifications.js): the list from the
// points server with the silent session, seen against the checker's `points`
// cursor; no server, no session or an old server (404) is no section, silently.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createElement } from 'react'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const h = vi.hoisted(() => ({ hangout: null, cursor: 0 }))
vi.mock('../../../src/context/HangoutContext', () => ({ useHangoutOptional: () => h.hangout }))
vi.mock('../../../src/lib/notifySeen', () => ({ useSeenCursor: (user, section) => (section === 'points' ? h.cursor : 0) }))

const lib = await import('../../../src/lib/pointsNotifications.js')

const T1 = '2026-11-28T10:00:00.000Z'
const T2 = '2026-11-28T11:00:00.000Z'
const ITEMS = [
  { id: 'quest:2026-11-28', kind: 'quest', points: 300, count: 1, at: T2, ref: 'w1' },
  { id: 'activity:2026-11-28', kind: 'activity', points: 40, count: 6, at: T1, kinds: { watch: 30, chat: 10 } },
]
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })

let fetchMock
let getToken
beforeEach(() => {
  h.cursor = 0
  getToken = vi.fn(async () => 'tok')
  h.hangout = { pointsApiUrl: 'https://points.test/', silentPointsToken: getToken }
  fetchMock = vi.fn(async () => reply(200, { items: ITEMS }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals() })

const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }) => createElement(QueryClientProvider, { client: qc }, children)
}
const run = (user = 'fan') => renderHook(() => lib.usePointsNotifications(user), { wrapper: wrapper() })

describe('fetchPointsNotifications', () => {
  it('asks with the session token, at most 30', async () => {
    expect(await lib.fetchPointsNotifications('https://points.test/', 'tok')).toEqual(ITEMS)
    expect(fetchMock).toHaveBeenCalledWith('https://points.test/points/notifications?limit=30', { headers: { Authorization: 'Bearer tok' } })
  })

  it('no server or no token asks nothing', async () => {
    expect(await lib.fetchPointsNotifications('', 'tok')).toBeNull()
    expect(await lib.fetchPointsNotifications('https://points.test', null)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('an old server, no session or a guest is no list; a server error throws', async () => {
    for (const status of [404, 401, 403, 400]) {
      fetchMock.mockResolvedValueOnce(reply(status, {}))
      expect(await lib.fetchPointsNotifications('https://points.test', 'tok')).toBeNull()
    }
    fetchMock.mockResolvedValueOnce(reply(503, {}))
    await expect(lib.fetchPointsNotifications('https://points.test', 'tok')).rejects.toThrow()
  })

  it('keeps only positive amounts with a time', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { items: [...ITEMS, { id: 'x', kind: 'spend', points: -5, at: T1 }, { id: 'y', kind: 'quest', points: 5 }] }))
    expect((await lib.fetchPointsNotifications('https://points.test', 'tok')).map((i) => i.id)).toEqual(ITEMS.map((i) => i.id))
  })
})

describe('usePointsNotifications', () => {
  it('uses the silent session and counts what is after the cursor', async () => {
    h.cursor = Date.parse(T1)
    const { result } = run()
    await waitFor(() => expect(result.current.items).toHaveLength(2))
    expect(getToken).toHaveBeenCalledWith('fan')
    expect(result.current.items.map((i) => i.seen)).toEqual([false, true])
    expect(result.current.unseenCount).toBe(1)
  })

  it('the day\'s activity trickle shows as new but never lights the dot on its own', async () => {
    fetchMock.mockResolvedValue(reply(200, { items: [ITEMS[1]] }))
    const { result } = run()
    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(result.current.items[0].seen).toBe(false)
    expect(result.current.unseenCount).toBe(0)
  })

  it('outside the provider, without a points server or signed out: nothing, no request', async () => {
    h.hangout = null
    expect(run().result.current).toEqual({ items: [], unseenCount: 0 })
    h.hangout = { pointsApiUrl: '', silentPointsToken: getToken }
    expect(run().result.current).toEqual({ items: [], unseenCount: 0 })
    h.hangout = { pointsApiUrl: 'https://points.test', silentPointsToken: getToken }
    expect(run(null).result.current).toEqual({ items: [], unseenCount: 0 })
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a 404 is silent: no section', async () => {
    fetchMock.mockResolvedValue(reply(404, {}))
    const { result } = run()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 10))
    expect(result.current).toEqual({ items: [], unseenCount: 0 })
  })

  it('no silent session asks the points server nothing', async () => {
    getToken.mockResolvedValue(null)
    const { result } = run()
    await waitFor(() => expect(getToken).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.items).toEqual([])
  })
})
