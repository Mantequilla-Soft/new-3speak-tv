// @vitest-environment jsdom
// "On your plan today" on Home (src/components/PlanToday/PlanTodayStrip.jsx):
// only for a signed-in account that uses the content plan on this device; what
// is planned for today, else the oldest planned day that went by; Hide keeps it
// away until tomorrow; the Settings switch keeps it, and its request, away.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const api = vi.hoisted(() => ({}))
vi.mock('../../../src/lib/scriptsApi', () => ({
  listScripts: (...a) => api.listScripts(...a),
  scriptsAccount: (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null),
}))

const { useAppStore } = await import('../../../src/lib/store')
const { default: PlanTodayStrip } = await import('../../../src/components/PlanToday/PlanTodayStrip.jsx')
const { resetPlanStripCache } = await import('../../../src/components/PlanToday/planStripCache')
const { PLAN_USED_KEY } = await import('../../../src/lib/contentPlan')

const p = (extra) => ({ id: 'p1', owner: 'badadib', role: 'owner', title: 'Why bees dance', stage: 'script', kind: 'video', planDate: '', planTime: '', ...extra })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 13, 10, 0))
  localStorage.clear()
  localStorage.setItem(PLAN_USED_KEY, '1')
  resetPlanStripCache()
  useAppStore.setState({ user: 'badadib', authenticated: true, incubationHandle: null, remindersOff: {} })
  api.listScripts = vi.fn(async () => ({ mine: [p({ planDate: '2027-01-13' }), p({ id: 'p2', title: 'Honey at home', planDate: '2027-01-13' })], shared: [] }))
})
afterEach(() => { vi.useRealTimers() })

const mount = () => renderWithProviders(<PlanTodayStrip />, { route: '/' })

describe('On your plan today', () => {
  it('shows what is planned for today, with a way to the plan', async () => {
    mount()
    const strip = await screen.findByRole('region', { name: 'Your content plan' })
    expect(strip.textContent).toContain('On your plan today: Why bees dance and 1 more')
    expect(screen.getByRole('link', { name: 'Open plan' })).toHaveAttribute('href', '/plan')
  })

  it('else the oldest planned day that went by without the project going out', async () => {
    api.listScripts = vi.fn(async () => ({
      mine: [p({ planDate: '2027-01-10' }), p({ id: 'p2', title: 'Honey at home', planDate: '2027-01-08' }), p({ id: 'p3', title: 'Done', planDate: '2027-01-05', stage: 'published' })],
      shared: [],
    }))
    mount()
    const strip = await screen.findByRole('region', { name: 'Your content plan' })
    expect(strip.textContent).toContain('Still on your plan: Honey at home, planned for January 8')
  })

  it('nothing when nothing is due', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [p({ planDate: '2027-01-20' })], shared: [] }))
    mount()
    await waitFor(() => expect(api.listScripts).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
  })

  it('asks nothing for an account that does not use the plan, or signed out', async () => {
    localStorage.removeItem(PLAN_USED_KEY)
    const { unmount } = mount()
    unmount()
    localStorage.setItem(PLAN_USED_KEY, '1')
    useAppStore.setState({ user: null, authenticated: false })
    mount()
    await new Promise((r) => setTimeout(r, 0))
    expect(api.listScripts).not.toHaveBeenCalled()
  })

  it('Hide keeps it away until tomorrow', async () => {
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Hide until tomorrow' }))
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
    expect(localStorage.getItem('3speak_plan_strip_hidden')).toBe('2027-01-13')
  })

  it('switched off in Settings: nothing, and nothing fetched', async () => {
    useAppStore.setState({ remindersOff: { plan: true } })
    mount()
    await new Promise((r) => setTimeout(r, 0))
    expect(api.listScripts).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
  })
})
