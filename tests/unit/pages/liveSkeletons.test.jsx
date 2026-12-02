// @vitest-environment jsdom
// Loading placeholders on the watch, post and live pages: /live (page/Live.jsx)
// shows a grid of stream-tile skeletons while the first /streams answer is out
// (useLiveStreams' `loading` flag) instead of saying nobody is live, then the
// real tiles or the empty state; the watch page's SkeletonLoader keeps the
// player, title, dock and side panel boxes in the watch grid.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

const live = vi.hoisted(() => ({ list: [] }))
vi.mock('../../../src/hooks/useLiveStreams', () => ({ useLiveStreams: () => live.list }))
vi.mock('../../../src/components/Wallet/PointsDouble', () => ({ PointsDoubleHint: () => null }))

const { default: Live } = await import('../../../src/page/Live.jsx')
const { default: SkeletonLoader } = await import('../../../src/components/playVideo/SkeletonLoader.jsx')

const withLoading = (arr, loading) => Object.defineProperty(arr, 'loading', { value: loading })
const stream = { _liveStream: true, roomName: 'r1', author: 'badadib', owner: 'badadib', title: 'On air', views: 3 }

beforeEach(() => { live.list = [] })

describe('/live while the streams load', () => {
  it('shows stream-tile skeletons, not the empty state', () => {
    live.list = withLoading([], true)
    const { container } = renderWithProviders(<Live />)
    const grid = screen.getByLabelText('Loading…')
    expect(grid).toHaveAttribute('aria-busy', 'true')
    expect(grid.querySelectorAll('.live-tile-skel').length).toBeGreaterThan(0)
    expect(grid.querySelectorAll('.live-tile-skel__thumb').length).toBe(grid.querySelectorAll('.live-tile-skel').length)
    expect(screen.queryByText('Nobody is live right now.')).toBeNull()
    expect(container.querySelector('a.live-tile')).toBeNull()
  })

  it('once loaded with nobody on: the empty state', () => {
    live.list = withLoading([], false)
    renderWithProviders(<Live />)
    expect(screen.queryByLabelText('Loading…')).toBeNull()
    expect(screen.getByText('Nobody is live right now.')).toBeInTheDocument()
  })

  it('once loaded with a stream: its tile', () => {
    live.list = withLoading([stream], false)
    renderWithProviders(<Live />)
    expect(screen.queryByLabelText('Loading…')).toBeNull()
    expect(screen.getByRole('link', { name: /On air/ })).toHaveAttribute('href', '/watch/r1')
  })

  it('a list without the flag (a plain array) is treated as loaded', () => {
    renderWithProviders(<Live />)
    expect(screen.getByText('Nobody is live right now.')).toBeInTheDocument()
  })
})

describe('the watch page skeleton', () => {
  it('draws the player, title, dock and side boxes in the watch grid, marked busy', () => {
    const { container } = renderWithProviders(<SkeletonLoader />)
    const root = container.querySelector('.play-video.wv2.skeleton-loader')
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(root).toHaveAttribute('aria-label', 'Loading…')
    for (const part of ['.skeleton-video', '.skeleton-side', '.skeleton-title', '.skeleton-dock', '.skeleton-description']) {
      expect(root.querySelector(part)).not.toBeNull()
    }
    expect(root.querySelectorAll('.skeleton-dock > div')).toHaveLength(5)
  })
})
