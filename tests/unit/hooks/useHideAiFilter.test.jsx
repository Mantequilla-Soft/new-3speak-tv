// "Hide AI-generated" before a list is cut (src/hooks/useHideAiFilter.js): AI
// videos drop out, nothing comes through before the checker answered for it,
// the viewer's own videos stay, and nothing is asked with the setting off.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const store = { hideAi: true, user: null }
vi.mock('../../../src/lib/store', () => ({ useAppStore: Object.assign((sel) => sel(store), { getState: () => store }) }))

const flagged = new Set()
let answer
const loadAiFlags = vi.fn(() => answer)
vi.mock('../../../src/utils/aiFlags', () => ({
  aiKey: (a, p) => (a && p ? `${String(a).toLowerCase()}/${p}` : null),
  isAiFlagged: (a, p) => flagged.has(`${a}/${p}`),
  loadAiFlags: (keys) => loadAiFlags(keys),
}))
const { default: useHideAiFilter } = await import('../../../src/hooks/useHideAiFilter.js')

const keysOf = (v) => [[v.author, v.permlink]]
const list = [
  { author: 'badadib', permlink: 'a' },
  { author: 'aibot', permlink: 'b' },
  { author: 'badadib', permlink: 'c' },
]

beforeEach(() => {
  store.hideAi = true
  store.user = null
  flagged.clear()
  flagged.add('aibot/b')
  answer = Promise.resolve()
  loadAiFlags.mockClear()
})

describe('useHideAiFilter', () => {
  it('drops the AI-flagged videos once the checker answered', async () => {
    const { result } = renderHook(() => useHideAiFilter(list, keysOf))
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.items.map((v) => v.permlink)).toEqual(['a', 'c'])
  })

  it('shows nothing it has no answer for yet', () => {
    answer = new Promise(() => {})
    const { result } = renderHook(() => useHideAiFilter(list, keysOf))
    expect(result.current).toEqual({ items: [], pending: true })
  })

  it('keeps the viewer\'s own AI videos', async () => {
    store.user = 'aibot'
    const { result } = renderHook(() => useHideAiFilter(list, keysOf))
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.items.map((v) => v.permlink)).toEqual(['a', 'b', 'c'])
  })

  it('with the setting off: everything, and nothing asked', () => {
    store.hideAi = false
    const { result } = renderHook(() => useHideAiFilter(list, keysOf))
    expect(result.current).toEqual({ items: list, pending: false })
    expect(loadAiFlags).not.toHaveBeenCalled()
  })
})
