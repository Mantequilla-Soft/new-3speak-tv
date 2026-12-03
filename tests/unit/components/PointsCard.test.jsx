// @vitest-environment jsdom
// Wallet > Channel points: the points tile's info line (components/Wallet/
// PointsTile.jsx: kept until, the 3SP line, Points history), its info from the live server (usePointsInfo, nothing when that server has no
// points routes), and the movements in the Activity list's Points filter
// (TrxHistory + PointsHistory), "Show more" paging back.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, fireEvent, waitFor, renderHook } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/utils/hangoutsEndpoints', () => ({ defaultEndpoint: () => ({ api: 'https://live.test' }) }))
const history = vi.fn(async () => [])
// The rest of the module stays real: the points tile's shop reaches the wallet
// signer (hive-api/aioha), which reads the node helpers at load.
vi.mock('../../../src/utils/hiveNode', async (orig) => ({
  ...(await orig()),
  getHiveClient: () => ({ database: { getAccountHistory: history, getDynamicGlobalProperties: vi.fn() } }),
}))
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { default: TrxHistory } = await import('../../../src/components/Wallet/TrxHistory.jsx')
const { usePointsInfo, usePointsInfoStatus, REFOCUS_MIN_MS } = await import('../../../src/components/Wallet/channelPoints.js')

const info = {
  account: 'badadib', balance: 4250, expiresAt: '2027-02-16T00:00:00.000Z', start: 1000, ttlDays: 90,
  earn: { watchPerMin: 10, chatPerWord: 1, streamPerMin: 100, raid: 500, battle: 500, boostMax: 2000 }, boostMin: 2500,
}
const row = (id, delta, kind, extra = {}) => ({ id, delta, kind, at: '2026-11-18T10:00:00.000Z', tx: null, ...extra })

let calls
beforeEach(() => {
  calls = []
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    calls.push(url)
    if (url.endsWith('/users/badadib/points')) return { ok: true, json: async () => info }
    if (url.includes('/points/history') && url.includes('before=')) {
      return { ok: true, json: async () => ({ items: [row('c', -2500, 'spend'), row('d', -700, 'expire')], next: null }) }
    }
    if (url.includes('/points/history')) {
      return { ok: true, json: async () => ({ items: [row('a', 100, 'watch', { tx: 'abc123' }), row('b', 500, 'raid', { ref: 'fan2' }), row('e', 100, 'remix', { ref: 'bob/some-video' }), row('f', 1, 'login'), row('g', 100, 'rank', { ref: '2026-11:streams' })], next: 1795000000000 }) }
    }
    return { ok: false, json: async () => ({}) }
  }))
})
afterEach(() => vi.unstubAllGlobals())

const openTile = (props) => {
  renderWithProviders(<PointsTile own {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /What you can do with your points/ }))
}

describe('the points tile: what the old points card said', () => {
  it('shows the balance, how long it is kept, Spend and Earn tabs', () => {
    openTile({ info })
    expect(screen.getByText('4,250')).toBeTruthy()
    expect(screen.getByText(/Kept until/)).toBeTruthy()
    expect(screen.getByRole('tab', { name: /^Spend/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: /^Earn/ })).toBeTruthy()
    expect(screen.queryByText('Watched streams')).toBeNull()
  })

  it('no expiry date and no "everyone starts with" line when nothing expires (new accounts start at 0)', () => {
    openTile({ info: { ...info, balance: 0, start: 0, expiresAt: null } })
    expect(screen.queryByText(/Kept until/)).toBeNull()
    expect(screen.queryByText(/starts with/i)).toBeNull()
    expect(screen.getByText(/Earned on 3Speak/)).toBeTruthy()
  })

  it('its Points history button opens the movements', () => {
    const onShowHistory = vi.fn()
    openTile({ info, onShowHistory })
    fireEvent.click(screen.getByRole('button', { name: 'Points history' }))
    expect(onShowHistory).toHaveBeenCalled()
  })

  it('lists the award earnings and the 3SP on Magi when the server has them', () => {
    const token = { contract: 'vsc1x', netId: 'vsc-mainnet', symbol: '3SP', onChain: 3000, unminted: 250 }
    const earn = { ...info.earn, login: 1, rank: 100, remix: 100, remixPerDay: 3 }
    openTile({ info: { ...info, earn, token } })
    expect(screen.getByText(/3,000 of them are on Magi as 3SP\./)).toBeTruthy()
    expect(screen.getByText(/250 more arrive within the hour\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /^Earn/ }))
    expect(screen.getByText('Signing in, once a day')).toBeTruthy()
    expect(screen.getByText('1 a day')).toBeTruthy()
  })

  it('no award rows or 3SP line from an older server', () => {
    openTile({ info })
    expect(screen.queryByText(/on Magi/)).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: /^Earn/ }))
    expect(screen.queryByText('Signing in, once a day')).toBeNull()
  })
})

