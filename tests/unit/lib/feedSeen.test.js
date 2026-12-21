// The per-feed "Watched videos" filter on Home's For you and Following tabs
// (src/lib/feedSeen.js): a feed's own choice wins over the Settings switch.
import { describe, it, expect } from 'vitest'
import { hideSeenIn, nextFeedSeen, SEEN_FILTER_FEEDS } from '../../../src/lib/feedSeen.js'

describe('hideSeenIn', () => {
  it('follows the Settings switch when the feed has no choice of its own', () => {
    expect(hideSeenIn({ hideWatched: true }, 'discover')).toBe(true)
    expect(hideSeenIn({ hideWatched: false, feedSeen: {} }, 'home')).toBe(false)
  })

  it('a feed choice overrides Settings either way, for that feed only', () => {
    const on = { hideWatched: true, feedSeen: { home: 'show' } }
    expect(hideSeenIn(on, 'home')).toBe(false)
    expect(hideSeenIn(on, 'discover')).toBe(true)
    const off = { hideWatched: false, feedSeen: { discover: 'hide' } }
    expect(hideSeenIn(off, 'discover')).toBe(true)
    expect(hideSeenIn(off, 'home')).toBe(false)
  })

  it('copes with a missing state', () => {
    expect(hideSeenIn(undefined, 'home')).toBe(false)
  })
})

describe('nextFeedSeen', () => {
  it('stores a pick that differs from Settings', () => {
    expect(nextFeedSeen({ hideWatched: true, feedSeen: {} }, 'home', 'show')).toEqual({ home: 'show' })
    expect(nextFeedSeen({ hideWatched: false }, 'discover', 'hide')).toEqual({ discover: 'hide' })
  })

  it('drops a pick that matches Settings, keeping the other feed', () => {
    const state = { hideWatched: true, feedSeen: { home: 'show', discover: 'show' } }
    expect(nextFeedSeen(state, 'home', 'hide')).toEqual({ discover: 'show' })
  })

  it('ignores feeds without the filter and never mutates the state', () => {
    const feedSeen = { home: 'show' }
    expect(nextFeedSeen({ hideWatched: true, feedSeen }, 'new', 'show')).toEqual({ home: 'show' })
    nextFeedSeen({ hideWatched: true, feedSeen }, 'home', 'hide')
    expect(feedSeen).toEqual({ home: 'show' })
    expect(SEEN_FILTER_FEEDS).toEqual(['discover', 'home'])
  })
})
