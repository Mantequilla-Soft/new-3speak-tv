// The video index client (src/lib/videoIndex.js): the search call and its
// params, the safe-search settings on every call, and the helpers that pick a
// title, summary and chapters out of a video's analysis.
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../../../src/utils/config', () => ({ TRANSLATE_API_URL: 'https://translate.test/', CHECKER_URL: 'https://checker.test' }))
vi.mock('../../../src/utils/hiveBlacklist', () => ({ isBlacklisted: (name) => name === 'spammer' }))
const store = { searchKidsSafe: false, searchHideSensitive: false }
vi.mock('../../../src/lib/store', () => ({ useAppStore: Object.assign((sel) => sel(store), { getState: () => store }) }))

const {
  searchIndex, cleanParams, safetyParams, hitPath, hitSummary, hitToFeedVideo, looksLikeFileName, betterTitle,
  pickSummary, indexChapters, INDEX_TOPICS, INDEX_FORMATS,
} = await import('../../../src/lib/videoIndex.js')

let fetchMock
const answer = (status, data) => ({ ok: status < 400, status, json: async () => data })

beforeEach(() => {
  store.searchKidsSafe = false
  store.searchHideSensitive = false
  fetchMock = vi.fn(async () => answer(200, { total: 2, hits: [] }))
  vi.stubGlobal('fetch', fetchMock)
})

describe('searchIndex', () => {
  it('asks the index with the known params only, and drops empty ones', async () => {
    await searchIndex({ q: 'bitcoin', topic: 'music,gaming', lang: '', has_chapters: true, nonsense: 'x' }, { offset: 40 })
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe('https://translate.test/subtitles/search')
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'bitcoin', topic: 'music,gaming', has_chapters: '1', limit: '20', offset: '40' })
  })

  it('keeps limit and offset inside what the index accepts', async () => {
    await searchIndex({}, { limit: 500, offset: 5000, facets: true })
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.searchParams.get('limit')).toBe('50')
    expect(url.searchParams.get('offset')).toBe('1000')
    expect(url.searchParams.get('facets')).toBe('1')
  })

  it('leaves out blacklisted creators and broken hits', async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { hits: [
      { author: 'badadib', permlink: 'a' }, { author: 'spammer', permlink: 'b' }, { author: 'badadib' },
    ] }))
    const { hits } = await searchIndex({ q: 'x' })
    expect(hits).toEqual([{ author: 'badadib', permlink: 'a' }])
  })

  it('a 400 throws with the server\'s message', async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { error: 'limit must be 1-50' }))
    await expect(searchIndex({ q: 'x' })).rejects.toThrow('limit must be 1-50')
  })
})

describe('safe search', () => {
  it('adds nothing by default', () => {
    expect(safetyParams()).toEqual({})
  })
  it('hide sensitive adds exclude_sensitive, kids-safe wins over it', () => {
    store.searchHideSensitive = true
    expect(safetyParams()).toEqual({ exclude_sensitive: '1' })
    store.searchKidsSafe = true
    expect(safetyParams()).toEqual({ kids_safe: '1' })
  })
  it('cleanParams keeps them', () => {
    expect(cleanParams({ kids_safe: '1', exclude_sensitive: '1' })).toEqual({ kids_safe: '1', exclude_sensitive: '1' })
  })
})

