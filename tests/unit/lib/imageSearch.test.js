// The mood board's picture search (src/lib/imageSearch.js): Wikimedia Commons.
// Commons' answers are turned into results with what a
// credit needs; a busy Commons gets one more try. No network: fetch is a mock.
import { describe, it, expect, vi } from 'vitest'
import {
  ImageSearchError, commonsFileUrl, commonsSized, once, parseCommons, plainText, searchImages,
} from '../../../src/lib/imageSearch.js'

const thumb = (name, w = 500) => `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/${name}/${w}px-${name}?utm_source=commons.wikimedia.org&utm_campaign=imageinfo`
const page = (id, index, name, ii = {}, meta = {}) => ({
  pageid: id,
  index,
  title: `File:${name}`,
  imageinfo: [{
    thumburl: thumb(name),
    url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${name}`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}?utm_source=x`,
    width: 4000,
    height: 3000,
    ...ii,
    extmetadata: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, { value: v }])),
  }],
})
const ok = (json, status = 200) => ({ ok: status < 400, status, json: async () => json })
const noSleep = vi.fn(async () => {})

describe('reading Commons', () => {
  it('ranks as Commons did, cleans URLs and credits, and asks for the 960 px copy of big files', () => {
    const r = parseCommons({
      continue: { gsroffset: 30 },
      query: {
        pages: {
          2: page(2, 2, 'Second.jpg', {}, { LicenseShortName: 'CC0' }),
          1: page(1, 1, 'Rain_at_night.jpg', {}, {
            ObjectName: 'Rain at night', Artist: '<a href="//x">Ann &amp; Bo</a>', LicenseShortName: 'CC BY-SA 4.0',
            LicenseUrl: 'http://creativecommons.org/licenses/by-sa/4.0',
          }),
        },
      },
    })
    expect(r.next).toBe(30)
    expect(r.items.map((x) => x.key)).toEqual(['commons:1', 'commons:2'])
    expect(r.items[0]).toEqual({
      key: 'commons:1',
      provider: 'commons',
      thumb: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Rain_at_night.jpg/500px-Rain_at_night.jpg',
      image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Rain_at_night.jpg/960px-Rain_at_night.jpg',
      w: 4000,
      h: 3000,
      title: 'Rain at night',
      credit: 'Ann & Bo',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      page: 'https://commons.wikimedia.org/wiki/File:Rain_at_night.jpg',
    })
    // No ObjectName: the file name without its extension; no licence link: none.
    expect(r.items[1].title).toBe('Second')
    expect(r.items[1].licenseUrl).toBe('')
  })

  it('a file between 500 and 960 px wide is kept as it is; a small one as its thumbnail', () => {
    const mid = parseCommons({ query: { pages: { 1: page(1, 1, 'Mid.png', { width: 800, height: 600 }) } } }).items[0]
    expect(mid.image).toBe('https://upload.wikimedia.org/wikipedia/commons/a/ab/Mid.png')
    const tiff = parseCommons({ query: { pages: { 1: page(1, 1, 'Scan.tif', { width: 800, url: 'https://upload.wikimedia.org/x/Scan.tif' }) } } }).items[0]
    expect(tiff.image).toBe(tiff.thumb)
    const none = parseCommons({ query: { pages: { 1: { pageid: 1, index: 1, title: 'File:Gone.jpg', imageinfo: [{}] } } } })
    expect(none.items).toEqual([])
    expect(none.next).toBe(null)
  })

  it('too busy is a `busy` error, anything else `failed`', () => {
    expect(() => parseCommons({ error: { code: 'cirrussearch-too-busy-error', info: 'busy' } })).toThrow(expect.objectContaining({ code: 'busy' }))
    expect(() => parseCommons({ error: { code: 'badvalue' } })).toThrow(expect.objectContaining({ code: 'failed' }))
  })

  it('helpers: plain text, sized thumbnails (paged files too), names said twice, URL clean-up', () => {
    expect(plainText('<b>A</b>&nbsp;&quot;B&quot; &#233;&#x41;', 200)).toBe('A "B" éA')
    expect(plainText('x'.repeat(300))).toHaveLength(200)
    expect(commonsSized('https://upload.wikimedia.org/a/F.tif/lossy-page1-500px-F.tif.jpg')).toBe('https://upload.wikimedia.org/a/F.tif/lossy-page1-960px-F.tif.jpg')
    expect(commonsSized('https://upload.wikimedia.org/a/F.jpg')).toBe('')
    expect(once('Unknown author Unknown author')).toBe('Unknown author')
    expect(once('Ann Bo')).toBe('Ann Bo')
    expect(commonsFileUrl('http://thumb.wikimedia.org/a/b.jpg?utm=1#x')).toBe('https://upload.wikimedia.org/a/b.jpg')
  })
})

