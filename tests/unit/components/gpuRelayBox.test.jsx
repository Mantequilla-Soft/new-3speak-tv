// @vitest-environment jsdom
// The GPU relay box (components/openpods/GpuRelayBox.jsx) and where it shows
// on the templates page (StreamTemplates.jsx): the streamer's own GPU server
// for OBS, in each state, with Start / Try again. On the templates page a
// relay test account (not Pro) gets the OBS boxes too, and the page only
// reads the status: it starts the server when asked.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders, stubClipboard, stubMatchMedia } from './_render.jsx'

const API = 'https://live.example'
const api = vi.hoisted(() => ({ listTemplates: vi.fn() }))
vi.mock('../../../src/utils/streamTemplates', async (orig) => ({
  ...(await orig()),
  TEMPLATES_API_URL: 'https://live.example',
  listTemplates: api.listTemplates,
  getTemplateStatus: vi.fn(async () => ({ state: 'idle' })),
}))
vi.mock('../../../src/components/studio/MarkdownComposer', () => ({ default: () => <textarea /> }))
vi.mock('../../../src/components/openpods/AnnounceOptions', () => ({ default: () => null }))
vi.mock('../../../src/utils/postingAuthority', () => ({ hasThreespeakPostingAuth: vi.fn(async () => true), addThreespeakToPostingAuth: vi.fn(), waitForThreespeakPostingAuth: vi.fn() }))

const { default: GpuRelayBox } = await import('../../../src/components/openpods/GpuRelayBox.jsx')
const { StreamTemplatesPanel } = await import('../../../src/components/openpods/StreamTemplates.jsx')

const OFF = { enabled: false, eligible: false, state: 'off', since: null, gpu: null, location: null, encoder: null, error: null, idleMinutesLeft: null }
const on = (over) => ({ ...OFF, enabled: true, eligible: true, state: 'idle', ...over })
const fakeRelay = (status, over) => ({ status, eligible: !!status?.eligible, busy: false, warm: vi.fn(async () => {}), refresh: vi.fn(), ...over })

beforeEach(() => { stubMatchMedia(false) })

