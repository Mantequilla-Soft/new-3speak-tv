// @vitest-environment jsdom
// The inline player with a `range` (a moment's card): starts at the part, pauses at
// its end once, counts a view only after some of it played, and loads no spot.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const h = vi.hoisted(() => ({
  state: { currentTime: 0, duration: 3600, paused: false, muted: false, volume: 1, buffered: 0 },
  ready: null, play: vi.fn(() => Promise.resolve()), pause: vi.fn(), seek: vi.fn(), load: vi.fn(() => Promise.resolve()), spot: vi.fn(async () => 'plain'), view: vi.fn(),
}))
const player = { on: (_e, cb) => { h.ready = cb; return () => {} }, play: h.play }
const setNoop = () => {}
vi.mock('@mantequilla-soft/3speak-player/react', () => ({
  usePlayer: () => ({ ref: setNoop, state: h.state, player, load: h.load, pause: h.pause, togglePlay: vi.fn(), seek: h.seek, setMuted: vi.fn(), setVolume: vi.fn() }),
}))
vi.mock('@mantequilla-soft/3speak-player', () => ({ ThreeSpeakApi: class {} }))
const adBreakRef = { current: { contentTime: (s) => s, contentDuration: (s) => s, playerTimeFor: (s) => s, seekLocked: () => false, lockedSeekTarget: () => null } }
const begin = () => {}
vi.mock('../../../src/hooks/useAdPlayback', () => ({ useAdPlayback: () => ({ adBreakRef, chrome: {}, beginVideo: begin, loadWithSpot: h.spot }) }))
vi.mock('../../../src/hooks/useWatchDuration', () => ({ default: () => {} }))
vi.mock('../../../src/hooks/usePictureTurn', () => ({ default: () => {} }))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => null }))
vi.mock('../../../src/lib/recordView', () => ({ recordView: h.view }))
vi.mock('../../../src/components/VideoControls/VideoControls', () => ({ default: () => null }))

const { default: InlineVideoPlayer } = await import('../../../src/components/playVideo/InlineVideoPlayer.jsx')

const range = { start: 860, end: 890 }
const ended = vi.fn()
const apiRef = { current: null }
const ui = (props) => <InlineVideoPlayer author="creator" permlink="podcast-1" {...props} />
const at = (r, props, currentTime) => { h.state = { ...h.state, currentTime }; r.rerender(ui(props)) }

beforeEach(() => {
  h.state = { ...h.state, currentTime: 0, paused: false }
  for (const f of [h.play, h.pause, h.seek, h.load, h.spot, h.view, ended]) f.mockClear()
})

describe('InlineVideoPlayer with a range', () => {
  const props = { range, ads: false, onRangeEnd: ended, apiRef }

  it('plays from the start of the part to its end, then pauses once', async () => {
    const r = renderWithProviders(ui(props))
    await act(async () => {})
    expect(h.spot).not.toHaveBeenCalled()
    expect(h.load).toHaveBeenCalledWith('creator/podcast-1')
    act(() => h.ready())
    expect(h.seek).toHaveBeenCalledWith(860)
    expect(h.play).toHaveBeenCalled()

    at(r, props, 861)
    expect(h.view).not.toHaveBeenCalled()
    at(r, props, 866)
    expect(h.view).toHaveBeenCalledTimes(1)
    at(r, props, 889)
    expect(h.pause).not.toHaveBeenCalled()
    at(r, props, 890.2)
    expect(h.pause).toHaveBeenCalledTimes(1)
    expect(ended).toHaveBeenCalledTimes(1)
    // Playing on is an ordinary play.
    at(r, props, 895)
    expect(h.pause).toHaveBeenCalledTimes(1)
  })

  it('a card swiped past counts no view', async () => {
    const r = renderWithProviders(ui(props))
    await act(async () => {})
    at(r, props, 860.5)
    at(r, props, 862)
    expect(h.view).not.toHaveBeenCalled()
  })

  it('the old time right after the seek does not end it', async () => {
    const r = renderWithProviders(ui(props))
    await act(async () => {})
    at(r, props, 1200)
    expect(ended).not.toHaveBeenCalled()
  })

  it('plays again from the start of the part', async () => {
    const r = renderWithProviders(ui(props))
    await act(async () => {})
    at(r, props, 870); at(r, props, 891)
    h.seek.mockClear()
    act(() => apiRef.current.replay())
    expect(h.seek).toHaveBeenCalledWith(860)
    at(r, props, 861); at(r, props, 891)
    expect(ended).toHaveBeenCalledTimes(2)
  })

  it('without a range nothing changes: a spot is asked for, the view counts at once, no seek', async () => {
    const r = renderWithProviders(ui({}))
    await act(async () => {})
    expect(h.spot).toHaveBeenCalled()
    act(() => h.ready())
    expect(h.seek).not.toHaveBeenCalled()
    expect(h.view).toHaveBeenCalledTimes(1)
    at(r, {}, 3599)
    expect(h.pause).not.toHaveBeenCalled()
  })
})
