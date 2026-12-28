// @vitest-environment jsdom
// Which document portals belong to (src/utils/portalDocument.js): the page's
// own, or the pop-out player's window inside its provider.
import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { createElement as h } from 'react'
import { renderHook, render, act } from '@testing-library/react'
import { PortalDocContext, usePortalDoc, portalRoot, usePortalRoot, InFullscreen } from '../../../src/utils/portalDocument.js'

describe('usePortalDoc', () => {
  it('is the page document outside a provider', () => {
    expect(renderHook(() => usePortalDoc()).result.current).toBe(document)
  })

  it('is the pop-out window document inside one', () => {
    const popout = document.implementation.createHTMLDocument('pip')
    const wrapper = ({ children }) => h(PortalDocContext.Provider, { value: popout }, children)
    expect(renderHook(() => usePortalDoc(), { wrapper }).result.current).toBe(popout)
  })
})

// Where a popup portals to (portalRoot): in fullscreen only the fullscreen
// element is painted, so popups opened from the fullscreen player's action
// row (and the toasts, InFullscreen) go inside it.
describe('portalRoot / usePortalRoot / InFullscreen', () => {
  let fsEl = null
  beforeAll(() => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsEl })
  })
  afterEach(() => {
    fsEl = null
    document.body.innerHTML = ''
  })
  const player = () => {
    const el = document.createElement('div')
    el.className = 'video-iframe-wrapper'
    document.body.appendChild(el)
    return el
  }
  const fullscreen = (el) => act(() => {
    fsEl = el
    document.dispatchEvent(new Event('fullscreenchange'))
  })

  it('is the body when nothing is fullscreen', () => {
    player()
    expect(portalRoot()).toBe(document.body)
  })

  it('is the element in fullscreen', () => {
    const el = player()
    fsEl = el
    expect(portalRoot()).toBe(el)
  })

  it("is a turned phone's CSS fullscreen player", () => {
    const el = player()
    el.classList.add('landscape-fullscreen')
    expect(portalRoot()).toBe(el)
  })

  it('stays the body when the whole page is fullscreen', () => {
    fsEl = document.documentElement
    expect(portalRoot()).toBe(document.body)
  })

  it('usePortalRoot follows fullscreen while the popup is open', () => {
    const el = player()
    const { result } = renderHook(() => usePortalRoot(document, true))
    expect(result.current).toBe(document.body)
    fullscreen(el)
    expect(result.current).toBe(el)
    fullscreen(null)
    expect(result.current).toBe(document.body)
  })

  it('InFullscreen renders in place, and inside the element in fullscreen', () => {
    const el = player()
    const host = document.createElement('div')
    document.body.appendChild(host)
    render(h(InFullscreen, null, h('p', { id: 'toasts' }, 'toast')), { container: host })
    expect(host.querySelector('#toasts')).not.toBeNull()
    fullscreen(el)
    expect(el.querySelector('#toasts')).not.toBeNull()
    expect(host.querySelector('#toasts')).toBeNull()
    fullscreen(null)
    expect(host.querySelector('#toasts')).not.toBeNull()
  })
})
