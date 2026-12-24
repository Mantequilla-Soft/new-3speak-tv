// @vitest-environment jsdom
// "Rotate video" in the Edit dialog (components/playVideo/EditVideoModal.jsx, RotateVideo.jsx):
// a change of its own, saved on the checker only, nothing goes on chain.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const m = vi.hoisted(() => ({ doc: {}, tags: [], save: null, comment: null }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => ({
  ...(await import('./_render.jsx')).aiohaModule(),
  commentWithAioha: (...a) => m.comment(...a),
}))
vi.mock('../../../src/utils/hiveNode', () => ({
  getHiveClient: () => ({
    call: async () => ({
      author: 'badadib', permlink: 'my-post', parent_author: '', parent_permlink: 'hive-181335',
      title: 'On its side', body: 'https://play.3speak.tv/embed?v=badadib/asset1\n\nHello there, this is my video.',
      json_metadata: JSON.stringify({ tags: m.tags, video: { info: { permlink: 'asset1', author: 'badadib' } } }),
    }),
  }),
}))
vi.mock('axios', async (importOriginal) => {
  const real = (await importOriginal()).default
  real.get = async () => ({ data: m.doc })
  real.put = async () => ({ data: {} })
  real.post = async () => ({ data: {} })
  return { default: real }
})
vi.mock('../../../src/utils/channelTrailer', () => ({ setChannelTrailer: vi.fn(), fetchChannelTrailer: async () => null, trailerMatches: () => false }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => ({}), syncVideoAdChoice: vi.fn() }))
vi.mock('../../../src/lib/lowResPreviewPlayer', () => ({
  createLowResPreviewPlayer: () => ({ load: async () => {}, play: async () => {}, destroy: () => {} }),
}))
vi.mock('../../../src/utils/saveVideoRotation', () => ({ saveVideoRotation: (...a) => m.save(...a) }))

const { default: EditVideoModal } = await import('../../../src/components/playVideo/EditVideoModal.jsx')

let onClose
beforeEach(() => {
  m.doc = { owner: 'badadib', permlink: 'asset1' }
  m.tags = ['nature']
  m.save = vi.fn(async () => {})
  m.comment = vi.fn(async () => ({ success: true }))
  onClose = vi.fn()
  stubMatchMedia(true)
  useAppStore.setState({ user: 'badadib' })
})

const picture = () => document.querySelector('.evm-rotate video')
async function openMedia() {
  renderWithProviders(<EditVideoModal isOpen onClose={onClose} author="badadib" permlink="my-post" />)
  fireEvent.click(await screen.findByRole('tab', { name: /Media/ }))
  await screen.findByRole('button', { name: 'Turn left' })
}
const save = () => screen.getByRole('button', { name: /^Save/ })

describe('Rotate video', () => {
  it('shows the turn at once and saves it without a Hive post', async () => {
    await openMedia()
    expect(save().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Turn left' }))
    expect(picture().dataset.turn).toBe('270')
    fireEvent.click(save())
    await waitFor(() => expect(m.save).toHaveBeenCalledWith('badadib', 'my-post', 270, { asset: 'asset1' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(m.comment).not.toHaveBeenCalled()
  })

  it('starts from the saved turn, and back to it is no change', async () => {
    m.doc = { ...m.doc, rotation: 90 }
    await openMedia()
    await waitFor(() => expect(picture().dataset.turn).toBe('90'))
    fireEvent.click(screen.getByRole('button', { name: 'Turn left' }))
    expect(picture().dataset.turn).toBeUndefined()
    expect(save().disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }))
    expect(save().disabled).toBe(true)
  })

  it('is not held up by a problem in the post, which it does not write', async () => {
    m.tags = [] // too few: an edit of the text would have to fix that first
    await openMedia()
    fireEvent.click(screen.getByRole('button', { name: 'Turn right' }))
    fireEvent.click(save())
    await waitFor(() => expect(m.save).toHaveBeenCalledWith('badadib', 'my-post', 90, { asset: 'asset1' }))
    expect(m.comment).not.toHaveBeenCalled()
  })
})
