/**
 * The channel's tabs (components/Userprofilepage/profileTabs): every ?tab= value
 * that ever worked still opens its view, the bar holds about six tabs, and a
 * view inside a tab is a chip there.
 */
import { describe, it, expect } from 'vitest'
import { parseProfileTab, profileGroupOf, profileViewForTab, profileTabParam, buildProfileTabs } from '../../../src/components/Userprofilepage/profileTabs'

const t = (k) => k
const values = (list) => list.map((x) => x.value)

describe('parseProfileTab', () => {
  it.each([
    'overview', 'video', 'shorts', 'audio', 'streams', 'playlists', 'community',
    'wall', 'members', 'supports', 'links', 'stats', 'comments', 'curation',
  ])('the old value %s still opens its view', (v) => {
    expect(parseProfileTab(v)).toBe(v)
  })

  it.each([
    ['supporters', 'supports'], ['videos', 'video'], ['content', 'video'], ['analytics', 'stats'],
    ['inbox', 'comments'], ['posts', 'community'], ['snaps', 'community'], ['Shorts', 'shorts'],
  ])('alias %s -> %s', (alias, view) => {
    expect(parseProfileTab(alias)).toBe(view)
  })

  it('the Content tab\'s first view is written ?tab=content; every other view by its own name', () => {
    expect(profileTabParam('video')).toBe('content')
    expect(parseProfileTab(profileTabParam('video'))).toBe('video')
    for (const v of ['overview', 'shorts', 'audio', 'streams', 'playlists', 'community', 'wall', 'stats']) {
      expect(profileTabParam(v)).toBe(v)
    }
  })

  it('none or an unknown one lands on Overview', () => {
    expect(parseProfileTab(null)).toBe('overview')
    expect(parseProfileTab('')).toBe('overview')
    expect(parseProfileTab('nope')).toBe('overview')
  })
})

describe('tabs and chips', () => {
  it('Videos, Shorts, Audio and Streams are in Content; Wall and Members in Community', () => {
    expect(['video', 'shorts', 'audio', 'streams'].map(profileGroupOf)).toEqual(['content', 'content', 'content', 'content'])
    expect(['community', 'wall', 'members'].map(profileGroupOf)).toEqual(['community', 'community', 'community'])
    expect(profileGroupOf('playlists')).toBe('playlists')
    expect(profileViewForTab('content')).toBe('video')
    expect(profileViewForTab('community')).toBe('community')
    expect(profileViewForTab('supports')).toBe('supports')
  })

  it('the owner: six tabs, no Analytics, Comments or Curation in the bar', () => {
    const { tabs } = buildProfileTabs({ t, view: 'overview', has: { supports: true, links: true, streams: true, wall: true, members: true } })
    expect(values(tabs)).toEqual(['overview', 'content', 'playlists', 'community', 'supports', 'links'])
    expect(tabs[1].label).toBe('profile.tabs.content')
  })

  it('a visitor: no Links tab, Supporters only when there are some', () => {
    expect(values(buildProfileTabs({ t, view: 'overview', has: {} }).tabs)).toEqual(['overview', 'content', 'playlists', 'community'])
    expect(values(buildProfileTabs({ t, view: 'overview', has: { supports: true } }).tabs)).toContain('supports')
  })

  it('?tab=shorts: the Content tab with the Shorts chip; Streams only when there are some', () => {
    const r = buildProfileTabs({ t, view: 'shorts', has: {} })
    expect(r.tab).toBe('content')
    expect(r.chips[0]).toEqual({ value: 'video', label: 'profile.tabs.videos' })
    expect(values(r.chips)).toEqual(['video', 'shorts', 'audio'])
    expect(values(buildProfileTabs({ t, view: 'video', has: { streams: true } }).chips)).toEqual(['video', 'shorts', 'audio', 'streams'])
  })

  it('Community has chips only with a wall or a members shelf', () => {
    expect(buildProfileTabs({ t, view: 'community', has: {} }).chips).toEqual([])
    const r = buildProfileTabs({ t, view: 'community', has: { wall: true, members: true } })
    expect(r.tab).toBe('community')
    expect(r.chips).toEqual([
      { value: 'community', label: 'profile.tabs.posts' },
      { value: 'wall', label: 'memberships.wall.tab' },
      { value: 'members', label: 'profile.tabs.members' },
    ])
  })

  it('Moments is a tab of its own, after Playlists, only where there is something', () => {
    expect(values(buildProfileTabs({ t, view: 'overview', has: {} }).tabs)).not.toContain('moments')
    const r = buildProfileTabs({ t, view: 'moments', has: { moments: true } })
    expect(values(r.tabs)).toEqual(['overview', 'content', 'playlists', 'moments', 'community'])
    expect(r.tab).toBe('moments')
    expect(r.chips).toEqual([])
    expect(profileTabParam('moments')).toBe('moments')
  })

  it('a deep link to a view the channel lacks still marks it', () => {
    expect(values(buildProfileTabs({ t, view: 'streams', has: {} }).chips)).toContain('streams')
    expect(values(buildProfileTabs({ t, view: 'members', has: {} }).chips)).toEqual(['community', 'members'])
  })

  it('Analytics, Comments and Curation show in the bar only while open, and only when allowed', () => {
    for (const view of ['stats', 'comments', 'curation']) {
      const { tabs, tab, chips } = buildProfileTabs({ t, view, has: {} })
      expect(tab).toBe(view)
      expect(values(tabs).at(-1)).toBe(view)
      expect(chips).toEqual([])
    }
    expect(values(buildProfileTabs({ t, view: 'stats', has: { stats: false } }).tabs)).not.toContain('stats')
  })
})
