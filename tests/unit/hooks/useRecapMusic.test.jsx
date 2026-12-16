// The yearly recap's calm music: on by default, waits for a first tap when the
// browser blocks sound, makes room for the site's own player, and the button
// (playing = off, silent = play) is remembered in this browser.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { useAppStore } = await import('../../../src/lib/store')
const { default: useRecapMusic, RECAP_MUSIC, RECAP_MUSIC_BUTTON } = await import('../../../src/components/Recap/useRecapMusic.js')

// A stand-in for HTMLAudioElement: play() resolves unless the "browser"
// blocks sound, and fires the same events a real element does.
let blocked = false
let made = []
class FakeAudio {
  constructor() {
    this.paused = true
    this.volume = 1
    this.listeners = {}
    made.push(this)
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn) }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn) }
  fire(type) { (this.listeners[type] || []).forEach((fn) => fn()) }
  play() {
    if (blocked) return Promise.reject(new Error('NotAllowedError'))
    this.paused = false
    this.fire('playing')
    return Promise.resolve()
  }
  pause() {
    this.paused = true
    this.fire('pause')
  }
  removeAttribute() {}
  load() {}
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 5)) })
const setVisibility = (v) => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })

beforeEach(() => {
  blocked = false
  made = []
  localStorage.clear()
  setVisibility('visible')
  vi.stubGlobal('Audio', FakeAudio)
  // Fades finish in one frame here.
  vi.stubGlobal('requestAnimationFrame', (cb) => setTimeout(() => cb(performance.now() + 60000), 0))
  vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id))
  useAppStore.setState({ audioIsPlaying: false, audioRequestPlayPauseToggle: vi.fn() })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useRecapMusic', () => {
  it('plays the track softly when the recap opens', async () => {
    const { result } = renderHook(() => useRecapMusic())
    await flush()
    const audio = made[0]
    expect(audio.src).toBe(RECAP_MUSIC.src)
    expect(audio.loop).toBe(true)
    expect(audio.paused).toBe(false)
    expect(audio.volume).toBeCloseTo(0.3)
    expect(result.current.playing).toBe(true)
  })

  it('blocked by the browser: silent until the first tap, which starts it', async () => {
    blocked = true
    const { result } = renderHook(() => useRecapMusic())
    await flush()
    expect(result.current.playing).toBe(false)
    blocked = false
    await act(async () => { window.dispatchEvent(new Event('pointerdown')) })
    await flush()
    expect(made[0].paused).toBe(false)
    expect(result.current.playing).toBe(true)
  })

  it('a press on the music button itself is not the unlocking tap', async () => {
    blocked = true
    renderHook(() => useRecapMusic())
    await flush()
    blocked = false
    const btn = document.createElement('button')
    btn.className = RECAP_MUSIC_BUTTON
    document.body.appendChild(btn)
    await act(async () => { btn.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    await flush()
    expect(made[0].paused).toBe(true)
    btn.remove()
  })

  it('the button turns it off, and the choice holds on the next visit', async () => {
    const { result, unmount } = renderHook(() => useRecapMusic())
    await flush()
    await act(async () => result.current.toggle())
    await flush()
    expect(made[0].paused).toBe(true)
    expect(result.current.playing).toBe(false)
    expect(localStorage.getItem('3speak-recap-music')).toBe('off')
    unmount()

    renderHook(() => useRecapMusic())
    await flush()
    expect(made[1].paused).toBe(true)
  })

  it('stays quiet while the site\'s player plays; pressing play asks that player to pause', async () => {
    useAppStore.setState({ audioIsPlaying: true })
    const { result } = renderHook(() => useRecapMusic())
    await flush()
    expect(made[0].paused).toBe(true)
    await act(async () => result.current.toggle())
    await flush()
    expect(useAppStore.getState().audioRequestPlayPauseToggle).toHaveBeenCalledTimes(1)
    expect(made[0].paused).toBe(false)
  })

  it('rests while the tab is hidden and comes back with it', async () => {
    renderHook(() => useRecapMusic())
    await flush()
    setVisibility('hidden')
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await flush()
    expect(made[0].paused).toBe(true)
    setVisibility('visible')
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await flush()
    expect(made[0].paused).toBe(false)
  })
})
