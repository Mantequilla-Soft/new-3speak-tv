// @vitest-environment jsdom
// "What are you into?" (components/InterestsPrompt): an account without
// interests is offered a toast first (owner 2026-12-08); a click opens the
// picker. Closing the toast is a "Not now" (never asked again in this browser),
// a toast that just ran out is not an answer, so the next visit offers it again.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen } from '@testing-library/react'
import { renderWithProviders, useFakeClock } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const toasts = vi.hoisted(() => [])
const fetchUserInterests = vi.hoisted(() => vi.fn())
vi.mock('../../../src/utils/toast', () => ({
  toastIn: () => Object.assign((title, opts) => { toasts.push({ title, ...opts }) }, { dismiss: () => {}, success: () => {}, error: () => {} }),
}))
vi.mock('../../../src/utils/interests', () => ({ fetchUserInterests, saveInterestsToHive: vi.fn() }))
vi.mock('../../../src/components/tooltip/TagsV2Picker', () => ({ default: () => <div data-testid="picker" /> }))

const { useOffers } = await import('../../../src/lib/offers')
const { default: InterestsPrompt } = await import('../../../src/components/InterestsPrompt/InterestsPrompt.jsx')

const PROMPTED_KEY = '3speak_interests_prompted'
const dialog = () => screen.queryByRole('dialog', { name: 'What are you into?' })

async function offered() {
  const view = renderWithProviders(<InterestsPrompt />)
  await act(async () => { vi.advanceTimersByTime(1300) })
  await act(async () => {})
  return { view, toast: toasts.at(-1) || null }
}

beforeEach(() => {
  toasts.length = 0
  useOffers.setState({ offers: [], seen: new Set() })
  localStorage.clear()
  fetchUserInterests.mockReset().mockResolvedValue([])
  useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null, interests: [] })
  useFakeClock()
})
afterEach(() => vi.useRealTimers())

describe('the interests toast', () => {
  it('comes first with the popup text, and opens the picker on a click', async () => {
    const { toast } = await offered()
    expect(toast).toMatchObject({ title: 'What are you into?', closeButton: true })
    expect(toast.description).toMatch(/^Pick a few topics you enjoy/)
    expect(toast.description).not.toMatch(/<b>/)
    expect(dialog()).toBeNull()
    act(() => toast.action.onClick())
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByTestId('picker')).toBeInTheDocument()
  })

  it('closed is a "Not now": not asked again', async () => {
    const { toast } = await offered()
    act(() => toast.onDismiss())
    expect(JSON.parse(localStorage.getItem(PROMPTED_KEY))).toEqual(['badadib'])
  })

  it('ran out is no answer: asked again next time, and it waits in the bell', async () => {
    const { toast } = await offered()
    act(() => toast.onAutoClose())
    expect(localStorage.getItem(PROMPTED_KEY)).toBeNull()
    expect(useOffers.getState().offers.map((o) => o.id)).toEqual(['interests'])
  })

  it('not for someone who has interests already', async () => {
    fetchUserInterests.mockResolvedValue(['music'])
    const { toast } = await offered()
    expect(toast).toBeNull()
    expect(JSON.parse(localStorage.getItem(PROMPTED_KEY))).toEqual(['badadib'])
  })
})
