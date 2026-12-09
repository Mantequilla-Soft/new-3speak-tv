/**
 * Home tabs from the address (lib/homeTabs): the old feed pages' names and the
 * renamed first tab map onto the Home section keys; anything else is "no
 * preference". The query of the old address survives the move.
 */
import { describe, it, expect } from 'vitest'
import { resolveHomeTab, homeTabPath, followFeedQuery } from '../../../src/lib/homeTabs'

describe('resolveHomeTab', () => {
  it.each([
    ['discover', 'discover'], ['foryou', 'discover'], ['for-you', 'discover'], ['For-You', 'discover'],
    ['home', 'home'], ['following', 'home'], ['follow', 'home'],
    ['interests', 'interests'], ['new', 'new'], [' new ', 'new'],
  ])('%s -> %s', (value, key) => {
    expect(resolveHomeTab(value)).toBe(key)
    expect(resolveHomeTab(value, { authenticated: true })).toBe(key)
  })

  it('trending is the second tab signed out, the first one signed in', () => {
    expect(resolveHomeTab('trending')).toBe('home')
    expect(resolveHomeTab('trending', { authenticated: true })).toBe('discover')
  })

  it('no value or an unknown one is no preference', () => {
    expect(resolveHomeTab(null)).toBeNull()
    expect(resolveHomeTab('')).toBeNull()
    expect(resolveHomeTab('promoted')).toBeNull()
  })
})

describe('homeTabPath', () => {
  it('sets the tab and keeps the rest of the query', () => {
    expect(homeTabPath('new')).toBe('/?tab=new')
    expect(homeTabPath('new', '?utm_source=x&tab=old')).toBe('/?utm_source=x&tab=new')
  })
})

describe('followFeedQuery', () => {
  it('asks for date order only for Newest first', () => {
    expect(followFeedQuery('newest')).toBe('&chrono=1')
    expect(followFeedQuery('recommended')).toBe('')
    expect(followFeedQuery(undefined)).toBe('')
  })
})
