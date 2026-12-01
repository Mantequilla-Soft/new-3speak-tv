// Share & earn pools joined from this browser (src/lib/shareJoined.js): a personal
// link (&s=) that was copied or shared marks its pool as joined, per sharer.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  parseShareLink, poolKey, readShareJoined, rememberShareJoined, pruneShareJoined,
} from '../../../src/lib/shareJoined.js'

beforeEach(() => localStorage.clear())

describe('parseShareLink', () => {
  it('reads the sharer and the pool from watch and Shorts links', () => {
    expect(parseShareLink('https://3speak.tv/watch?v=badadib/abc&s=Fan')).toEqual({ sharer: 'fan', key: 'badadib/abc' })
    expect(parseShareLink('https://preview.3speak.tv/shorts?v=@BadAdib/xyz&s=@fan&t=12')).toEqual({ sharer: 'fan', key: 'badadib/xyz' })
  })

  it('ignores links without a sharer or a full video id, and junk', () => {
    expect(parseShareLink('https://3speak.tv/watch?v=badadib/abc')).toBeNull()
    expect(parseShareLink('https://3speak.tv/@badadib/abc')).toBeNull()
    expect(parseShareLink('https://3speak.tv/watch?v=badadib&s=fan')).toBeNull()
    expect(parseShareLink('https://3speak.tv/watch?v=badadib/&s=fan')).toBeNull()
    expect(parseShareLink(null)).toBeNull()
  })
})

describe('rememberShareJoined', () => {
  it('records the pool for the sharer in the link, once, newest last', () => {
    rememberShareJoined('https://3speak.tv/watch?v=alice/a&s=fan')
    rememberShareJoined('https://3speak.tv/watch?v=bob/b&s=fan')
    rememberShareJoined('https://3speak.tv/watch?v=alice/a&s=fan&t=30')
    expect(readShareJoined('fan')).toEqual(['bob/b', 'alice/a'])
    expect(readShareJoined('other')).toEqual([])
  })

  it('does nothing for a link without a sharer', () => {
    rememberShareJoined('https://3speak.tv/@alice/a')
    expect(localStorage.length).toBe(0)
  })

  it('keeps at most 200 pools', () => {
    for (let i = 0; i < 205; i += 1) rememberShareJoined(`https://3speak.tv/watch?v=alice/p${i}&s=fan`)
    const keys = readShareJoined('fan')
    expect(keys).toHaveLength(200)
    expect(keys[0]).toBe('alice/p5')
  })

  it('survives unreadable and unwritable storage', () => {
    localStorage.setItem('3speak_share_joined:fan', '{nope')
    expect(readShareJoined('fan')).toEqual([])
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(() => rememberShareJoined('https://3speak.tv/watch?v=alice/a&s=fan')).not.toThrow()
  })
})

describe('pruneShareJoined', () => {
  it('drops pools that are no longer running', () => {
    rememberShareJoined('https://3speak.tv/watch?v=alice/a&s=fan')
    rememberShareJoined('https://3speak.tv/watch?v=bob/b&s=fan')
    expect(pruneShareJoined('fan', new Set([poolKey('Bob', 'b')]))).toEqual(['bob/b'])
    expect(readShareJoined('fan')).toEqual(['bob/b'])
  })
})
