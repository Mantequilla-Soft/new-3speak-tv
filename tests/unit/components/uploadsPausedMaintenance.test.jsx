// @vitest-environment jsdom
// Uploads paused for planned maintenance (lib/uploadsPaused.jsx): a RUNTIME switch.
// /maintenance.json = {"uploadsPaused": true} stops every way into an upload with
// the maintenance popup; no file, other JSON, the SPA's HTML, an error or a slow
// answer all let uploads through (fails open).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from './_render.jsx'

const { useSupportBlock } = await import('../../../src/lib/supportBlockStore')
const {
  blockIfUploadsPausedNow, uploadsPausedForMaintenance, resetMaintenancePause, uploadEntryRoute,
  blockIfMaintenance, maintenanceRoute,
} = await import('../../../src/lib/uploadsPaused.jsx')
const { default: SupportModal } = await import('../../../src/components/SupportModal/SupportModal.jsx')

const answer = (status, body) => vi.fn(async () => ({ ok: status >= 200 && status < 300, status, text: async () => body }))

beforeEach(() => {
  resetMaintenancePause()
  useSupportBlock.getState().hideSupportBlock()
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('uploads paused for maintenance', () => {
  it('stops an upload with the maintenance popup when the switch is on', async () => {
    const fetchMock = answer(200, '{"uploadsPaused": true}')
    vi.stubGlobal('fetch', fetchMock)
    expect(await blockIfUploadsPausedNow()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toMatch(/^\/maintenance\.json\?t=\d+$/)
    expect(opts.cache).toBe('no-store')
    renderWithProviders(<SupportModal />)
    expect(await screen.findByRole('dialog', { name: 'Paused for maintenance' })).toBeInTheDocument()
    expect(screen.getByText(/creating new posts, uploads and streams is paused/)).toBeInTheDocument()
  })

  it.each([
    ['no file (404)', answer(404, 'Not Found')],
    ['the SPA fallback HTML', answer(200, '<!doctype html><html></html>')],
    ['the switch off', answer(200, '{"uploadsPaused": false}')],
    ['a truthy non-boolean', answer(200, '{"uploadsPaused": "yes"}')],
    ['a network error', vi.fn(async () => { throw new TypeError('Failed to fetch') })],
  ])('lets uploads through on %s', async (_name, fetchMock) => {
    vi.stubGlobal('fetch', fetchMock)
    expect(await blockIfUploadsPausedNow()).toBe(false)
    expect(useSupportBlock.getState().block).toBeNull()
  })

  it('lets uploads through when the answer takes longer than 2 s', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const p = uploadsPausedForMaintenance()
    await vi.advanceTimersByTimeAsync(2200)
    expect(await p).toBe(false)
  })

  it('reuses one answer for a click and the page it opens', async () => {
    const fetchMock = answer(200, '{"uploadsPaused": true}')
    vi.stubGlobal('fetch', fetchMock)
    await uploadsPausedForMaintenance()
    await uploadsPausedForMaintenance()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends an upload page opened by its URL to Home while paused', async () => {
    vi.stubGlobal('fetch', answer(200, '{"uploadsPaused": true}'))
    renderWithProviders(
      <>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/embed-studio" element={uploadEntryRoute(<p>studio</p>)} />
        </Routes>
        <SupportModal />
      </>,
      { route: '/embed-studio' },
    )
    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(screen.queryByText('studio')).not.toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: 'Paused for maintenance' })).toBeInTheDocument()
  })

  it('opens the upload page when the switch is off', async () => {
    vi.stubGlobal('fetch', answer(404, 'Not Found'))
    renderWithProviders(
      <Routes>
        <Route path="/" element={<p>home</p>} />
        <Route path="/embed-studio" element={uploadEntryRoute(<p>studio</p>)} />
      </Routes>,
      { route: '/embed-studio' },
    )
    expect(await screen.findByText('studio')).toBeInTheDocument()
    expect(useSupportBlock.getState().block).toBeNull()
  })

  it('pauses the other create flows (stream, snap, playlist) with the same switch', async () => {
    vi.stubGlobal('fetch', answer(200, '{"uploadsPaused": true}'))
    expect(await blockIfMaintenance()).toBe(true)
    expect(useSupportBlock.getState().block?.reason).toBe('maintenance')
    resetMaintenancePause(); useSupportBlock.getState().hideSupportBlock()
    vi.stubGlobal('fetch', answer(404, 'Not Found'))
    expect(await blockIfMaintenance()).toBe(false)
    expect(useSupportBlock.getState().block).toBeNull()
  })

  it('sends the go-live form opened by its URL to Home while paused', async () => {
    vi.stubGlobal('fetch', answer(200, '{"uploadsPaused": true}'))
    renderWithProviders(
      <>
        <Routes>
          <Route path="/" element={<p>home</p>} />
          <Route path="/openpods" element={maintenanceRoute(<p>go live</p>)} />
        </Routes>
        <SupportModal />
      </>,
      { route: '/openpods?create=1' },
    )
    expect(await screen.findByText('home')).toBeInTheDocument()
    expect(screen.queryByText('go live')).not.toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: 'Paused for maintenance' })).toBeInTheDocument()
  })
})
