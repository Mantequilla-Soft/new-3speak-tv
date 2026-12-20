// @vitest-environment jsdom
// The wallet page's per-coin action menus (src/page/Wallet.jsx with
// components/Wallet/CoinActionsMenu): each coin carries its own actions (HIVE:
// Power up, Savings; HP: Power down, Delegate, Curation; HBD: Savings, Convert;
// savings: Withdraw) instead of a separate row of buttons. Send and Receive are
// buttons on the HIVE and HBD tiles (owner 2026-12-20), not in the menus and
// not in a row beside the total any more. Only your own wallet gets the
// value-moving ones. Nothing is broadcast.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import i18n from '../../../src/i18n'
import { renderWithProviders, stubMatchMedia } from '../components/_render.jsx'

const account = {
  balance: '1.000 HIVE', hbd_balance: '1.000 HBD', savings_balance: '0.000 HIVE', savings_hbd_balance: '2.000 HBD',
  vesting_shares: '2000.000000 VESTS', reward_hive_balance: '0.000 HIVE', reward_hbd_balance: '0.000 HBD',
  reward_vesting_hive: '0.000 HIVE', reward_vesting_balance: '0.000000 VESTS',
}
const dgp = { total_vesting_fund_hive: '1000.000 HIVE', total_vesting_shares: '2000000.000000 VESTS' }
const client = {
  database: { getAccounts: vi.fn(async () => [account]), getDynamicGlobalProperties: vi.fn(async () => dgp) },
  call: vi.fn(async () => ({ latest: '0.3' })),
}

