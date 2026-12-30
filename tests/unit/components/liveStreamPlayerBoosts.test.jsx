// @vitest-environment jsdom
// Boosts over the live player. A browser studio draws them into its picture, so
// the page must not; a stream straight from OBS (`headless`) has no studio, so
// the page shows them itself.
import '../../../src/i18n'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const spoken = vi.hoisted(() => ({ options: null }))
const viewer = vi.hoisted(() => ({ name: null, muted: false }))
vi.mock('@snapie/hangouts-react', () => {
  const Box = ({ children }) => <div>{children}</div>
  const None = () => null
  return {
    HangoutsProvider: Box, StandaloneWatch: Box, StreamVideo: None, StreamViewerCount: None, ChatPanel: None,
    CollabRequest: None, BoostOverlay: () => <div data-testid="boost-overlay" />, useStreamLive: () => true,
    useReadAloud: (settings, options) => { spoken.options = options; return [{ id: 'ra-1', sender: 'badadib', message: 'Read this out loud' }] },
    ReadAloudAlerts: ({ events }) => <div>{events.map((e) => e.message).join()}</div>, DEFAULT_SHOP_LABELS: {},
  }
})
vi.mock('../../../src/hooks/useStreamSession', () => {
  const useStreamSession = () => ({ connectReady: true, hangoutsUser: viewer.name, joinKey: 'k', needsSignIn: false, canInteract: false })
  return { default: useStreamSession, useStreamSession }
})
vi.mock('../../../src/utils/hangoutsEndpoints', () => {
  const ep = { api: 'https://live.example', lk: 'wss://live.example' }
  return { defaultEndpoint: () => ep, findRoomEndpoint: async () => ep, getHangoutsEndpoints: () => [ep] }
})
for (const name of ['StreamBoostButton', 'LiveAdLayer', 'StreamFullscreenButton', 'StreamWatermark', 'StreamSignInButton']) {
  vi.doMock(`../../../src/components/openpods/${name}`, () => ({ default: () => null }))
}
vi.doMock('../../../src/components/openpods/StreamRewind', () => ({ StreamRewindPlayer: () => null, StreamRewindButton: () => null }))
vi.doMock('../../../src/hooks/useStreamRewind', () => ({ useStreamRewind: () => ({ active: false }) }))
vi.doMock('../../../src/components/openpods/StreamVolume', () => ({ default: () => null, useStreamVolume: () => ({ volume: 0.4, muted: viewer.muted }) }))
vi.doMock('../../../src/components/openpods/LiveCaptions', () => ({ LiveCaptionsOverlay: () => null, LiveCaptionsToggle: () => null, useCaptionsPref: () => [false, () => {}] }))
vi.doMock('../../../src/components/openpods/boostLabels', () => ({ useBoostLabels: () => ({}) }))
vi.doMock('../../../src/components/openpods/battleLabels', () => ({ useBattleLabels: () => ({}) }))
vi.doMock('../../../src/components/openpods/liveLabels', () => ({ useLiveLabels: () => ({}), raidPath: () => '/' }))

async function play(room) {
  const onRoomMeta = vi.fn()
  globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => room }))
  const { default: LiveStreamPlayer } = await import('../../../src/components/playVideo/LiveStreamPlayer.jsx')
  const view = render(<MemoryRouter><LiveStreamPlayer roomName="badadib-live" onRoomMeta={onRoomMeta} /></MemoryRouter>)
  await waitFor(() => expect(onRoomMeta).toHaveBeenCalled())
  return view
}

describe('live player boosts', () => {
  it('shows them over a stream straight from OBS', async () => {
    await play({ host: 'badadib', headless: true })
    expect(await screen.findByTestId('boost-overlay')).toBeInTheDocument()
    expect(screen.getByText('Read this out loud')).toBeInTheDocument()
  })

  it('leaves them to the studio on a stream from the browser', async () => {
    await play({ host: 'badadib' })
    expect(screen.queryByTestId('boost-overlay')).not.toBeInTheDocument()
  })

  it('reads bought messages out to viewers of any stream, at their own level', async () => {
    await play({ host: 'badadib' })
    expect(screen.getByText('Read this out loud')).toBeInTheDocument()
    expect(spoken.options).toMatchObject({ muted: false, volume: 0.4, speechTemplate: '{name} says: {message}' })
  })

  it('stays silent for a muted viewer, and for the host, whose dock or studio reads it', async () => {
    viewer.muted = true
    const { unmount } = await play({ host: 'badadib' })
    expect(spoken.options.muted).toBe(true)
    unmount()
    viewer.muted = false
    viewer.name = 'badadib'
    await play({ host: 'badadib' })
    await waitFor(() => expect(spoken.options.muted).toBe(true))
    viewer.name = null
  })
})
