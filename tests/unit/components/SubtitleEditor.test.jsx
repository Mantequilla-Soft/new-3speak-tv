// @vitest-environment jsdom
// The upload wizard's subtitle editor (components/subtitles/SubtitleEditor.jsx):
// the creator plays their video, types what is said and presses Enter, and the
// line lands where they are in the video. Then every line can be fixed in the
// list. The video element is jsdom's, with play/pause and the clock stubbed.
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, act } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
const { toast } = await import('sonner')
const { default: SubtitleEditor } = await import('../../../src/components/subtitles/SubtitleEditor.jsx')

const media = { play: null, pause: null }
let restoreClock

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 0))
  // A clock and a paused flag the test can move, and play/pause that fire their events.
  const cur = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')
  const paused = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'paused')
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    configurable: true, get() { return this._t || 0 }, set(v) { this._t = v },
  })
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', {
    configurable: true, get() { return this._paused !== false },
  })
  restoreClock = () => {
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', cur)
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', paused)
  }
  media.play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function play() {
    this._paused = false
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  media.pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function pause() {
    this._paused = true
    this.dispatchEvent(new Event('pause'))
  })
  toast.mockClear()
  toast.success.mockClear()
  toast.error.mockClear()
})
afterEach(() => {
  restoreClock()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const changes = { lines: [], lang: [] }
function Harness({ initial = [], src = 'blob:clip' }) {
  const [lines, setLines] = useState(initial)
  const [lang, setLang] = useState('en')
  return (
    <SubtitleEditor
      src={src}
      duration={60}
      lang={lang}
      onLangChange={(l) => { changes.lang.push(l); setLang(l) }}
      lines={lines}
      onLinesChange={(next) => { changes.lines.push(next); setLines(next) }}
      fileName="clip.mp4"
    />
  )
}
const mount = (props) => {
  changes.lines = []
  changes.lang = []
  return renderWithProviders(<Harness {...props} />)
}
const lastLines = () => changes.lines.at(-1)
const video = () => document.querySelector('video')
const at = (seconds) => act(() => {
  video()._t = seconds
  fireEvent.timeUpdate(video())
})
const composer = () => screen.getByRole('textbox', { name: 'New subtitle line' })
const LINE = (k, start, end, text) => ({ _k: k, start, end, text })

describe('SubtitleEditor: adding lines while the video plays', () => {
  it('shows how it works until there is a line', () => {
    mount()
    expect(screen.getByText('Play your video.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download .srt' })).toBeDisabled()
  })

  it('Enter puts the line over what was just heard', async () => {
    const { user } = mount()
    await at(12)
    await user.type(composer(), 'Hello world')
    // Shown under the box before it is added: where it will go
    expect(screen.getByText('0:09.5 – 0:12.0')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(lastLines()).toEqual([expect.objectContaining({ start: 9.5, end: 12, text: 'Hello world' })])
    expect(composer()).toHaveValue('')
    expect(screen.queryByText('Play your video.')).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Words of line 1' })).toHaveValue('Hello world')
  })

  it('the next line starts where the last one ended', async () => {
    const { user } = mount()
    await at(4)
    await user.type(composer(), 'One{Enter}')
    await at(9)
    await user.type(composer(), 'Two{Enter}')
    const [one, two] = lastLines()
    expect(one).toMatchObject({ start: 1.5, end: 4, text: 'One' })
    expect(two).toMatchObject({ start: 6.5, end: 9, text: 'Two' })
  })

  it('nothing played yet: the line starts at the playhead', async () => {
    const { user } = mount()
    await user.type(composer(), 'First words{Enter}')
    expect(lastLines()[0]).toMatchObject({ start: 0, text: 'First words' })
    expect(lastLines()[0].end).toBeGreaterThan(1)
  })

  it('Shift+Enter is a second row, never a third', async () => {
    const { user } = mount()
    await user.type(composer(), 'Top{Shift>}{Enter}{/Shift}Bottom{Shift>}{Enter}{/Shift}more{Enter}')
    expect(lastLines()[0].text).toBe('Top\nBottommore')
  })

  it('Enter in an empty box plays the video, Escape pauses it', async () => {
    const { user } = mount()
    await user.click(composer())
    await user.keyboard('{Enter}')
    expect(media.play).toHaveBeenCalledTimes(1)
    await user.keyboard('{Escape}')
    expect(media.pause).toHaveBeenCalledTimes(1)
  })

  it('typing pauses the video, adding the line plays on', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Play' }))
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    await user.type(composer(), 'Said')
    expect(media.pause).toHaveBeenCalledTimes(1)
    await user.keyboard('{Enter}')
    expect(media.play).toHaveBeenCalledTimes(2)
  })

  it('with "Pause while I type" off the video keeps playing, and the choice is kept', async () => {
    const { user, unmount } = mount()
    await user.click(screen.getByRole('switch', { name: 'Pause while I type' }))
    await user.click(screen.getByRole('button', { name: 'Play' }))
    await user.type(composer(), 'Said')
    expect(media.pause).not.toHaveBeenCalled()
    unmount()
    mount()
    expect(screen.getByRole('switch', { name: 'Pause while I type' })).toHaveAttribute('aria-checked', 'false')
  })
})

describe('SubtitleEditor: fixing lines', () => {
  const two = [LINE('a', 1, 2, 'Helo'), LINE('b', 3, 4, 'Second')]

  it('a line\'s words are edited in place', async () => {
    const { user } = mount({ initial: two })
    const box = screen.getByRole('textbox', { name: 'Words of line 1' })
    await user.clear(box)
    await user.type(box, 'Hello')
    expect(lastLines()[0]).toMatchObject({ _k: 'a', text: 'Hello', start: 1, end: 2 })
  })

  it('Enter in a line goes on to the next one', async () => {
    const { user } = mount({ initial: two })
    await user.click(screen.getByRole('textbox', { name: 'Words of line 1' }))
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(screen.getByRole('textbox', { name: 'Words of line 2' })).toHaveFocus())
  })

  it('a selected line\'s start and end move by a tenth, or to where the video is', async () => {
    const { user } = mount({ initial: two })
    await user.click(screen.getByText('Second').closest('li') || screen.getByRole('textbox', { name: 'Words of line 2' }))
    await user.click(screen.getByRole('button', { name: 'Starts: 0.1 seconds later' }))
    expect(lastLines()[1]).toMatchObject({ _k: 'b', start: 3.1, end: 4 })
    await at(5.5)
    const ends = screen.getByRole('group', { name: 'Ends' })
    await user.click(ends.querySelector('.sbe-now'))
    expect(lastLines()[1]).toMatchObject({ _k: 'b', end: 5.5 })
  })

  it('a time can be typed', async () => {
    const { user } = mount({ initial: two })
    await user.click(screen.getByRole('textbox', { name: 'Words of line 2' }))
    const start = screen.getByRole('textbox', { name: 'Starts' })
    await user.clear(start)
    await user.type(start, '0:02.5{Enter}')
    expect(lastLines()[1]).toMatchObject({ _k: 'b', start: 2.5 })
  })

  it('removing a line can be undone', async () => {
    const { user } = mount({ initial: two })
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }))
    expect(lastLines().map((l) => l._k)).toEqual(['b'])
    const [, opts] = toast.mock.calls.at(-1)
    expect(toastMessages(toast).at(-1)).toBe('Line removed.')
    act(() => opts.action.onClick())
    expect(lastLines().map((l) => l._k)).toEqual(['a', 'b'])
  })

  it('remove all asks first, and can be undone', async () => {
    const { user } = mount({ initial: two })
    await user.click(screen.getByRole('button', { name: 'Remove all' }))
    expect(screen.getByText('This removes all 2 lines. You can undo it right after.')).toBeInTheDocument()
    const dialog = screen.getByRole('dialog')
    await user.click(dialog.querySelector('.v2-btn--primary, [class*="primary"]'))
    expect(lastLines()).toEqual([])
    act(() => toast.mock.calls.at(-1)[1].action.onClick())
    expect(lastLines()).toHaveLength(2)
  })
})

