// @vitest-environment jsdom
// "What you can do with your points" in the points row under the wallet's
// balances (PointsTile.jsx + pointsSpend.js): a tap opens every way to spend
// points with its price from the live server, a button where the balance
// covers it, how many are missing where not.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, fireEvent } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/utils/hangoutsEndpoints', () => ({ defaultEndpoint: () => ({ api: 'https://live.test' }) }))
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { buildSpendRows } = await import('../../../src/components/Wallet/pointsSpend.js')
const { readPromoteQuote } = await import('../../../src/components/Wallet/channelPoints.js')

const info = (balance) => ({ account: 'badadib', balance, start: 1000, ttlDays: 90, earn: {}, boostMin: 2500 })
let quote
beforeEach(() => {
  quote = { enabled: true, per24h: 5000, maxDays: 7 }
  vi.stubGlobal('fetch', vi.fn(async (url) => (url.endsWith('/points/promote/quote')
    ? { ok: true, json: async () => quote }
    : { ok: false, json: async () => ({}) })))
})
afterEach(() => vi.unstubAllGlobals())

const SPEND = 'What you can do with your points'
// Open the row, then the spend list it shows.
const region = async () => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(SPEND) }))
  return screen.findByRole('region', { name: 'Channel points' })
}

describe('what you can do with your points', () => {
  it('a button for everything the balance covers', async () => {
    renderWithProviders(<PointsTile info={info(6000)} own />)
    const r = await region()
    // Tiles, one tab per group: live streams first.
    expect(within(r).getByText('from 2,500')).toBeTruthy()
    expect(within(r).getByText('any amount')).toBeTruthy()
    expect(within(r).getAllByRole('link', { name: 'Find a live stream' }).map((a) => a.getAttribute('href'))).toEqual(['/live', '/live'])
    fireEvent.click(await within(r).findByRole('tab', { name: /^Your channel/ }))
    expect(within(r).getByText('Put a video at the top of Discover')).toBeTruthy()
    expect(within(r).getByText('5,000 a day')).toBeTruthy()
    expect(within(r).getByRole('link', { name: 'Pick a video' }).getAttribute('href')).toBe('/profile')
  })

  it('what the balance does not cover says how many points are missing, with no button', async () => {
    renderWithProviders(<PointsTile info={info(2000)} own />)
    const r = await region()
    expect(within(r).getByText('500 more needed')).toBeTruthy()
    // A prediction takes any amount: still a button.
    expect(within(r).getAllByRole('link', { name: 'Find a live stream' })).toHaveLength(1)
    // How far the balance is, as a bar.
    expect(within(r).getByRole('progressbar', { name: '500 more needed' }).getAttribute('aria-valuenow')).toBe('80')
    fireEvent.click(await within(r).findByRole('tab', { name: /^Your channel/ }))
    expect(within(r).getByText('3,000 more needed')).toBeTruthy()
    expect(within(r).queryByRole('link', { name: 'Pick a video' })).toBeNull()
  })

  it('the row shows the balance and opens and closes on a tap', async () => {
    renderWithProviders(<PointsTile info={info(6000)} own />)
    expect(screen.getByText('6,000')).toBeTruthy()
    const row = screen.getByRole('button', { name: new RegExp(SPEND) })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('region', { name: 'Channel points' })).toBeNull()
    fireEvent.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('true')
    expect(await screen.findByRole('region', { name: 'Channel points' })).toBeTruthy()
    fireEvent.click(row)
    expect(screen.queryByRole('region', { name: 'Channel points' })).toBeNull()
  })

  it('someone else\'s wallet shows the balance only, nothing to open', () => {
    renderWithProviders(<PointsTile info={info(6000)} />)
    expect(screen.getByText('6,000')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('draws nothing without points info', () => {
    const { container } = renderWithProviders(<PointsTile info={null} own />)
    expect(container.querySelector('.points-tile')).toBeNull()
  })

  it('without the promote price only the stream spends show', () => {
    const t = i18n.t.bind(i18n)
    expect(buildSpendRows(t, { balance: 100, boostMin: 2500, promote: null }).map((r) => r.key)).toEqual(['boost', 'predict'])
    expect(buildSpendRows(t, { balance: 100 }).map((r) => r.key)).toEqual(['predict'])
    expect(readPromoteQuote({ enabled: false, per24h: 5000 })).toBeNull()
    expect(readPromoteQuote({ enabled: true, per24h: 5000 })).toEqual({ per24h: 5000, maxDays: 7 })
  })
})
