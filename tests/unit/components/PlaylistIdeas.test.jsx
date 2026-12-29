// @vitest-environment jsdom
/**
 * The ideas saved in a playlist (components/PlaylistIdeas): newest first, each
 * opening the idea in the shorts player; the owner takes one out with the cross,
 * and sees the ones that are no longer live so they can go too.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/lib/ideaShorts', () => ({ fetchIdea: (...a) => m.fetchIdea(...a) }))
vi.mock('../../../src/lib/playlistIdeas', () => ({ removeIdeaFromPlaylist: (...a) => m.remove(...a) }))

const { toast } = await import('sonner')
const { default: PlaylistIdeas } = await import('../../../src/components/PlaylistIdeas/PlaylistIdeas.jsx')

const A = 'idea-flea-market-dc6674'
const B = 'idea-sprouting-f04ad1'
const GONE = 'idea-old-one-abc123'
const IDEAS = {
  [A]: { ideaId: A, title: 'Find secondhand treasure', thumbnailUrl: 'https://x/a.jpg' },
  [B]: { ideaId: B, title: 'Grow fresh sprouts in a jar', thumbnailUrl: 'https://x/b.jpg' },
}

beforeEach(() => {
  m.fetchIdea = vi.fn(async (id) => IDEAS[id] || null)
  m.remove = vi.fn(async () => true)
})

describe('ideas in a playlist', () => {
  it('shows the ideas newest first, each opening the idea in the shorts player', async () => {
    renderWithProviders(<PlaylistIdeas playlistId="p1" ideaIds={[A, B, GONE]} isOwner={false} />)
    expect(screen.getByRole('heading', { name: /Ideas/ })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByRole('link')).toHaveLength(2))
    const links = screen.getAllByRole('link')
    expect(links.map((l) => l.querySelector('.pl-idea__title').textContent)).toEqual(['Grow fresh sprouts in a jar', 'Find secondhand treasure'])
    expect(screen.getByRole('link', { name: 'Find secondhand treasure' })).toBeInTheDocument()
    expect(links[0].getAttribute('href')).toBe(`/shorts?idea=${B}`)
    // An idea no longer live is left out for visitors, and nobody can remove anything.
    expect(screen.queryByText('This idea is no longer available')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove from playlist' })).not.toBeInTheDocument()
  })

  it('lets the owner take an idea out, and shows them the ones no longer live', async () => {
    const { user } = renderWithProviders(<PlaylistIdeas playlistId="p1" ideaIds={[A, GONE]} isOwner />)
    expect(await screen.findByText('This idea is no longer available')).toBeInTheDocument()
    await screen.findByText('Find secondhand treasure')
    const removes = screen.getAllByRole('button', { name: 'Remove from playlist' })
    expect(removes).toHaveLength(2)
    // Newest first: the gone one, then A.
    await user.click(removes[1])
    expect(m.remove).toHaveBeenCalledWith('p1', A)
    await waitFor(() => expect(screen.queryByText('Find secondhand treasure')).not.toBeInTheDocument())
    expect(toastMessages(toast.success)).toEqual(['Idea removed from the playlist'])
  })

  it('keeps the idea and says why when removing fails', async () => {
    m.remove = vi.fn(async () => { throw new Error('signature refused') })
    const { user } = renderWithProviders(<PlaylistIdeas playlistId="p1" ideaIds={[A]} isOwner />)
    await user.click(await screen.findByRole('button', { name: 'Remove from playlist' }))
    await waitFor(() => expect(toastMessages(toast.error)).toEqual(['Could not remove the idea: signature refused']))
    expect(screen.getByText('Find secondhand treasure')).toBeInTheDocument()
  })

  it('draws nothing without ideas', () => {
    const { container } = renderWithProviders(<PlaylistIdeas playlistId="p1" ideaIds={[]} isOwner />)
    expect(container.querySelector('.pl-ideas')).toBeNull()
  })
})
