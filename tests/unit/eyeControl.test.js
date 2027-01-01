// @vitest-environment jsdom
// Eye control (src/lib/eyeControl, Settings > General): the maths that turns eye
// positions into a place on the screen, what gets pressed, what is saved, and
// the promise that nothing about it ever leaves the device.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  lookOf, learn, lookAt, straighten, isBlink, Trainer, Calm, Dwell, Resting, Brows, DOTS, MIDDLE, LOOK_SIZE, PATCH_W, PATCH_H,
} from '../../src/lib/eyeControl/gaze'
import { pack, unpack, fitsView } from '../../src/lib/eyeControl/training'
import { nameOf, press, targetsNear, goBack, scrollStep } from '../../src/lib/eyeControl/targets'

const VIEW = { width: 1280, height: 800 }

// A face whose irises sit where eyes looking at (x, y) from the middle would have them.
function faceLooking(x, y, { noise = 0, shut = false } = {}) {
  const n = () => (Math.sin((noise += 1.7) * 12.9898) * 0.5) * 0.25
  const pts = Array.from({ length: 478 }, () => [640, 360, 0])
  const eye = (left, right, top, bottom, iris, cx) => {
    pts[left] = [cx - 25, 300, 0]; pts[right] = [cx + 25, 300, 0]
    pts[top] = [cx, 300 - (shut ? 1 : 9), 0]; pts[bottom] = [cx, 300 + (shut ? 1 : 7), 0]
    pts[iris] = [cx - x * 0.008 + n(), 300 + y * 0.006 + n(), 0]
  }
  eye(33, 133, 159, 145, 468, 580)
  eye(362, 263, 386, 374, 473, 700)
  return { pts, right: 0, up: 0 }
}
const grey = new Array(PATCH_W * PATCH_H * 2).fill(100)
const lookFor = (x, y, o) => lookOf(faceLooking(x, y, o), [1280, 720], grey)

function train(dots = DOTS, options) {
  const tr = new Trainer(dots, options)
  for (let now = 0; !tr.done && now < 120000; now += 50) {
    const { x, y } = tr.place(VIEW)
    tr.step(lookFor(x, y, { noise: now }), now, VIEW)
  }
  return tr
}

describe('teaching by looking', () => {
  it('needs five seconds per dot, and nothing else', () => {
    const tr = new Trainer()
    let now = 0
    for (; tr.i === 0; now += 50) tr.step(lookFor(0, 0), now, VIEW)
    expect(now).toBeGreaterThanOrEqual(5000)
    expect(now).toBeLessThan(5200)
  })

  it('waits while the eyes are not seen or shut, and says since when', () => {
    const tr = new Trainer()
    for (let now = 0; now < 2000; now += 50) tr.step(lookFor(0, 0), now, VIEW)
    const at = tr.progress
    for (let now = 2000; now < 5000; now += 50) tr.step(now % 100 ? null : lookFor(0, 0, { shut: true }), now, VIEW)
    expect(tr.progress).toBe(at)
    expect(tr.lost).toBeGreaterThan(2.5)
  })

  it('does not learn from the first moment of a dot', () => {
    const tr = new Trainer(MIDDLE, { seconds: 2, settle: 1 })
    for (let now = 0; now < 1000; now += 50) tr.step(lookFor(0, 0), now, VIEW)
    expect(tr.samples).toHaveLength(0)
  })

  it('knows afterwards where someone looks, also between the dots', () => {
    const net = learn(train().samples)
    for (const [x, y] of [[0, 0], [300, -150], [-420, 200], [150, 260]]) {
      const [gx, gy] = lookAt(net, lookFor(x, y, { noise: 99 }))
      expect(Math.hypot(gx - x, gy - y)).toBeLessThan(70)
    }
    expect(net.error).toBeLessThan(120)
  })

  it('leaves out looks that slipped off the dot', () => {
    const tr = train()
    const bad = tr.samples.map((s, i) => (i % 12 ? s : { ...lookFor(600, 380), x: s.x, y: s.y, dot: s.dot }))
    const [gx, gy] = lookAt(learn(bad), lookFor(300, -150))
    expect(Math.hypot(gx - 300, gy + 150)).toBeLessThan(90)
  })

  it('gives up without enough dots', () => {
    expect(learn(train().samples.filter((s) => s.dot < 3))).toBeNull()
    expect(learn([])).toBeNull()
  })

  it('one dot in the middle moves a saved training back into place', () => {
    const net = { ...learn(train().samples) }
    const moved = { ...net, cx: net.cx + 180, cy: net.cy - 90 }
    const [gx, gy] = lookAt(straighten(moved, train(MIDDLE, { seconds: 2.5 }).samples), lookFor(300, -150))
    expect(Math.hypot(gx - 300, gy + 150)).toBeLessThan(80)
  })

  it('sees a blink', () => {
    expect(isBlink(lookFor(0, 0, { shut: true }), 0.32)).toBe(true)
    expect(isBlink(lookFor(0, 0), 0.32)).toBe(false)
  })
})

