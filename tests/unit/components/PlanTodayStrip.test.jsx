// @vitest-environment jsdom
// "On your plan today" on Home (src/components/PlanToday/PlanTodayStrip.jsx):
// only for a signed-in account that uses the content plan on this device; what
// is planned for today, else the oldest planned day that went by, else what the
// posting rhythm still needs this week and this month; Hide keeps it away until
// tomorrow; the Settings switch keeps it, and its requests, away.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const api = vi.hoisted(() => ({}))
vi.mock('../../../src/lib/scriptsApi', () => ({
  listScripts: (...a) => api.listScripts(...a),
  getPlan: (...a) => api.getPlan(...a),
  scriptsAccount: (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null),
}))

vi.mock('../../../src/lib/contentPlanFeed', () => ({ loadFixed: (...a) => api.loadFixed(...a) }))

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
  api.getPlan = vi.fn(async () => ({ plan: { cadence: { video: 0, short: 0, audio: 0, live: 0 }, weekStart: 1, updatedAt: null } }))
  api.loadFixed = vi.fn(async () => [])
})

// A rhythm: 2 Shorts a week, 3 videos and 1 live stream a month, 1 audio post a week.
const rhythm = () => ({ plan: {
  cadence: { video: 3, short: 2, audio: 1, live: 1 },
  period: { video: 'month', short: 'week', audio: 'week', live: 'month' },
  weekStart: 1, updatedAt: null,
} })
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

  it('with nothing due, what the rhythm still needs this week and this month, counting what went out', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [p({ planDate: '2027-01-20', kind: 'video' })], shared: [] }))
    api.getPlan = vi.fn(async () => rhythm())
    // A Short that went out this week (Monday 11th), a video earlier this month.
    api.loadFixed = vi.fn(async () => [
      { key: 'a', type: 'published', day: '2027-01-11', kind: 'short' },
      { key: 'b', type: 'published', day: '2027-01-04', kind: 'video' },
      { key: 'c', type: 'published', day: '2027-01-12', kind: 'audio' },
    ])
    mount()
    const strip = await screen.findByRole('region', { name: 'Your content plan' })
    expect(api.loadFixed).toHaveBeenCalledWith('badadib')
    // Audio is met; the planned video on the 20th counts for the month.
    expect(strip.textContent).toContain('Your rhythm: Short: 1 of 2 this week, Video: 2 of 3 this month and 1 more')
    expect(screen.getByRole('link', { name: 'Open plan' })).toHaveAttribute('href', '/plan')
  })

  it('a rhythm that is met shows nothing; what is due today comes first', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [], shared: [] }))
    api.getPlan = vi.fn(async () => ({ plan: { cadence: { video: 0, short: 1, audio: 0, live: 0 }, weekStart: 1 } }))
    api.loadFixed = vi.fn(async () => [{ key: 'a', type: 'scheduled', day: '2027-01-15', kind: 'short' }])
    const { unmount } = mount()
    await waitFor(() => expect(api.loadFixed).toHaveBeenCalled())
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
    unmount()

    resetPlanStripCache()
    api.listScripts = vi.fn(async () => ({ mine: [p({ planDate: '2027-01-13' })], shared: [] }))
    api.getPlan = vi.fn(async () => rhythm())
    mount()
    const strip = await screen.findByRole('region', { name: 'Your content plan' })
    expect(strip.textContent).toContain('On your plan today: Why bees dance')
    expect(strip.textContent).not.toContain('Your rhythm')
  })

  it('without a rhythm it does not ask for what went out', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [p({ planDate: '2027-01-20' })], shared: [] }))
    mount()
    await waitFor(() => expect(api.getPlan).toHaveBeenCalled())
    expect(api.loadFixed).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
  })

  it('switched off in Settings: nothing, and nothing fetched', async () => {
    useAppStore.setState({ remindersOff: { plan: true } })
    mount()
    await new Promise((r) => setTimeout(r, 0))
    expect(api.listScripts).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Your content plan' })).not.toBeInTheDocument()
  })
})