describe('SubtitleEditor: files and the language', () => {
  const SRT = '1\n00:00:01,000 --> 00:00:02,000\nFrom a file\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond\n'
  const fileInput = () => document.querySelector('input[type="file"]')

  it('an .srt file is read in', async () => {
    const { user } = mount()
    await user.upload(fileInput(), new File([SRT], 'subs.srt', { type: 'application/x-subrip' }))
    await vi.waitFor(() => expect(lastLines()).toHaveLength(2))
    expect(lastLines()[0]).toMatchObject({ start: 1, end: 2, text: 'From a file' })
    expect(toastMessages(toast.success)).toContain('2 lines imported.')
  })

  it('over lines already written it asks before replacing them', async () => {
    const { user } = mount({ initial: [LINE('a', 9, 10, 'Mine')] })
    await user.upload(fileInput(), new File([SRT], 'subs.srt'))
    expect(await screen.findByText('Replace your lines?')).toBeInTheDocument()
    expect(changes.lines).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    expect(lastLines().map((l) => l.text)).toEqual(['From a file', 'Second'])
  })

  it('a file with no lines in it is refused', async () => {
    const { user } = mount()
    await user.upload(fileInput(), new File(['just some words'], 'notes.srt'))
    await vi.waitFor(() => expect(toastMessages(toast.error)).toContain('No subtitle lines found in that file. Pick an .srt or .vtt file.'))
    expect(changes.lines).toEqual([])
  })

  it('the language is picked from the list', async () => {
    const { user } = mount()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language of your subtitles' }), 'de')
    expect(changes.lang).toEqual(['de'])
  })

  it('a video that cannot play here still takes a file', async () => {
    mount({ src: null })
    expect(screen.getByText('No preview for this video here. You can still import a subtitle file.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play and start typing' })).toBeDisabled()
    expect(screen.getAllByRole('button', { name: 'Import .srt or .vtt' })[0]).toBeEnabled()
  })
})
