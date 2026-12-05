// Video reactions (components/ReactVideoModal): only a reaction to a landscape
// video at the top of a post may be a regular video. Every other one (a reply to
// a comment above all) is recorded upright, posted as a Short and stopped at the
// Shorts limit; an uploaded file has to be upright and short enough. The upright
// crop (uprightStream.js) cuts the middle 9:16 out of a wide camera.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', () => ({
  commentWithAioha: vi.fn(), broadcastViaThreespeak: vi.fn(), getCurrentProvider: () => null, Providers: {},
}))
vi.mock('../../../src/utils/postingAuthority', () => ({ hasThreespeakPostingAuth: async () => true, addThreespeakToPostingAuth: vi.fn() }))
vi.mock('../../../src/components/common/Composer/Composer', () => ({ default: () => <textarea aria-label="description" /> }))
const orientation = vi.hoisted(() => ({ value: 'vertical' }))
vi.mock('../../../src/utils/openAttribute', async () => ({
  ...(await vi.importActual('../../../src/utils/openAttribute')),
  probeVideoOrientation: async () => orientation.value,
}))
const error = vi.hoisted(() => vi.fn())
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ success: vi.fn(), error }) }))

const { default: ReactVideoTab } = await import('../../../src/components/ReactVideoModal/ReactVideoModal.jsx')
const { cropRect, uprightStream, UPRIGHT } = await import('../../../src/components/ReactVideoModal/uprightStream.js')
const { SHORTS_MAX_DURATION_SEC } = await import('../../../src/utils/config')

// A picked file reports this length (the tab reads it off a <video> element).
let fileSeconds = 30
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
beforeEach(() => {
  error.mockReset()
  orientation.value = 'vertical'
  fileSeconds = 30
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:x')
  globalThis.URL.revokeObjectURL = vi.fn()
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation((tag, o) => {
    const el = create(tag, o)
    if (tag === 'video') {
      Object.defineProperty(el, 'duration', { get: () => fileSeconds })
      Object.defineProperty(el, 'src', { set() { setTimeout(() => el.onloadedmetadata?.(), 0) }, get: () => 'blob:x' })
    }
    return el
  })
})

const pick = (container, name = 'clip.mp4') => {
  const input = container.querySelector('input[type="file"]')
  fireEvent.change(input, { target: { files: [new File(['x'], name, { type: 'video/mp4' })] } })
}

describe('the crop', () => {
  it('cuts the middle 9:16 out of a wide picture and leaves an upright one whole', () => {
    expect(cropRect(1280, 720)).toEqual({ sx: 437, sy: 0, sw: 406, sh: 720 })
    expect(cropRect(640, 480)).toEqual({ sx: 185, sy: 0, sw: 270, sh: 480 })
    expect(cropRect(720, 1280)).toEqual({ sx: 0, sy: 0, sw: 720, sh: 1280 })
    expect(cropRect(0, 720)).toBeNull()
    expect(UPRIGHT).toBeCloseTo(0.5625)
  })

  it('records an upright camera as it is', () => {
    const stream = { getVideoTracks: () => [{ getSettings: () => ({ width: 720, height: 1280 }) }] }
    const r = uprightStream(stream)
    expect(r.cropped).toBe(false)
    expect(r.stream).toBe(stream)
    r.stop()
    expect(uprightStream({ getVideoTracks: () => [] }).cropped).toBe(false)
  })

  it('records a wide camera through a cropped canvas, with the camera\'s sound', () => {
    vi.useFakeTimers()
    const added = []
    const canvasTrack = { stop: vi.fn() }
    const ctx = { drawImage: vi.fn() }
    const canvas = { getContext: () => ctx, captureStream: () => ({ addTrack: (t) => added.push(t), getVideoTracks: () => [canvasTrack] }) }
    const video = { play: () => Promise.resolve(), readyState: 4, videoWidth: 1280, videoHeight: 720 }
    const doc = { createElement: (tag) => (tag === 'canvas' ? canvas : video) }
    globalThis.MediaStream = class { constructor(t) { this.tracks = t } }
    const audio = { kind: 'audio' }
    const stream = { getVideoTracks: () => [{ getSettings: () => ({ width: 1280, height: 720 }) }], getAudioTracks: () => [audio] }
    const r = uprightStream(stream, { doc })
    expect(r.cropped).toBe(true)
    expect([canvas.width, canvas.height]).toEqual([406, 720])
    expect(ctx.drawImage).toHaveBeenCalledWith(video, 437, 0, 406, 720, 0, 0, 406, 720)
    expect(added).toEqual([audio])
    r.stop()
    expect(canvasTrack.stop).toHaveBeenCalled()
    const draws = ctx.drawImage.mock.calls.length
    vi.advanceTimersByTime(500)
    expect(ctx.drawImage.mock.calls.length).toBe(draws) // drawing has stopped

  })
})

describe('a reaction to a comment (or anything but a landscape post)', () => {
  it('is always a Short: no Shorts checkbox, a note says so', () => {
    renderWithProviders(<ReactVideoTab author="fan" permlink="re-1" />)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent(/recorded upright and posted as a Short/)
  })

  it('refuses a landscape file and one longer than a Short', async () => {
    const { container } = renderWithProviders(<ReactVideoTab author="fan" permlink="re-1" />)
    fireEvent.click(screen.getByRole('tab', { name: /Upload Video/ }))
    orientation.value = 'landscape'
    pick(container)
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/pick an upright/)))
    orientation.value = 'vertical'
    fileSeconds = SHORTS_MAX_DURATION_SEC + 5
    pick(container)
    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/Use a shorter video/)))
    expect(screen.queryByText('clip.mp4')).toBeNull()
    fileSeconds = 20
    pick(container)
    expect(await screen.findByText('clip.mp4')).toBeInTheDocument()
  })
})

describe('a reaction to a landscape video at the top of a post', () => {
  it('may be a regular video: the Shorts checkbox follows the file\'s length', async () => {
    const { container } = renderWithProviders(<ReactVideoTab author="creator" permlink="video" allowLandscape />)
    const box = screen.getByRole('checkbox', { name: /Show in 3Speak Shorts/ })
    expect(box).toBeChecked()
    fireEvent.click(screen.getByRole('tab', { name: /Upload Video/ }))
    orientation.value = 'landscape'
    fileSeconds = SHORTS_MAX_DURATION_SEC + 60
    pick(container)
    expect(await screen.findByText('clip.mp4')).toBeInTheDocument()
    expect(error).not.toHaveBeenCalled()
    expect(screen.getByRole('checkbox', { name: /Show in 3Speak Shorts/ })).not.toBeChecked()
  })
})
