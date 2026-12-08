// @vitest-environment jsdom
// "Pick up where you left off?" (components/StartPrompt): asks someone who used
// 3Speak before, once, never over another dialog, whether to turn on Continue
// where I left off. Offered as a toast first (owner 2026-12-08), stacked with
// the update notes; a click opens the question.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, fireEvent } from '@testing-library/react'
import { renderWithProviders, useFakeClock } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'
import StartPrompt from '../../../src/components/StartPrompt/StartPrompt.jsx'
import { shouldAsk, ANSWERED_KEY, FIRST_DELAY_MS, RETRY_MS } from '../../../src/components/StartPrompt/startPromptGate.js'

vi.mock('../../../src/lib/consent', () => ({ hasDecided: () => true }))
// Every toast raised, with its options (action, onDismiss, onAutoClose).
const toasts = vi.hoisted(() => [])
vi.mock('../../../src/utils/toast', () => ({
  toastIn: () => Object.assign((title, opts) => { toasts.push({ title, ...opts }) }, { dismiss: () => {} }),
}))

const clickToast = () => act(() => toasts.at(-1).action.onClick())
// Mounts and waits; with `click`, clicks the toast it raised, if any.
function openAfterDelay({ click = true } = {}) {
  renderWithProviders(<StartPrompt />)
  act(() => { vi.advanceTimersByTime(FIRST_DELAY_MS + 10) })
  if (click && toasts.length) clickToast()
}
const dialog = () => screen.queryByRole('dialog', { name: 'Pick up where you left off?' })

beforeEach(() => {
  toasts.length = 0
  localStorage.clear()
  useAppStore.setState({ resumeLastPage: false, appUpdatedFrom: null, user: 'badadib' })
  useFakeClock()
})
afterEach(() => { vi.useRealTimers() })

describe('when it asks', () => {
  it('while logged in, the setting is off and nobody answered', () => {
    expect(shouldAsk({ resumeLastPage: false, loggedIn: true })).toBe(true)
    expect(shouldAsk({ resumeLastPage: true, loggedIn: true })).toBe(false)
    expect(shouldAsk({ resumeLastPage: false, answered: true, loggedIn: true })).toBe(false)
  })

  it('never while logged out', () => {
    expect(shouldAsk({ resumeLastPage: false })).toBe(false)
    expect(shouldAsk({ resumeLastPage: false, loggedIn: false })).toBe(false)
  })
})

describe('the popup', () => {
  it('comes after a short delay; Turn on switches the setting on and it does not come back', () => {
    openAfterDelay()
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByText(/open on the page you were last on/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(useAppStore.getState().resumeLastPage).toBe(true)
    expect(localStorage.getItem(ANSWERED_KEY)).toBe('1')
    expect(dialog()).toBeNull()
  })

  it('Not now leaves it off and it does not come back', () => {
    openAfterDelay()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(dialog()).toBeNull()
    expect(useAppStore.getState().resumeLastPage).toBe(false)
    expect(localStorage.getItem(ANSWERED_KEY)).toBe('1')
  })

  it('is a toast first with the question and why; the question opens on a click', () => {
    openAfterDelay({ click: false })
    expect(toasts).toHaveLength(1)
    expect(toasts[0]).toMatchObject({ title: 'Pick up where you left off?', closeButton: true })
    expect(toasts[0].description).toMatch(/open on the page you were last on/)
    expect(dialog()).toBeNull()
    clickToast()
    expect(dialog()).toBeInTheDocument()
  })

  it.each([['onDismiss'], ['onAutoClose']])('a toast gone unclicked (%s) counts as answered, the setting stays off', (how) => {
    openAfterDelay({ click: false })
    act(() => toasts[0][how]())
    expect(localStorage.getItem(ANSWERED_KEY)).toBe('1')
    expect(useAppStore.getState().resumeLastPage).toBe(false)
  })

  it('comes alongside the update notes, and waits for another open dialog', () => {
    useAppStore.setState({ appUpdatedFrom: '2.0.82' })
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.appendChild(other)
    openAfterDelay({ click: false })
    expect(toasts).toHaveLength(0)

    other.remove()
    act(() => { vi.advanceTimersByTime(RETRY_MS + 10) })
    expect(toasts).toHaveLength(1)
  })

  it('stays away while logged out, and comes once the user logs in', () => {
    useAppStore.setState({ user: null })
    openAfterDelay()
    expect(dialog()).toBeNull()
    expect(toasts).toHaveLength(0)
    act(() => { useAppStore.setState({ user: 'badadib' }) })
    expect(toasts).toHaveLength(1)
  })

  it('stays away once answered', () => {
    localStorage.setItem(ANSWERED_KEY, '1')
    openAfterDelay()
    expect(toasts).toHaveLength(0)
    expect(dialog()).toBeNull()
  })

  it('a switch in Settings counts as an answer', () => {
    useAppStore.getState().setResumeLastPage(false)
    expect(localStorage.getItem(ANSWERED_KEY)).toBe('1')
  })
})
