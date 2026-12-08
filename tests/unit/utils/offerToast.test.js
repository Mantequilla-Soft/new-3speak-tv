// @vitest-environment jsdom
// Offer toasts (utils/offerToast.js): a tap anywhere on one presses its View
// button, a press that moved (a swipe) does not, and the close button and the
// button itself keep their own clicks. The button is not stretched over the
// toast, because sonner starts no swipe from a button.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'

const { installOfferTaps, OFFER_MS } = await import('../../../src/utils/offerToast.js')

let toastEl
let view
let close

const press = (el, from, to = from) => {
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: from.x, clientY: from.y }))
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: to.x, clientY: to.y }))
}

beforeAll(() => installOfferTaps(document))
beforeEach(() => {
  document.body.innerHTML = `
    <ol data-sonner-toaster>
      <li data-sonner-toast class="ts-toast ts-open">
        <div data-content><div data-title>Meet 3Speak Points</div><div data-description>Your points: 290</div></div>
        <button data-button type="button">View</button>
        <button data-close-button type="button">x</button>
      </li>
      <li data-sonner-toast class="ts-toast"><div data-title>Saved</div><button data-button type="button">Undo</button></li>
    </ol>`
  toastEl = document.querySelector('.ts-open')
  view = vi.fn()
  close = vi.fn()
  toastEl.querySelector('[data-button]').addEventListener('click', view)
  toastEl.querySelector('[data-close-button]').addEventListener('click', close)
})
afterEach(() => { document.body.innerHTML = '' })

describe('tapping an offer toast', () => {
  it('a tap on its text presses View', () => {
    press(toastEl.querySelector('[data-description]'), { x: 100, y: 40 })
    expect(view).toHaveBeenCalledTimes(1)
  })

  it('a tiny wobble is still a tap', () => {
    press(toastEl.querySelector('[data-title]'), { x: 100, y: 40 }, { x: 106, y: 44 })
    expect(view).toHaveBeenCalledTimes(1)
  })

  it('a swipe is not a tap', () => {
    press(toastEl, { x: 100, y: 40 }, { x: 260, y: 42 })
    expect(view).not.toHaveBeenCalled()
  })

  it('the close button closes and does not open', () => {
    press(toastEl.querySelector('[data-close-button]'), { x: 380, y: 40 })
    expect(close).toHaveBeenCalledTimes(1)
    expect(view).not.toHaveBeenCalled()
  })

  it('View itself is pressed once, not twice', () => {
    press(toastEl.querySelector('[data-button]'), { x: 300, y: 40 })
    expect(view).toHaveBeenCalledTimes(1)
  })

  it('other toasts are left alone', () => {
    const undo = vi.fn()
    const other = document.querySelectorAll('[data-sonner-toast]')[1]
    other.querySelector('[data-button]').addEventListener('click', undo)
    press(other.querySelector('[data-title]'), { x: 100, y: 120 })
    expect(undo).not.toHaveBeenCalled()
  })
})

describe('offers in a closed stack', () => {
  it('a tap on one peeking out from behind only opens the stack, not the offer', () => {
    toastEl.dataset.expanded = 'false'
    toastEl.dataset.front = 'false'
    press(toastEl.querySelector('[data-title]'), { x: 100, y: 60 })
    expect(view).not.toHaveBeenCalled()
  })

  it('a tap on the front one opens it, and so does one behind once the stack is open', () => {
    toastEl.dataset.expanded = 'false'
    toastEl.dataset.front = 'true'
    press(toastEl.querySelector('[data-title]'), { x: 100, y: 40 })
    toastEl.dataset.expanded = 'true'
    toastEl.dataset.front = 'false'
    press(toastEl.querySelector('[data-title]'), { x: 100, y: 120 })
    expect(view).toHaveBeenCalledTimes(2)
  })

  it('stay up 30 seconds', () => {
    expect(OFFER_MS).toBe(30000)
  })
})
