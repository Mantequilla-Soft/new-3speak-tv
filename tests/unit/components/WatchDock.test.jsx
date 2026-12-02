// @vitest-environment jsdom
// The action dock under the player (components/playVideo/WatchDock): primary
// tiles (vote, Share & earn) wear the accent tint at rest with a text-coloured
// icon and label (is-primary); other tiles only when they are on.
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import WatchDock from '../../../src/components/playVideo/WatchDock.jsx'

const tiles = [
  { id: 'vote', icon: 'arrow_upward', label: '56', primary: true, active: true },
  { id: 'shareEarn', icon: 'share', label: 'Share & earn', primary: true },
  { id: 'save', icon: 'bookmark', label: 'Save', active: true },
]
const tile = (name) => screen.getByRole('button', { name })

describe('WatchDock tiles', () => {
  it('vote and Share & earn are primary, Save is only on', () => {
    renderWithProviders(<WatchDock tiles={tiles} wide />)
    expect(tile('56')).toHaveClass('is-on', 'is-accent', 'is-primary', 'is-voted')
    expect(tile('Share & earn')).toHaveClass('is-on', 'is-accent', 'is-primary')
    expect(tile('Share & earn')).not.toHaveClass('is-voted')
    expect(tile('Save')).toHaveClass('is-on')
    expect(tile('Save')).not.toHaveClass('is-primary')
  })
})
