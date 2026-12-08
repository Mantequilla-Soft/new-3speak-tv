// @vitest-environment jsdom
// The one-time 3Speak Points introduction (components/PointsIntro): a toast once
// per account in this browser, only with points from the live server, stacked
// with the "We shipped an update" toast and never on top of another dialog; clicking the
// toast opens the introduction, "Open my points" goes to the wallet with the
// points tile open; ?pointsintro=1 opens it straight away, even once seen.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, act } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ store: null, info: null, navigate: vi.fn(), toasts: [] }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => sel(m.store) }))
vi.mock('../../../src/components/Wallet/channelPoints', () => ({ usePointsInfo: (u) => (u ? m.info : null) }))
vi.mock('../../../src/utils/toast', () => ({
  toastIn: () => Object.assign((title, opts) => { m.toasts.push({ title, ...opts }) }, { dismiss: () => {} }),
}))
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => m.navigate }))

const { useOffers } = await import('../../../src/lib/offers')
const { default: PointsIntro, seenKey } = await import('../../../src/components/PointsIntro/PointsIntro.jsx')

beforeEach(() => {
  useOffers.setState({ offers: [], seen: new Set() })
  vi.useFakeTimers({ shouldAdvanceTime: true })
  localStorage.clear()
  m.store = { user: 'badadib', authenticated: true, appUpdatedFrom: null }
  m.info = { balance: 4209 }
  m.navigate = vi.fn()
  m.toasts = []
  Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => false })
})
afterEach(() => vi.useRealTimers())

const wait = (ms) => act(async () => { vi.advanceTimersByTime(ms) })
const clickToast = () => act(() => m.toasts.at(-1).action.onClick())

describe('the points intro', () => {
  it('is a toast a moment after load, with the balance, and opens on a click', async () => {
    renderWithProviders(<PointsIntro />)
    await wait(3000)
    expect(m.toasts).toHaveLength(1)
    expect(m.toasts[0]).toMatchObject({ title: 'Meet 3Speak Points', description: 'Your points: 4,209 · Earn · Spend · Send', closeButton: true })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(seenKey('badadib'))).toBeNull()
    clickToast()
    expect(screen.getByRole('dialog', { name: 'Meet 3Speak Points' })).toBeTruthy()
  })

  it.each([['onDismiss'], ['onAutoClose']])('a toast gone unclicked (%s) counts as seen', async (how) => {
    renderWithProviders(<PointsIntro />)
    await wait(3000)
    act(() => m.toasts[0][how]())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(seenKey('badadib'))).toBe('1')
    await wait(10000)
    expect(m.toasts).toHaveLength(1)
  })

  it('the introduction shows the balance and Later keeps it closed for good', async () => {
    renderWithProviders(<PointsIntro />)
    await wait(3000)
    clickToast()
    expect(screen.getByRole('dialog', { name: 'Meet 3Speak Points' })).toBeTruthy()
    expect(screen.getByText('4,209')).toBeTruthy()
    expect(screen.getByText('Earn')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(seenKey('badadib'))).toBe('1')
  })

  it('not again once seen, not without points', async () => {
    localStorage.setItem(seenKey('badadib'), '1')
    const { unmount } = renderWithProviders(<PointsIntro />)
    await wait(5000)
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    localStorage.clear()
    m.info = null
    const second = renderWithProviders(<PointsIntro />)
    await wait(5000)
    expect(screen.queryByRole('dialog')).toBeNull()
    second.unmount()
    expect(m.toasts).toHaveLength(0)
  })

  it('comes alongside the update notes, so both stack', async () => {
    m.store = { ...m.store, appUpdatedFrom: '2.0.180' }
    renderWithProviders(<PointsIntro />)
    await wait(3000)
    expect(m.toasts).toHaveLength(1)
  })

  it('waits while another dialog is open', async () => {
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.appendChild(other)
    renderWithProviders(<PointsIntro />)
    await wait(6000)
    expect(m.toasts).toHaveLength(0)
    other.remove()
    await wait(3500)
    expect(m.toasts).toHaveLength(1)
  })

  it('Open my points goes to the wallet with the points tile open', async () => {
    renderWithProviders(<PointsIntro />)
    await wait(3000)
    clickToast()
    fireEvent.click(screen.getByRole('button', { name: /Open my points/ }))
    expect(m.navigate).toHaveBeenCalledWith('/wallet/badadib?points=open')
    expect(localStorage.getItem(seenKey('badadib'))).toBe('1')
  })

  it('?pointsintro=1 shows it again, even once seen', async () => {
    localStorage.setItem(seenKey('badadib'), '1')
    renderWithProviders(<PointsIntro />, { route: '/?pointsintro=1' })
    await wait(500)
    expect(screen.getByRole('dialog', { name: 'Meet 3Speak Points' })).toBeTruthy()
  })
})
