// @vitest-environment jsdom
// The dither skeleton (src/utils/ditherSkeleton.js): which elements count as
// loading placeholders, the glyphs they fill with, where the sweeping band is
// over time and how it fades, and the theme check. jsdom has no canvas, so the
// driver itself must stay a no-op there.
import { describe, it, expect, afterEach } from 'vitest'
import {
  BASE_GLYPHS, WAVE_GLYPHS, rand, glyphRow, bandAt, sliceAlpha, isPlaceholderBox, findPlaceholders, isLight, startDitherSkeletons,
  imageBoxOf, findLoadingImages,
} from '../../../src/utils/ditherSkeleton.js'

// jsdom never loads images: `complete` is set per test.
const loading = (img, still = true) => Object.defineProperty(img, 'complete', { configurable: true, get: () => !still })
const STRIPES = 'background-image: repeating-linear-gradient(135deg, red 0 8px, blue 8px 16px)'

const html = (markup) => {
  document.body.innerHTML = markup
  return document.body
}
afterEach(() => { document.body.innerHTML = '' })

describe('which elements are placeholders', () => {
  it('a skeleton box with a background is one', () => {
    html('<div class="v2-skeleton is-line" style="background: rgb(200, 200, 200)"></div>')
    expect([...findPlaceholders(document.body)].map((e) => e.className)).toEqual(['v2-skeleton is-line'])
  })

  it('inside a skeleton wrapper: only the empty boxes with a background, never the wrapper', () => {
    html(`
      <div class="card card--skeleton" style="background: white">
        <div class="card-skeleton-block card-skeleton-thumb" style="background-image: linear-gradient(red, blue)"></div>
        <div class="card-skeleton-body">
          <div class="card-skeleton-lines"><span class="unnamed" style="background: #ccc"></span></div>
        </div>
      </div>`)
    const found = [...findPlaceholders(document.body)].map((e) => e.className)
    expect(found).toEqual(['card-skeleton-block card-skeleton-thumb', 'unnamed'])
  })

  it('not a box with text, a hidden one, a transparent spacer, or anything under data-no-dither', () => {
    html(`
      <div class="skeleton-row">
        <div class="a" style="background: #ccc">Loading</div>
        <div class="b" style="background: #ccc; display: none"></div>
        <div class="c" style="background: rgba(0, 0, 0, 0)"></div>
        <div data-no-dither><div class="d" style="background: #ccc"></div></div>
      </div>`)
    expect(findPlaceholders(document.body).size).toBe(0)
  })

  it('ordinary content is left alone, even with a background', () => {
    html('<div class="card"><div class="thumb" style="background: #ccc"></div></div>')
    expect(findPlaceholders(document.body).size).toBe(0)
  })

  it('a box added later inside a skeleton wrapper counts; its own canvas does not make it a wrapper', () => {
    html('<div class="studio__ghost"></div>')
    const box = document.createElement('div')
    box.style.background = '#ccc'
    document.querySelector('.studio__ghost').appendChild(box)
    expect([...findPlaceholders(box)]).toEqual([box])
    const canvas = document.createElement('canvas')
    canvas.className = 'dither-skeleton'
    box.appendChild(canvas)
    expect(isPlaceholderBox(box)).toBe(true)
    box.appendChild(document.createElement('span'))
    expect(isPlaceholderBox(box)).toBe(false)
  })

  it('no root, or a text node: nothing', () => {
    expect(findPlaceholders(null).size).toBe(0)
    expect(findPlaceholders(document.createTextNode('x')).size).toBe(0)
  })
})

