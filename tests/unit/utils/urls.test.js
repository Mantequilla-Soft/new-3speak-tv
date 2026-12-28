import { describe, it, expect } from 'vitest'
import { profilePath, watchPath, parseHivePath, isWatchPath, isProfilePath, lowercaseAccountPath, bareAccountName } from '../../../src/utils/urls'

describe('building addresses', () => {
  it('a profile is /@user, with an optional query', () => {
    expect(profilePath('alice')).toBe('/@alice')
    expect(profilePath('alice', 'tab=shorts')).toBe('/@alice?tab=shorts')
    expect(profilePath('alice', '?tab=audio')).toBe('/@alice?tab=audio')
    expect(profilePath('alice', '')).toBe('/@alice')
  })

  it('a video is /@author/permlink, whatever the query starts with', () => {
    expect(watchPath('alice', 'my-vid')).toBe('/@alice/my-vid')
    expect(watchPath('alice', 'my-vid', 't=65')).toBe('/@alice/my-vid?t=65')
    expect(watchPath('alice', 'my-vid', '&playlist=x&pos=2')).toBe('/@alice/my-vid?playlist=x&pos=2')
    expect(watchPath('alice', 'my-vid', '?t=1')).toBe('/@alice/my-vid?t=1')
  })
})

describe('reading addresses', () => {
  it('tells profiles, shorts tabs and posts apart', () => {
    expect(parseHivePath('/@alice')).toEqual({ kind: 'profile', user: 'alice' })
    expect(parseHivePath('/@alice/')).toEqual({ kind: 'profile', user: 'alice' })
    expect(parseHivePath('/@alice/shorts')).toEqual({ kind: 'shorts', user: 'alice' })
    expect(parseHivePath('/@alice/my-vid')).toEqual({ kind: 'post', author: 'alice', permlink: 'my-vid' })
  })

  it('leaves /@user/links to Spotlight and other paths alone', () => {
    expect(parseHivePath('/@alice/links')).toBeNull()
    expect(parseHivePath('/p/alice')).toBeNull()
    expect(parseHivePath('/watch')).toBeNull()
  })

  it('knows the watch page and the profile page under both addresses', () => {
    expect(isWatchPath('/watch')).toBe(true)
    expect(isWatchPath('/@alice/my-vid')).toBe(true)
    expect(isWatchPath('/@alice')).toBe(false)
    expect(isWatchPath('/watch/room1')).toBe(false)
    expect(isProfilePath('/@alice')).toBe(true)
    expect(isProfilePath('/@alice/shorts')).toBe(true)
    expect(isProfilePath('/p/alice')).toBe(true)
    expect(isProfilePath('/user/alice')).toBe(true)
    expect(isProfilePath('/@alice/my-vid')).toBe(false)
  })
})

describe('lowercaseAccountPath', () => {
  it('lowercases the account of a /@ address, and only that', () => {
    expect(lowercaseAccountPath('/@Vynith')).toBe('/@vynith')
    expect(lowercaseAccountPath('/@BadAdib/My-Video')).toBe('/@badadib/My-Video')
  })
  it('leaves a lowercase or a non-/@ address alone', () => {
    expect(lowercaseAccountPath('/@badadib/shorts')).toBe('/@badadib/shorts')
    expect(lowercaseAccountPath('/Shorts')).toBe('/Shorts')
  })
})


describe('bareAccountName', () => {
  it('reads a one-segment address as the account it could be, in lowercase', () => {
    expect(bareAccountName('/tibfox')).toBe('tibfox')
    expect(bareAccountName('/BadAdib/')).toBe('badadib')
    expect(bareAccountName('/threespeak-pro')).toBe('threespeak-pro')
    expect(bareAccountName('/foo.bar1')).toBe('foo.bar1')
  })

  it('says null for anything that cannot be a Hive account name', () => {
    for (const p of ['/', '/ab', '/abcdefghijklmnopq', '/1abc', '/abc-', '/ab.cde', '/a_b_c', '/@tibfox', '/tibfox/videos', '/caf%C3%A9', '', null]) {
      expect(bareAccountName(p), String(p)).toBe(null)
    }
  })
})