describe('GpuRelayBox', () => {
  it('shows nothing while the relay is off, or not on for this streamer', () => {
    const { container, rerender } = renderWithProviders(<GpuRelayBox relay={fakeRelay(null)} />)
    expect(container.querySelector('.gpu-relay')).toBeNull()
    rerender(<GpuRelayBox relay={fakeRelay({ ...OFF, enabled: true })} />)
    expect(container.querySelector('.gpu-relay')).toBeNull()
  })

  it('not running: says so, explains it, and Start starts it', () => {
    const relay = fakeRelay(on())
    renderWithProviders(<GpuRelayBox relay={relay} />)
    expect(screen.getByRole('status')).toHaveAttribute('data-state', 'idle')
    expect(screen.getByText('GPU relay')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
    expect(screen.getByText('Not running. Start it first and wait for “Ready” before you start streaming in OBS.')).toBeInTheDocument()
    expect(screen.getByText(/re-encodes the picture cleanly/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(relay.warm).toHaveBeenCalledTimes(1)
  })

  it('starting: counts the time, and says to wait with OBS until it is ready', () => {
    renderWithProviders(<GpuRelayBox relay={fakeRelay(on({ state: 'starting', since: Date.now() - 125_000 }))} />)
    expect(screen.getByText(/^Starting a GPU server for your stream \(2:0\d\)\. This takes about 6 minutes\.$/)).toBeInTheDocument()
    expect(screen.getByText('Wait for “Ready” before you start streaming in OBS. A stream that starts earlier goes straight to 3Speak and does not switch over by itself.')).toBeInTheDocument()
    expect(screen.getByText('Starting')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('ready: names the server and when it switches off unused', () => {
    renderWithProviders(<GpuRelayBox relay={fakeRelay(on({ state: 'ready', gpu: 'RTX 3060', location: 'Spain, ES', idleMinutesLeft: 9 }))} />)
    expect(screen.getByText('Ready: RTX 3060 · Spain. Your stream goes through it when OBS connects.')).toBeInTheDocument()
    expect(screen.getByText('Switches off if no stream starts within 9 min.')).toBeInTheDocument()
  })

  it('ready while the stream is already live: asks to restart the stream in OBS', () => {
    renderWithProviders(<GpuRelayBox relay={fakeRelay(on({ state: 'ready', gpu: 'RTX 3060', location: 'Spain, ES' }))} streamLive />)
    expect(screen.getByText(/stop and start streaming in OBS to switch to it/)).toBeInTheDocument()
  })

  it('carrying the stream, in the dock\'s compact form (no explanation)', () => {
    const { container } = renderWithProviders(<GpuRelayBox relay={fakeRelay(on({ state: 'live', gpu: 'RTX 3060', location: 'Spain, ES', encoder: 'nvenc' }))} streamLive compact />)
    expect(screen.getByText('Your stream goes through RTX 3060 · Spain.')).toBeInTheDocument()
    expect(screen.getByText('In use')).toBeInTheDocument()
    expect(container.querySelector('.gpu-relay')).toHaveClass('is-compact')
    expect(screen.getByRole('status')).toHaveAttribute('title', 'nvenc')
    expect(screen.queryByText(/re-encodes the picture cleanly/)).toBeNull()
  })

  it('failed: says so, why on hover, and Try again starts it again (not twice while busy)', () => {
    const relay = fakeRelay(on({ state: 'failed', error: 'no_offer' }))
    const { rerender } = renderWithProviders(<GpuRelayBox relay={relay} />)
    expect(screen.getByText('Could not start a GPU server.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveAttribute('title', 'no_offer')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(relay.warm).toHaveBeenCalledTimes(1)
    rerender(<GpuRelayBox relay={{ ...relay, busy: true }} />)
    expect(screen.getByRole('button', { name: /Try again/ })).toBeDisabled()
  })
})

describe('the templates page', () => {
  let relayStatus
  let calls
  beforeEach(() => {
    calls = []
    relayStatus = OFF
    api.listTemplates.mockResolvedValue({ templates: [], whipBase: `${API}/whip`, chatOverlayKey: 'k' })
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      const u = String(url)
      if (u === `${API}/gpu-relay/status` || u === `${API}/gpu-relay/warm`) {
        calls.push({ path: u.slice(API.length), method: init?.method ?? 'GET', auth: init?.headers?.Authorization })
        if (u.endsWith('/warm')) relayStatus = { ...relayStatus, state: 'starting', since: Date.now() }
        return { ok: true, status: 200, json: async () => relayStatus }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    }))
  })

  it('a relay test account without Pro: the OBS boxes and the relay box, started only on Start', async () => {
    relayStatus = on()
    renderWithProviders(<StreamTemplatesPanel token="tok" user="badadib" isPremium={false} />)
    expect(await screen.findByText('GPU relay')).toBeInTheDocument()
    expect(screen.getByText('Your stream secret')).toBeInTheDocument()
    expect(screen.getByText('Control your 3Speak stream via an OBS dock')).toBeInTheDocument()
    expect(screen.queryByText('Streaming from OBS is part of 3Speak Pro')).toBeNull()
    expect(calls).toEqual([{ path: '/gpu-relay/status', method: 'GET', auth: 'Bearer tok' }])

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(await screen.findByText(/^Starting a GPU server for your stream/)).toBeInTheDocument()
    expect(calls.at(-1)).toEqual({ path: '/gpu-relay/warm', method: 'POST', auth: 'Bearer tok' })
  })

  it('copies the chat overlay link: no dock mode, and never the dock key', async () => {
    renderWithProviders(<StreamTemplatesPanel token="tok" user="badadib" isPremium />)
    // After the render: its user-event setup installs a clipboard of its own.
    const clip = stubClipboard()
    fireEvent.click(await screen.findByRole('button', { name: 'Copy overlay URL' }))
    await waitFor(() => expect(clip.writeText).toHaveBeenCalledWith(`${window.location.origin}/obs/chat?key=k`))
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/dock-key'))).toBe(false)
    clip.restore()
  })

  it('relay off and no Pro: the Pro notice, and no relay box', async () => {
    renderWithProviders(<StreamTemplatesPanel token="tok" user="badadib" isPremium={false} />)
    expect(await screen.findByText('Streaming from OBS is part of 3Speak Pro')).toBeInTheDocument()
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.queryByText('GPU relay')).toBeNull()
    expect(screen.queryByText('Your stream secret')).toBeNull()
  })

  it('Pro with the relay off: the OBS boxes as before, no relay box', async () => {
    renderWithProviders(<StreamTemplatesPanel token="tok" user="badadib" isPremium />)
    expect(await screen.findByText('Your stream secret')).toBeInTheDocument()
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(screen.queryByText('GPU relay')).toBeNull()
  })
})
