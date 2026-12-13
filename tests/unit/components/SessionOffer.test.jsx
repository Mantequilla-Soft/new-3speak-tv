// @vitest-environment jsdom
// "Finish logging in" (components/SessionOffer): a wallet login with no session on
// our API (logged in before the login signed one, or 30 days later) is offered the
// one signature that opens it, as a toast, at most once a day per account. The
// check itself never opens a wallet (hive-api/aioha.js ensureServerSession).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from '@testing-library/react'
import { renderWithProviders, useFakeClock } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'
import { setPromptActive } from '../../../src/utils/welcomeGate'

const toasts = vi.hoisted(() => [])
vi.mock('../../../src/utils/toast', () => ({
  toastIn: () => Object.assign((title, opts) => { toasts.push({ title, ...opts }) }, { dismiss: () => {} }),
}))
const session = vi.hoisted(() => ({ ensure: null }))
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule({
  ensureServerSession: (...a) => session.ensure(...a),
}))
const vouch = vi.hoisted(() => ({ forget: null }))
vi.mock('../../../src/lib/podcastProgress', () => ({ forgetFailedVouch: (...a) => vouch.forget(...a) }))

const { useOffers } = await import('../../../src/lib/offers')
const { default: SessionOffer, SNOOZE_MS } = await import('../../../src/components/SessionOffer/SessionOffer.jsx')

const ASKED_KEY = '3speak_session_offer_at'
const decideCookies = () => localStorage.setItem('3speak_cookie_consent', JSON.stringify({ version: 3, essential: true, functional: true, advertising: false, decidedAt: new Date().toISOString() }))

async function offered() {
  const before = toasts.length
  const view = renderWithProviders(<SessionOffer />)
  await act(async () => { vi.advanceTimersByTime(4100) })
  await act(async () => {})
  await act(async () => {})
  return { view, toast: toasts.length > before ? toasts.at(-1) : null }
}

beforeEach(() => {
  toasts.length = 0
  useOffers.setState({ offers: [], seen: new Set() })
  localStorage.clear()
  decideCookies()
  session.ensure = vi.fn(async () => false)
  vouch.forget = vi.fn()
  useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null })
  useFakeClock()
})
afterEach(() => {
  vi.useRealTimers()
  setPromptActive('other', false)
})

describe('the offer', () => {
  it('no session on our API: offered once, asking the wallet nothing until the click', async () => {
    const { toast } = await offered()
    expect(session.ensure).toHaveBeenCalledTimes(1)
    expect(session.ensure).toHaveBeenCalledWith('badadib')
    expect(toast).toMatchObject({
      title: 'Finish logging in',
      description: 'Sign one message with your wallet so your points, listening progress and notification choices are saved to your account.',
    })
    expect(useOffers.getState().offers.map((o) => o.id)).toEqual(['server-session'])
    expect(Number(JSON.parse(localStorage.getItem(ASKED_KEY)).badadib)).toBeGreaterThan(0)
  })

  it('a click has the wallet sign, and vouches refused before may be asked for again', async () => {
    const { toast } = await offered()
    session.ensure.mockImplementationOnce(async () => true)
    await act(async () => { toast.action.onClick() })
    await act(async () => {})
    expect(session.ensure).toHaveBeenLastCalledWith('badadib', { interactive: true })
    expect(vouch.forget).toHaveBeenCalledWith('badadib')
    expect(useOffers.getState().offers).toEqual([])
  })

  it('the wallet closed without signing: nothing else happens', async () => {
    const { toast } = await offered()
    await act(async () => { toast.action.onClick() })
    await act(async () => {})
    expect(session.ensure).toHaveBeenLastCalledWith('badadib', { interactive: true })
    expect(vouch.forget).not.toHaveBeenCalled()
  })
})

describe('who is not asked', () => {
  it('a login that has its session (Butter Auth, HiveSigner, a wallet login made today)', async () => {
    session.ensure = vi.fn(async () => true)
    expect((await offered()).toast).toBeNull()
  })

  it('an account asked in the last day; asked again after it', async () => {
    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: Date.now() - SNOOZE_MS + 60_000 }))
    expect((await offered()).toast).toBeNull()
    expect(session.ensure).not.toHaveBeenCalled()
    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: Date.now() - SNOOZE_MS - 1 }))
    expect((await offered()).toast).not.toBeNull()
  })

  it('signed out, a warm-up account, or while another prompt is up', async () => {
    useAppStore.setState({ authenticated: false, user: null })
    expect((await offered()).toast).toBeNull()
    useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: '~newbie' })
    expect((await offered()).toast).toBeNull()
    useAppStore.setState({ incubationHandle: null })
    setPromptActive('other', true)
    expect((await offered()).toast).toBeNull()
    expect(session.ensure).not.toHaveBeenCalled()
  })

  it('the check failing (API down) offers nothing', async () => {
    session.ensure = vi.fn(async () => { throw new Error('down') })
    expect((await offered()).toast).toBeNull()
  })
})
