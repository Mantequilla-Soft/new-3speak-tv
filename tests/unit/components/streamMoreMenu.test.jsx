// @vitest-environment jsdom
// The live page's More menu (components/openpods/StreamMoreMenu): rewind, clip,
// captions, the page's own extras and Report live there instead of on the
// phone rail and the desktop dock. The report window outlives the menu.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import i18n from '../../../src/i18n'

const m = vi.hoisted(() => ({ captions: true, clipAvailable: true }))
vi.mock('@snapie/hangouts-react', () => ({
  useLiveCaptions: () => ({ available: m.captions, lang: 'en-us', lines: [] }),
}))
vi.mock('../../../src/components/openpods/StreamClipButton', () => ({
  useStreamClip: () => ({ available: m.clipAvailable, busy: false, clip: vi.fn(() => Promise.resolve()), modal: null }),
}))
vi.mock('../../../src/components/openpods/StreamReportButton', () => ({
  default: ({ open }) => (open ? <div data-testid="report-window" /> : null),
}))

const { default: StreamMoreMenu } = await import('../../../src/components/openpods/StreamMoreMenu.jsx')

const rewind = { available: true, active: false, windowSec: 600, open: vi.fn(), close: vi.fn() }

describe('StreamMoreMenu', () => {
  beforeEach(async () => {
    m.captions = true
    m.clipAvailable = true
    rewind.open.mockClear()
    await i18n.changeLanguage('en')
  })

  it('rail: one More item; its sheet holds rewind, clip, captions, the extras and Report', () => {
    const hide = vi.fn()
    render(<StreamMoreMenu variant="rail" roomName="r1" host="badadib" rewind={rewind} captionsOn onToggleCaptions={() => {}}
      extraTiles={[false, { id: 'hide-controls', icon: 'visibility_off', label: 'Hide controls', onClick: hide }]} />)
    expect(screen.queryByText('Report')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    for (const name of [/rewind/i, /clip/i, /captions/i, 'Hide controls']) {
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide controls' }))
    expect(hide).toHaveBeenCalled()
    expect(screen.queryByRole('menuitem', { name: 'Hide controls' })).not.toBeInTheDocument()
  })

  it('leaves out what the stream does not offer', () => {
    m.captions = false
    m.clipAvailable = false
    render(<StreamMoreMenu variant="rail" roomName="r1" host="badadib" rewind={{ available: false }} />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.queryByRole('menuitem', { name: /captions/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /clip/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /rewind/i })).not.toBeInTheDocument()
  })

  it('dock: Report opens the report window, which stays after the menu closes', () => {
    render(<StreamMoreMenu roomName="r1" host="badadib" rewind={rewind} />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByText('Report'))
    expect(screen.getByTestId('report-window')).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('rewind tile starts the rewind', () => {
    render(<StreamMoreMenu roomName="r1" host="badadib" rewind={rewind} />)
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /rewind/i }))
    expect(rewind.open).toHaveBeenCalled()
  })
})
