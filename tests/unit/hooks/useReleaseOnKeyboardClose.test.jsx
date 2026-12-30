// @vitest-environment jsdom
// The stream chat's field lets go when the phone keyboard closes, so the page
// is not left shifted up (hooks/useReleaseOnKeyboardClose.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import useReleaseOnKeyboardClose from '../../../src/hooks/useReleaseOnKeyboardClose.js'

let vv, field, box, unmount
const resize = (height, width = 400) => { vv.height = height; vv.width = width; vv.dispatchEvent(new Event('resize')) }

beforeEach(() => {
  vv = Object.assign(new EventTarget(), { width: 400, height: 800 })
  vi.stubGlobal('visualViewport', vv)
  window.scrollTo = vi.fn()
  box = document.createElement('div')
  field = document.createElement('textarea')
  box.appendChild(field)
  document.body.appendChild(box)
  ;({ unmount } = renderHook(() => useReleaseOnKeyboardClose({ current: field })))
})
afterEach(() => { unmount(); box.remove(); vi.unstubAllGlobals() })

describe('useReleaseOnKeyboardClose', () => {
  it('blurs the field and undoes the scroll once the keyboard is gone', () => {
    field.focus()
    resize(450)
    box.scrollTop = 120
    expect(document.activeElement).toBe(field)
    resize(800)
    expect(document.activeElement).not.toBe(field)
    expect(box.scrollTop).toBe(0)
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('ignores the address bar, and a turned phone', () => {
    field.focus()
    resize(750); resize(800)
    resize(360, 800); resize(800, 400)
    expect(document.activeElement).toBe(field)
  })

  it('leaves the page alone when another field had the keyboard', () => {
    resize(450); resize(800)
    expect(window.scrollTo).not.toHaveBeenCalled()
  })
})
