// @vitest-environment jsdom
// The action dock under the player (components/playVideo/WatchDock): primary
// tiles (vote, Share & earn) wear the accent tint at rest with a text-coloured
// icon and label (is-primary); other tiles only when they are on.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import WatchDock, { popoverPlacement } from '../../../src/components/playVideo/WatchDock.jsx'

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

// Hype sits in the dock on a wide screen and in More on a phone (owner 2026-12-02).
describe('wideOnly / narrowOnly tiles', () => {
  const hype = { id: 'hype', icon: 'local_fire_department', label: 'Hype' }
  const dock = [...tiles, { ...hype, wideOnly: true }]
  const more = [{ id: 'report-ish', icon: 'flag', label: 'Other' }, { ...hype, narrowOnly: true }]

  it('wide: Hype is a dock tile and not in More', () => {
    renderWithProviders(<WatchDock tiles={dock} moreTiles={more} wide />)
    expect(screen.getAllByRole('button', { name: 'Hype' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getAllByText('Hype')).toHaveLength(1)
  })

  it('narrow: no Hype tile in the dock, it is in More', () => {
    renderWithProviders(<WatchDock tiles={dock} moreTiles={more} wide={false} />)
    expect(screen.queryByRole('button', { name: 'Hype' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByText('Hype')).toBeInTheDocument()
  })
})

// A second menu next to More (owner 2026-12-27): save a part, clip, Share & earn.
describe('the Extras menu', () => {
  const extras = [{ id: 'savePart', icon: 'bookmark_add', label: 'Save this part' }, { id: 'clip', icon: 'content_cut', label: 'Clip video', onClick: vi.fn() }]
  const more = [{ id: 'listen', icon: 'headphones', label: 'Listen' }]

  it.each([['wide', true], ['narrow', false]])('%s: its own button, one menu open at a time, a pick closes it', (_name, wide) => {
    renderWithProviders(<WatchDock tiles={tiles} extrasTiles={extras} moreTiles={more} wide={wide} />)
    expect(screen.queryByText('Clip video')).toBeNull()
    fireEvent.click(tile('Extras'))
    expect(screen.getByText('Save this part')).toBeInTheDocument()
    expect(screen.queryByText('Listen')).toBeNull()
    fireEvent.click(tile('More'))
    expect(screen.queryByText('Clip video')).toBeNull()
    expect(screen.getByText('Listen')).toBeInTheDocument()
    fireEvent.click(tile('Extras'))
    fireEvent.click(screen.getByText('Clip video'))
    expect(extras[1].onClick).toHaveBeenCalled()
    expect(screen.queryByText('Clip video')).toBeNull()
    extras[1].onClick.mockClear()
  })

  it('is not there with nothing in it', () => {
    renderWithProviders(<WatchDock tiles={tiles} moreTiles={more} wide />)
    expect(screen.queryByRole('button', { name: 'Extras' })).toBeNull()
  })
})

describe('the More popover opens upwards when it does not fit below', () => {
  const rect = (top, bottom) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top })

  it('popoverPlacement: below when it fits, above when it does not and above has more room', () => {
    expect(popoverPlacement(rect(200, 264), 400, 1000)).toEqual({ up: false, maxHeight: 672 })
    expect(popoverPlacement(rect(700, 764), 400, 1000)).toEqual({ up: true, maxHeight: 620 })
    // Too tall for both sides: the bigger side, capped (it scrolls inside).
    expect(popoverPlacement(rect(300, 364), 900, 1000).up).toBe(false)
    expect(popoverPlacement(rect(560, 624), 900, 1000).up).toBe(true)
  })

  const origRect = Element.prototype.getBoundingClientRect
  afterEach(() => { Element.prototype.getBoundingClientRect = origRect })

  it('the menu gets the up class when the tiles sit low in the window', () => {
    Element.prototype.getBoundingClientRect = function () {
      return this.classList?.contains('wv2-dock') ? rect(window.innerHeight - 120, window.innerHeight - 56) : rect(0, 0)
    }
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return this.classList?.contains('wv2-dock__menu') ? 400 : 0 } })
    renderWithProviders(<WatchDock tiles={tiles} moreTiles={[{ id: 'x', icon: 'flag', label: 'Other' }]} wide />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    const menu = screen.getByRole('menu')
    expect(menu).toHaveClass('wv2-dock__menu--up')
    expect(menu.style.maxHeight).not.toBe('')
    delete HTMLElement.prototype.scrollHeight
  })
})