describe('images still loading', () => {
  it('an image loading into a striped placeholder box: that box, its parent or the one above', () => {
    html(`
      <div class="cover" style="${STRIPES}"><img id="a" src="a.jpg"></div>
      <div class="tile" style="${STRIPES}"><span class="frame"><img id="b" src="b.jpg"></span></div>`)
    const a = document.getElementById('a')
    const b = document.getElementById('b')
    loading(a); loading(b)
    expect(imageBoxOf(a).className).toBe('cover')
    expect(imageBoxOf(b).className).toBe('tile')
    expect(findLoadingImages(document.body).map(([img, box]) => [img.id, box.className])).toEqual([['a', 'cover'], ['b', 'tile']])
    expect(findLoadingImages(a).map(([img]) => img.id)).toEqual(['a']) // an added <img> itself
  })

  it('not an image that has arrived, has no source, or sits in no placeholder box', () => {
    html(`
      <div style="${STRIPES}"><img id="done" src="d.jpg"><img id="nosrc"></div>
      <div style="background: #333"><img id="icon" src="i.svg"></div>
      <div style="${STRIPES}"><div><div><img id="deep" src="x.jpg"></div></div></div>
      <div data-no-dither style="${STRIPES}"><img id="opted" src="o.jpg"></div>`)
    loading(document.getElementById('done'), false)
    for (const id of ['nosrc', 'icon', 'deep', 'opted']) loading(document.getElementById(id))
    expect(findLoadingImages(document.body)).toEqual([])
    expect(imageBoxOf(document.getElementById('icon'))).toBeNull()
  })

  it('a box without stripes can opt in with data-dither-img', () => {
    html('<div class="avatar" data-dither-img><img id="av" src="av.jpg"></div>')
    loading(document.getElementById('av'))
    expect(findLoadingImages(document.body).map(([, box]) => box.className)).toEqual(['avatar'])
  })

  it('nothing for no root or a text node', () => {
    expect(findLoadingImages(null)).toEqual([])
    expect(findLoadingImages(document.createTextNode('x'))).toEqual([])
  })
})

describe('the glyphs', () => {
  it('rows are seeded: the same seed draws the same row, from the given set', () => {
    const a = glyphRow(5, 40, BASE_GLYPHS)
    expect(a).toHaveLength(40)
    expect(glyphRow(5, 40, BASE_GLYPHS)).toBe(a)
    expect(glyphRow(6, 40, BASE_GLYPHS)).not.toBe(a)
    expect([...a].every((c) => BASE_GLYPHS.includes(c))).toBe(true)
    expect([...glyphRow(9, 200, WAVE_GLYPHS)].every((c) => WAVE_GLYPHS.includes(c))).toBe(true)
  })

  it('the hash stays in [0, 1)', () => {
    for (let i = 0; i < 500; i += 1) {
      const r = rand(i, i * 7, 29)
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThan(1)
    }
  })
})

describe('the band', () => {
  it('is 45% of the box wide and crosses it once per 1.8 s, starting and ending outside it', () => {
    const w = 200
    const start = bandAt(0, w)
    expect(start.width).toBeCloseTo(90)
    expect(start.left + start.width).toBeLessThanOrEqual(0) // still off to the left
    const mid = bandAt(900, w)
    expect(mid.left).toBeGreaterThan(0)
    expect(mid.left + mid.width).toBeLessThan(w)
    expect(bandAt(1799, w).left).toBeGreaterThanOrEqual(w) // gone off the right
    expect(bandAt(1800, w).left).toBeCloseTo(start.left) // and round again
  })

  it('a delayed box is behind by its delay', () => {
    expect(bandAt(1000, 300, 90).left).toBeCloseTo(bandAt(910, 300).left)
    expect(bandAt(10, 300, 90).left).toBeCloseTo(bandAt(1720, 300).left) // wraps, never negative time
  })

  it('fades in, holds in the middle, fades out', () => {
    const a = Array.from({ length: 16 }, (_, k) => sliceAlpha(k))
    expect(a[0]).toBeLessThan(a[3])
    expect(a[7]).toBeCloseTo(0.9)
    expect(a[8]).toBeCloseTo(0.9)
    expect(a[15]).toBeCloseTo(a[0])
    expect(Math.max(...a)).toBeLessThanOrEqual(0.9)
  })
})

describe('the theme check', () => {
  it('light text means a dark theme', () => {
    expect(isLight('rgb(240, 240, 240)')).toBe(true)
    expect(isLight('rgba(17, 17, 17, 1)')).toBe(false)
    expect(isLight('#fff')).toBe(false) // not a computed colour: treated as dark text
    expect(isLight('')).toBe(false)
  })
})

describe('the driver', () => {
  it('without a canvas (jsdom) it changes nothing and stops cleanly', () => {
    html('<div class="v2-skeleton" style="background: #ccc"></div>')
    const stop = startDitherSkeletons()
    expect(document.querySelector('.is-dither')).toBeNull()
    expect(document.querySelector('canvas.dither-skeleton')).toBeNull()
    expect(() => stop()).not.toThrow()
  })
})
