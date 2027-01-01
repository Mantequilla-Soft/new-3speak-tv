// @vitest-environment jsdom
// The watch page's moderation check (src/hooks/useModerationBlock.js): asked on
// opening and every minute after, so an open page is blocked too.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const m = vi.hoisted(() => ({ hidden: null, source: null }))
vi.mock('../../../src/utils/hiddenCreators', () => ({ isCreatorHidden: (...a) => m.hidden(...a) }))
vi.mock('../../../src/lib/videoData', () => ({ fetchPlaySource: (...a) => m.source(...a) }))

import useModerationBlock, { RECHECK_MS } from '../../../src/hooks/useModerationBlock'

const pass = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const mount = (props) => renderHook((p) => useModerationBlock(p), { initialProps: { author: 'badadib', permlink: 'lake-day', ...props } })

beforeEach(() => {
  vi.useFakeTimers()
  m.hidden = vi.fn(async () => false)
  m.source = vi.fn(async () => ({ banned: false }))
})
afterEach(() => vi.useRealTimers())

describe('useModerationBlock', () => {
  it('blocks an open page once its creator is hidden', async () => {
    const { result } = mount()
    await pass(0)
    expect(result.current.authorHidden).toBe(false)
    m.hidden = vi.fn(async () => true)
    await pass(RECHECK_MS)
    expect(result.current.authorHidden).toBe(true)
  })

  it('blocks an open page once its video is banned, and a lost request does not bring it back', async () => {
    const { result } = mount()
    await pass(0)
    expect(m.source).not.toHaveBeenCalled() // the page's own query asked already
    m.source = vi.fn(async () => ({ banned: true }))
    await pass(RECHECK_MS)
    expect(m.source).toHaveBeenCalledWith('badadib', 'lake-day')
    expect(result.current.bannedSince).toBe(true)
    m.source = vi.fn(async () => null)
    await pass(RECHECK_MS)
    expect(result.current.bannedSince).toBe(true)
    m.source = vi.fn(async () => ({ banned: false }))
    await pass(RECHECK_MS)
    expect(result.current.bannedSince).toBe(false)
  })

  it('asks only about the creator of a live stream', async () => {
    mount({ checkVideo: false })
    await pass(RECHECK_MS)
    expect(m.hidden).toHaveBeenCalledTimes(2)
    expect(m.source).not.toHaveBeenCalled()
  })

  it('does not carry a block over to the next video, and stops when the page closes', async () => {
    m.hidden = vi.fn(async (a) => a === 'badadib')
    const { result, rerender, unmount } = mount()
    await pass(0)
    expect(result.current.authorHidden).toBe(true)
    rerender({ author: 'someone', permlink: 'other' })
    expect(result.current.authorHidden).toBe(false)
    await pass(0)
    expect(result.current.authorHidden).toBe(false)
    unmount()
    const calls = m.hidden.mock.calls.length
    await pass(RECHECK_MS * 3)
    expect(m.hidden).toHaveBeenCalledTimes(calls)
  })
})