describe('searching', () => {
  it('asks Commons for picture files with credits, names the app, and pages on', async () => {
    const fetchFn = vi.fn(async () => ok({ continue: { gsroffset: 60 }, query: { pages: { 1: page(1, 1, 'A.jpg') } } }))
    const r = await searchImages('  rainy "street": night ', 30, { fetchFn, sleep: noSleep })
    expect(r.next).toBe(60)
    const [url, init] = fetchFn.mock.calls[0]
    const u = new URL(url)
    expect(u.origin + u.pathname).toBe('https://commons.wikimedia.org/w/api.php')
    expect(u.searchParams.get('origin')).toBe('*')
    expect(u.searchParams.get('gsrsearch')).toBe('rainy street night filetype:bitmap filew:>499')
    expect(u.searchParams.get('gsroffset')).toBe('30')
    expect(u.searchParams.get('iiurlwidth')).toBe('500')
    expect(init.headers['Api-User-Agent']).toMatch(/3Speak/)
  })

  it('no words, no request', async () => {
    const fetchFn = vi.fn()
    expect(await searchImages('  ', null, { fetchFn })).toEqual({ items: [], next: null })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('a busy Commons (its error or 429) gets one more try after a pause, then says busy', async () => {
    const sleep = vi.fn(async () => {})
    const busy = ok({ error: { code: 'cirrussearch-too-busy-error' } })
    const twice = vi.fn(async () => busy)
    await expect(searchImages('sea', null, { fetchFn: twice, sleep })).rejects.toMatchObject({ code: 'busy' })
    expect(twice).toHaveBeenCalledTimes(2)
    expect(sleep).toHaveBeenCalledWith(1500)

    const answers = [ok({}, 429), ok({ query: { pages: { 1: page(1, 1, 'Sea.jpg') } } })]
    const then = vi.fn(async () => answers.shift())
    expect((await searchImages('sea', null, { fetchFn: then, sleep })).items).toHaveLength(1)

    const down = vi.fn(async () => ok({}, 429))
    await expect(searchImages('sea', null, { fetchFn: down, sleep })).rejects.toBeInstanceOf(ImageSearchError)
  })

  it('a network failure is tried once more, then `failed`; a 500 is `failed` at once', async () => {
    const net = vi.fn(async () => { throw new TypeError('offline') })
    await expect(searchImages('sun', null, { fetchFn: net, sleep: noSleep })).rejects.toMatchObject({ code: 'failed' })
    expect(net).toHaveBeenCalledTimes(2)
    const err = vi.fn(async () => ok({}, 500))
    await expect(searchImages('sun', null, { fetchFn: err, sleep: noSleep })).rejects.toMatchObject({ code: 'failed' })
    expect(err).toHaveBeenCalledTimes(1)
  })

  it('an aborted search stays aborted (no retry)', async () => {
    const abort = vi.fn(async () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }) })
    await expect(searchImages('sun', null, { fetchFn: abort, sleep: noSleep })).rejects.toMatchObject({ name: 'AbortError' })
    expect(abort).toHaveBeenCalledTimes(1)
  })
})
