// @vitest-environment jsdom
// Dictation in the upload's description (components/studio/DictateButton.jsx,
// hooks/useDictation.js): the words land at the cursor and in the order they were
// said, a Short's limit keeps whole words, and the microphone always goes off.
// The fake recorder hands over its last data a moment after stop(), as a browser's
// does: the microphone must go off even when a piece ends the recording by itself.
import { useRef, useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ transcribe: null, lang: 'en-US', errors: [] }))
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ error: (x) => m.errors.push(x) }) }))
vi.mock('../../../src/utils/dictation', async (importOriginal) => ({
  ...(await importOriginal()),
  dictationLanguage: async () => m.lang,
  transcribePiece: (...a) => m.transcribe(...a),
}))
const { default: DictateButton } = await import('../../../src/components/studio/DictateButton.jsx')

let recorders, track, held, tick
class FakeRecorder {
  static isTypeSupported() { return true }
  constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; recorders.push(this) }
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    // The last data and onstop come a task later; `held` keeps them until release()
    const deliver = () => { this.ondataavailable({ data: new Blob(['x']) }); this.onstop() }
    if (held) held.push(deliver)
    else setTimeout(deliver, 0)
  }
}
const release = async () => { const list = held.splice(0); await act(async () => { list.forEach((f) => f()) }) }
const recording = () => recorders.filter((r) => r.state === 'recording')

// Pieces of this length end only when the test calls tick()
const PIECE = 777

let now
const later = (ms) => { now += ms }
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }

function Harness({ initial = '', busy, user = 'alice', ...props }) {
  const [text, setText] = useState(initial)
  const ref = useRef(null)
  return (
    <>
      <DictateButton user={user} value={text} onChange={setText} inputRef={ref} language="en" onBusy={busy} {...props} />
      <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} />
    </>
  )
}
const box = () => screen.getByRole('textbox')
const begin = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Dictate/ }))
  await screen.findByRole('button', { name: /Stop/ })
  later(5000)
}
const finish = () => fireEvent.click(screen.getByRole('button', { name: /Stop/ }))

beforeEach(() => {
  stubMatchMedia(false)
  recorders = []
  held = null
  tick = null
  const realSetInterval = globalThis.setInterval
  vi.spyOn(globalThis, 'setInterval').mockImplementation((fn, ms, ...rest) => (ms === PIECE ? ((tick = fn), 0) : realSetInterval(fn, ms, ...rest)))
  now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  track = { stop: vi.fn() }
  Object.assign(m, { lang: 'en-US', errors: [], transcribe: vi.fn(async () => 'Hello there.') })
  window.MediaRecorder = FakeRecorder
  globalThis.MediaRecorder = FakeRecorder
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [track] })) } })
})
afterEach(() => { vi.useRealTimers(); delete window.MediaRecorder; delete navigator.mediaDevices })

