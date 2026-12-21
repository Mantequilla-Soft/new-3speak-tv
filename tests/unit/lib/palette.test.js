// The main colours of a picture (src/lib/palette.js): pixels counted in 4096
// boxes, the main tones then the colourful accents, near twins dropped,
// transparent pixels ignored.
import { describe, it, expect } from 'vitest'
import { HEX_RE, paletteFromFile, paletteFromUrl, quantize, toHex } from '../../../src/lib/palette.js'

const px = (...colors) => new Uint8ClampedArray(colors.flatMap(([r, g, b, a = 255, n = 1]) => Array.from({ length: n }, () => [r, g, b, a]).flat()))

describe('quantize', () => {
  it('the main tone first, then the accents; near twins once, at most `max`', () => {
    const data = px(
      [10, 20, 200, 255, 50], // blue, most
      [12, 22, 202, 255, 10], // the same blue
      [240, 240, 240, 255, 30], // near white
      [200, 30, 30, 255, 20], // red
      [0, 0, 0, 0, 500], // transparent: not counted
      [30, 200, 40, 255, 5], // green
    )
    const out = quantize(data, 3)
    expect(out).toHaveLength(3)
    expect(out[0]).toMatch(/^#0[a-c]1[4-6]c[89a]$/)
    // red and green (colourful) go before near white (more pixels, grey)
    expect(out[1]).toBe('#c81e1e')
    expect(out[2]).toBe('#1ec828')
    expect(quantize(data, 4)).toContain('#f0f0f0')
    for (const c of out) expect(c).toMatch(HEX_RE)
  })

  it('nothing to count, nothing back', () => {
    expect(quantize(px([1, 2, 3, 0, 10]))).toEqual([])
    expect(quantize(new Uint8ClampedArray(0))).toEqual([])
  })

  it('a dark picture with a little neon gives the neon, not only shades of night', () => {
    const night = px([8, 8, 10, 255, 400], [30, 30, 34, 255, 300], [60, 60, 64, 255, 200], [230, 20, 160, 255, 40], [20, 200, 230, 255, 30])
    expect(quantize(night, 3)).toEqual(['#08080a', '#e614a0', '#14c8e6'])
    expect(quantize(night, 5)).toEqual(['#08080a', '#3c3c40', '#e614a0', '#14c8e6'])
  })

  it('toHex rounds and clamps', () => {
    expect(toHex(0, 127.6, 300)).toBe('#0080ff')
    expect(toHex(-5, 15, 16)).toBe('#000f10')
  })
})

describe('reading pictures', () => {
  it('no URL or no browser: no colours', async () => {
    expect(await paletteFromUrl('')).toEqual([])
  })

  it('a file the browser cannot read gives no colours and no size', async () => {
    expect(await paletteFromFile(new Blob(['x']))).toEqual({ palette: [], w: 0, h: 0 })
  })
})