describe('calm ring, resting eyes, pressing', () => {
  it('stays calm while the eyes rest and follows a jump quickly', () => {
    const c = new Calm()
    for (let t = 0; t < 1000; t += 50) c.add([100 + (t % 100 ? 15 : -15), 100], t)
    const still = c.add([115, 100], 1000)
    expect(Math.abs(still[0] - 100)).toBeLessThan(12)
    let p
    for (let t = 1050; t <= 1400; t += 50) p = c.add([900, 500], t)
    expect(Math.hypot(p[0] - 900, p[1] - 500)).toBeLessThan(60)
  })

  it('looking presses once, then the eyes have to leave first', () => {
    const d = new Dwell(1500)
    let hits = 0
    for (let t = 0; t < 6000; t += 50) if (d.add('play', t) === 1) hits += 1
    expect(hits).toBe(1)
    for (let t = 6000; t < 6600; t += 50) d.add(null, t)
    for (let t = 6600; t < 8400; t += 50) if (d.add('play', t) === 1) hits += 1
    expect(hits).toBe(2)
  })

  it('a short slip does not start it over, a long one does', () => {
    const d = new Dwell(1500)
    for (let t = 0; t <= 1000; t += 50) d.add('a', t)
    for (let t = 1050; t <= 1200; t += 50) d.add(null, t)
    expect(d.add('a', 1250)).toBeGreaterThan(0.6)
    for (let t = 1300; t <= 1700; t += 50) d.add(null, t)
    expect(d.add('a', 1750)).toBeLessThan(0.1)
  })

  it('resting is staying in one circle', () => {
    const r = new Resting(80)
    const a = r.add([100, 100])
    expect(r.add([140, 120])).toBe(a)
    expect(r.add([400, 120])).not.toBe(a)
  })

  it('raised eyebrows count once until they come down', () => {
    const b = new Brows()
    const run = (v, from, to) => { let n = 0; for (let t = from; t < to; t += 40) if (b.add(v, t)) n += 1; return n }
    expect(run(0.8, 0, 120)).toBe(0) // too short
    expect(run(0.1, 120, 200)).toBe(0)
    expect(run(0.8, 200, 2000)).toBe(1)
    expect(run(0.1, 2000, 2200) + run(0.8, 2200, 3000)).toBe(1)
  })
})

describe('the saved training', () => {
  const net = { wx: Array(LOOK_SIZE).fill(1.23456789), wy: Array(LOOK_SIZE).fill(-2), cx: 3, cy: 4, dx: 1.2, dy: -7.7, error: 48, open: 0.31234567 }

  it('comes back as it was, as numbers only and small', () => {
    const text = pack(net, VIEW, 1000)
    expect(text.length).toBeLessThan(5000)
    expect(unpack(text)).toMatchObject({ at: 1000, w: 1280, h: 800, error: 48, dx: 1, dy: -8 })
    const only = (v) => typeof v === 'number' || (Array.isArray(v) && v.every((n) => typeof n === 'number'))
    expect(Object.values(JSON.parse(text)).every(only)).toBe(true)
  })

  it('keeps its date when it is only straightened', () => {
    expect(unpack(pack({ ...unpack(pack(net, VIEW, 1000)), dx: 5 }, VIEW)).at).toBe(1000)
  })

  it('refuses anything else', () => {
    for (const bad of ['', 'x', '{}', 'null', JSON.stringify({ ...JSON.parse(pack(net, VIEW)), wx: [1, 2] }), pack({ ...net, cx: 3 }, VIEW).replace('"cx":3', '"cx":null')]) expect(unpack(bad)).toBeNull()
  })

  it('belongs to a window of about the same size', () => {
    expect(fitsView({ w: 1280, h: 800 }, { width: 1220, height: 740 })).toBe(true)
    expect(fitsView({ w: 390, h: 844 }, { width: 844, height: 390 })).toBe(false)
  })
})

describe('the switch', () => {
  const fresh = async () => { vi.resetModules(); return (await import('../../src/lib/eyeControl/store')).useEyeControl }
  const training = { wx: Array(LOOK_SIZE).fill(1), wy: Array(LOOK_SIZE).fill(1), cx: 0, cy: 0, dx: 0, dy: 0, error: 40, open: 0.3 }

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn() } })
  })

  it('is off until someone switches it on', async () => {
    expect((await fresh()).getState().on).toBe(false)
  })

  it('goes on after a reload of the tab, but not on a new visit', async () => {
    const a = await fresh()
    a.getState().start()
    a.getState().saveTraining(training, VIEW)
    expect((await fresh()).getState().on).toBe(true)
    sessionStorage.clear()
    expect((await fresh()).getState().on).toBe(false)
  })

  it('starts by itself only when asked to, and never without a training', async () => {
    const a = await fresh()
    a.getState().setOptions({ autoStart: true })
    expect((await fresh()).getState().on).toBe(false)
    a.getState().saveTraining(training, VIEW)
    expect((await fresh()).getState().on).toBe(true)
  })

  it('deleting the training removes it and turns it off', async () => {
    const a = await fresh()
    a.getState().start()
    a.getState().saveTraining(training, VIEW)
    a.getState().deleteTraining()
    expect(a.getState()).toMatchObject({ on: false, training: null })
    expect(localStorage.getItem('3speak_eye_training')).toBeNull()
    expect((await fresh()).getState().on).toBe(false)
  })
})