describe('hits', () => {
  const hit = { author: 'badadib', permlink: 'abc123', hive_permlink: 'my-post', language: 'es', summary_short_en: 'English', summary_short_orig: 'Español' }
  it('opens the Hive post, or the Shorts player for a short', () => {
    expect(hitPath(hit, null)).toBe('/@badadib/my-post')
    expect(hitPath({ ...hit, hive_permlink: null }, null)).toBe('/@badadib/abc123')
    expect(hitPath(hit, { short: true })).toBe('/shorts?v=badadib/abc123')
  })
  it('a hit without hive_permlink takes the post from the checker record', () => {
    const bare = { ...hit, hive_permlink: null }
    expect(hitPath(bare, { hivePermlink: 'the-post-123' })).toBe('/@badadib/the-post-123')
  })
  it('becomes a feed card video: the Hive post, the readable title, the checker\'s thumbnail', () => {
    const details = { thumbnail: 'ipfs://thumb', duration: 75, short: false, hivePermlink: 'from-checker' }
    expect(hitToFeedVideo({ ...hit, display_title: 'A walk', created_ts: 1700000000 }, details)).toEqual({
      author: 'badadib', owner: 'badadib', permlink: 'my-post', title: 'A walk',
      thumbnail: 'ipfs://thumb', duration: 75, created: '2023-11-14T22:13:20.000Z',
    })
    expect(hitToFeedVideo({ ...hit, hive_permlink: null }, details).permlink).toBe('from-checker')
    // A short draws as a plain card: `_short` would switch Card3 to the mixed grid.
    const short = hitToFeedVideo({ ...hit, hive_permlink: null }, { ...details, hivePermlink: null, short: true })
    expect(short.permlink).toBe('abc123')
    expect(short).not.toHaveProperty('_short')
  })
  it('summary in the spoken language only for viewers who read it', () => {
    expect(hitSummary(hit, 'es')).toBe('Español')
    expect(hitSummary(hit, 'es-AR')).toBe('Español')
    expect(hitSummary(hit, 'de')).toBe('English')
  })
})

describe('titles', () => {
  it.each([
    ['VID_20240101_1234.mp4', true],
    ['IMG_4411', true],
    ['20240512_183000', true],
    ['3f2a9c1e-77b0-4c1d-9e8a-1f2b3c4d5e6f', true],
    ['clip.MOV', true],
    ['', true],
    ['My trip to Lisbon', false],
    ['Bitcoin 2024 recap', false],
    ['Hello', false],
  ])('%s looks like a file name: %s', (title, yes) => {
    expect(looksLikeFileName(title)).toBe(yes)
  })
  it('betterTitle only replaces a file name, and only with a suggestion', () => {
    const analysis = { suggested_title: { en: 'A walk through Lisbon' } }
    expect(betterTitle('VID_0001.mp4', analysis)).toBe('A walk through Lisbon')
    expect(betterTitle('My trip', analysis)).toBeNull()
    expect(betterTitle('VID_0001.mp4', { suggested_title: { en: '' } })).toBeNull()
  })
})

describe('analysis', () => {
  const analysis = {
    language: 'es',
    summary_short_en: 'Short EN', summary_en: 'Long EN',
    summary_short_original: 'Corto ES', summary_original: 'Largo ES',
    chapters: [
      { start_sec: 0, title_en: 'Intro', title_original: 'Introducción' },
      { start_sec: 159.7, title_en: 'Finding Kenji', title_original: '' },
      { start_sec: 30, title_en: '', title_original: '' },
    ],
  }
  it('summaries follow the viewer\'s language', () => {
    expect(pickSummary(analysis, 'es')).toBe('Largo ES')
    expect(pickSummary(analysis, 'en')).toBe('Long EN')
    expect(pickSummary(analysis, 'es', { short: true })).toBe('Corto ES')
    expect(pickSummary(analysis, 'fr', { short: true })).toBe('Short EN')
    expect(pickSummary(null, 'en')).toBe('')
  })
  it('reads the older grouped shape too', () => {
    expect(pickSummary({ summaries: { summary_en: 'Grouped' } }, 'en')).toBe('Grouped')
  })
  it('chapters: whole seconds, the viewer\'s language when spoken, untitled ones dropped', () => {
    expect(indexChapters(analysis, 'en')).toEqual([{ start: 0, title: 'Intro' }, { start: 159, title: 'Finding Kenji' }])
    expect(indexChapters(analysis, 'es')).toEqual([{ start: 0, title: 'Introducción' }, { start: 159, title: 'Finding Kenji' }])
    expect(indexChapters({}, 'en')).toEqual([])
  })
})

describe('lists', () => {
  it('29 topics and 14 formats, no duplicates', () => {
    expect(new Set(INDEX_TOPICS.map((x) => x.slug)).size).toBe(29)
    expect(new Set(INDEX_FORMATS).size).toBe(14)
  })
  it('the same topics as the crawler pages and the sitemap (server/index-topics.cjs)', async () => {
    const server = (await import('../../../server/index-topics.cjs')).default
    expect(INDEX_TOPICS.map((x) => x.slug)).toEqual(server)
  })
})
