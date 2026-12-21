// The sketch pad's pixels (src/lib/sketchRender.js): strokes onto a canvas
// (the eraser takes strokes away), the frame's picture loaded through our own
// image routes so it can be drawn on, and the saved picture at the frame's size.
import { describe, it, expect } from 'vitest'
import { drawPaper, drawStroke, exportSize, exportSketch, loadSketchBackground, renderStrokes, sketchImageUrl } from '../../../src/lib/sketchRender.js'

function fakeCtx() {
  const calls = []
  const ctx = new Proxy({ calls }, {
    get(target, key) {
      if (key in target) return target[key]
      return (...args) => { calls.push([key, ...args]) }
    },
    set(target, key, value) { calls.push([`=${String(key)}`, value]); target[key] = value; return true },
  })
  return ctx
}
const names = (ctx) => ctx.calls.map((c) => c[0])

describe('drawing strokes', () => {
  it('a pen line is drawn in smooth curves in its color', () => {
    const ctx = fakeCtx()
    drawStroke(ctx, { tool: 'pen', color: '#ff5252', size: 0.016, points: [[0, 0, 0.5], [0.5, 0.5, 0.5], [1, 0, 0.5]] }, 100, 100)
    expect(ctx.strokeStyle).toBe('#ff5252')
    expect(ctx.globalCompositeOperation).toBe('source-over')
    expect(names(ctx).filter((n) => n === 'quadraticCurveTo')).toHaveLength(2)
  })

  it('the eraser takes strokes away instead of painting', () => {
    const ctx = fakeCtx()
    drawStroke(ctx, { tool: 'eraser', color: '', size: 0.06, points: [[0, 0, 0.5], [1, 1, 0.5]] }, 100, 100)
    expect(ctx.globalCompositeOperation).toBe('destination-out')
  })

  it('a tap with the pen is a dot', () => {
    const ctx = fakeCtx()
    drawStroke(ctx, { tool: 'pen', color: '#111111', size: 0.016, points: [[0.5, 0.5, 0.5]] }, 200, 100)
    expect(names(ctx)).toContain('arc')
    expect(names(ctx)).toContain('fill')
  })

  it('an arrow is a line with a two-sided head; a box is a rectangle', () => {
    const arrow = fakeCtx()
    drawStroke(arrow, { tool: 'arrow', color: '#111111', size: 0.016, points: [[0, 0.5, 0.5], [1, 0.5, 0.5]] }, 200, 100)
    expect(names(arrow).filter((n) => n === 'lineTo')).toHaveLength(3)
    const box = fakeCtx()
    drawStroke(box, { tool: 'rect', color: '#111111', size: 0.016, points: [[0.75, 0.75, 0.5], [0.25, 0.25, 0.5]] }, 200, 100)
    expect(box.calls.find((c) => c[0] === 'strokeRect')).toEqual(['strokeRect', 50, 25, 100, 50])
  })

  it('all strokes are drawn on a cleared layer, in order', () => {
    const ctx = fakeCtx()
    renderStrokes(ctx, [
      { tool: 'pen', color: '#111111', size: 0.016, points: [[0.1, 0.1, 0.5]] },
      { tool: 'line', color: '#111111', size: 0.016, points: [[0.1, 0.1, 0.5], [0.9, 0.9, 0.5]] },
    ], 100, 100)
    expect(ctx.calls[0]).toEqual(['clearRect', 0, 0, 100, 100])
    expect(names(ctx)).toContain('arc')
    expect(names(ctx)).toContain('lineTo')
  })

  it('the paper is white, with the picture filling it when there is one', () => {
    const plain = fakeCtx()
    drawPaper(plain, null, 160, 90)
    expect(plain.fillStyle).toBe('#ffffff')
    expect(names(plain)).not.toContain('drawImage')
    const pic = fakeCtx()
    drawPaper(pic, { naturalWidth: 100, naturalHeight: 100 }, 160, 90)
    // Cover: a square picture is scaled to the width and centred.
    expect(pic.calls.find((c) => c[0] === 'drawImage').slice(2)).toEqual([0, -35, 160, 160])
  })
})

describe("the frame's picture under the drawing", () => {
  it('loads 3Speak and Hive pictures through our own routes, others as they are', () => {
    expect(sketchImageUrl('https://images.3speak.tv/images/abc.webp')).toEqual({ src: '/image-api/images/abc.webp', crossOrigin: null })
    expect(sketchImageUrl('https://images.hive.blog/DQm/x.png')).toEqual({ src: '/hive-image-api/DQm/x.png', crossOrigin: null })
    expect(sketchImageUrl('https://files.peakd.com/file/a.jpg')).toEqual({ src: 'https://files.peakd.com/file/a.jpg', crossOrigin: 'anonymous' })
    expect(sketchImageUrl('http://images.3speak.tv/images/abc.webp')).toBe(null)
    expect(sketchImageUrl('')).toBe(null)
  })

  it('gives the picture when it loads and null when it does not', async () => {
    class Ok { set src(v) { this._src = v; this.naturalWidth = 10; queueMicrotask(() => this.onload()) } get src() { return this._src } }
    class Bad { set src(v) { queueMicrotask(() => this.onerror()) } }
    const img = await loadSketchBackground('https://images.3speak.tv/images/abc.webp', { ImageCtor: Ok })
    expect(img.src).toBe('/image-api/images/abc.webp')
    expect(await loadSketchBackground('https://images.3speak.tv/images/abc.webp', { ImageCtor: Bad })).toBe(null)
    expect(await loadSketchBackground('', { ImageCtor: Ok })).toBe(null)
  })
})

describe('saving', () => {
  it('saves at the frame size: 1280x720, or 720x1280 for a Short', () => {
    expect(exportSize(false)).toEqual({ w: 1280, h: 720 })
    expect(exportSize(true)).toEqual({ w: 720, h: 1280 })
  })

  function fakeDoc(webp = true) {
    const made = []
    return {
      made,
      createElement: () => {
        const ctx = fakeCtx()
        const c = {
          width: 0, height: 0, ctx,
          getContext: () => ctx,
          toBlob: (cb, type) => cb(type === 'image/webp' && !webp ? new Blob(['x'], { type: 'image/png' }) : new Blob(['x'], { type })),
        }
        made.push(c)
        return c
      },
    }
  }

  it('paints the paper, lays the strokes over it and gives a WebP file', async () => {
    const doc = fakeDoc()
    const file = await exportSketch({ strokes: [{ tool: 'pen', color: '#111111', size: 0.016, points: [[0.5, 0.5, 0.5]] }], doc })
    expect(file.type).toBe('image/webp')
    expect(file.name).toBe('storyboard-sketch.webp')
    const [paper, layer] = doc.made
    expect([paper.width, paper.height]).toEqual([1280, 720])
    expect(names(layer.ctx)).toContain('arc')
    expect(paper.ctx.calls.at(-1)[0]).toBe('drawImage')
  })

  it('falls back to PNG where the browser has no WebP, and fails without a canvas', async () => {
    const file = await exportSketch({ strokes: [], short: true, doc: fakeDoc(false) })
    expect(file.type).toBe('image/png')
    await expect(exportSketch({ strokes: [], doc: { createElement: () => ({ getContext: () => null }) } })).rejects.toThrow()
  })
})

