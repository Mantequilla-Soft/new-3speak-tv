// @vitest-environment jsdom
// Idea shorts (src/lib/ideaShorts.js): the feed shape (no author, so nothing
// Hive-shaped acts on them), mixing them into the shorts feed, the "seen" list
// kept on this device, and the checker calls with and without a session vouch.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ vouch: vi.fn() }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.example' }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: h.vouch }))

const reply = (status, body) => ({ ok: status < 300, status, json: async () => body })
const card = (id, extra = {}) => ({
  id,
  title: `Title ${id}`,
  kicker: 'Try this',
  interests: ['health'],
  manifestUrl: `https://ipfs.example/ipfs/Qm${id}/manifest.m3u8`,
  thumbnailUrl: `https://ipfs.example/ipfs/Qm${id}/thumb.jpg`,
  posterUrl: `https://ipfs.example/ipfs/Qm${id}/poster.jpg`,
  source: { title: 'Pomodoro Technique', url: 'https://en.wikipedia.org/w/index.php?oldid=1', license: 'CC BY-SA 4.0' },
  license: 'CC BY-SA 4.0',
  credit: ['Text: Wikipedia'],
  publishedAt: '2026-12-27T12:00:00Z',
  ...extra,
})

let fetchMock
let m
beforeEach(async () => {
  localStorage.clear()
  h.vouch.mockReset()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  vi.resetModules()
  m = await import('../../../src/lib/ideaShorts.js')
})

describe('formatIdeaShort', () => {
  it('has no author or permlink, and plays its own url', () => {
    const v = m.formatIdeaShort(card('idea-pomodoro-aaa111'))
    expect(v).toMatchObject({
      id: 'idea:idea-pomodoro-aaa111',
      ideaId: 'idea-pomodoro-aaa111',
      author: '',
      permlink: '',
      hivePermlink: null,
      manifestUrl: 'https://ipfs.example/ipfs/Qmidea-pomodoro-aaa111/manifest.m3u8',
      _idea: true,
      _enriched: true,
      commentsLoaded: true,
    })
    expect(v.stats).toMatchObject({ likes: 0, comments: 0 })
    expect(v.source.url).toContain('oldid=')
  })

  it('falls back to the poster for a missing thumbnail', () => {
    expect(m.formatIdeaShort(card('idea-a-bbb', { thumbnailUrl: null })).thumbnailUrl).toContain('poster.jpg')
  })
})

describe('captions on ideas', () => {
  it('finds them under the generator key, while author and permlink stay empty', () => {
    const v = m.formatIdeaShort(card('idea-pomodoro-aaa111'))
    expect(v.subtitleRef).toEqual({ author: 'idea-shorts', permlink: 'idea-pomodoro-aaa111' })
    expect(v.author).toBe('')
    expect(v.permlink).toBe('')
  })

  it('come on by default, and remember when the viewer turned them off', () => {
    expect(m.ideaCaptionsOff()).toBe(false)
    m.setIdeaCaptionsOff(true)
    expect(m.ideaCaptionsOff()).toBe(true)
    expect(localStorage.getItem('3speak-ideas-captions-off')).toBe('1')
    m.setIdeaCaptionsOff(false)
    expect(m.ideaCaptionsOff()).toBe(false)
    expect(localStorage.getItem('3speak-ideas-captions-off')).toBeNull()
  })
})

describe('mixIdeas', () => {
  const main = Array.from({ length: 14 }, (_, i) => ({ id: `s${i}` }))

  it('puts one idea after every Nth short and keeps the rest back', () => {
    const ideas = ['a', 'b', 'c'].map((x) => ({ id: `idea:${x}`, _idea: true }))
    const { list, used } = m.mixIdeas(main, ideas, 6)
    expect(used).toBe(2)
    expect(list.map((v) => v.id)).toEqual([
      's0', 's1', 's2', 's3', 's4', 's5', 'idea:a',
      's6', 's7', 's8', 's9', 's10', 's11', 'idea:b',
      's12', 's13',
    ])
  })

  it('leaves the feed alone without ideas', () => {
    expect(m.mixIdeas(main, [])).toEqual({ list: main, used: 0 })
  })
})

describe('mixIdeasInFeed', () => {
  it('mixes ideas into the regular feed by default', () => {
    expect(m.mixIdeasInFeed()).toBe(true)
    expect(m.mixIdeasInFeed({ feedUser: null, storiesMode: false, hideIdeasInFeed: false })).toBe(true)
  })

  it('never on one creator\'s shorts or in Stories', () => {
    expect(m.mixIdeasInFeed({ feedUser: 'badadib' })).toBe(false)
    expect(m.mixIdeasInFeed({ storiesMode: true })).toBe(false)
  })

  it('not when "Hide ideas in the Shorts feed" is on', () => {
    expect(m.mixIdeasInFeed({ hideIdeasInFeed: true })).toBe(false)
  })
})

