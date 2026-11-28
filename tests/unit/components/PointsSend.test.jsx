// @vitest-environment jsdom
// Sending 3Speak Points: the wallet's points row (PointsTile.jsx) gets a send
// button and "Send points to someone" / "Tip a creator with points" in its
// list once the points server says it sends points between accounts (awards
// config `transfer`); the send window (SendPointsDialog.jsx) checks the name and
// the amount, then posts to /points/transfer with the points session
// (lib/pointsTransfer.js) and tells the wallet the balance changed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, fireEvent, waitFor } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/utils/hangoutsEndpoints', () => ({ defaultEndpoint: () => ({ api: 'https://live.test' }) }))
vi.mock('../../../src/hive-api/api', () => ({ isAccountValid: (...a) => m.valid(...a) }))
vi.mock('../../../src/hive-api/aioha', () => ({ broadcastWithAioha: (...a) => m.broadcast(...a) }))
vi.mock('../../../src/context/HangoutContext', () => ({ useHangoutOptional: () => m.hangout }))

const { toast } = await import('sonner')
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { buildSpendRows } = await import('../../../src/components/Wallet/pointsSpend.js')
const { POINTS_CHANGED } = await import('../../../src/utils/pointsApi.js')

const info = (balance) => ({ account: 'badadib', balance, start: 1000, ttlDays: 90, earn: {}, boostMin: 2500 })
let config, posts
beforeEach(() => {
  config = { transfer: { min: 1, max: 10000000 } }
  posts = []
  m.valid = vi.fn(async (name) => name !== 'nobody')
  m.broadcast = vi.fn()
  m.hangout = { pointsLogin: vi.fn(async () => 'tok') }
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (url.endsWith('/points/awards/config')) return { ok: true, json: async () => config }
    if (url.endsWith('/points/promote/quote')) return { ok: false, json: async () => ({}) }
    if (url.endsWith('/points/transfer')) {
      posts.push({ body: JSON.parse(init.body), headers: init.headers })
      return { ok: true, status: 201, json: async () => ({ balance: 5500, to: 'alice', amount: 500 }) }
    }
    return { ok: false, json: async () => ({}) }
  }))
})
afterEach(() => vi.unstubAllGlobals())

const openList = () => fireEvent.click(screen.getByRole('button', { name: /What you can do with your points/ }))

describe('sending points from the wallet', () => {
  it('a send button and two more ways to spend once the server sends points', async () => {
    renderWithProviders(<PointsTile info={info(6000)} own user="badadib" />)
    expect(await screen.findByRole('button', { name: 'Send points' })).toBeTruthy()
    openList()
    const list = screen.getByRole('region', { name: 'What you can do with your points' })
    expect(within(list).getByText('Send points to someone')).toBeTruthy()
    expect(within(list).getByText('Tip a creator with points')).toBeTruthy()
    expect(within(list).getByRole('link', { name: 'Find a video' }).getAttribute('href')).toBe('/')
  })

  it('an older server (no transfer in its config): no send button, no send rows', async () => {
    config = {}
    renderWithProviders(<PointsTile info={info(6000)} own user="badadib" />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    openList()
    expect(screen.queryByRole('button', { name: 'Send points' })).toBeNull()
    expect(screen.queryByText('Send points to someone')).toBeNull()
  })

  it('someone else\'s wallet has no send button', async () => {
    renderWithProviders(<PointsTile info={info(6000)} user="alice" />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('button', { name: 'Send points' })).toBeNull()
  })

  it('checks the name and the amount before sending anything', async () => {
    renderWithProviders(<PointsTile info={info(600)} own user="badadib" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Send points' }))
    const dialog = screen.getByRole('dialog')
    const to = within(dialog).getByLabelText('To (Hive account)')
    const amount = within(dialog).getByLabelText('How many points')
    const send = () => fireEvent.click(within(dialog).getByRole('button', { name: /^Send (\d+ points|points)$/ }))

    fireEvent.change(to, { target: { value: 'No Such' } }); fireEvent.change(amount, { target: { value: '5' } }); send()
    expect(await within(dialog).findByText('Enter a Hive account name.')).toBeTruthy()
    fireEvent.change(to, { target: { value: '@badadib' } }); send()
    expect(await within(dialog).findByText('You cannot send points to yourself.')).toBeTruthy()
    fireEvent.change(to, { target: { value: 'alice' } }); fireEvent.change(amount, { target: { value: '700' } }); send()
    expect(await within(dialog).findByText('You only have 600 points.')).toBeTruthy()
    fireEvent.change(to, { target: { value: 'nobody' } }); fireEvent.change(amount, { target: { value: '5' } }); send()
    expect(await within(dialog).findByText('There is no Hive account @nobody.')).toBeTruthy()
    expect(posts).toEqual([])
  })

  it('sends with the points session, then says so and tells the wallet to read the balance again', async () => {
    const changed = vi.fn()
    window.addEventListener(POINTS_CHANGED, changed)
    renderWithProviders(<PointsTile info={info(6000)} own user="badadib" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Send points' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('To (Hive account)'), { target: { value: '@Alice' } })
    fireEvent.click(within(dialog).getByText('500'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send 500 points' }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].body).toEqual({ to: 'alice', amount: 500 })
    expect(posts[0].headers.Authorization).toBe('Bearer tok')
    expect(m.hangout.pointsLogin).toHaveBeenCalledWith('badadib', { interactive: false })
    await waitFor(() => expect(toastMessages(toast.success)).toContain('Sent 500 points to @alice.'))
    expect(changed).toHaveBeenCalled()
    window.removeEventListener(POINTS_CHANGED, changed)
  })

  it('the "Send points" row opens the same window', async () => {
    renderWithProviders(<PointsTile info={info(6000)} own user="badadib" />)
    await screen.findByRole('button', { name: 'Send points' })
    openList()
    const list = screen.getByRole('region', { name: 'What you can do with your points' })
    fireEvent.click(within(list).getAllByRole('button', { name: 'Send points' })[0])
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('buildSpendRows lists send and tip only with transfers', () => {
    const t = i18n.t.bind(i18n)
    expect(buildSpendRows(t, { balance: 10, boostMin: 2500 }).map((r) => r.key)).toEqual(['boost', 'predict'])
    expect(buildSpendRows(t, { balance: 10, boostMin: 2500, transfers: true }).map((r) => r.key)).toEqual(['boost', 'predict', 'send', 'tip'])
    expect(buildSpendRows(t, { balance: 0, transfers: true }).find((r) => r.key === 'send').missing).toBe(1)
  })
})
