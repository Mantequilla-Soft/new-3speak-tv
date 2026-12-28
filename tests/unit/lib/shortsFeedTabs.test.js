// The top bar's Shorts menu (components/nav/Nav.jsx) asks an open Shorts feed to
// show one of its tabs (page/Short.jsx uses feedToSwitchTo): a different tab
// switches, the one already showing stays as it is.
import { describe, it, expect } from 'vitest'
import { feedToSwitchTo } from '../../../src/lib/shortsFeedTabs'

describe('a tab picked from the top bar\'s Shorts menu', () => {
  it('switches to a tab that is not showing', () => {
    expect(feedToSwitchTo('ideas', 'discover')).toBe('ideas')
    expect(feedToSwitchTo('interests', 'ideas')).toBe('interests')
    expect(feedToSwitchTo('discover', 'ideas')).toBe('discover')
  })

  it('leaves the tab that is already showing as it is (any other stored mode shows Discover)', () => {
    expect(feedToSwitchTo('ideas', 'ideas')).toBeNull()
    expect(feedToSwitchTo('discover', 'discover')).toBeNull()
    expect(feedToSwitchTo('discover', undefined)).toBeNull()
  })

  it('ignores anything that is not a tab', () => {
    expect(feedToSwitchTo('stories', 'discover')).toBeNull()
    expect(feedToSwitchTo(undefined, 'discover')).toBeNull()
  })
})