describe('ideaLinkOpensIdeasTab', () => {
  it('a shared idea link opens the Ideas tab', () => {
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=idea-pet-sitting-094241' })).toBe(true)
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=idea-pet-sitting-094241&s=badadib', historyState: { idx: 0 } })).toBe(true)
  })

  it('not without a valid idea id', () => {
    expect(m.ideaLinkOpensIdeasTab()).toBe(false)
    expect(m.ideaLinkOpensIdeasTab({ search: '?v=badadib/snap' })).toBe(false)
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=../../etc' })).toBe(false)
  })

  it('not on one creator\'s shorts or in Stories', () => {
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=idea-pet-sitting-094241', feedUser: 'badadib' })).toBe(false)
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=idea-pet-sitting-094241', storiesMode: true })).toBe(false)
  })

  it('not for the address the regular feed wrote for an idea it mixed in (a reload there)', () => {
    expect(m.ideaLinkOpensIdeasTab({ search: '?idea=idea-pet-sitting-094241', historyState: m.IDEA_IN_FEED_STATE })).toBe(false)
  })
})

describe('seen on this device', () => {
  it('remembers ids once, newest last, and caps the list', async () => {
    await m.markIdeaSeen(null, 'idea-a-111')
    await m.markIdeaSeen(null, 'idea-b-222')
    await m.markIdeaSeen(null, 'idea-a-111')
    expect(m.seenIdeaIds()).toEqual(['idea-b-222', 'idea-a-111'])
    for (let i = 0; i < 520; i += 1) await m.markIdeaSeen(null, `idea-n-${i}`)
    expect(m.seenIdeaIds()).toHaveLength(500)
    expect(m.seenIdeaIds().at(-1)).toBe('idea-n-519')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('survives a broken stored value', () => {
    localStorage.setItem('3speak-ideas-seen', '{nope')
    expect(m.seenIdeaIds()).toEqual([])
  })

  it('tells the checker only with sync on and a vouch', async () => {
    h.vouch.mockResolvedValue({ signature: 'SIG', timestamp: 5 })
    fetchMock.mockResolvedValue(reply(200, { ok: true }))
    await m.markIdeaSeen('alice', 'idea-a-111', { sync: false })
    expect(fetchMock).not.toHaveBeenCalled()
    await m.markIdeaSeen('alice', 'idea-a-111', { sync: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://checker.example/idea-shorts/seen')
    expect(JSON.parse(init.body)).toEqual({ user: 'alice', id: 'idea-a-111', signature: 'SIG', timestamp: 5 })
  })

  it('never throws when the checker call fails', async () => {
    h.vouch.mockResolvedValue({ signature: 'SIG', timestamp: 5 })
    fetchMock.mockRejectedValue(new Error('offline'))
    await expect(m.markIdeaSeen('alice', 'idea-a-111', { sync: true })).resolves.toBeUndefined()
    expect(m.seenIdeaIds()).toEqual(['idea-a-111'])
  })
})

describe('fetchIdeasToMix', () => {
  it('asks with the interests and drops what was seen here', async () => {
    await m.markIdeaSeen(null, 'idea-seen-111')
    fetchMock.mockResolvedValue(reply(200, { ideas: [card('idea-seen-111'), card('idea-new-222')] }))
    const out = await m.fetchIdeasToMix({ interests: ['health', 'food'], limit: 4 })
    expect(out.map((v) => v.ideaId)).toEqual(['idea-new-222'])
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.pathname).toBe('/idea-shorts')
    expect(url.searchParams.get('interests')).toBe('health,food')
  })

  it('throws on an error status (the page settles it to nothing)', async () => {
    fetchMock.mockResolvedValue(reply(503, {}))
    await expect(m.fetchIdeasToMix()).rejects.toThrow('503')
  })
})

describe('fetchUnseenIdeas', () => {
  it('sends the device list plus what the page holds, and no account without sync', async () => {
    await m.markIdeaSeen(null, 'idea-seen-111')
    fetchMock.mockResolvedValue(reply(200, { synced: false, ideas: [card('idea-new-222')], more: true }))
    const out = await m.fetchUnseenIdeas('alice', { exclude: ['idea-page-333'] })
    expect(out.more).toBe(true)
    expect(out.ideas[0]._idea).toBe(true)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(body.exclude).toEqual(['idea-seen-111', 'idea-page-333'])
    expect(body.user).toBeUndefined()
    expect(h.vouch).not.toHaveBeenCalled()
  })

  it('adds the vouch with sync on', async () => {
    h.vouch.mockResolvedValue({ signature: 'SIG', timestamp: 7 })
    fetchMock.mockResolvedValue(reply(200, { synced: true, ideas: [], more: false }))
    const out = await m.fetchUnseenIdeas('alice', { sync: true })
    expect(out).toEqual({ ideas: [], more: false })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ user: 'alice', signature: 'SIG', timestamp: 7 })
  })

  // The topic chip on an idea short (owner 2026-12-28): the checker ranks
  // matches first, so `only` keeps those and knows when they ran out.
  it('with only, keeps the ideas on the asked topics; a page with others in it was the last', async () => {
    fetchMock.mockResolvedValue(reply(200, { ideas: [card('idea-a-111', { interests: ['photography', 'art'] }), card('idea-b-222')], more: true }))
    const out = await m.fetchUnseenIdeas(null, { interests: ['photography'], only: true })
    expect(out.ideas.map((v) => v.ideaId)).toEqual(['idea-a-111'])
    expect(out.more).toBe(false)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).interests).toEqual(['photography'])

    fetchMock.mockResolvedValue(reply(200, { ideas: [card('idea-c-333', { interests: ['photography'] })], more: true }))
    expect((await m.fetchUnseenIdeas(null, { interests: ['photography'], only: true })).more).toBe(true)
  })

  it('a topic asks for itself; My interests and All ideas ask for the viewer\'s interests', () => {
    expect(m.ideaTopicInterests('photography', ['music'])).toEqual(['photography'])
    expect(m.ideaTopicInterests('mine', ['music', 'art'])).toEqual(['music', 'art'])
    expect(m.ideaTopicInterests('all', ['music'])).toEqual(['music'])
    expect(m.ideaTopicInterests('all', undefined)).toEqual([])
  })

  // Owner 2026-12-28: the Ideas tab starts on My interests for anyone with some.
  it('the Ideas tab shows what was picked, else My interests when there are some, else all ideas', () => {
    expect(m.activeIdeasTopic('photography', ['music'])).toBe('photography')
    expect(m.activeIdeasTopic('all', ['music'])).toBe('all')
    expect(m.activeIdeasTopic(null, ['music'])).toBe('mine')
    expect(m.activeIdeasTopic(null, [])).toBe('all')
    expect(m.activeIdeasTopic(undefined, undefined)).toBe('all')
  })

  it('still asks without the account when the vouch fails', async () => {
    h.vouch.mockRejectedValue(new Error('no key'))
    fetchMock.mockResolvedValue(reply(200, { ideas: [], more: false }))
    await m.fetchUnseenIdeas('alice', { sync: true })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).user).toBeUndefined()
  })
})

