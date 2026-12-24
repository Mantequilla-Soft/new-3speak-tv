// Turning the picture of a <video> (src/lib/pictureTurn.js).
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createPictureTurn, drawPicture, pictureSize } from '../../../src/lib/pictureTurn.js'

let box
let el
let resized
let frames
let resizes

const size = (w, h) => {
  Object.defineProperty(box, 'clientWidth', { configurable: true, value: w })
  Object.defineProperty(box, 'clientHeight', { configurable: true, value: h })
}
const file = (w, h) => {
  Object.defineProperty(el, 'videoWidth', { configurable: true, value: w })
  Object.defineProperty(el, 'videoHeight', { configurable: true, value: h })
}
const paused = (v) => Object.defineProperty(el, 'paused', { configurable: true, value: v })
const css = (name) => el.style.getPropertyValue(name)
const frame = () => { const f = frames; frames = []; f.forEach((cb) => cb()) }

beforeEach(() => {
  document.body.innerHTML = '<div id="box"><video></video></div>'
  box = document.getElementById('box')
  el = box.querySelector('video')
  size(800, 450)
  file(720, 1280)
  paused(true)
  resizes = 0
  el.addEventListener('resize', () => { resizes += 1 })
  frames = []
  vi.stubGlobal('ResizeObserver', class { constructor(cb) { resized = cb } observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', (cb) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
})
afterEach(() => vi.unstubAllGlobals())

describe('createPictureTurn', () => {
  it('a quarter turn lays the picture out with the sides swapped, centred in its box', () => {
    createPictureTurn(el).set(270)
    expect(el.dataset.turn).toBe('270')
    expect([css('--turn-w'), css('--turn-h'), css('--turn-x'), css('--turn-y')]).toEqual(['450px', '800px', '175px', '-175px'])
    expect(box.style.position).toBe('relative')
    expect(resizes).toBe(1)
  })

  it('follows its box, and gives everything back when it goes', () => {
    const turn = createPictureTurn(el)
    turn.set(90)
    size(400, 400)
    resized()
    expect(css('--turn-w')).toBe('400px')
    turn.destroy()
    expect(el.dataset.turn).toBeUndefined()
    expect(box.style.position).toBe('')
    expect(resizes).toBe(2)
  })

  it('a box that is placed already stays as it is', () => {
    box.style.position = 'absolute'
    const turn = createPictureTurn(el)
    turn.set(90)
    turn.destroy()
    expect(box.style.position).toBe('absolute')
  })

  it.each([0, 45, '90', undefined, 360])('%p turns nothing', (v) => {
    createPictureTurn(el).set(v)
    expect(el.dataset.turn).toBeUndefined()
    expect(resizes).toBe(0)
  })

  it('a sponsor spot is shown as it is, to the frame', () => {
    let spot = false
    const turn = createPictureTurn(el, { inSpot: () => spot })
    paused(false)
    turn.set(90)
    expect(el.dataset.turn).toBe('90')
    spot = true
    frame()
    expect(el.dataset.turn).toBeUndefined()
    spot = false
    frame()
    expect(el.dataset.turn).toBe('90')
    paused(true)
    frame()
    expect(frames).toHaveLength(0)
    spot = true
    el.dispatchEvent(new Event('seeked'))
    expect(el.dataset.turn).toBeUndefined()
    turn.destroy()
  })
})

describe('the poster', () => {
  it('is upright: the turn starts with the first frame, and anew with the next video', () => {
    el.poster = 'https://images.3speak.tv/badadib/xyz.jpg'
    const turn = createPictureTurn(el)
    turn.set(90)
    expect(el.dataset.turn).toBeUndefined()
    el.dispatchEvent(new Event('playing'))
    expect(el.dataset.turn).toBe('90')
    el.dispatchEvent(new Event('loadstart'))
    expect(el.dataset.turn).toBeUndefined()
    el.currentTime = 12
    el.dispatchEvent(new Event('seeked'))
    expect(el.dataset.turn).toBe('90')
    turn.destroy()
  })

  it('is long gone when the turn becomes known during playback', () => {
    el.poster = 'https://images.3speak.tv/badadib/xyz.jpg'
    el.currentTime = 5
    createPictureTurn(el).set(90)
    expect(el.dataset.turn).toBe('90')
  })
})

describe('pictureSize', () => {
  it('is the file, sides swapped while it is turned a quarter', () => {
    expect(pictureSize(el)).toEqual({ width: 720, height: 1280 })
    const turn = createPictureTurn(el)
    turn.set(90)
    expect(pictureSize(el)).toEqual({ width: 1280, height: 720 })
    turn.set(180)
    expect(pictureSize(el)).toEqual({ width: 720, height: 1280 })
    expect(pictureSize(null)).toEqual({ width: 0, height: 0 })
  })
})

describe('drawPicture', () => {
  const canvasWith = () => {
    const ctx = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }
    return { ctx, canvas: { getContext: () => ctx } }
  }

  it('an upright frame is drawn as before', () => {
    const { ctx, canvas } = canvasWith()
    file(1280, 720)
    drawPicture(canvas, el, 320)
    expect([canvas.width, canvas.height]).toEqual([320, 180])
    expect(ctx.drawImage).toHaveBeenCalledWith(el, 0, 0, 320, 180)
    expect(ctx.rotate).not.toHaveBeenCalled()
  })

  it('a turned portrait frame becomes a landscape still', () => {
    const { ctx, canvas } = canvasWith()
    drawPicture(canvas, el, 320, 270)
    expect([canvas.width, canvas.height]).toEqual([320, 180])
    expect(ctx.translate).toHaveBeenCalledWith(160, 90)
    expect(ctx.rotate).toHaveBeenCalledWith((3 * Math.PI) / 2)
    expect(ctx.drawImage).toHaveBeenCalledWith(el, -90, -160, 180, 320)
  })
})