const m = vi.hoisted(() => ({ transfer: null, op: null, receive: null }))
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveClient: () => client }))
vi.mock('../../../src/utils/rcCheck', () => ({ getRcStatus: vi.fn(async () => null), estimatePostRcCost: vi.fn(async () => 0) }))
vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule({ KeyTypes: { Active: 'active', Posting: 'posting' } }))
vi.mock('../../../src/lib/store', () => {
  const s = { user: 'alice' }
  return { useAppStore: (sel) => (sel ? sel(s) : s) }
})
vi.mock('../../../src/components/Wallet/TrxHistory', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/TransferModal', () => ({ default: (p) => { m.transfer = p; return null } }))
vi.mock('../../../src/components/Wallet/WalletOpModal', () => ({ default: (p) => { m.op = p; return <div data-testid="op">{p.mode}</div> } }))
vi.mock('../../../src/components/Wallet/channelPoints', async (orig) => ({
  ...(await orig()),
  usePointsInfo: () => null,
  usePointsInfoStatus: () => ({ info: null, loading: false }),
  usePointsAwardsConfig: () => null,
}))
vi.mock('../../../src/components/Wallet/PointsTile', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/PointsQuests', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/PointsDouble', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/ProPlansPanel', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/ShareEarningsTile', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/HelperScoreCard', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/ReceiveDialog', () => ({ default: (p) => { m.receive = p.open ? p.coin : null; return null } }))
vi.mock('../../../src/components/Wallet/WalletPending', () => ({ default: () => null, pendingCount: () => 0 }))
vi.mock('../../../src/lib/walletOps', () => ({ loadWalletState: vi.fn(async () => ({ hive: 1 })) }))

const { default: Wallet } = await import('../../../src/page/Wallet.jsx')

const menuItems = () => screen.getAllByRole('menuitem').map((el) => el.lastElementChild.textContent)
const openMenu = async (user, coin) => user.click(screen.getByRole('button', { name: `${coin} actions` }))
const tileButton = (coin, name) => within(screen.getByRole('group', { name: coin })).getByRole('button', { name })

describe('Wallet page: each coin has its own action menu', () => {
  beforeEach(async () => {
    m.transfer = null
    m.op = null
    m.receive = null
    stubMatchMedia(false)
    await i18n.changeLanguage('en')
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('no separate row of wallet operations any more', async () => {
    renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await screen.findByRole('button', { name: 'HIVE actions' })
    expect(screen.queryByRole('region', { name: 'Manage your funds' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Power up' })).not.toBeInTheDocument()
    // Nor Send / Receive / Pro beside the total: Send and Receive are only on the tiles.
    expect(screen.queryByRole('button', { name: 'Pro' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Send' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Receive' })).toHaveLength(2)
  })

  it('HIVE and HBD tiles: Send opens the Send window on that coin, Receive the Receive window', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await screen.findByRole('group', { name: 'HIVE' })
    await user.click(tileButton('HIVE', 'Send'))
    await waitFor(() => expect(m.transfer?.selectedCoin?.name).toBe('HIVE'))
    await user.click(tileButton('HBD', 'Receive'))
    expect(m.receive).toBe('HBD')
    await user.click(tileButton('HIVE', 'Receive'))
    expect(m.receive).toBe('HIVE')
    // Hive Power and savings move by their own operations, not Send.
    expect(screen.queryByRole('group', { name: 'Hive Power' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'HBD savings' })).not.toBeInTheDocument()
  })

  it('HIVE: Power up, Savings (a HIVE deposit)', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await openMenu(user, 'HIVE')
    expect(menuItems()).toEqual(['Power up', 'Savings'])
    await user.click(screen.getByRole('menuitem', { name: 'Savings' }))
    expect(await screen.findByTestId('op')).toHaveTextContent('savings')
    expect(m.op).toMatchObject({ mode: 'savings', coin: 'HIVE', sub: 'deposit', user: 'alice' })
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
  })

  it("HBD: the tile's Send opens the Send window on HBD; Convert starts from HBD", async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await user.click(await screen.findByRole('button', { name: 'HBD actions' }))
    expect(menuItems()).toEqual(['Savings', 'Convert'])
    await user.click(tileButton('HBD', 'Send'))
    await waitFor(() => expect(m.transfer?.selectedCoin?.name).toBe('HBD'))
    await openMenu(user, 'HBD')
    await user.click(screen.getByRole('menuitem', { name: 'Convert' }))
    expect(m.op).toMatchObject({ mode: 'convert', sub: 'hbd' })
  })

  it('Hive Power: Power down, Delegate, and the curator page', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await openMenu(user, 'Hive Power')
    expect(menuItems()).toEqual(['Power down', 'Delegate', 'Curation'])
    expect(screen.getByRole('menuitem', { name: 'Curation' })).toHaveAttribute('href', '/curation/alice')
    await user.click(screen.getByRole('menuitem', { name: 'Delegate' }))
    expect(m.op).toMatchObject({ mode: 'delegate' })
  })

  it('savings: Withdraw', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await openMenu(user, 'HBD savings')
    expect(menuItems()).toEqual(['Withdraw'])
    await user.click(screen.getByRole('menuitem', { name: 'Withdraw' }))
    expect(m.op).toMatchObject({ mode: 'savings', coin: 'HBD', sub: 'withdraw' })
  })

  it("someone else's wallet: no sending or operations, only their curator page", async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/bob', path: '/wallet/:user' })
    await openMenu(user, 'Hive Power')
    expect(menuItems()).toEqual(['Curation'])
    expect(screen.getByRole('menuitem', { name: 'Curation' })).toHaveAttribute('href', '/curation/bob')
    for (const coin of ['HIVE', 'HBD', 'HBD savings']) {
      expect(screen.queryByRole('button', { name: `${coin} actions` })).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Receive' })).not.toBeInTheDocument()
  })

  it('a phone: a tap on the coin row opens its actions in a bottom sheet', async () => {
    stubMatchMedia((q) => q.includes('max-width: 767px'))
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await screen.findByRole('button', { name: 'HIVE actions' })
    await user.click(screen.getByText('HIVE', { selector: 'b' }))
    const sheet = await screen.findByRole('dialog', { name: 'HIVE' })
    expect(within(sheet).getAllByRole('menuitem').map((el) => el.lastElementChild.textContent)).toEqual(['Power up', 'Savings'])
    await user.click(within(sheet).getByRole('menuitem', { name: 'Power up' }))
    expect(m.op).toMatchObject({ mode: 'powerUp' })
  })

  it("a phone: the tile's Send opens Send, not the row's sheet", async () => {
    stubMatchMedia((q) => q.includes('max-width: 767px'))
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await screen.findByRole('group', { name: 'HIVE' })
    await user.click(tileButton('HIVE', 'Send'))
    await waitFor(() => expect(m.transfer?.selectedCoin?.name).toBe('HIVE'))
    expect(screen.queryByRole('dialog', { name: 'HIVE' })).not.toBeInTheDocument()
  })
})
