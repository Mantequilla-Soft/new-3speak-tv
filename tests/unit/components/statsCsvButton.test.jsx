// @vitest-environment jsdom
// Stats as CSV, a 3Speak Pro perk (owner 2026-12-20): the "Download CSV" button
// (components/CreatorStats/ProCsvButton.jsx) and the one on a video's stats
// (VideoStats.jsx). Pro downloads; a free account sees the button with the Pro
// badge, leading to the Pro plans; nothing while the Pro status loads or signed
// out. What goes in the file: tests/unit/lib/statsCsv.test.js. The channel's
// button: creatorStats.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ premium: { premium: true }, subs: true, data: null }))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: (u) => (u ? m.premium : null) }))
vi.mock('../../../src/utils/config', async (orig) => ({ ...(await orig()), get ENABLE_SUBS() { return m.subs } }))
vi.mock('../../../src/hooks/useSeekPreview', () => ({ default: () => ({ videoRef: { current: null }, preview: { visible: false, leftPx: 0, time: 0 }, previewWidth: 0, frameless: true, showAt: () => {}, hide: () => {}, fmtTime: () => '0:00' }) }))
vi.mock('../../../src/lib/creatorStats', async (orig) => ({ ...(await orig()), fetchVideoAnalytics: async () => m.data }))
const downloadCsv = vi.hoisted(() => vi.fn())
vi.mock('../../../src/lib/csvExport', async (orig) => ({ ...(await orig()), downloadCsv }))

const { useAppStore } = await import('../../../src/lib/store')
const { default: ProCsvButton } = await import('../../../src/components/CreatorStats/ProCsvButton.jsx')
const { default: VideoStats } = await import('../../../src/components/CreatorStats/VideoStats.jsx')

beforeEach(() => {
  m.premium = { premium: true }
  m.subs = true
  downloadCsv.mockReset()
  useAppStore.setState({ user: 'badadib' })
})

describe('Download CSV button', () => {
  it('Pro: a button that downloads', () => {
    const onDownload = vi.fn()
    renderWithProviders(<ProCsvButton onDownload={onDownload} />)
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }))
    expect(onDownload).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('free: the same words with the Pro badge, leading to the Pro plans', () => {
    m.premium = { premium: false }
    const onDownload = vi.fn()
    renderWithProviders(<ProCsvButton onDownload={onDownload} />)
    const link = screen.getByRole('link', { name: /^Download CSV/ })
    expect(link).toHaveAttribute('href', '/wallet/badadib#pro')
    expect(link).toHaveAttribute('title', 'Stats as CSV come with 3Speak Pro')
    expect(link.querySelector('.pro-lock-badge')).not.toBeNull()
    fireEvent.click(link)
    expect(onDownload).not.toHaveBeenCalled()
    expect(screen.getByTestId('location')).toHaveTextContent('/wallet/badadib')
  })

  it('nothing while the status loads, signed out, or for free where Pro is not sold', () => {
    for (const setup of [
      () => { m.premium = {} },
      () => { useAppStore.setState({ user: null }) },
      () => { m.premium = { premium: false }; m.subs = false },
    ]) {
      m.premium = { premium: true }
      m.subs = true
      useAppStore.setState({ user: 'badadib' })
      setup()
      const { container, unmount } = renderWithProviders(<ProCsvButton onDownload={vi.fn()} />)
      expect(container.querySelector('.pro-csv')).toBeNull()
      unmount()
    }
  })
})

describe("a video's stats as CSV", () => {
  const DATA = {
    permlink: 'my-video', sessions: 5, viewers: 4, watchSeconds: 100, avgPct: 50, avgRate: 1, duration: 100,
    retention: [100, 80, 60, 50], replay: { normalized: [0.2, 1] },
  }

  it('Pro downloads both curves, named after the video', async () => {
    m.data = DATA
    renderWithProviders(<VideoStats username="badadib" permlink="hive-my-video" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Download CSV' }))
    const [name, text] = downloadCsv.mock.calls[0]
    expect(name).toBe('3speak-video-stats-my-video.csv')
    expect(text.split('\r\n')[0]).toBe('Position (%),Time (seconds),Still watching (%),Most replayed (0 to 1)')
    expect(text.split('\r\n')[2]).toBe('25,25,80,0.2')
  })

  it('no button on a video without views', async () => {
    m.data = { ...DATA, sessions: 0 }
    renderWithProviders(<VideoStats username="badadib" permlink="hive-my-video" />)
    await screen.findByText(/./, { selector: '.vs-chart-empty' })
    expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull()
  })
})
