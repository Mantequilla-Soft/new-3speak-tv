// @vitest-environment jsdom
// The fullscreen player's action row (components/playVideo/FullscreenActions,
// owner 2026-12-27 "like on YouTube"): icon buttons with their label as name
// and tooltip, More opening the dock's menu above the row. An item with `stay`
// runs over the fullscreen player; every other one goes through `leave` first,
// which takes the player out of fullscreen and then runs it.
import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import FullscreenActions from '../../../src/components/playVideo/FullscreenActions.jsx'

const make = () => {
  const vote = vi.fn()
  const comment = vi.fn()
  const share = vi.fn()
  const listen = vi.fn()
  const report = vi.fn()
  const leave = vi.fn((run) => run())
  const tiles = [
    { id: 'vote', icon: 'arrow_upward', label: '12', ariaLabel: 'Vote for this video', title: 'Vote for this video', active: true, stay: true, onClick: vote },
    { id: 'comment', icon: 'chat_bubble', label: '3', ariaLabel: 'Comment', onClick: comment },
    { id: 'share', icon: 'share', label: 'Share', stay: true, onClick: share },
  ]
  const moreTiles = [{ id: 'listen', icon: 'headphones', label: 'Listen', onClick: listen }]
  const moreRows = [{ id: 'report', icon: 'flag', label: 'Report', stay: true, onClick: report }]
  return { vote, comment, share, listen, report, leave, tiles, moreTiles, moreRows }
}
const btn = (name) => screen.getByRole('button', { name })

describe('FullscreenActions', () => {
  it('draws one icon button per action, named by its label, with the tooltip', () => {
    const m = make()
    renderWithProviders(<FullscreenActions tiles={m.tiles} moreTiles={m.moreTiles} moreRows={m.moreRows} leave={m.leave} />)
    expect(screen.getByRole('toolbar')).toBeInTheDocument()
    expect(btn('Vote for this video')).toHaveAttribute('data-tip', 'Vote for this video')
    expect(btn('Vote for this video')).toHaveClass('is-on')
    expect(btn('Vote for this video')).toHaveAttribute('aria-pressed', 'true')
    expect(btn('Comment')).toHaveAttribute('data-tip', 'Comment')
    expect(btn('Share')).toBeInTheDocument()
    expect(btn('More')).toHaveAttribute('aria-expanded', 'false')
  })

  it('a staying action runs right away, in fullscreen', () => {
    const m = make()
    renderWithProviders(<FullscreenActions tiles={m.tiles} leave={m.leave} />)
    fireEvent.click(btn('Vote for this video'))
    fireEvent.click(btn('Share'))
    expect(m.vote).toHaveBeenCalledTimes(1)
    expect(m.share).toHaveBeenCalledTimes(1)
    expect(m.leave).not.toHaveBeenCalled()
  })

  it('any other action leaves fullscreen first, then runs', () => {
    const m = make()
    let pending = null
    const leave = vi.fn((run) => { pending = run })
    renderWithProviders(<FullscreenActions tiles={m.tiles} leave={leave} />)
    fireEvent.click(btn('Comment'))
    expect(leave).toHaveBeenCalledTimes(1)
    expect(m.comment).not.toHaveBeenCalled()
    pending()
    expect(m.comment).toHaveBeenCalledTimes(1)
  })

  it('More opens the menu above the row; its items go through the same door', () => {
    const m = make()
    renderWithProviders(<FullscreenActions tiles={m.tiles} moreTiles={m.moreTiles} moreRows={m.moreRows} leave={m.leave} />)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(btn('More'))
    expect(btn('More')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Listen'))
    expect(m.leave).toHaveBeenCalledTimes(1)
    expect(m.listen).toHaveBeenCalledTimes(1)
    // The menu closed with the click.
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(btn('More'))
    fireEvent.click(screen.getByText('Report'))
    expect(m.report).toHaveBeenCalledTimes(1)
    expect(m.leave).toHaveBeenCalledTimes(1)
  })

  it('a click outside closes the menu', () => {
    const m = make()
    renderWithProviders(<FullscreenActions tiles={m.tiles} moreTiles={m.moreTiles} leave={m.leave} />)
    fireEvent.click(btn('More'))
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('no More button when there is nothing more', () => {
    const m = make()
    renderWithProviders(<FullscreenActions tiles={m.tiles} leave={m.leave} />)
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  })

  it('clicks stay in the row: the video behind does not toggle play', () => {
    const m = make()
    const behind = vi.fn()
    renderWithProviders(<div onClick={behind}><FullscreenActions tiles={m.tiles} leave={m.leave} /></div>)
    fireEvent.click(btn('Share'))
    expect(behind).not.toHaveBeenCalled()
  })
})

// Flags on the timeline stand above the bar: the row moves up clear of them.
describe('FullscreenActions over a timeline with flags', () => {
  it('is raised only when asked', () => {
    const m = make()
    const { unmount } = renderWithProviders(<FullscreenActions tiles={m.tiles} leave={m.leave} raised />)
    expect(screen.getByRole('toolbar')).toHaveClass('fs-actions', 'is-raised')
    unmount()
    renderWithProviders(<FullscreenActions tiles={m.tiles} leave={m.leave} />)
    expect(screen.getByRole('toolbar')).not.toHaveClass('is-raised')
  })
})