describe('share your take', () => {
  it('links to the idea on the main site and opens the uploader as a Short', () => {
    expect(m.ideaLink('idea-five-whys-3d58b0')).toBe('https://3speak.tv/shorts?idea=idea-five-whys-3d58b0')
    expect(m.shareTakeUrl('idea-five-whys-3d58b0')).toBe('/embed-studio?from=shorts&idea=idea-five-whys-3d58b0')
  })

  it('writes the post line with a flattened title, or the bare link', () => {
    expect(m.ideaTakeMarkdown({ id: 'idea-a-111', title: '  Fix [it]\nfast ' }))
      .toBe('💡 My take on the 3Speak idea [Fix it fast](https://3speak.tv/shorts?idea=idea-a-111)')
    expect(m.ideaTakeMarkdown({ id: 'idea-a-111' })).toBe('💡 My take on this 3Speak idea: https://3speak.tv/shorts?idea=idea-a-111')
    expect(m.ideaTakeMarkdown({ id: 'not an id', title: 'x' })).toBe('')
  })
})

describe('fetchIdea', () => {
  it('reads one idea in the feed shape', async () => {
    fetchMock.mockResolvedValue(reply(200, { idea: card('idea-five-whys-3d58b0') }))
    const v = await m.fetchIdea('idea-five-whys-3d58b0')
    expect(fetchMock.mock.calls[0][0]).toBe('https://checker.example/idea-shorts/idea-five-whys-3d58b0')
    expect(v).toMatchObject({ id: 'idea:idea-five-whys-3d58b0', _idea: true })
  })

  it('is null for an unknown idea, and asks nothing for a malformed id', async () => {
    fetchMock.mockResolvedValue(reply(404, {}))
    expect(await m.fetchIdea('idea-gone-000')).toBeNull()
    fetchMock.mockClear()
    expect(await m.fetchIdea('../points')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