describe('DictateButton', () => {
  it('types what was said after a text nobody clicked in, and turns the mic off', async () => {
    const busy = vi.fn()
    renderWithProviders(<Harness initial="My trip." busy={busy} />)
    box().setSelectionRange(0, 0)
    await begin()
    expect(busy).toHaveBeenLastCalledWith(true)
    finish()
    await waitFor(() => expect(box()).toHaveValue('My trip. Hello there.'))
    expect(track.stop).toHaveBeenCalled()
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false))
  })

  it('types at the cursor and leaves the cursor behind the words', async () => {
    renderWithProviders(<Harness initial="One two" />)
    box().focus()
    box().setSelectionRange(3, 3)
    await begin()
    finish()
    await waitFor(() => expect(box()).toHaveValue('One Hello there. two'))
    expect(box().selectionStart).toBe('One Hello there.'.length)
  })

  it('keeps the spoken order when a later piece is ready first', async () => {
    const first = deferred()
    const second = deferred()
    m.transcribe = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    renderWithProviders(<Harness pieceMs={PIECE} />)
    await begin()
    tick()
    await waitFor(() => expect(m.transcribe).toHaveBeenCalledTimes(1))
    later(5000)
    finish()
    await waitFor(() => expect(m.transcribe).toHaveBeenCalledTimes(2))
    await act(async () => { second.resolve('Second.') })
    expect(box()).toHaveValue('')
    await act(async () => { first.resolve('First.') })
    await waitFor(() => expect(box()).toHaveValue('First. Second.'))
  })

  it('fills a Short with whole words, says so and stops', async () => {
    renderWithProviders(<Harness max={8} />)
    await begin()
    finish()
    await waitFor(() => expect(box()).toHaveValue('Hello'))
    expect(m.errors).toEqual([expect.stringContaining('8 characters')])
  })

  it('a piece that fails while still recording turns the mic off', async () => {
    m.transcribe = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'failed' }) })
    renderWithProviders(<Harness pieceMs={PIECE} />)
    await begin()
    tick() // the first piece goes out and fails while the next one records
    await waitFor(() => expect(m.errors).toEqual(['Some of your words could not be typed. Please try again.']))
    expect(await screen.findByRole('button', { name: /Dictate/ })).toBeEnabled()
    expect(track.stop).toHaveBeenCalled()
    tick()
    expect(recording()).toEqual([])
  })

  it('a Short that fills up while still recording turns the mic off', async () => {
    renderWithProviders(<Harness pieceMs={PIECE} max={8} />)
    await begin()
    tick()
    await waitFor(() => expect(box()).toHaveValue('Hello'))
    expect(await screen.findByRole('button', { name: /Dictate/ })).toBeEnabled()
    expect(track.stop).toHaveBeenCalled()
    tick()
    expect(recording()).toEqual([])
  })

  it('Stop keeps the last words and turns the mic off when an earlier piece lands first', async () => {
    const first = deferred()
    m.transcribe = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce('Second.')
    held = []
    renderWithProviders(<Harness pieceMs={PIECE} />)
    await begin()
    tick() // piece 1 ends, piece 2 starts
    await release()
    expect(m.transcribe).toHaveBeenCalledTimes(1)
    later(5000)
    finish() // piece 2 is asked to stop; it hands over a moment later
    tick() // a tick that was due anyway starts no new piece
    expect(recorders).toHaveLength(2)
    await act(async () => { first.resolve('First.') }) // piece 1 is written first
    expect(screen.getByRole('button', { name: /Writing/ })).toBeDisabled()
    await release()
    await waitFor(() => expect(box()).toHaveValue('First. Second.'))
    expect(track.stop).toHaveBeenCalled()
    expect(await screen.findByRole('button', { name: /Dictate/ })).toBeEnabled()
  })

  it('a blocked microphone is said and leaves the button ready', async () => {
    navigator.mediaDevices.getUserMedia.mockRejectedValue(new Error('denied'))
    renderWithProviders(<Harness />)
    fireEvent.click(await screen.findByRole('button', { name: /Dictate/ }))
    await waitFor(() => expect(m.errors).toEqual(['Allow microphone access to dictate.']))
    expect(screen.getByRole('button', { name: /Dictate/ })).toBeEnabled()
  })

  it('shows it is waiting for the microphone, and a click gives up on it', async () => {
    const mic = deferred()
    navigator.mediaDevices.getUserMedia.mockReturnValue(mic.promise)
    renderWithProviders(<Harness />)
    const button = await screen.findByRole('button', { name: /Dictate/ })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(button)
    expect(button).not.toHaveAttribute('aria-busy')
    await act(async () => { mic.resolve({ getTracks: () => [track] }) })
    expect(track.stop).toHaveBeenCalled()
    expect(recorders).toEqual([])
  })

  it('a refused login is said in its own words', async () => {
    m.transcribe = vi.fn(async () => { throw Object.assign(new Error('x'), { code: 'signin' }) })
    renderWithProviders(<Harness />)
    await begin()
    finish()
    await waitFor(() => expect(m.errors).toEqual(['Sign in again to dictate.']))
    expect(await screen.findByRole('button', { name: /Dictate/ })).toBeEnabled()
  })

  it('a language Whisper does not have is not recorded', async () => {
    m.lang = ''
    renderWithProviders(<Harness language="ar" />)
    fireEvent.click(await screen.findByRole('button', { name: /Dictate/ }))
    expect(m.errors).toEqual(['Dictation is not available in Arabic yet.'])
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled()
  })

  it('leaving the page turns the mic off and sends nothing', async () => {
    const { unmount } = renderWithProviders(<Harness />)
    await begin()
    unmount()
    expect(track.stop).toHaveBeenCalled()
    expect(m.transcribe).not.toHaveBeenCalled()
  })

  it('words still on the way are dropped when the account changes', async () => {
    const job = deferred()
    m.transcribe = vi.fn(() => job.promise)
    function Switcher() {
      const [user, setUser] = useState('alice')
      return <><button onClick={() => setUser('bob')}>switch</button><Harness user={user} /></>
    }
    renderWithProviders(<Switcher />)
    await begin()
    finish()
    await waitFor(() => expect(m.transcribe).toHaveBeenCalled())
    fireEvent.click(screen.getByText('switch'))
    await act(async () => { job.resolve('Secret.') })
    expect(box()).toHaveValue('')
  })
})
