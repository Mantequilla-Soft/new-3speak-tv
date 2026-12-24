// Turns the picture of a <video> for a creator who said in the edit window that it
// lies on its side (lib/videoRotation.js). CSS only: the file is never touched, and
// whatever a player draws around or over its <video> stays upright.
import './pictureTurn.scss'

const TURNS = [90, 180, 270]

/** Is the picture of this <video> turned by a quarter right now? */
const isQuarter = (el) => el?.dataset?.turn === '90' || el?.dataset?.turn === '270'

/** The picture's size as it stands on screen: a quarter turn swaps the sides. */
export function pictureSize(el) {
  const w = el?.videoWidth || 0
  const h = el?.videoHeight || 0
  return isQuarter(el) ? { width: h, height: w } : { width: w, height: h }
}

/** Draws the frame `el` shows into `canvas`, `width` px wide and turned by `degrees`. */
export function drawPicture(canvas, el, width, degrees = 0) {
  const quarter = degrees % 180 !== 0
  const w = quarter ? el.videoHeight : el.videoWidth
  const h = quarter ? el.videoWidth : el.videoHeight
  canvas.width = width
  canvas.height = Math.round((width * h) / w) || Math.round((width * 9) / 16)
  const ctx = canvas.getContext('2d')
  if (!degrees) { ctx.drawImage(el, 0, 0, canvas.width, canvas.height); return }
  const across = quarter ? canvas.height : canvas.width
  const down = quarter ? canvas.width : canvas.height
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((degrees * Math.PI) / 180)
  ctx.drawImage(el, -across / 2, -down / 2, across, down)
}

/**
 * @param {HTMLVideoElement} el      its parent element is the box it is fitted into
 * @param {object}   [opts]
 * @param {Function} [opts.inSpot]   () => is a sponsor spot on screen? A spot is part
 *   of the same stream but not on its side, so the turn stops while one plays.
 * Fires `resize` on the element when the picture's shape on screen changes, the event
 * everything that measures it already listens to.
 */
export function createPictureTurn(el, { inSpot } = {}) {
  const box = el.parentElement
  let rotation = 0 // what the creator asked for
  let raf = 0
  let positioned = false
  let started = el.currentTime > 0

  const measure = () => {
    if (!isQuarter(el) || !box) return
    const w = box.clientWidth
    const h = box.clientHeight
    const css = { '--turn-w': h, '--turn-h': w, '--turn-x': (w - h) / 2, '--turn-y': (h - w) / 2 }
    for (const [name, px] of Object.entries(css)) el.style.setProperty(name, `${px}px`)
  }

  const show = (degrees) => {
    const now = Number(el.dataset.turn) || 0
    if (degrees === now) return
    if (degrees) el.dataset.turn = String(degrees)
    else delete el.dataset.turn
    if (degrees && box && !positioned && ['static', ''].includes(getComputedStyle(box).position)) {
      box.style.position = 'relative'
      positioned = true
    }
    measure()
    el.dispatchEvent(new Event('resize'))
  }

  // A poster is painted inside the element as well, and it is upright: the browser
  // shows it until the first frame of the video, which is when the turn starts.
  const onPoster = () => !!el.poster && !started

  // timeupdate alone would show a cut into a spot up to 250 ms late: every frame while
  // it plays.
  const update = () => {
    show(rotation && !onPoster() && !inSpot?.() ? rotation : 0)
    if (rotation && inSpot && !raf && !el.paused) {
      raf = requestAnimationFrame(() => { raf = 0; update() })
    }
  }

  const observer = box && typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
  observer?.observe(box)
  const onEvent = (e) => {
    if (e.type === 'loadstart') started = false
    else if (e.type === 'playing' || el.currentTime > 0) started = true
    update()
  }
  const events = ['loadstart', 'playing', 'seeked', 'timeupdate']
  events.forEach((e) => el.addEventListener(e, onEvent))

  return {
    set(degrees) {
      rotation = TURNS.includes(degrees) ? degrees : 0
      update()
    },
    destroy() {
      rotation = 0
      if (raf) cancelAnimationFrame(raf)
      observer?.disconnect()
      events.forEach((e) => el.removeEventListener(e, onEvent))
      show(0)
      if (positioned) box.style.position = ''
    },
  }
}
