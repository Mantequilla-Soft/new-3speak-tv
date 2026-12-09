// @vitest-environment jsdom
// "Do you have YouTube or other channels?" (components/SocialLinksPrompt): asks
// a Hive account with no linked social profiles, once, to link them; "Link
// profiles" opens Edit profile at Links & payouts. Warm-up accounts are never asked.
// Offered as a toast first (owner 2026-12-08); mountAndWait clicks it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, fireEvent } from '@testing-library/react'
import { renderWithProviders, useFakeClock } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'
import { setPromptActive } from '../../../src/utils/welcomeGate'

const getLinks = vi.fn()
vi.mock('../../../src/utils/socialVerifier', () => ({ getLinks: (...a) => getLinks(...a) }))
// Every toast raised, with its options (action, onDismiss, onAutoClose).
const toasts = vi.hoisted(() => [])
vi.mock('../../../src/utils/toast', () => ({
  toastIn: () => Object.assign((title, opts) => { toasts.push({ title, ...opts }) }, { dismiss: () => {} }),
}))
vi.mock('../../../src/components/WelcomePrompt/ProfileEditModal', () => ({
  default: ({ open, username, section, onClose }) => (open ? (
    <div data-testid="edit-profile" data-user={username} data-section={section}><button type="button" onClick={onClose}>shut</button></div>
  ) : null),
}))

const { useOffers } = await import('../../../src/lib/offers')
const { default: SocialLinksPrompt } = await import('../../../src/components/SocialLinksPrompt/SocialLinksPrompt.jsx')

const PROMPTED_KEY = '3speak_social_links_prompted'
const dialog = () => screen.queryByRole('dialog', { name: 'Do you have YouTube or other channels?' })

// Mounts, waits for the links and clicks the toast it raised, if any.
async function offered() {
  const before = toasts.length
  const view = renderWithProviders(<SocialLinksPrompt />)
  await act(async () => { vi.advanceTimersByTime(1600) })
  await act(async () => {})
  return { view, toast: toasts.length > before ? toasts.at(-1) : null }
}
async function mountAndWait() {
  const { view, toast } = await offered()
  if (toast) act(() => toast.action.onClick())
  return view
}

beforeEach(() => {
  toasts.length = 0
  useOffers.setState({ offers: [], seen: new Set() })
  localStorage.clear()
  getLinks.mockReset().mockResolvedValue([])
  useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null })
  useFakeClock()
})
afterEach(() => {
  vi.useRealTimers()
  setPromptActive('other', false)
})

describe('the toast', () => {
  it('comes first with what it is about, and opens the popup on a click', async () => {
    const { toast } = await offered()
    expect(toast).toMatchObject({
      title: 'Do you have YouTube or other channels?',
      description: 'Link your social media profiles to your 3Speak account and import your content from there.',
    })
    expect(dialog()).toBeNull()
    act(() => toast.action.onClick())
    expect(dialog()).toBeInTheDocument()
  })

  it('gone unclicked counts as asked, and it stays in the bell', async () => {
    const { toast } = await offered()
    act(() => toast.onDismiss())
    expect(JSON.parse(localStorage.getItem(PROMPTED_KEY))).toEqual(['badadib'])
    expect(useOffers.getState().offers.map((o) => o.id)).toEqual(['social-links'])
  })
})

describe('who is asked', () => {
  it('a Hive account without linked profiles, pending links counted', async () => {
    await mountAndWait()
    expect(getLinks).toHaveBeenCalledWith('badadib', { includePending: true })
    expect(dialog()).toBeInTheDocument()
  })

  it('not someone with a linked profile, and not again later', async () => {
    getLinks.mockResolvedValue([{ platform: 'youtube', platform_username: 'badadib' }])
    await mountAndWait()
    expect(dialog()).toBeNull()
    expect(JSON.parse(localStorage.getItem(PROMPTED_KEY))).toEqual(['badadib'])
  })

  it('not a warm-up account', async () => {
    useAppStore.setState({ authenticated: true, user: null, incubationHandle: 'badadib' })
    await mountAndWait()
    expect(getLinks).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()
  })

  it('asks again next session when the links cannot be read', async () => {
    getLinks.mockRejectedValue(new Error('down'))
    await mountAndWait()
    expect(dialog()).toBeNull()
    expect(localStorage.getItem(PROMPTED_KEY)).toBeNull()
  })

  it('waits while another prompt is up', async () => {
    setPromptActive('other', true)
    await mountAndWait()
    expect(dialog()).toBeNull()
    expect(toasts).toHaveLength(0)
    act(() => setPromptActive('other', false))
    await act(async () => { vi.advanceTimersByTime(1600) })
    await act(async () => {})
    expect(toasts).toHaveLength(1)
  })
})

describe('the popup', () => {
  it('Close closes it for good', async () => {
    const { unmount } = await mountAndWait()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1))
    expect(dialog()).toBeNull()
    unmount()
    await mountAndWait()
    expect(dialog()).toBeNull()
  })

  it('Link profiles opens Edit profile at Links & payouts and does not ask again', async () => {
    await mountAndWait()
    fireEvent.click(screen.getByRole('button', { name: 'Link profiles' }))
    expect(dialog()).toBeNull()
    const edit = await screen.findByTestId('edit-profile')
    expect(edit).toHaveAttribute('data-section', 'links')
    expect(edit).toHaveAttribute('data-user', 'badadib')
    expect(JSON.parse(localStorage.getItem(PROMPTED_KEY))).toEqual(['badadib'])
    fireEvent.click(screen.getByRole('button', { name: 'shut' }))
    expect(screen.queryByTestId('edit-profile')).toBeNull()
  })
})
