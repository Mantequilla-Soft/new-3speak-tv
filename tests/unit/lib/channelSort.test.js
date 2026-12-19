/**
 * The order of a channel's Content tab (src/lib/channelSort.js): which orders a
 * view offers, what `?sort=` means for it, and audio's own sort.
 */
import { describe, it, expect } from 'vitest'
import { CHANNEL_SORTS, channelSortsFor, channelSortFor, channelSortLabelKey, sortAudioList } from '../../../src/lib/channelSort'

describe('which orders', () => {
  it('videos, shorts and streams offer all seven; audio has no votes, rewards or comments', () => {
    expect(CHANNEL_SORTS).toEqual(['newest', 'oldest', 'views', 'votes', 'rewards', 'comments', 'title'])
    for (const v of ['video', 'shorts', 'streams']) expect(channelSortsFor(v)).toEqual(CHANNEL_SORTS)
    expect(channelSortsFor('audio')).toEqual(['newest', 'oldest', 'views', 'title'])
  })

  it('?sort= counts on the Content tab only, and only an order the view offers', () => {
    expect(channelSortFor('video', 'Views')).toBe('views')
    expect(channelSortFor('shorts', 'comments')).toBe('comments')
    expect(channelSortFor('audio', 'votes')).toBe('newest')
    expect(channelSortFor('audio', 'title')).toBe('title')
    expect(channelSortFor('overview', 'views')).toBe('newest')
    expect(channelSortFor('community', 'oldest')).toBe('newest')
    expect(channelSortFor('video', 'popular')).toBe('newest')
    expect(channelSortFor('video', null)).toBe('newest')
  })

  it('audio\'s views are plays', () => {
    expect(channelSortLabelKey('views', 'audio')).toBe('profile.sort.plays')
    expect(channelSortLabelKey('views', 'video')).toBe('profile.sort.views')
    expect(channelSortLabelKey('title', 'audio')).toBe('profile.sort.title')
  })
})

describe('sortAudioList', () => {
  const list = [
    { permlink: 'b', title: 'banana 10', plays: 4, createdAt: '2026-12-03T00:00:00Z' },
    { permlink: 'a', title: 'Äpfel', plays: 9, createdAt: '2026-12-01T00:00:00Z' },
    { permlink: 'c', title: 'banana 9', plays: 4, createdAt: '2026-12-05T00:00:00Z' },
    { permlink: 'd', title: '', plays: 0, createdAt: '2026-12-04T00:00:00Z' },
  ]
  const order = (sort) => sortAudioList(list, sort).map((x) => x.permlink)

  it('newest, oldest, plays (ties newest first) and title (no title last)', () => {
    expect(order('newest')).toEqual(['c', 'd', 'b', 'a'])
    expect(order('oldest')).toEqual(['a', 'b', 'd', 'c'])
    expect(order('views')).toEqual(['a', 'c', 'b', 'd'])
    expect(order('title')).toEqual(['a', 'c', 'b', 'd'])
  })

  it('leaves the list it was given alone', () => {
    sortAudioList(list, 'title')
    expect(list.map((x) => x.permlink)).toEqual(['b', 'a', 'c', 'd'])
  })
})
