// @vitest-environment jsdom
// The Subtitles page of the upload wizard (components/embed-studio/EmbedSubtitles.jsx):
// videos and Shorts, upright for a Short, and a Short from the video editor
// starts from that editor's captions. The editor itself: SubtitleEditor.test.jsx.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ ctx: {}, set: [], editorProps: null }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
// What the page hands the editor is what matters here
vi.mock('../../../src/components/subtitles/SubtitleEditor', () => ({
  default: (props) => { m.editorProps = props; return <div data-testid="editor" /> },
}))
vi.mock('../../../src/components/embed-studio/EmbedUploadProgressBar', () => ({ default: () => null }))
vi.mock('../../../src/context/EmbedUploadContext', () => ({
  useEmbedUpload: () => new Proxy(m.ctx, {
    get: (t, k) => {
      if (k in t) return t[k]
      if (typeof k === 'string' && /^set/.test(k)) return (...a) => { m.set.push([k, ...a]) }
      return undefined
    },
  }),
}))
const { useAppStore } = await import('../../../src/lib/store')
const { default: EmbedSubtitles } = await import('../../../src/components/embed-studio/EmbedSubtitles.jsx')

const CUES = [{ start: 2, end: 3.5, text: 'Second' }, { start: 0, end: 1.5, text: 'First' }]
const mount = () => renderWithProviders(<EmbedSubtitles />, { route: '/embed-studio/subtitles' })
const setCalls = (name) => m.set.filter(([k]) => k === name).map(([, ...a]) => a)

beforeEach(() => {
  stubMatchMedia(false)
  m.set = []
  m.editorProps = null
  m.ctx = {
    step: 2, fromStories: false, isStory: false, completed: false,
    videoFile: null, prevVideoFile: null, videoDuration: 40, selectedThumbnail: 'thumb.jpg',
    authorSubtitles: { lang: 'en', lines: [] }, authorSubtitlesRestored: false,
    editorSubtitles: null, startEarlyUpload: () => {},
  }
  useAppStore.setState({ user: 'badadib', incubationHandle: null })
})

describe('EmbedSubtitles', () => {
  it('a video: landscape editor under "Share a Video"', async () => {
    mount()
    expect(await screen.findByTestId('editor')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Share a Video')
    expect(m.editorProps.portrait).toBe(false)
  })

  it('a Short: its own page title and an upright editor', async () => {
    m.ctx.fromStories = true
    mount()
    expect(await screen.findByTestId('editor')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Share a Short')
    expect(m.editorProps.portrait).toBe(true)
    expect(screen.getByTestId('location')).toHaveTextContent('/embed-studio/subtitles')
  })

  it('a Short from the video editor starts from its captions, in their language, and says so', async () => {
    m.ctx.fromStories = true
    m.ctx.editorSubtitles = { language: 'de', cues: CUES, burnedIn: true }
    mount()
    expect(await screen.findByText('Your captions from the editor are loaded. Fix any words here.')).toBeInTheDocument()
    expect(setCalls('setAuthorSubtitleLang')).toEqual([['de']])
    const [[lines]] = setCalls('setAuthorSubtitleLines')
    expect(lines.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 0, end: 1.5, text: 'First' },
      { start: 2, end: 3.5, text: 'Second' },
    ])
  })

  it('lines already written are kept: the editor\'s captions are not loaded over them', async () => {
    m.ctx.fromStories = true
    m.ctx.editorSubtitles = { language: 'de', cues: CUES, burnedIn: true }
    m.ctx.authorSubtitles = { lang: 'en', lines: [{ start: 0, end: 1, text: 'Mine', _k: 'a' }] }
    mount()
    expect(await screen.findByTestId('editor')).toBeInTheDocument()
    expect(setCalls('setAuthorSubtitleLines')).toEqual([])
    expect(screen.queryByText(/captions from the editor/)).toBeNull()
  })

  it('an off-chain (incubating) creator is sent back to Details', async () => {
    useAppStore.setState({ incubationHandle: 'newbie' })
    mount()
    expect(await screen.findByTestId('location')).toHaveTextContent('/embed-studio/details')
    expect(screen.queryByTestId('editor')).toBeNull()
  })
})
