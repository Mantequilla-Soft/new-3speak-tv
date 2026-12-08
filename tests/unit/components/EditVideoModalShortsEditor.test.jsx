// @vitest-environment jsdom
// "Shorts editor" in an own Short's Edit dialog (components/playVideo/EditVideoModal.jsx):
// the button opens the editor through `onOpenEditor`, and the render it hands
// back goes through the same path as "Replace video": checked against the
// video entry, uploaded as a replacement of it (no new Short), applied on Save.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, waitFor, fireEvent } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const m = vi.hoisted(() => ({ upload: [], target: { found: true, owner: 'badadib' }, meta: null, body: null }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/hiveNode', () => ({
  getHiveClient: () => ({
    call: async () => ({
      author: 'badadib',
      permlink: 'festive-917',
      parent_author: 'peak.snaps',
      parent_permlink: 'snap-container-1',
      title: '',
      body: m.body ?? '## Festive\n\nhttps://play.3speak.tv/embed?v=badadib/1tbne9gp\n\nThe Festive atmosphere has begun.',
      json_metadata: JSON.stringify(m.meta ?? { tags: ['shorts'], video: { info: { permlink: '1tbne9gp', author: 'badadib' } } }),
    }),
  }),
}))
vi.mock('axios', async (importOriginal) => {
  const real = (await importOriginal()).default
  real.get = async () => ({ data: {} })
  real.post = async () => ({ data: {} })
  return { default: real }
})
vi.mock('../../../src/utils/channelTrailer', () => ({ setChannelTrailer: vi.fn(), fetchChannelTrailer: async () => null, trailerMatches: () => false }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => ({}), syncVideoAdChoice: vi.fn() }))
vi.mock('../../../src/utils/uploadVideoAsset', async (importOriginal) => ({
  ...(await importOriginal()),
  probeVideoDuration: async () => 12,
  fetchReplaceTarget: async () => m.target,
  registerMediaReplacement: vi.fn(),
  uploadVideoAsset: vi.fn(async (file, opts) => {
    m.upload.push([file, opts])
    return { embedUrl: 'https://play.3speak.tv/embed?v=badadib/newasset', owner: 'badadib', permlink: 'newasset' }
  }),
}))

const { default: EditVideoModal } = await import('../../../src/components/playVideo/EditVideoModal.jsx')

beforeEach(() => {
  m.upload = []
  m.target = { found: true, owner: 'badadib' }
  m.meta = null
  m.body = null
  stubMatchMedia(true)
  useAppStore.setState({ user: 'badadib' })
})

async function openMedia(props = {}) {
  renderWithProviders(<EditVideoModal isOpen onClose={() => {}} author="badadib" permlink="festive-917" isShort {...props} />)
  fireEvent.click(await screen.findByRole('tab', { name: /Media/ }))
}

describe('EditVideoModal: Shorts editor for an own Short', () => {
  it('offers the Shorts editor beside Replace video, and opens it through onOpenEditor', async () => {
    const onOpenEditor = vi.fn()
    await openMedia({ onOpenEditor })
    fireEvent.click(await screen.findByRole('button', { name: /Shorts Editor/ }))
    expect(onOpenEditor).toHaveBeenCalledWith(expect.any(Function))
  })

  it('no button without onOpenEditor (the watch page, or the editor switched off)', async () => {
    await openMedia()
    await screen.findByText('Replace video')
    expect(screen.queryByRole('button', { name: /Shorts Editor/ })).toBeNull()
  })

  it('the render handed back replaces the Short\'s video file, uploaded as a replacement of its entry', async () => {
    const onOpenEditor = vi.fn()
    await openMedia({ onOpenEditor })
    fireEvent.click(await screen.findByRole('button', { name: /Shorts Editor/ }))
    const handBack = onOpenEditor.mock.calls[0][0]
    const file = new File(['mp4'], 'edited-short.mp4', { type: 'video/mp4' })
    await act(async () => { await handBack(file) })
    await waitFor(() => expect(m.upload).toHaveLength(1))
    expect(m.upload[0][0]).toBe(file)
    expect(m.upload[0][1]).toMatchObject({ owner: 'badadib', replaces: '1tbne9gp', duration: 12 })
    expect(await screen.findByText('edited-short.mp4')).toBeInTheDocument()
  })

  it('a Short that names its video only by its embed link (video.url) is replaced too', async () => {
    m.meta = { tags: ['shorts'], video: { platform: '3speak', url: 'https://play.3speak.tv/embed?v=badadib/zq37ym5l' } }
    m.body = 'Yooooh\n\nhttps://play.3speak.tv/embed?v=badadib/zq37ym5l'
    const onOpenEditor = vi.fn()
    await openMedia({ onOpenEditor })
    fireEvent.click(await screen.findByRole('button', { name: /Shorts Editor/ }))
    await act(async () => { await onOpenEditor.mock.calls[0][0](new File(['mp4'], 'edited-short.mp4', { type: 'video/mp4' })) })
    await waitFor(() => expect(m.upload).toHaveLength(1))
    expect(m.upload[0][1]).toMatchObject({ replaces: 'zq37ym5l' })
  })

  it('a render for a video the service does not know is refused before any upload', async () => {
    m.target = { found: false }
    const onOpenEditor = vi.fn()
    await openMedia({ onOpenEditor })
    fireEvent.click(await screen.findByRole('button', { name: /Shorts Editor/ }))
    await act(async () => { await onOpenEditor.mock.calls[0][0](new File(['mp4'], 'x.mp4', { type: 'video/mp4' })) })
    expect(m.upload).toHaveLength(0)
  })
})
