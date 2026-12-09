// Where the mini player stays away (components/MiniPlayer/miniPlayerRoutes):
// path prefixes, subpaths included, plus the watch and profile pages.
import { describe, it, expect } from 'vitest'
import { miniPlayerHiddenOn } from '../../../src/components/MiniPlayer/miniPlayerRoutes'

describe('miniPlayerHiddenOn', () => {
  it('hides on the studios, upload, Shorts, live streams and audio pages, subpaths included', () => {
    for (const p of ['/embed-studio', '/embed-studio/x', '/studio', '/studio/details', '/upload', '/upload/step',
      '/shorts', '/shorts/stories', '/watch/room1', '/l/room1', '/audio', '/audio/badadib/ep1']) {
      expect(miniPlayerHiddenOn(p), p).toBe(true)
    }
  })

  it('hides on a watch page and a profile', () => {
    expect(miniPlayerHiddenOn('/@badadib/some-video')).toBe(true)
    expect(miniPlayerHiddenOn('/@badadib')).toBe(true)
  })

  it('shows elsewhere, and a name that only starts the same is not a prefix', () => {
    for (const p of ['/', '/trend', '/live', '/leaderboard', '/audios', '/uploads-help', '/wallet']) {
      expect(miniPlayerHiddenOn(p), p).toBe(false)
    }
  })
})
