// @vitest-environment jsdom
// The upload's Timeline step (components/embed-studio/EmbedTimeline.jsx) takes
// the chapter list from the description on EVERY visit, not just the first:
// back to Details, change the list, Next again, and the new list is there. A
// list changed by hand here is not overwritten without asking.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'
import { chapterListKey } from '../../../src/utils/videoTimeline.js'

const m = vi.hoisted(() => ({ ctx: {}, set: [] }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
// The editor itself is covered elsewhere; here only what it is handed matters.
vi.mock('../../../src/components/timeline/TimelineEditor', async (importOriginal) => ({
  ...(await importOriginal()),
  default: ({ chapters }) => <ol data-testid="chapters">{chapters.map((c) => <li key={c._k}>{c.title}</li>)}</ol>,
}))
vi.mock('../../../src/context/EmbedUploadContext', () => {
  const noop = () => {}
  return {
    useEmbedUpload: () => new Proxy(m.ctx, {
      get: (t, k) => {
        if (k in t) return t[k]
        if (typeof k === 'string' && /^(set|Set)/.test(k)) return (...a) => { m.set.push([k, ...a]) }
        if (k === 'chapters' || k === 'timelineLinks') return []
        if (k === 'startEarlyUpload') return noop
        return undefined
      },
    }),
  }
})
const { default: EmbedTimeline } = await import('../../../src/components/embed-studio/EmbedTimeline.jsx')

const LIST = [{ start: 0, title: 'Intro' }, { start: 83, title: 'Setup' }, { start: 310, title: 'Results' }]
const DESC = 'About it\n\n0:00 Intro\n1:23 Setup\n5:10 Results'
const keyed = (list) => list.map((c, i) => ({ ...c, _k: `k${i}` }))
const calls = (name) => m.set.filter((c) => c[0] === name).map((c) => c[1])
const mount = () => renderWithProviders(<EmbedTimeline />, { route: '/embed-studio/timeline' })

beforeEach(() => {
  stubMatchMedia(false)
  m.set = []
  m.ctx = { title: 'A video', description: DESC, selectedThumbnail: 'x', step: 4, videoDuration: 600, timelineSeeded: false }
})

describe('EmbedTimeline: chapters from the description', () => {
  it('first visit: the description list becomes the chapters', async () => {
    mount()
    await screen.findByText('Chapters and links')
    expect(calls('setChapters').at(-1).map((c) => c.title)).toEqual(['Intro', 'Setup', 'Results'])
    expect(calls('setTimelineSeeded').at(-1)).toBe(chapterListKey(LIST))
  })

  it('same list as last time: nothing changes, so clearing it here sticks', async () => {
    m.ctx.timelineSeeded = chapterListKey(LIST)
    mount()
    await screen.findByText('Chapters and links')
    expect(calls('setChapters')).toEqual([])
    expect(screen.queryByText(/new chapter list/)).toBeNull()
  })

  it('the list changed on Details: replaces chapters still as taken', async () => {
    m.ctx.chapters = keyed(LIST)
    m.ctx.timelineSeeded = chapterListKey(LIST)
    m.ctx.description = `${DESC}\n9:00 Outro`
    mount()
    await screen.findByText('Chapters and links')
    expect(calls('setChapters').at(-1).map((c) => c.title)).toEqual(['Intro', 'Setup', 'Results', 'Outro'])
    expect(screen.queryByText(/new chapter list/)).toBeNull()
  })

  it('asks before replacing chapters edited here; "Keep these" keeps them', async () => {
    m.ctx.chapters = keyed([{ start: 0, title: 'My intro' }, { start: 83, title: 'Setup' }])
    m.ctx.timelineSeeded = chapterListKey(LIST)
    m.ctx.description = `${DESC}\n9:00 Outro`
    const { user } = mount()
    expect(await screen.findByText(/Your description has a new chapter list/)).toBeInTheDocument()
    expect(calls('setChapters')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Keep these' }))
    expect(calls('setChapters')).toEqual([])
    expect(calls('setTimelineSeeded').at(-1)).toBe(chapterListKey([...LIST, { start: 540, title: 'Outro' }]))
    expect(screen.queryByText(/new chapter list/)).toBeNull()
  })

  it('"Use new list" swaps the edited chapters for the description list', async () => {
    m.ctx.chapters = keyed([{ start: 0, title: 'My intro' }, { start: 83, title: 'Setup' }])
    m.ctx.timelineSeeded = chapterListKey(LIST)
    m.ctx.description = `${DESC}\n9:00 Outro`
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Use new list' }))
    expect(calls('setChapters').at(-1).map((c) => c.title)).toEqual(['Intro', 'Setup', 'Results', 'Outro'])
    expect(screen.queryByText(/new chapter list/)).toBeNull()
  })
})

describe('EmbedTimeline: a page of the Details step (three-step wizard)', () => {
  it('Done goes back to Details, and there is no Skip', async () => {
    const { user } = mount()
    await screen.findByText('Chapters and links')
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
    await user.click(screen.getAllByRole('button', { name: 'Done' })[0])
    expect(screen.getByTestId('location')).toHaveTextContent('/embed-studio/details')
  })

  // The Chapters and links tile on Details opens this page, usually before a
  // title or description is typed. The page asked for both and sent the
  // creator back to step 1 (/embed-studio) instead (2026-12-09).
  it('opens from the Details tile with no title or description yet, and Done goes back to Details', async () => {
    m.ctx = { ...m.ctx, title: '', description: '' }
    const { user } = mount()
    expect(await screen.findByText('Chapters and links')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/embed-studio/timeline')
    await user.click(screen.getAllByRole('button', { name: 'Done' })[0])
    expect(screen.getByTestId('location')).toHaveTextContent('/embed-studio/details')
  })

  it('with no upload behind it (no thumbnail), it still goes back to the start', async () => {
    m.ctx = { ...m.ctx, selectedThumbnail: null }
    mount()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/embed-studio$/)
  })
})
