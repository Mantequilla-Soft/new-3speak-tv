// @vitest-environment jsdom
// Eye control while it runs (src/lib/eyeControl/session.js): what a look does,
// and above all what it does not do by accident.
import { describe, it, expect, beforeEach, vi } from 'vitest'

// Here a "look" simply is a place on the page; the real maths has its own tests.
vi.mock('../../src/lib/eyeControl/faceReader', () => ({ FaceReader: class {}, eyePictures: () => [], pixelsAreReal: () => true, sizeOf: () => [1280, 720] }))
vi.mock('../../src/lib/eyeControl/gaze', async (real) => ({ ...(await real()), lookAt: (_net, look) => look.at, isBlink: () => false }))
const { EyeSession } = await import('../../src/lib/eyeControl/session')
const { Resting } = await import('../../src/lib/eyeControl/gaze')

let s, now, options, hits
const box = (el, l, t, w, h) => { el.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }) }
const look = (x, y, ms, brow = 0) => {
  for (const end = now + ms; now < end; now += 50) s.follow({ brow }, { at: [x - window.innerWidth / 2, y - window.innerHeight / 2] }, now)
}
// The tiles, drawn the way the component does: the first one where the eyes are.
const drawTiles = () => {
  const root = document.getElementById('own')
  root.innerHTML = s.state.picker ? s.state.picker.items.map((_, i) => `<button data-eye-key="tile ${i}"></button>`).join('') + '<button data-eye-key="close"></button>' : ''
  root.querySelectorAll('button').forEach((b, i) => box(b, 100 + i * 400, 100, 300, 200))
}

beforeEach(() => {
  now = 1000
  hits = []
  options = { press: 'look', ms: 1500 }
  document.body.innerHTML = '<button id="a">Follow</button><div id="own" data-eye-control></div>'
  const a = document.getElementById('a')
  box(a, 200, 150, 100, 60)
  a.addEventListener('click', () => hits.push('Follow'))
  document.elementFromPoint = (x, y) => (!s.state.picker && x >= 200 && x < 300 && y >= 150 && y < 210 ? a : null)
  s = new EyeSession({ options: () => options })
  s.net = { open: 0.3 }
  s.reach = 90
  s.resting = new Resting(70)
  s.attach.root(document.getElementById('own'))
  s.subscribe(drawTiles)
  s.set({ phase: 'on' })
})

describe('looking', () => {
  it('asks first, in large tiles, and presses nothing by itself', () => {
    look(250, 180, 1200)
    expect(s.state.picker).toBeNull()
    look(250, 180, 700)
    expect(s.state.picker.items.map((i) => i.name)).toEqual(['Follow'])
    expect(hits).toEqual([])
  })

  it('a tile right under the eyes gets time to be read, then can be pressed without looking away', () => {
    look(250, 180, 1900)
    look(250, 180, 1500)
    expect(hits).toEqual([])
    look(250, 180, 1800)
    expect(hits).toEqual(['Follow'])
    expect(s.state.picker).toBeNull()
  })

  it('after a press, eyes that stay there do not press again', () => {
    look(250, 180, 5300)
    expect(hits).toEqual(['Follow'])
    look(250, 180, 20000)
    expect(hits).toEqual(['Follow'])
    expect(s.state.picker).toBeNull()
  })

  it('"Nothing" and looking past the tiles both close them', () => {
    look(250, 180, 1900)
    look(650, 200, 2200)
    expect(s.state.picker).toBeNull()
    look(250, 180, 2600)
    expect(s.state.picker).not.toBeNull()
    look(900, 700, 4500)
    expect(s.state.picker).toBeNull()
    expect(hits).toEqual([])
  })

  it('a button of the bar right where "Nothing" was still works', () => {
    look(250, 180, 1900)
    look(650, 200, 2200)
    expect(s.state.picker).toBeNull()
    document.getElementById('own').innerHTML = '<button data-eye-key="rest"></button>'
    box(document.querySelector('[data-eye-key=rest]'), 600, 150, 100, 100)
    look(650, 200, 1000)
    expect(s.state.phase).toBe('on')
    look(650, 200, 2600)
    expect(s.state.phase).toBe('rest')
  })

  it('resting presses nothing', () => {
    s.act('rest')
    look(250, 180, 10000)
    expect(s.state).toMatchObject({ phase: 'rest', picker: null })
  })

  it('says when it cannot see the eyes, and when it can again', () => {
    for (let i = 0; i < 40; i += 1) s.follow(null, null, (now += 50))
    expect(s.state.lost).toBe(true)
    look(900, 700, 100)
    expect(s.state.lost).toBe(false)
  })
})

describe('raised eyebrows', () => {
  it('looking alone does nothing, eyebrows press directly when it is clear what is meant', () => {
    options = { press: 'brow', ms: 1500 }
    look(250, 180, 8000)
    expect(s.state.picker).toBeNull()
    look(250, 180, 400, 0.9)
    expect(hits).toEqual(['Follow'])
  })
})