describe('what can be pressed', () => {
  // jsdom draws nothing: give the elements boxes and find them by these.
  const place = (boxes) => {
    for (const [sel, l, t, w, h] of boxes) {
      document.querySelector(sel).getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h })
    }
    document.elementFromPoint = (x, y) => boxes.filter(([, l, t, w, h]) => x >= l && x < l + w && y >= t && y < t + h)
      .map(([sel]) => document.querySelector(sel)).pop() || null
  }

  it('names things the way people see them, without icon words', () => {
    document.body.innerHTML = '<button id="a"><span class="material-symbols-rounded" aria-hidden="true">play_arrow</span> Play </button>'
      + '<a id="b" href="/x"><img alt="A cat"></a><button id="c" aria-label="Close">x</button><a id="d" href="/y"><img alt="My video"><span>0:22</span> My video</a>'
    const name = (id) => nameOf(document.getElementById(id))
    expect([name('a'), name('b'), name('c'), name('d')]).toEqual(['Play', 'A cat', 'Close', 'My video'])
  })

  it('finds what is around the eyes, nearest first, a card once', () => {
    document.body.innerHTML = '<a id="pic" href="/v"><img alt="Video"></a><a id="title" href="/v">The video title</a><button id="more">More</button>'
      + '<button id="off" disabled>Off</button><div data-eye-control><button id="own">Up</button></div><button id="far">Far</button>'
    place([['#pic', 100, 100, 200, 110], ['#title', 100, 215, 200, 20], ['#more', 310, 200, 40, 40], ['#off', 100, 240, 60, 30], ['#own', 200, 240, 60, 30], ['#far', 800, 500, 80, 40]])
    const found = targetsNear(200, 200, 120)
    expect(found.map((f) => f.name)).toEqual(['The video title', 'More'])
  })

  it('presses like a mouse, but only puts the cursor into a text field', () => {
    document.body.innerHTML = '<button id="a">A</button><input id="t" type="text">'
    const seen = []
    for (const id of ['a', 't']) for (const k of ['pointerdown', 'mousedown', 'mouseup', 'click']) document.getElementById(id).addEventListener(k, () => seen.push(`${id} ${k}`))
    press(document.getElementById('a'))
    press(document.getElementById('t'))
    expect(seen).toEqual(['a pointerdown', 'a mousedown', 'a mouseup', 'a click', 't pointerdown', 't mousedown', 't mouseup'])
    expect(document.activeElement.id).toBe('t')
  })

  it('Back closes an open window first', () => {
    document.body.innerHTML = '<div data-dialog id="d"></div>'
    document.getElementById('d').getClientRects = () => [1]
    const keys = []
    const onKey = (e) => keys.push(e.key)
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    document.addEventListener('keydown', onKey)
    goBack()
    expect(keys).toEqual(['Escape'])
    expect(back).not.toHaveBeenCalled()
    document.body.innerHTML = ''
    goBack()
    expect(back).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', onKey)
  })

  it('Down means the next short on the Shorts page', () => {
    document.body.innerHTML = ''
    window.history.replaceState(null, '', '/shorts')
    const keys = []
    const onKey = (e) => keys.push(e.key)
    window.addEventListener('keydown', onKey)
    scrollStep(1)
    scrollStep(-1)
    expect(keys).toEqual(['ArrowDown', 'ArrowUp'])
    window.removeEventListener('keydown', onKey)
    window.history.replaceState(null, '', '/')
  })
})

describe('the promise: nothing leaves the device', () => {
  const root = path.resolve(__dirname, '../../src')
  const files = ['lib/eyeControl', 'components/EyeControl'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.jsx?$/.test(f)).map((f) => path.join(root, d, f)))
  const code = (f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('has no way to send, record or keep a picture', () => {
    expect(files.length).toBeGreaterThan(5)
    for (const f of files) {
      expect(code(f), path.basename(f)).not.toMatch(/sendBeacon|XMLHttpRequest|WebSocket|EventSource|RTCPeer|MediaRecorder|toDataURL|toBlob|convertToBlob|createObjectURL|indexedDB|reportClientError|axios|postMessage|document\.cookie/)
    }
  })

  it('fetches nothing but its own model files', () => {
    const calls = files.flatMap((f) => (code(f).match(/\bfetch\s*\([^)]*\)/g) || []).map((c) => `${path.basename(f)}: ${c}`))
    expect(calls).toEqual(['faceReader.js: fetch(URLS[name])'])
    expect(code(path.join(root, 'lib/eyeControl/faceReader.js'))).not.toMatch(/https?:\/\//)
  })

  it('writes to the browser storage in one place only, and no picture', () => {
    const writers = files.filter((f) => /setItem/.test(code(f))).map((f) => path.basename(f))
    expect(writers).toEqual(['store.js'])
  })
})
