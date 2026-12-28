/**
 * Idea shorts saved in a playlist (lib/playlistIdeas.js): kept in the playlist's
 * json_metadata as `ideas`, read fresh and merged before every write, so the
 * playlist's other settings (tags, outside shows, type) stay as they are.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({}))
// ideaShorts only lends its id pattern here; its vouching (and the wallet behind it) stays out.
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: vi.fn() }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.example', PLAYLISTS_READ_URL: 'https://playlists.example/api' }))
vi.mock('axios', () => ({ default: { get: (...a) => m.get(...a) } }))
vi.mock('../../../src/lib/playlistFeeds', () => ({ MAX_PLAYLIST_JSON: 7000 }))
vi.mock('../../../src/utils/playlistOperations', () => ({
  updatePlaylist: (...a) => m.update(...a),
  createPlaylist: (...a) => m.create(...a),
}))

const {
  MAX_PLAYLIST_IDEAS, playlistIdeasOf, withPlaylistIdeas, ideasOfPlaylist, playlistHasIdea,
  saveIdeaToPlaylist, removeIdeaFromPlaylist, createPlaylistWithIdea, resetRecentIdeaWrites,
} = await import('../../../src/lib/playlistIdeas.js')

const A = 'idea-flea-market-dc6674'
const B = 'idea-sprouting-f04ad1'
const served = (meta) => ({ data: { id: 'p1', json_metadata: JSON.stringify(meta) } })
const written = (call = 0) => {
  const [id, fields] = m.update.mock.calls[call]
  return { id, meta: JSON.parse(fields.json_metadata) }
}

beforeEach(() => {
  resetRecentIdeaWrites()
  m.get = vi.fn(async () => served({ tags: ['diy'], feeds: [{ url: 'https://x/feed.xml' }], type: 'video', ideas: [B] }))
  m.update = vi.fn(async () => ({ success: true }))
  m.create = vi.fn(async () => ({ success: true }))
})

describe('reading the ideas of a playlist', () => {
  it('keeps valid idea ids once each, oldest first', () => {
    expect(playlistIdeasOf({ ideas: [A, 'not-an-idea', B, A, 42, null] })).toEqual([A, B])
    expect(playlistIdeasOf({})).toEqual([])
    expect(playlistIdeasOf(null)).toEqual([])
    expect(playlistIdeasOf({ ideas: 'idea-abc' })).toEqual([])
  })

  it('stops at the cap', () => {
    const many = Array.from({ length: MAX_PLAYLIST_IDEAS + 5 }, (_, i) => `idea-n${i}-abc`)
    expect(playlistIdeasOf({ ideas: many })).toHaveLength(MAX_PLAYLIST_IDEAS)
  })

  it('replaces the list and drops the key when it is empty, the rest kept', () => {
    expect(withPlaylistIdeas({ tags: ['a'], ideas: [B] }, [B, A])).toEqual({ tags: ['a'], ideas: [B, A] })
    expect(withPlaylistIdeas({ tags: ['a'], ideas: [B] }, [])).toEqual({ tags: ['a'] })
  })

  it('reads a playlist as the indexer serves it, json_metadata as a string, even encoded twice', () => {
    const once = { json_metadata: JSON.stringify({ ideas: [A] }) }
    const twice = { json_metadata: JSON.stringify(JSON.stringify({ ideas: [A] })) }
    expect(ideasOfPlaylist(once)).toEqual([A])
    expect(ideasOfPlaylist(twice)).toEqual([A])
    expect(playlistHasIdea(once, A)).toBe(true)
    expect(playlistHasIdea(once, B)).toBe(false)
    expect(playlistHasIdea({}, A)).toBe(false)
    expect(playlistHasIdea(once, '')).toBe(false)
  })
})

describe('saving and removing', () => {
  it('adds the idea at the end, keeping tags, outside shows and type', async () => {
    expect(await saveIdeaToPlaylist('p1', A)).toBe(true)
    expect(m.get).toHaveBeenCalledWith(expect.stringMatching(/\/playlists\/p1$/))
    expect(written()).toEqual({
      id: 'p1',
      meta: { tags: ['diy'], feeds: [{ url: 'https://x/feed.xml' }], type: 'video', ideas: [B, A] },
    })
  })

  it('writes nothing when the idea is there already', async () => {
    expect(await saveIdeaToPlaylist('p1', B)).toBe(false)
    expect(m.update).not.toHaveBeenCalled()
  })

  it('builds a second save on the first while the indexer has not caught up', async () => {
    await saveIdeaToPlaylist('p1', A)
    // The indexer still serves the old copy; the second save must not drop A.
    await saveIdeaToPlaylist('p1', 'idea-whistling-c6ee83')
    expect(m.get).toHaveBeenCalledTimes(1)
    expect(written(1).meta.ideas).toEqual([B, A, 'idea-whistling-c6ee83'])
  })

  it('removes the idea and drops the key with the last one', async () => {
    expect(await removeIdeaFromPlaylist('p1', B)).toBe(true)
    expect(written().meta).toEqual({ tags: ['diy'], feeds: [{ url: 'https://x/feed.xml' }], type: 'video' })
    expect(await removeIdeaFromPlaylist('p1', A)).toBe(false)
    expect(m.update).toHaveBeenCalledTimes(1)
  })

  it('refuses an idea id that is not one, and a playlist without room', async () => {
    await expect(saveIdeaToPlaylist('p1', 'nope')).rejects.toMatchObject({ code: 'invalid' })
    const full = Array.from({ length: MAX_PLAYLIST_IDEAS }, (_, i) => `idea-n${i}-abc`)
    m.get = vi.fn(async () => served({ ideas: full }))
    await expect(saveIdeaToPlaylist('p2', A)).rejects.toMatchObject({ code: 'full' })
    // Fewer ideas, but the op would be too big for Hive.
    m.get = vi.fn(async () => served({ ideas: [B], description: 'x'.repeat(7000) }))
    await expect(saveIdeaToPlaylist('p3', A)).rejects.toMatchObject({ code: 'full' })
    expect(m.update).not.toHaveBeenCalled()
  })

  it('creates a video playlist that starts with the idea, and a save right after builds on it', async () => {
    await createPlaylistWithIdea('Weekend', 'public', 'new1', A, ['diy'])
    expect(m.create).toHaveBeenCalledWith('Weekend', 'public', 'new1', ['diy'], 'video', { ideas: [A] })
    await saveIdeaToPlaylist('new1', B)
    expect(m.get).not.toHaveBeenCalled()
    expect(written()).toEqual({ id: 'new1', meta: { tags: ['diy'], type: 'video', ideas: [A, B] } })
  })
})
