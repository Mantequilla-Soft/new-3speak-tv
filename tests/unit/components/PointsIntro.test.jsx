// @vitest-environment jsdom
// The one-time 3Speak Points introduction (components/PointsIntro): once per
// account in this browser, only with points from the live server, after the
// "We shipped an update" popup and never on top of another dialog; "Open my
// points" goes to the wallet with the points tile open; ?pointsintro=1 shows it again.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, act } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ store: null, info: null, navigate: vi.fn() }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => sel(m.store) }))
vi.mock('../../../src/components/Wallet/channelPoints', () => ({ usePointsInfo: (u) => (u ? m.info : null) }))
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => m.navigate }))

const { default: PointsIntro, seenKey } = await import('../../../src/components/PointsIntro/PointsIntro.jsx')

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  localStorage.clear()
  m.store = { user: 'badadib', authenticated: true, appUpdatedFrom: null }
  m.info = { balance: 4209 }
  m.navigate = vi.fn()
  Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => false })
})
afterEach(() => vi.useRealTimers())

const wait = (ms) => act(async () => { vi.advanceTimersByTime(ms) })

describe('the points intro', () => {
  it('opens once a moment after load, with the balance, and Later keeps it closed for good', async () => {
    renderWithProviders(<PointsIntro />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await wait(3000)
    expect(screen.getByRole('dialog', { name: 'Meet 3Speak Points' })).toBeTruthy()
    expect(screen.getByText('4,209')).toBeTruthy()
    expect(screen.getByText('Earn')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Later' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(seenKey('badadib'))).toBe('1')
  })

  it('not again once seen, not without points, not while the update notes wait', async () => {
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
    m.info = { balance: 1 }
    m.store = { ...m.store, appUpdatedFrom: '2.0.180' }
    renderWithProviders(<PointsIntro />)
    await wait(5000)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('waits while another dialog is open', async () => {
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.appendChild(other)
    renderWithProviders(<PointsIntro />)
    await wait(6000)
    expect(screen.queryByRole('dialog', { name: 'Meet 3Speak Points' })).toBeNull()
    other.remove()
    await wait(3500)
    expect(screen.getByRole('dialog', { name: 'Meet 3Speak Points' })).toBeTruthy()
  })

  it('Open my points goes to the wallet with the points tile open', async () => {
    renderWithProviders(<PointsIntro />)
    await wait(3000)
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
