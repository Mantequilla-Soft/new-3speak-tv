// @vitest-environment jsdom
// The day's sign-in point (src/hooks/useDailyPoints.js): once a day and account
// from this browser, with the session vouch headers, never without them.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import useDailyPoints from '../../../src/hooks/useDailyPoints'

// The points auth headers (utils/pointsApi.js pointsAuthHeaders, the session vouch).
const AUTH = { 'X-Points-User': 'fan', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' }
let fetchMock
beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  fetchMock = vi.fn(async () => ({ ok: true, status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

const run = async (props) => {
  const hook = renderHook((p) => useDailyPoints(p), { initialProps: props })
  await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
  return hook
}

describe('useDailyPoints', () => {
  it('claims once with the vouch headers, then not again today', async () => {
    const getHeaders = vi.fn(async () => AUTH)
    await run({ apiUrl: 'https://live.test/', user: 'fan', authenticated: true, getHeaders })
    expect(fetchMock).toHaveBeenCalledWith('https://live.test/points/daily', { method: 'POST', headers: AUTH })
    await run({ apiUrl: 'https://live.test/', user: 'fan', authenticated: true, getHeaders })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // Another account in the same browser has its own day.
    await run({ apiUrl: 'https://live.test/', user: 'fan2', authenticated: true, getHeaders })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('nothing signed out, without a server, or without a vouch', async () => {
    const getHeaders = vi.fn(async () => null)
    await run({ apiUrl: 'https://live.test', user: 'fan', authenticated: false, getHeaders })
    await run({ apiUrl: '', user: 'fan', authenticated: true, getHeaders })
    expect(getHeaders).not.toHaveBeenCalled()
    await run({ apiUrl: 'https://live.test', user: 'fan', authenticated: true, getHeaders })
    expect(getHeaders).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a failed claim tries again on the next load; an old server (404) is done for the day', async () => {
    const getHeaders = vi.fn(async () => AUTH)
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 })
    await run({ apiUrl: 'https://live.test', user: 'fan', authenticated: true, getHeaders })
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 })
    await run({ apiUrl: 'https://live.test', user: 'fan', authenticated: true, getHeaders })
    await run({ apiUrl: 'https://live.test', user: 'fan', authenticated: true, getHeaders })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('useDailyPoints default headers', () => {
  it('asks pointsAuthHeaders (the session vouch) when no getHeaders is given', async () => {
    vi.resetModules()
    vi.doMock('../../../src/lib/podcastProgress', () => ({ sessionVouch: vi.fn(async (user) => ({ user, signature: 'SIG', timestamp: 7 })) }))
    const { default: hook } = await import('../../../src/hooks/useDailyPoints')
    renderHook(() => hook({ apiUrl: 'https://checker.test', user: 'fan', authenticated: true }))
    await act(async () => { await vi.advanceTimersByTimeAsync(6000) })
    expect(fetchMock).toHaveBeenCalledWith('https://checker.test/points/daily', { method: 'POST', headers: AUTH })
    vi.doUnmock('../../../src/lib/podcastProgress')
  })
})
