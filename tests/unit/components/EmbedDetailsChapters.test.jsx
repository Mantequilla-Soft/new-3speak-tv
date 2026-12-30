// @vitest-environment jsdom
// The chapter hint under a video's description (components/embed-studio/
// EmbedDetails.jsx): a pasted "0:00 Intro" list becomes the Timeline step's
// chapters, so the hint says how, and confirms once a list is read. Not on Shorts.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ ctx: {}, nav: [], set: [] }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => ({ premium: false }) }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => null }))
vi.mock('../../../src/lib/shortsChallenge', async (importOriginal) => ({
  ...(await importOriginal()),
  useCurrentChallenge: () => null,
}))
vi.mock('../../../src/context/EmbedUploadContext', () => {
  const noop = () => {}
  return {
    useEmbedUpload: () => new Proxy(m.ctx, {
      get: (t, k) => {
        if (k in t) return t[k]
        if (typeof k === 'string' && /^(set|Set)/.test(k)) return (...a) => { m.set.push([k, ...a]) }
        if (k === 'list' || k === 'tagsPreview' || k === 'pollOptions' || k === 'communitiesData' || k === 'BeneficiaryList' || k === 'gatedAllowlist') return []
        if (k === 'navigate') return (...a) => { m.nav.push(a) }
        if (k === 'startEarlyUpload') return noop
        return undefined
      },
    }),
  }
})
const { useAppStore } = await import('../../../src/lib/store')
const { default: EmbedDetails } = await import('../../../src/components/embed-studio/EmbedDetails.jsx')

const HINT = /Add chapters by pasting them here/
const FOUND = /^Chapters found\./
const mount = () => renderWithProviders(<EmbedDetails />, { route: '/embed-studio/details' })

beforeEach(() => {
  stubMatchMedia(false)
  // postOneTime: a gated video's one-time price (memberships), read on every render
  m.nav = []
  m.set = []
  m.ctx = { postOneTime: { on: false }, fromStories: false, isStory: false, tagsPreview: ['a'], user: 'badadib', title: 'A video', description: 'Just words', tagsInputValue: '', selectedThumbnail: 'x', step: 3, remaingPercent: 100 }
  useAppStore.setState({ user: 'badadib', incubationHandle: null })
})

describe('EmbedDetails: chapters from the description', () => {
  it('tells a video how to add chapters while the description has none', async () => {
    mount()
    expect(await screen.findByText(HINT)).toBeInTheDocument()
    expect(screen.queryByText(FOUND)).toBeNull()
  })

  it('confirms once a chapter list is in the description', async () => {
    m.ctx.description = 'About it\n\n00:00 Intro\n01:23 Setup\n05:10 Results'
    mount()
    expect(await screen.findByText(FOUND)).toBeInTheDocument()
    expect(screen.queryByText(HINT)).toBeNull()
  })

  it('two timestamps are not a list yet', async () => {
    m.ctx.description = '0:00 Intro\n2:00 End'
    mount()
    expect(await screen.findByText(HINT)).toBeInTheDocument()
  })

  it('is not shown for a Short (no Timeline step)', async () => {
    m.ctx = { ...m.ctx, fromStories: true, title: '', tagsPreview: [], description: '0:00 A\n0:10 B\n0:20 C' }
    mount()
    await screen.findByText('Description')
    expect(screen.queryByText(HINT)).toBeNull()
    expect(screen.queryByText(FOUND)).toBeNull()
  })
})

