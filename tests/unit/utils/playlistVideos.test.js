// Playlist items to tiles (src/utils/playlistVideos.js): show notes made from a
// post body, and the per-item Hive lookup that also spots audio episodes. Hive
// and the checker are mocked; nothing goes over the network.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ axios: { get: vi.fn(), post: vi.fn() } }))
vi.mock('axios', () => ({ default: h.axios }))
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveUrl: () => 'https://hive.example' }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.example' }))

import { postSummary, fetchVideosForPlaylist, playlistItemTitle } from '../../../src/utils/playlistVideos.js'

describe('postSummary', () => {
  it.each([
    ['drops images, player links, footnotes and markup',
      '# Episode 4\n![cover](https://img/x.png)\nhttps://audio.3speak.tv/play?a=ep4\n\nWe talk **bees** with [Ann](https://x.example) <sup>1</sup> and `code`.\n> quoted<br>line',
      'Episode 4 We talk bees with Ann and code. quoted line'],
    ['keeps a player link that sits inside a sentence', 'Listen at https://audio.3speak.tv/play?a=x now', 'Listen at https://audio.3speak.tv/play?a=x now'],
    ['handles an empty body', null, ''],
    ['strips html images', 'a <img src="x"> b', 'a b'],
  ])('%s', (_name, body, out) => {
    expect(postSummary(body)).toBe(out)
  })

  it('cuts at a word boundary and marks the cut', () => {
    expect(postSummary('one two three four', 9)).toBe('one two…')
    expect(postSummary('short', 9)).toBe('short')
  })
})

describe('playlistItemTitle', () => {
  // Shorts and snaps are Hive replies: their own title is empty, and the
  // creator's title is the `## Title` first line the edit dialog writes.
  const snap = '## FIT - U Jee\n\n#nowplaying #music   \nhttps://play.3speak.tv/embed?v=seckorama/pvbd4hqb'

  it.each([
    ['a video keeps its own Hive title', { title: 'Video', body: '## Not this' }, 'Video'],
    ['a snap uses its ## heading', { title: '', body: snap }, 'FIT - U Jee'],
    ['a short without a heading gets its caption, tags kept, the player link gone',
      { title: '', body: '#nowplaying #music\nhttps://play.3speak.tv/embed?v=a/b' }, '#nowplaying #music'],
    ['a creator\'s own ### line is caption, not our heading', { title: '', body: '### Big news\nmore' }, 'Big news more'],
    ['links keep their text, images go', { title: ' ', body: 'See ![x](https://img/x.png) [the band](https://x.example)' }, 'See the band'],
    ['nothing at all', { title: '', body: '' }, ''],
    ['no post', undefined, ''],
  ])('%s', (_name, post, out) => {
    expect(playlistItemTitle(post)).toBe(out)
  })

  it('caps a long caption like a short title', () => {
    const out = playlistItemTitle({ title: '', body: 'word '.repeat(60) })
    expect(out.length).toBeLessThanOrEqual(100)
    expect(out.endsWith('…')).toBe(true)
  })
})