describe('usePointsInfo', () => {
  it('reads the balance from the live server', async () => {
    const { result } = renderHook(() => usePointsInfo('badadib'))
    await waitFor(() => expect(result.current?.balance).toBe(4250))
  })

  it('stays null when the server has no points', async () => {
    const { result } = renderHook(() => usePointsInfo('nobody'))
    await waitFor(() => expect(calls.length).toBeGreaterThan(0))
    expect(result.current).toBeNull()
  })

  it('with its status: loading until the first read is in, with or without points', async () => {
    const found = renderHook(() => usePointsInfoStatus('badadib'))
    expect(found.result.current).toEqual({ info: null, loading: true })
    await waitFor(() => expect(found.result.current.info?.balance).toBe(4250))
    expect(found.result.current.loading).toBe(false)

    const none = renderHook(() => usePointsInfoStatus('nobody'))
    expect(none.result.current.loading).toBe(true)
    await waitFor(() => expect(none.result.current.loading).toBe(false))
    expect(none.result.current.info).toBeNull()

    expect(renderHook(() => usePointsInfoStatus(null)).result.current).toEqual({ info: null, loading: false })
  })

  it('reads again when the tab is looked at again (3SP bought elsewhere), at most every 30 s', async () => {
    const t0 = Date.now()
    const now = vi.spyOn(Date, 'now').mockReturnValue(t0)
    const reads = () => calls.filter((u) => u.endsWith('/users/badadib/points')).length
    const { result } = renderHook(() => usePointsInfoStatus('badadib'))
    await waitFor(() => expect(result.current.info?.balance).toBe(4250))
    expect(reads()).toBe(1)
    window.dispatchEvent(new Event('focus'))
    expect(reads()).toBe(1) // too soon
    now.mockReturnValue(t0 + REFOCUS_MIN_MS)
    info.balance = 7529
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(result.current.info?.balance).toBe(7529))
    expect(reads()).toBe(2)
    expect(result.current.loading).toBe(false) // no skeleton flash on a re-read
    info.balance = 4250
    now.mockRestore()
  })
})

describe('the points tile while its info loads', () => {
  it('holds the row with a skeleton only while loading', () => {
    const { container, unmount } = renderWithProviders(<PointsTile own info={null} loading />)
    const skel = container.querySelector('.points-tile-skel')
    expect(skel).not.toBeNull()
    expect(skel.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('button')).toBeNull()
    unmount()
    const done = renderWithProviders(<PointsTile own info={null} loading={false} />)
    expect(done.container.querySelector('.points-tile')).toBeNull()
  })
})

describe('Activity > Points', () => {
  it('has no tabs without points info', async () => {
    renderWithProviders(<TrxHistory user="badadib" />)
    expect(await screen.findByText('Nothing here yet')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Sent' })).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Points' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Hive' })).toBeNull()
  })

  it('splits Hive and Points into tabs; the Hive tab keeps its filters', async () => {
    const onFilter = vi.fn()
    renderWithProviders(<TrxHistory user="badadib" points={info} filter="sent" onFilter={onFilter} />)
    expect(screen.getByRole('tab', { name: 'Hive' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'Sent' }).getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('Nothing here yet')).toBeTruthy()
  })

  it('the Points tab has no Hive filters, and Hive goes back to all of them', async () => {
    const onFilter = vi.fn()
    renderWithProviders(<TrxHistory user="badadib" points={info} filter="points" onFilter={onFilter} />)
    expect(screen.getByRole('tab', { name: 'Points' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('tab', { name: 'Sent' })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Hive' }))
    expect(onFilter).toHaveBeenCalledWith('all')
    await screen.findByText('Watched streams')
  })

  it('the Points tab switches the list to the movements', async () => {
    const onFilter = vi.fn()
    renderWithProviders(<TrxHistory user="badadib" points={info} filter="all" onFilter={onFilter} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Points' }))
    expect(onFilter).toHaveBeenCalledWith('points')
  })

  it('lists the movements with their Hive link and pages back with Show more', async () => {
    renderWithProviders(<TrxHistory user="badadib" points={info} filter="points" onFilter={() => {}} />)
    expect(await screen.findByText('Watched streams')).toBeTruthy()
    expect(screen.getByText('Raided @fan2')).toBeTruthy()
    // A remix names the source post's author; login and rank name nobody.
    expect(screen.getByText('Remix or reaction of @bob')).toBeTruthy()
    expect(screen.getByText('Signed in')).toBeTruthy()
    expect(screen.getByText('#1 on a leaderboard')).toBeTruthy()
    expect(screen.getByText('+500')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'on Hive' }).getAttribute('href')).toBe('https://hivehub.dev/tx/abc123')
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByText('Points boost')).toBeTruthy()
    expect(screen.getByText('−2,500')).toBeTruthy()
    expect(screen.getByText('Reset after 90 days without activity')).toBeTruthy()
    expect(calls.some((u) => u.includes('before=1795000000000'))).toBe(true)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull())
  })
})