describe('EmbedDetails: three steps, the thumbnail and the chapters as tiles', () => {
  const tile = (name) => screen.getByText(name).closest('button')

  it('a video has a Thumbnail tile (first frame by default) and a Chapters tile; Next goes to Review', async () => {
    m.ctx.generatedThumbnail = ['x', 'y']
    const { user } = mount()
    expect(await screen.findByText('Thumbnail')).toBeInTheDocument()
    expect(tile('Thumbnail')).toHaveTextContent('First frame')
    expect(tile('Chapters and links')).toHaveTextContent('Optional')
    await user.click(tile('Thumbnail'))
    expect(m.nav.at(-1)).toEqual(['/embed-studio/thumbnail', { state: { fromDetails: true } }])
    await user.click(tile('Chapters and links'))
    expect(m.nav.at(-1)).toEqual(['/embed-studio/timeline'])
    await user.click(screen.getAllByRole('button', { name: 'Next: Preview & Upload' })[0])
    expect(m.nav.at(-1)).toEqual(['/embed-studio/preview'])
  })

  it('the Thumbnail tile shows the thumbnail itself: the first frame, the pick or the edited one', async () => {
    m.ctx = { ...m.ctx, generatedThumbnail: ['frame-0', 'frame-1'], selectedThumbnail: 'frame-0' }
    const { unmount } = mount()
    expect(await screen.findByText('Thumbnail')).toBeInTheDocument()
    expect(tile('Thumbnail').querySelector('.details-meta__thumb img')).toHaveAttribute('src', 'frame-0')
    unmount()
    m.ctx = { ...m.ctx, selectedThumbnail: 'frame-1', editedThumbnail: 'edited' }
    mount()
    expect(await screen.findByText('Your pick')).toBeInTheDocument()
    expect(tile('Thumbnail').querySelector('.details-meta__thumb img')).toHaveAttribute('src', 'edited')
  })

  it('says when another thumbnail was picked, and counts the chapters and links', async () => {
    m.ctx = { ...m.ctx, generatedThumbnail: ['x', 'y'], selectedThumbnail: 'y', chapters: [{ start: 0, title: 'A' }], timelineLinks: [{ at: 1 }] }
    mount()
    expect(await screen.findByText('Your pick')).toBeInTheDocument()
    expect(tile('Chapters and links')).toHaveTextContent('2 added')
  })

  it('a chapter list in the description becomes the chapters on Next', async () => {
    m.ctx = { ...m.ctx, videoDuration: 600, description: 'About it\n\n00:00 Intro\n01:23 Setup\n05:10 Results' }
    const { user } = mount()
    await screen.findByText(FOUND)
    await user.click(screen.getAllByRole('button', { name: 'Next: Preview & Upload' })[0])
    const set = m.set.filter((c) => c[0] === 'setChapters').at(-1)
    expect(set[1].map((c) => c.title)).toEqual(['Intro', 'Setup', 'Results'])
    expect(m.nav.at(-1)).toEqual(['/embed-studio/preview'])
  })

  it('chapters that do not fit the video go to the Chapters page first', async () => {
    m.ctx = { ...m.ctx, videoDuration: 60, description: 'About it\n\n00:00 Intro\n01:23 Setup\n05:10 Results' }
    const { user } = mount()
    await screen.findByText(FOUND)
    await user.click(screen.getAllByRole('button', { name: 'Next: Preview & Upload' })[0])
    expect(m.nav.at(-1)).toEqual(['/embed-studio/timeline'])
  })

  it('a Short has the Thumbnail and Subtitles tiles but no Chapters tile', async () => {
    m.ctx = { ...m.ctx, fromStories: true, title: '', tagsPreview: [], description: 'hi' }
    const { user } = mount()
    expect(await screen.findByText('Thumbnail')).toBeInTheDocument()
    expect(screen.queryByText('Chapters and links')).toBeNull()
    await user.click(tile('Subtitles'))
    expect(m.nav.at(-1)).toEqual(['/embed-studio/subtitles'])
  })

  it('a Subtitles tile opens the subtitle editor and counts the written lines', async () => {
    m.ctx.authorSubtitles = { lang: 'de', lines: [{ start: 0, end: 1, text: 'Hallo' }, { start: 1, end: 2, text: ' ' }, { start: 2, end: 3, text: 'Welt' }] }
    const { user } = mount()
    expect(await screen.findByText('Subtitles')).toBeInTheDocument()
    expect(tile('Subtitles')).toHaveTextContent('2 lines · German')
    await user.click(tile('Subtitles'))
    expect(m.nav.at(-1)).toEqual(['/embed-studio/subtitles'])
  })

  it('no lines yet: the Subtitles tile says it is optional; an off-chain post has none', async () => {
    const { unmount } = mount()
    await screen.findByText('Subtitles')
    expect(tile('Subtitles')).toHaveTextContent('Optional')
    unmount()
    useAppStore.setState({ user: 'badadib', incubationHandle: 'newbie' })
    mount()
    await screen.findByText('Thumbnail')
    expect(screen.queryByText('Subtitles')).toBeNull()
  })
})

describe('EmbedDetails: one When choice and the reward splits together', () => {
  const sets = (name) => m.set.filter((c) => c[0] === name).map((c) => c[1])

  it('Now, Schedule or Draft: Draft drops a schedule, Now drops both', async () => {
    m.ctx = { ...m.ctx, isScheduled: true, scheduleDateTime: '2030-01-02T10:00', isPremiere: true }
    const { user } = mount()
    expect(await screen.findByRole('tab', { name: /Schedule/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/^Goes out /)).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Draft/ }))
    expect(sets('setSaveAsDraft').at(-1)).toBe(true)
    expect(sets('setIsScheduled').at(-1)).toBe(false)
    expect(sets('setIsPremiere').at(-1)).toBe(false)
    await user.click(screen.getByRole('tab', { name: /Now/ }))
    expect(sets('setSaveAsDraft').at(-1)).toBe(false)
  })

  it('Schedule opens the schedule sheet', async () => {
    const { user } = mount()
    await user.click(await screen.findByRole('tab', { name: /Schedule/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent(/At least 15 minutes from now/)
  })

  it('a Short has no When choice', async () => {
    m.ctx = { ...m.ctx, fromStories: true, title: '', tagsPreview: [], description: 'hi' }
    mount()
    await screen.findByText('Description')
    expect(screen.queryByRole('tab', { name: /Draft/ })).toBeNull()
  })

  it('Share rewards and Add a collaborator sit under one Split rewards heading', async () => {
    mount()
    const heading = await screen.findByText('Split rewards')
    expect(heading.nextElementSibling).toHaveTextContent('Share rewards')
    expect(heading.nextElementSibling.nextElementSibling).toHaveTextContent('Add a collaborator')
  })
})