describe('fetchVideosForPlaylist', () => {
  const posts = {
    'alice/v1': { author: 'alice', permlink: 'v1', title: 'Video', created: '2026-01-01', body: 'Hi', json_metadata: JSON.stringify({ image: ['https://img/1.png'], video: { info: { duration: 61 } } }) },
    'bob/ep1': { author: 'bob', permlink: 'ep1', title: 'Pod', created: '2026-01-02', body: 'Notes here\nhttps://audio.3speak.tv/play?a=aud1', json_metadata: { image: [] }, parent_author: '', parent_permlink: 'hive-1' },
    'cara/snap1': { author: 'cara', permlink: 'snap1', title: '', created: '2026-01-03', body: '## Live at the fest\n\n#music\nhttps://play.3speak.tv/embed?v=cara/x', json_metadata: JSON.stringify({ image: ['https://img/3.png'] }), parent_author: 'peak.snaps', parent_permlink: 'snap-container-1' },
  }

  beforeEach(() => {
    h.axios.post.mockReset().mockImplementation(async (_url, { params: [a, p] }) => ({ data: { result: posts[`${a}/${p}`] ?? { author: '' } } }))
    h.axios.get.mockReset().mockResolvedValue({ data: { audio: [{ permlink: 'aud1', duration: 300 }] } })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('returns nothing for an empty playlist without calling Hive', async () => {
    expect(await fetchVideosForPlaylist([])).toEqual([])
    expect(await fetchVideosForPlaylist(undefined)).toEqual([])
    expect(h.axios.post).not.toHaveBeenCalled()
  })

  it('looks each item up with get_content and returns tiles sorted by position', async () => {
    const items = [
      { author: 'bob', permlink: 'ep1', position: 2, added_at: 't2' },
      { author: 'alice', permlink: 'v1', position: 1, added_at: 't1' },
    ]
    const out = await fetchVideosForPlaylist(items)
    expect(h.axios.post).toHaveBeenCalledWith('https://hive.example', {
      jsonrpc: '2.0', method: 'condenser_api.get_content', params: ['alice', 'v1'], id: 1,
    })
    expect(out.map((v) => v.permlink)).toEqual(['v1', 'ep1'])
    expect(out[0]).toEqual({
      author: 'alice', permlink: 'v1', title: 'Video', summary: '', created_at: '2026-01-01',
      images: { thumbnail: 'https://img/1.png' }, duration: 61, position: 1, added_at: 't1',
      parentAuthor: '', parentPermlink: '', isAudio: false, audioPermlink: null, audioDoc: null,
    })
  })

  it('recognises an audio episode, loads its audio record and writes show notes', async () => {
    const [ep] = await fetchVideosForPlaylist([{ author: 'bob', permlink: 'ep1', position: 0 }])
    expect(h.axios.get).toHaveBeenCalledWith('https://checker.example/audio?owner=bob&permlink=aud1&limit=1')
    expect(ep).toMatchObject({ isAudio: true, audioPermlink: 'aud1', audioDoc: { permlink: 'aud1', duration: 300 }, summary: 'Notes here', parentPermlink: 'hive-1', duration: 0, images: { thumbnail: null } })
  })

  it('lists an audio-looking post as a plain post when the checker has no record or is down', async () => {
    h.axios.get.mockResolvedValueOnce({ data: { audio: [] } }).mockRejectedValueOnce(new Error('down'))
    const a = await fetchVideosForPlaylist([{ author: 'bob', permlink: 'ep1', position: 0 }])
    const b = await fetchVideosForPlaylist([{ author: 'bob', permlink: 'ep1', position: 0 }])
    for (const [ep] of [a, b]) expect(ep).toMatchObject({ isAudio: false, audioPermlink: 'aud1', audioDoc: null, summary: '' })
  })

  it('names a snap in the playlist by its ## heading', async () => {
    const [v] = await fetchVideosForPlaylist([{ author: 'cara', permlink: 'snap1', position: 1 }])
    expect(v.title).toBe('Live at the fest')
    expect(v.images.thumbnail).toBe('https://img/3.png')
  })

  it('drops items that were deleted or failed to load, and survives broken metadata', async () => {
    posts['carol/bad'] = { author: 'carol', permlink: 'bad', body: 7, json_metadata: '{not json' }
    h.axios.post.mockImplementationOnce(async () => { throw new Error('timeout') })
    const out = await fetchVideosForPlaylist([
      { author: 'alice', permlink: 'v1', position: 0 },
      { author: 'gone', permlink: 'x', position: 1 },
      { author: 'carol', permlink: 'bad', position: 2 },
    ])
    expect(out.map((v) => v.permlink)).toEqual(['bad'])
    expect(out[0]).toMatchObject({ images: { thumbnail: null }, duration: 0, isAudio: false })
    delete posts['carol/bad']
  })
})
