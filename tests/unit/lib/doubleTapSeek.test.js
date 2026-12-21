// Double tap to skip on the watch player (src/lib/doubleTapSeek.js): which side
// a tap is on, when two taps are a double tap, and how further taps keep adding
// to a running skip. Times and positions are handed in: no timers, no DOM.
import { describe, it, expect } from 'vitest'
import { createDoubleTapSeek, tapSide, DOUBLE_TAP_MS, STREAK_MS, SIDE_SHARE } from '../../../src/lib/doubleTapSeek.js'

// A 1000 px wide picture starting at x = 100: back below 450, forward above 750.
const BOX = [100, 1000]
const LEFT = 200
const MIDDLE = 600
const RIGHT = 1000

describe('tapSide', () => {
  it('splits the picture into back, the middle and forward', () => {
    expect(SIDE_SHARE).toBe(0.35)
    expect(tapSide(LEFT, ...BOX)).toBe('back')
    expect(tapSide(MIDDLE, ...BOX)).toBe(null)
    expect(tapSide(RIGHT, ...BOX)).toBe('forward')
    expect(tapSide(449, ...BOX)).toBe('back')
    expect(tapSide(451, ...BOX)).toBe(null)
    expect(tapSide(751, ...BOX)).toBe('forward')
  })

  it('a box with no width has no sides', () => {
    expect(tapSide(LEFT, 0, 0)).toBe(null)
    expect(tapSide(LEFT, 0, NaN)).toBe(null)
  })
})

describe('createDoubleTapSeek', () => {
  it('one tap is an ordinary tap', () => {
    const d = createDoubleTapSeek()
    expect(d.tap(LEFT, ...BOX, 1000)).toEqual({ kind: 'tap' })
  })

  it('two quick taps on the left go back 10 s; the first of them was an ordinary tap', () => {
    const d = createDoubleTapSeek()
    expect(d.tap(LEFT, ...BOX, 1000)).toEqual({ kind: 'tap' })
    expect(d.tap(LEFT, ...BOX, 1000 + DOUBLE_TAP_MS)).toEqual({ kind: 'seek', side: 'back', total: 10, first: true })
  })

  it('two quick taps on the right go forward 10 s', () => {
    const d = createDoubleTapSeek()
    d.tap(RIGHT, ...BOX, 1000)
    expect(d.tap(RIGHT - 50, ...BOX, 1200)).toEqual({ kind: 'seek', side: 'forward', total: 10, first: true })
  })

  it('more taps on the same side while the skip shows add 10 s each', () => {
    const d = createDoubleTapSeek()
    d.tap(RIGHT, ...BOX, 1000)
    d.tap(RIGHT, ...BOX, 1200)
    expect(d.tap(RIGHT, ...BOX, 1200 + STREAK_MS)).toEqual({ kind: 'seek', side: 'forward', total: 20, first: false })
    expect(d.tap(RIGHT, ...BOX, 1200 + 2 * STREAK_MS)).toEqual({ kind: 'seek', side: 'forward', total: 30, first: false })
  })

  it('a run ends after its pause: the next tap is ordinary again', () => {
    const d = createDoubleTapSeek()
    d.tap(LEFT, ...BOX, 1000)
    d.tap(LEFT, ...BOX, 1200)
    expect(d.tap(LEFT, ...BOX, 1200 + STREAK_MS + 1)).toEqual({ kind: 'tap' })
    // ... and it can start the next double tap.
    expect(d.tap(LEFT, ...BOX, 1200 + STREAK_MS + 100)).toMatchObject({ kind: 'seek', side: 'back', total: 10, first: true })
  })

  it('a tap on the other side ends the run and counts as a first tap there', () => {
    const d = createDoubleTapSeek()
    d.tap(LEFT, ...BOX, 1000)
    d.tap(LEFT, ...BOX, 1200)
    expect(d.tap(RIGHT, ...BOX, 1300)).toEqual({ kind: 'tap' })
    expect(d.tap(RIGHT, ...BOX, 1400)).toMatchObject({ kind: 'seek', side: 'forward', total: 10 })
  })

  it('too slow, different sides or the middle: no skip', () => {
    const slow = createDoubleTapSeek()
    slow.tap(LEFT, ...BOX, 1000)
    expect(slow.tap(LEFT, ...BOX, 1000 + DOUBLE_TAP_MS + 1)).toEqual({ kind: 'tap' })

    const across = createDoubleTapSeek()
    across.tap(LEFT, ...BOX, 1000)
    expect(across.tap(RIGHT, ...BOX, 1100)).toEqual({ kind: 'tap' })

    const middle = createDoubleTapSeek()
    middle.tap(MIDDLE, ...BOX, 1000)
    expect(middle.tap(MIDDLE, ...BOX, 1100)).toEqual({ kind: 'tap' })
    middle.tap(MIDDLE, ...BOX, 1150)
    expect(middle.tap(LEFT, ...BOX, 1200)).toEqual({ kind: 'tap' })
  })

  it('a third quick tap after a double tap keeps the run, not a new double tap', () => {
    const d = createDoubleTapSeek()
    d.tap(LEFT, ...BOX, 1000)
    d.tap(LEFT, ...BOX, 1100)
    expect(d.tap(LEFT, ...BOX, 1150)).toMatchObject({ kind: 'seek', total: 20, first: false })
  })

  it('reset forgets a waiting first tap and a running skip', () => {
    const d = createDoubleTapSeek()
    d.tap(LEFT, ...BOX, 1000)
    d.reset()
    expect(d.tap(LEFT, ...BOX, 1100)).toEqual({ kind: 'tap' })
    d.tap(LEFT, ...BOX, 1200)
    d.reset()
    expect(d.tap(LEFT, ...BOX, 1250)).toEqual({ kind: 'tap' })
  })

  it('takes its own step and timings', () => {
    const d = createDoubleTapSeek({ step: 5, doubleMs: 100, streakMs: 200, share: 0.5 })
    d.tap(MIDDLE - 1, ...BOX, 0)
    expect(d.tap(MIDDLE - 1, ...BOX, 100)).toMatchObject({ side: 'back', total: 5 })
    expect(d.tap(MIDDLE - 1, ...BOX, 300)).toMatchObject({ total: 10 })
    expect(d.tap(MIDDLE - 1, ...BOX, 501)).toEqual({ kind: 'tap' })
  })
})
