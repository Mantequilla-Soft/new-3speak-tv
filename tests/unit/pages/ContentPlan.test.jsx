// @vitest-environment jsdom
// The content plan (src/page/Plan/ContentPlan.jsx, /plan): signed out it asks
// for a log in; signed in it shows the month with the planned projects, what is
// scheduled and what went out, this week's rhythm, and the ideas without a day.
// Planning something makes a Scripts project on that day; a planned one moves to
// another day from its sheet or by dragging; an idea from the tray gets a day by
// dragging; the rhythm is saved; a phone gets the agenda; the plan downloads as a
// calendar file. The checker is answered here (lib/scriptsApi and the feeds mocked).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, within, waitFor } from '@testing-library/react'
import { renderWithProviders, toastMessages } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
const api = vi.hoisted(() => ({}))
vi.mock('../../../src/lib/scriptsApi', () => ({
  listScripts: (...a) => api.listScripts(...a),
  createScript: (...a) => api.createScript(...a),
  patchScript: (...a) => api.patchScript(...a),
  getPlan: (...a) => api.getPlan(...a),
  putPlan: (...a) => api.putPlan(...a),
  scriptsAccount: (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null),
}))
vi.mock('../../../src/utils/scheduledPosts', () => ({ fetchScheduledPosts: (...a) => api.fetchScheduledPosts(...a) }))
vi.mock('../../../src/lib/premieres', () => ({ fetchUpcomingPremieres: (...a) => api.fetchUpcomingPremieres(...a) }))
vi.mock('../../../src/hive-api/hiveApi', () => ({ fetchUserShortsList: (...a) => api.fetchUserShortsList(...a) }))
const media = vi.hoisted(() => ({ phone: false }))
window.matchMedia = (q) => ({ matches: media.phone && q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} })

const { useAppStore } = await import('../../../src/lib/store')
const { toast } = await import('sonner')
const { default: ContentPlan } = await import('../../../src/page/Plan/ContentPlan.jsx')
const { default: axios } = await import('axios')

const summary = (extra) => ({
  id: 'p1', owner: 'badadib', role: 'owner', title: 'Why bees dance', stage: 'script', kind: 'video', color: '',
  tags: [], updatedAt: '2027-01-10T10:00:00Z', createdAt: '2027-01-01T10:00:00Z', planDate: '', planTime: '', ...extra,
})
const at = (d, h = 9, m = 0) => new Date(2027, 0, d, h, m).toISOString()
const dataTransfer = () => {
  const store = {}
  return { setData: (k, v) => { store[k] = v }, getData: (k) => store[k] || '', effectAllowed: '', dropEffect: '', types: [] }
}
// A month cell by its day's name ("Wednesday, January 13" in English).
const cell = (name) => screen.getByRole('gridcell', { name })

let openLoginModal
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2027, 0, 13, 10, 0)) // Wednesday 2027-01-13
  media.phone = false
  localStorage.clear()
  openLoginModal = vi.fn()
  useAppStore.setState({ user: 'badadib', authenticated: true, incubationHandle: null })
  api.listScripts = vi.fn(async () => ({
    mine: [
      summary({ planDate: '2027-01-13', planTime: '18:00' }),
      summary({ id: 'p2', title: 'Honey at home', stage: 'idea', kind: 'short' }),
      summary({ id: 'p3', title: 'Old idea', stage: 'dropped' }),
    ],
    shared: [summary({ id: 'p9', owner: 'alice', role: 'view', title: 'Alice plans a trip', planDate: '2027-01-20' })],
  }))
  api.createScript = vi.fn(async (user, body) => ({ ...summary({ id: 'new1', stage: 'idea' }), ...body }))
  api.patchScript = vi.fn(async () => ({}))
  api.getPlan = vi.fn(async () => ({ plan: { cadence: { video: 2, short: 1, audio: 0, live: 0 }, weekStart: 1, updatedAt: null } }))
  api.putPlan = vi.fn(async (user, body) => ({ plan: { ...body, updatedAt: '2027-01-13T10:00:00Z' } }))
  api.fetchScheduledPosts = vi.fn(async () => [{ id: 's1', permlink: 'tomorrow', owner: 'badadib', title: 'Scheduled snap', scheduledOn: at(14), kind: 'short' }])
  api.fetchUpcomingPremieres = vi.fn(async () => ({ premieres: [] }))
  api.axiosGet = vi.spyOn(axios, 'get').mockImplementation(async () => ({ data: { data: { videos: [{ owner: 'badadib', permlink: 'v1', title: 'Went out', created_at: at(5, 12) }] } } }))
  api.fetchUserShortsList = vi.fn(async () => ({ shorts: [] }))
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const mount = () => renderWithProviders(<ContentPlan openLoginModal={openLoginModal} />, { route: '/plan' })

