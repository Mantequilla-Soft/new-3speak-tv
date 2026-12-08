// @vitest-environment jsdom
// What 3Speak offered as toasts on this visit waits on top of the bell's All
// tab (components/nav/OfferNotifications, lib/offers): newest first, each with
// its preview line; a row opens its popup and leaves the list.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { useOffers, addOffer } = await import('../../../src/lib/offers')
const { default: OfferNotifications } = await import('../../../src/components/nav/OfferNotifications.jsx')

beforeEach(() => useOffers.setState({ offers: [], seen: new Set() }))

describe('offers in the bell', () => {
  it('nothing without offers', () => {
    const { container } = renderWithProviders(<OfferNotifications />)
    expect(container.querySelector('.offer-notifs-section')).toBeNull()
  })

  it('lists them newest first with their preview, and a click opens one and takes it out', () => {
    const openPoints = vi.fn()
    const onOpen = vi.fn()
    addOffer({ id: 'whats-new', title: 'We shipped an update!', description: 'v2.0.259 · Shorts', icon: 'auto_awesome', open: vi.fn() })
    addOffer({ id: 'points-intro', title: 'Meet 3Speak Points', description: 'Your points: 290', icon: 'toll', open: openPoints })
    renderWithProviders(<OfferNotifications onOpen={onOpen} />)
    expect(screen.getByText('From 3Speak')).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Meet 3Speak PointsYour points: 290'),
      expect.stringContaining('We shipped an update!v2.0.259 · Shorts'),
    ])
    fireEvent.click(screen.getByText('Meet 3Speak Points'))
    expect(onOpen).toHaveBeenCalled()
    expect(openPoints).toHaveBeenCalled()
    expect(useOffers.getState().offers.map((o) => o.id)).toEqual(['whats-new'])
  })

  it('unseen ones have the wash until the bell marks them seen', () => {
    addOffer({ id: 'a', title: 'A', description: 'a', icon: 'link', open: vi.fn() })
    renderWithProviders(<OfferNotifications />)
    expect(screen.getByRole('listitem').className).toMatch(/unseen/)
    act(() => useOffers.getState().markSeen())
    expect(screen.getByRole('listitem').className).not.toMatch(/unseen/)
  })

  it('the same offer again replaces the old one', () => {
    addOffer({ id: 'a', title: 'Old', description: '', icon: 'link', open: vi.fn() })
    addOffer({ id: 'a', title: 'New', description: '', icon: 'link', open: vi.fn() })
    expect(useOffers.getState().offers.map((o) => o.title)).toEqual(['New'])
  })
})
