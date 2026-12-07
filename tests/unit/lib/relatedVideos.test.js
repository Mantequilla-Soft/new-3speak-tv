// "More like this" (src/lib/relatedVideos.js): the searches built from what a
// video's analysis says it is about, and how their hits are merged.
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../../../src/utils/config', () => ({ TRANSLATE_API_URL: 'https://translate.test', CHECKER_URL: 'https://checker.test' }))
vi.mock('../../../src/utils/hiveBlacklist', () => ({ isBlacklisted: () => false }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: Object.assign(() => null, { getState: () => ({}) }) }))
const { relatedQueries, mergeRelated, fetchRelated } = await import('../../../src/lib/relatedVideos.js')

// The analysis of "Why I Left The Online Autistic Community" (trimmed).
const autism = {
  suggested_title: { en: '', original: '' },
  summary_short_en: 'A creator explains why she left online autistic communities on Facebook, describing incidents where she was attacked.',
  summary_en: 'A personal vlog in which the creator, diagnosed autistic in 2012, recounts why she left autistic groups on Facebook. She describes sharing a post about autism.',
  topics: ['leaving autistic community', 'late autism diagnosis', 'online dogpiling', 'inspiration porn', 'Facebook groups'],
  takeaways: ['The creator was diagnosed autistic in 2012.', { text: 'She was attacked over a shared post.' }],
  classification: { topics: ['lifestyle', 'health', 'story-time'] },
}

describe('relatedQueries', () => {
  it('searches the words the video is about, not "Why I left", and both forms of autism', () => {
    const qs = relatedQueries(autism, 'Why I Left The Online Autistic Community')
    expect(qs[0].q.split(' ')).toEqual(expect.arrayContaining(['autistic', 'autism']))
    expect(qs.map((x) => x.q)).toEqual(expect.arrayContaining(['"autistic"', '"autism"']))
    const all = qs.map((x) => x.q).join(' ')
    for (const noise of ['why', 'left', 'creator', 'describes', 'object']) expect(all).not.toMatch(new RegExp(`\\b${noise}\\b`))
  })

  it('weighs the combined search like the strongest word', () => {
    const qs = relatedQueries(autism, 'Why I Left The Online Autistic Community')
    expect(qs[0].weight).toBe(Math.max(...qs.slice(1).map((x) => x.weight)))
  })

  it('nothing without an analysis or without words worth searching', () => {
    expect(relatedQueries(null, 'anything')).toEqual([])
    expect(relatedQueries({ summary_en: 'The creator talks.' }, '')).toEqual([])
  })
})

describe('mergeRelated', () => {
  const hit = (author, permlink, topics = []) => ({ author, permlink, topics })
  it('ranks a video found by several searches first, and leaves the video itself out', () => {
    const out = mergeRelated([
      { weight: 10, total: 20, hits: [hit('me', 'this'), hit('a', '1'), hit('b', '2')] },
      { weight: 10, total: 20, hits: [hit('b', '2'), hit('c', '3')] },
    ], { author: 'me', permlink: 'this' })
    expect(out.map((h) => h.author)).toEqual(['b', 'a', 'c'])
  })

  it('a word only this video has counts for nothing; a shared topic lifts a video', () => {
    const out = mergeRelated([
      { weight: 50, total: 1, hits: [hit('x', '1')] },
      { weight: 5, total: 30, hits: [hit('a', '1'), hit('b', '2', ['health'])] },
    ], { author: 'me', permlink: 'this', topics: ['health'] })
    expect(out.map((h) => h.author)).toEqual(['b', 'a'])
  })
})

describe('fetchRelated', () => {
  let fetchMock
  beforeEach(() => {
    fetchMock = vi.fn(async (url) => {
      const q = new URL(url).searchParams.get('q')
      const hits = q === '"autism"' ? [{ author: 'buzzer11', permlink: 'a', topics: ['health'] }] : [{ author: 'other', permlink: 'b' }]
      return { ok: true, status: 200, json: async () => ({ total: 20, hits }) }
    })
    vi.stubGlobal('fetch', fetchMock)
  })

  it('runs the searches with the safe-search params and merges them', async () => {
    const out = await fetchRelated({ author: 'gamingwithme', permlink: 'x', title: 'Why I Left The Online Autistic Community', analysis: autism, safety: { kids_safe: '1' } })
    const urls = fetchMock.mock.calls.map(([u]) => new URL(u))
    expect(urls.length).toBeGreaterThan(2)
    expect(urls.every((u) => u.searchParams.get('kids_safe') === '1')).toBe(true)
    expect(out.map((h) => h.author)).toContain('buzzer11')
  })

  it('falls back to the title in its topic when the analysis has nothing to search', async () => {
    await fetchRelated({ author: 'a', permlink: 'b', title: 'Why I did it', analysis: { summary_en: 'The creator talks.' }, topic: 'gaming' })
    const u = new URL(fetchMock.mock.calls[0][0])
    expect([u.searchParams.get('q'), u.searchParams.get('topic')]).toEqual(['Why I did it', 'gaming'])
  })
})