describe('Content plan: signed out', () => {
  it('asks for a log in and loads nothing', async () => {
    useAppStore.setState({ user: null, authenticated: false })
    const { user } = mount()
    expect(screen.getByRole('heading', { name: 'Content plan', level: 1 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(openLoginModal).toHaveBeenCalledWith('login')
    expect(api.listScripts).not.toHaveBeenCalled()
    expect(api.fetchScheduledPosts).not.toHaveBeenCalled()
  })
})

describe('Content plan: the month', () => {
  it('shows planned projects, scheduled posts and what went out on their days', async () => {
    mount()
    expect(await within(cell('Wednesday, January 13')).findByRole('button', { name: /Planned: Why bees dance/ })).toBeInTheDocument()
    expect(await within(cell('Thursday, January 14')).findByRole('link', { name: /Scheduled: Scheduled snap/ })).toHaveAttribute('href', '/draft?show=scheduled')
    expect(within(cell('Tuesday, January 5')).getByRole('link', { name: /Published: Went out/ })).toHaveAttribute('href', '/watch?v=badadib/v1')
    // A project shared to view is on the calendar, but nothing to drag.
    expect(within(cell('Wednesday, January 20')).getByRole('button', { name: /Alice plans a trip/ })).toHaveAttribute('draggable', 'false')
    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
    expect(api.axiosGet.mock.calls[0][1].params).toMatchObject({ username: 'badadib', status: 'published' })
  })

  it('moves between months and back to today', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByRole('heading', { name: 'February 2027' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeInTheDocument()
  })

  it('shows this week\'s rhythm against what is planned and scheduled', async () => {
    mount()
    const bar = await screen.findByText('This week')
    const row = bar.closest('.plan-rhythm')
    await waitFor(() => expect(within(row).getByLabelText('Short: 1 of 1 this week')).toBeInTheDocument())
    expect(within(row).getByLabelText('Video: 1 of 2 this week')).toBeInTheDocument()
  })

  it('a rhythm alone marks the plan as used on this device (for the Home strip)', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [], shared: [] }))
    mount()
    await screen.findByLabelText('Video: 0 of 2 this week')
    expect(localStorage.getItem('3speak_plan_used')).toBe('1')
  })

  it('offers to set a rhythm when there is none, and saves it', async () => {
    api.getPlan = vi.fn(async () => ({ plan: { cadence: { video: 0, short: 0, audio: 0, live: 0 }, weekStart: 1, updatedAt: null } }))
    api.listScripts = vi.fn(async () => ({ mine: [], shared: [] }))
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Set your rhythm' }))
    expect(localStorage.getItem('3speak_plan_used')).toBeNull()
    const sheet = screen.getByRole('dialog', { name: 'Your posting rhythm' })
    await user.click(within(sheet).getByRole('button', { name: 'More: Short' }))
    await user.click(within(sheet).getByRole('button', { name: 'More: Short' }))
    await user.click(within(sheet).getByRole('tab', { name: 'Sunday' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save rhythm' }))
    expect(api.putPlan).toHaveBeenCalledWith('badadib', {
      cadence: { video: 0, short: 2, audio: 0, live: 0 }, period: { video: 'week', short: 'week', audio: 'week', live: 'week' }, weekStart: 0,
    })
    expect(toastMessages(toast.success)).toContain('Rhythm saved')
    expect(localStorage.getItem('3speak_plan_used')).toBe('1')
  })

  it('a kind can count per month: this month on top, and what the month still needs under the grid', async () => {
    api.getPlan = vi.fn(async () => ({ plan: {
      cadence: { video: 4, short: 1, audio: 0, live: 0 }, period: { video: 'month', short: 'week', audio: 'week', live: 'week' }, weekStart: 1, updatedAt: null,
    } }))
    const { user } = mount()
    // January: the video that went out on the 5th and the one planned for the 13th (Alice's is hers).
    expect(await screen.findByLabelText('Video: 2 of 4 this month')).toBeInTheDocument()
    expect(screen.getByLabelText('Short: 1 of 1 this week')).toBeInTheDocument()
    const grid = screen.getByRole('grid')
    expect(within(grid).getByText('Still open in January:')).toBeInTheDocument()
    expect(within(grid).getByText('Video: 2 more')).toBeInTheDocument()
    // The weeks do not count videos any more.
    expect(within(grid).queryByText('Video: 1 more')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Change rhythm' }))
    const sheet = screen.getByRole('dialog', { name: 'Your posting rhythm' })
    expect(within(sheet).getByText('Videos a month')).toBeInTheDocument()
    // Shorts per month, then up to 30 (a week stops at 21).
    await user.click(within(within(sheet).getByRole('tablist', { name: 'Short: per week or per month' })).getByRole('tab', { name: 'Per month' }))
    expect(within(sheet).getByText('Shorts a month')).toBeInTheDocument()
    for (let i = 0; i < 29; i += 1) await user.click(within(sheet).getByRole('button', { name: 'More: Short' }))
    // Back to a week keeps the count within a week's.
    await user.click(within(within(sheet).getByRole('tablist', { name: 'Video: per week or per month' })).getByRole('tab', { name: 'Per week' }))
    await user.click(within(sheet).getByRole('button', { name: 'Save rhythm' }))
    expect(api.putPlan).toHaveBeenCalledWith('badadib', {
      cadence: { video: 4, short: 30, audio: 0, live: 0 }, period: { video: 'week', short: 'month', audio: 'week', live: 'week' }, weekStart: 1,
    })
  })

  it('a month holds up to 60, and going back to a week cuts the count to 21', async () => {
    api.getPlan = vi.fn(async () => ({ plan: {
      cadence: { video: 50, short: 0, audio: 0, live: 0 }, period: { video: 'month', short: 'week', audio: 'week', live: 'week' }, weekStart: 1, updatedAt: null,
    } }))
    const { user } = mount()
    await screen.findByLabelText('Video: 2 of 50 this month')
    await user.click(screen.getByRole('button', { name: 'Change rhythm' }))
    const sheet = screen.getByRole('dialog', { name: 'Your posting rhythm' })
    await user.click(within(within(sheet).getByRole('tablist', { name: 'Video: per week or per month' })).getByRole('tab', { name: 'Per week' }))
    expect(within(sheet).getByText('Videos a week')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'More: Video' })).toBeDisabled()
    await user.click(within(sheet).getByRole('button', { name: 'Save rhythm' }))
    expect(api.putPlan.mock.calls[0][1].cadence.video).toBe(21)
  })
})

describe('Content plan: planning', () => {
  it('plans something new as a Scripts project on that day', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Plan something' }))
    const sheet = screen.getByRole('dialog', { name: 'Plan something' })
    await user.type(within(sheet).getByLabelText('Title'), 'Bee hotel build')
    await user.click(within(sheet).getByRole('tab', { name: 'Short' }))
    await user.click(within(sheet).getByRole('button', { name: 'Add to plan' }))
    expect(api.createScript).toHaveBeenCalledWith('badadib', { title: 'Bee hotel build', stage: 'idea', kind: 'short', planDate: '2027-01-13', planTime: '' })
    expect(await within(cell('Wednesday, January 13')).findByRole('button', { name: /Planned: Bee hotel build/ })).toBeInTheDocument()
  })

  it('moves a planned one from its sheet, and takes it off the plan', async () => {
    const { user } = mount()
    await user.click(await within(cell('Wednesday, January 13')).findByRole('button', { name: /Planned: Why bees dance/ }))
    let sheet = screen.getByRole('dialog')
    fireEvent.change(within(sheet).getByLabelText('Day'), { target: { value: '2027-01-15' } })
    await user.click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(api.patchScript).toHaveBeenCalledWith('badadib', 'p1', { planDate: '2027-01-15' })
    expect(await within(cell('Friday, January 15')).findByRole('button', { name: /Why bees dance/ })).toBeInTheDocument()

    await user.click(within(cell('Friday, January 15')).getByRole('button', { name: /Why bees dance/ }))
    sheet = screen.getByRole('dialog')
    await user.click(within(sheet).getByRole('button', { name: 'Remove from plan' }))
    expect(api.patchScript).toHaveBeenLastCalledWith('badadib', 'p1', { planDate: '', planTime: '' })
    await waitFor(() => expect(within(cell('Friday, January 15')).queryByRole('button', { name: /Why bees dance/ })).not.toBeInTheDocument())
    // Back in the tray, with the ideas that have no day.
    expect(within(screen.getByRole('complementary', { name: 'Not planned yet' })).getByText('Why bees dance')).toBeInTheDocument()
  })

  it('gives an idea from the tray a day by dragging it there', async () => {
    mount()
    const tray = await screen.findByRole('complementary', { name: 'Not planned yet' })
    expect(within(tray).queryByText('Old idea')).not.toBeInTheDocument()
    const item = within(tray).getByText('Honey at home').closest('[draggable]')
    const dt = dataTransfer()
    fireEvent.dragStart(item, { dataTransfer: dt })
    const target = cell('Tuesday, January 19')
    fireEvent.dragOver(target, { dataTransfer: dt })
    fireEvent.drop(target, { dataTransfer: dt })
    expect(api.patchScript).toHaveBeenCalledWith('badadib', 'p2', { planDate: '2027-01-19', planTime: '' })
    expect(await within(cell('Tuesday, January 19')).findByRole('button', { name: /Honey at home/ })).toBeInTheDocument()
  })

  it('puts a failed move back and says so', async () => {
    api.patchScript = vi.fn(async () => { throw new Error('nope') })
    mount()
    const chip = await within(cell('Wednesday, January 13')).findByRole('button', { name: /Why bees dance/ })
    const dt = dataTransfer()
    fireEvent.dragStart(chip, { dataTransfer: dt })
    fireEvent.drop(cell('Thursday, January 21'), { dataTransfer: dt })
    await waitFor(() => expect(toastMessages(toast.error)).toContain('That could not be moved. Try again.'))
    expect(within(cell('Wednesday, January 13')).getByRole('button', { name: /Why bees dance/ })).toBeInTheDocument()
  })
})

describe('Content plan: phone and export', () => {
  it('a phone gets the agenda of the month', async () => {
    media.phone = true
    mount()
    const today = await screen.findByRole('region', { name: 'Wednesday, January 13' })
    expect(within(today).getByText('Today')).toBeInTheDocument()
    expect(within(today).getByRole('button', { name: /Why bees dance/ })).toBeInTheDocument()
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
  })

  it('downloads the plan as a calendar file', async () => {
    const created = []
    URL.createObjectURL = vi.fn((blob) => { created.push(blob); return 'blob:plan' })
    URL.revokeObjectURL = vi.fn()
    const { user } = mount()
    await within(cell('Wednesday, January 13')).findByRole('button', { name: /Why bees dance/ })
    await user.click(screen.getByRole('button', { name: 'Add to my calendar' }))
    expect(created).toHaveLength(1)
    const text = await created[0].text()
    expect(text).toContain('SUMMARY:Why bees dance')
    expect(text).toContain('DTSTART:20270113T180000')
    expect(toastMessages(toast.success)).toContain('Calendar file downloaded. Open it to add your plan to your calendar app.')
  })
})
