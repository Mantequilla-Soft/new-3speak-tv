// @vitest-environment jsdom
// Dictation on the upload's Details step: who gets the button, and Next waiting
// for the last words (components/embed-studio/EmbedDetails.jsx).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ ctx: {}, allowed: true, stop: null, props: null, navigate: null }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => ({ premium: false }) }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => null }))
vi.mock('../../../src/utils/config', async (importOriginal) => ({ ...(await importOriginal()), dictationEnabledFor: () => m.allowed }))
vi.mock('../../../src/components/studio/DictateButton', async () => {
  const { useImperativeHandle } = await import('react')
  return { default: (props) => {
    m.props = props
    useImperativeHandle(props.ref, () => ({ stop: m.stop }))
    return <button onClick={() => props.onBusy(true)}>Dictate</button>
  } }
})
vi.mock('../../../src/context/EmbedUploadContext', () => ({
  useEmbedUpload: () => new Proxy(m.ctx, {
    get: (t, k) => {
      if (k in t) return t[k]
      if (typeof k === 'string' && /^(set|Set)/.test(k)) return () => {}
      if (['list', 'tagsPreview', 'pollOptions', 'communitiesData', 'BeneficiaryList', 'gatedAllowlist'].includes(k)) return []
      if (k === 'startEarlyUpload') return () => {}
      if (k === 'navigate') return m.navigate
      return undefined
    },
  }),
}))
const { useAppStore } = await import('../../../src/lib/store')
const { default: EmbedDetails } = await import('../../../src/components/embed-studio/EmbedDetails.jsx')
const mount = () => renderWithProviders(<EmbedDetails />, { route: '/embed-studio/details' })

beforeEach(() => {
  stubMatchMedia(false)
  Object.assign(m, { allowed: true, stop: vi.fn(), navigate: vi.fn(), props: null })
  m.ctx = { fromStories: true, isStory: false, tagsPreview: [], user: 'alice', title: '', description: 'hi', tagsInputValue: '', contentLanguage: 'es', selectedThumbnail: 'x', step: 2, remaingPercent: 100 }
  useAppStore.setState({ user: 'alice', incubationHandle: null })
})

describe('EmbedDetails: dictation', () => {
  it('a Short dictates in its spoken language, up to 240 characters', () => {
    mount()
    expect(m.props).toMatchObject({ language: 'es', max: 240, user: 'alice' })
  })
  it('a long video has no limit', () => {
    m.ctx.fromStories = false
    mount()
    expect(m.props.max).toBeUndefined()
  })
  it('is not there for an account without it', () => {
    m.allowed = false
    mount()
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull()
  })
  it('Next stops the recording and waits for the last words', () => {
    mount()
    const next = () => fireEvent.click(document.querySelector('.step-actions__btn--primary'))
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }))
    next()
    expect(m.stop).toHaveBeenCalled()
    expect(m.navigate).not.toHaveBeenCalled()
  })
  it('Next goes on when nothing is being dictated', () => {
    mount()
    fireEvent.click(document.querySelector('.step-actions__btn--primary'))
    expect(m.navigate).toHaveBeenCalledWith('/embed-studio/preview')
  })
})
