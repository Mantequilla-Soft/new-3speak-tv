// @vitest-environment jsdom
// The chapter hint under a video's description (components/embed-studio/
// EmbedDetails.jsx): a pasted "0:00 Intro" list becomes the Timeline step's
// chapters, so the hint says how, and confirms once a list is read. Not on Shorts.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ ctx: {} }))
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
        if (typeof k === 'string' && /^(set|Set)/.test(k)) return noop
        if (k === 'list' || k === 'tagsPreview' || k === 'pollOptions' || k === 'communitiesData' || k === 'BeneficiaryList' || k === 'gatedAllowlist') return []
        if (k === 'startEarlyUpload' || k === 'navigate') return noop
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
