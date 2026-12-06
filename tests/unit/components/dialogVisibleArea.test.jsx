// @vitest-environment jsdom
// The v2 Dialog keeps its overlay on the part of the screen you can see: when a
// phone browser gives the fixed overlay a box that ends below the visible area
// (edge to edge, a sliding toolbar, the keyboard), the overlay is lifted by the
// difference (--dialog-lift) so a bottom sheet's buttons stay on screen; its
// height goes to --dialog-vh. Not while pinch-zoomed.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { Dialog } from '../../../src/components/v2/ui.jsx'

let vv
let listeners
const realRect = HTMLElement.prototype.getBoundingClientRect

beforeEach(() => {
  listeners = {}
  vv = {
    height: 600, offsetTop: 0, scale: 1,
    addEventListener: (k, f) => { listeners[k] = f },
    removeEventListener: (k) => { delete listeners[k] },
  }
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
  // The overlay's box: 800px tall, whatever lift is applied (as in the bug, the
  // browser's box for it is taller than what shows).
  HTMLElement.prototype.getBoundingClientRect = function rect() {
    if (!this.classList.contains('v2-dialog')) return realRect.call(this)
    const lift = parseFloat(this.style.getPropertyValue('--dialog-lift')) || 0
    return { top: 0, bottom: 800 - lift, height: 800 - lift, left: 0, right: 400, width: 400 }
  }
})
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect
  delete window.visualViewport
})

const overlay = () => document.querySelector('.v2-dialog')

describe('Dialog on the visible area', () => {
  it('lifts the overlay by what hides below the visible area, and keeps it stable', () => {
    render(<Dialog open onClose={() => {}} title="t" footer={<button type="button">Got it</button>}>x</Dialog>)
    expect(overlay().style.getPropertyValue('--dialog-lift')).toBe('200px')
    expect(overlay().style.getPropertyValue('--dialog-vh')).toBe('600px')
    act(() => { listeners.resize() }) // measured again with the lift applied: no drift
    expect(overlay().style.getPropertyValue('--dialog-lift')).toBe('200px')
  })

  it('follows the visible area (a keyboard closing) and leaves it alone while zoomed', () => {
    render(<Dialog open onClose={() => {}} title="t">x</Dialog>)
    vv.height = 800
    act(() => { listeners.resize() })
    expect(overlay().style.getPropertyValue('--dialog-lift')).toBe('0px')
    vv.scale = 2
    act(() => { listeners.resize() })
    expect(overlay().style.getPropertyValue('--dialog-lift')).toBe('')
  })
})
