// @vitest-environment jsdom
// Edit dialog for a video 3Speak has but Hive does not (components/playVideo/EditVideoModal.jsx),
// e.g. a stream recording whose announcement never went through. There is no post
// to edit, but listing lives on the checker, so the owner can still unlist it:
// the dialog opens on Visibility alone instead of stopping at "Failed to load".
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const m = vi.hoisted(() => ({ hive: null, doc: null, puts: [] }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/hiveNode', () => ({
  getHiveClient: () => ({ call: async () => m.hive() }),
}))
vi.mock('axios', async (importOriginal) => {
  const real = (await importOriginal()).default
  real.get = async () => {
    if (!m.doc) throw Object.assign(new Error('Request failed with status code 404'), { response: { status: 404 } })
    return { data: m.doc }
  }
  real.put = async (url, body) => { m.puts.push([url, body]); return { data: { success: true } } }
  return { default: real }
})
vi.mock('../../../src/utils/videoOwnerProof', () => ({ withVideoOwnerProof: async (body) => body }))
vi.mock('../../../src/utils/channelTrailer', () => ({ setChannelTrailer: vi.fn(), fetchChannelTrailer: async () => null, trailerMatches: () => false }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => ({}), syncVideoAdChoice: vi.fn() }))

const { default: EditVideoModal } = await import('../../../src/components/playVideo/EditVideoModal.jsx')

// What dhive throws for hivemind's "Post ... does not exist": the words are only
// in the error's info, the message itself is just " category=hivemind".
const missingPost = () => Object.assign(new Error(' category=hivemind'), {
  name: 'RPCError',
  jse_info: { code: 10, name: 'assert_exception', extension: { assertion_expression: 'Post badadib/stream-vod does not exist' } },
})

beforeEach(() => {
  m.hive = async () => { throw missingPost() }
  m.doc = { owner: 'badadib', permlink: 'stream-vod', listed_on_3speak: true }
  m.puts = []
  stubMatchMedia(true)
  useAppStore.setState({ user: 'badadib' })
})

const open = (props = {}) => renderWithProviders(
  <EditVideoModal isOpen onClose={() => {}} author="badadib" permlink="stream-vod" {...props} />,
)

describe('EditVideoModal: a video with no Hive post', () => {
  it('opens on Visibility alone, says why, and unlists through the checker', async () => {
    const onSaved = vi.fn()
    const onClose = vi.fn()
    open({ onSaved, onClose })
    expect(await screen.findByText(/has no Hive post/)).toBeInTheDocument()
    expect(screen.getAllByRole('tab')).toHaveLength(1)
    expect(screen.getByRole('tab', { name: /Settings/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText(/Failed to load post/)).toBeNull()
    // The on-chain settings (Remix, NSFW) and Promote need a post: not offered.
    expect(screen.queryByText('NSFW')).toBeNull()
    expect(screen.queryByRole('button', { name: /Promote/ })).toBeNull()

    const save = screen.getByRole('button', { name: /Save changes/ })
    expect(save).toBeDisabled()
    fireEvent.click(screen.getByText('Unlisted'))
    expect(save).not.toBeDisabled()
    fireEvent.click(save)

    await waitFor(() => expect(m.puts).toHaveLength(1))
    expect(m.puts[0][0]).toMatch(/\/video\/listing$/)
    expect(m.puts[0][1]).toEqual({ owner: 'badadib', permlink: 'stream-vod', listed: false })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(null)
  })

  it('starts from the checker\'s listing, so an unlisted one can be listed again', async () => {
    m.doc = { ...m.doc, listed_on_3speak: false }
    open()
    await screen.findByText(/has no Hive post/)
    fireEvent.click(screen.getByText('Listed'))
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))
    await waitFor(() => expect(m.puts).toHaveLength(1))
    expect(m.puts[0][1]).toMatchObject({ listed: true })
  })

  it('an empty post from an older node counts as missing too', async () => {
    m.hive = async () => ({ author: '', permlink: '' })
    open()
    expect(await screen.findByText(/has no Hive post/)).toBeInTheDocument()
  })

  it('not on Hive and not on 3Speak: says it was not found', async () => {
    m.doc = null
    open()
    expect(await screen.findByText('Could not find this post on Hive.')).toBeInTheDocument()
    expect(screen.queryByText(/has no Hive post/)).toBeNull()
  })

  it('a node that fails for another reason still says loading failed, with no Visibility', async () => {
    m.hive = async () => { throw new Error('Network Error') }
    open()
    expect(await screen.findByText(/Failed to load post from Hive/)).toBeInTheDocument()
    expect(screen.queryByText(/has no Hive post/)).toBeNull()
    expect(screen.queryByText('Unlisted')).toBeNull()
  })
})
