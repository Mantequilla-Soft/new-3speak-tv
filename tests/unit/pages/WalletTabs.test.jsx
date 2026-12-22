// @vitest-environment jsdom
// The wallet page's two tabs (src/page/Wallet.jsx, owner 2026-12-20): General
// (the coins with Earn beside them, the weekly quests with the helper score on
// their right, the points under them and 3Speak Pro; no resource credits card) and Activity (the history and the 30-day
// earnings). ?tab=activity
// opens Activity; both stay mounted, the other one hidden. Nothing is broadcast.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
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

const m = vi.hoisted(() => ({ filter: null, points: { info: { balance: 590 }, loading: false } }))
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveClient: () => client }))
vi.mock('../../../src/utils/rcCheck', () => ({ getRcStatus: vi.fn(async () => null), estimatePostRcCost: vi.fn(async () => 0) }))
vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule({ KeyTypes: { Active: 'active', Posting: 'posting' } }))
vi.mock('../../../src/lib/store', () => {
  const s = { user: 'alice' }
  return { useAppStore: (sel) => (sel ? sel(s) : s) }
})
vi.mock('../../../src/utils/config', async (orig) => ({ ...(await orig()), ENABLE_SUBS: true }))
vi.mock('../../../src/components/Wallet/TrxHistory', () => ({ default: (p) => { m.filter = p.filter; return <section data-testid="activity-list" /> } }))
vi.mock('../../../src/components/Wallet/TransferModal', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/WalletOpModal', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/channelPoints', async (orig) => ({
  ...(await orig()),
  usePointsInfo: () => ({ balance: 590 }),
  usePointsInfoStatus: () => m.points,
  usePointsAwardsConfig: () => null,
}))
vi.mock('../../../src/components/Wallet/PointsTile', () => ({ default: (p) => <button type="button" data-testid="points-tile" onClick={p.onShowHistory}>Points history</button> }))
vi.mock('../../../src/components/Wallet/PointsQuests', () => ({ default: (p) => <div data-testid="quests" data-pending={String(!!p.pending)} /> }))
vi.mock('../../../src/components/Wallet/PointsDouble', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/ProPlansPanel', () => ({ default: () => <div data-testid="pro-panel" /> }))
vi.mock('../../../src/components/Wallet/ShareEarningsTile', () => ({ default: () => <a href="/share-earn" data-testid="earn">Earn</a> }))
vi.mock('../../../src/components/Wallet/HelperScoreCard', () => ({ default: (p) => <section data-testid="helper" data-user={p.user} /> }))
vi.mock('../../../src/components/Wallet/ReceiveDialog', () => ({ default: () => null }))
vi.mock('../../../src/components/Wallet/WalletPending', () => ({ default: () => null, pendingCount: () => 0 }))
vi.mock('../../../src/lib/walletOps', () => ({ loadWalletState: vi.fn(async () => ({ hive: 1 })) }))

const { default: Wallet } = await import('../../../src/page/Wallet.jsx')

// By its label: a hidden panel is out of the accessibility tree.
const panel = (name) => document.querySelector(`[role="tabpanel"][aria-label="${name}"]`)
const location = () => screen.getByTestId('location').textContent

describe('Wallet page: General and Activity tabs', () => {
  beforeEach(async () => {
    stubMatchMedia(false)
    // jsdom does not scroll.
    Element.prototype.scrollIntoView = vi.fn()
    m.points = { info: { balance: 590 }, loading: false }
    await i18n.changeLanguage('en')
  })

  it('opens on General: one column of coins with Earn, quests with the helper score, points and Pro last; Activity hidden', async () => {
    renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    expect(await screen.findByRole('tab', { name: /General/ })).toHaveAttribute('aria-selected', 'true')
    const general = panel('General')
    expect(general).not.toHaveAttribute('hidden')
    const assets = screen.getByRole('region', { name: 'Assets' })
    expect(general).toContainElement(assets)
    // Earn sits in the same row as the coins.
    const top = assets.parentElement
    expect(top).toHaveClass('wallet-v2__top', 'has-earn')
    expect(top).toContainElement(screen.getByTestId('earn'))
    // Then the quests, and the points under them, in the main column.
    const quests = screen.getByTestId('quests')
    const points = screen.getByTestId('points-tile')
    expect(quests.closest('.wallet-v2__main')).toBe(points.closest('.wallet-v2__main'))
    expect(quests.compareDocumentPosition(points) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(top.compareDocumentPosition(quests) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // No resource credits card any more.
    expect(screen.queryByText('Resource credits')).toBeNull()
    // Pro last, in the same single column, under the points.
    expect(general).toHaveClass('is-single')
    expect(general.querySelector('.wallet-v2__right')).toBeNull()
    const pro = screen.getByTestId('pro-panel').closest('#pro')
    expect(pro.closest('.wallet-v2__main')).toBe(points.closest('.wallet-v2__main'))
    expect(points.compareDocumentPosition(pro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The helper score on the right of the quests, in their row, above the points.
    const helper = screen.getByTestId('helper')
    expect(helper).toHaveAttribute('data-user', 'alice')
    const row = quests.closest('.wallet-v2__quests-row')
    expect(row).toContainElement(helper)
    expect(row.parentElement).toBe(points.closest('.wallet-v2__main'))
    expect(quests.compareDocumentPosition(helper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(helper.compareDocumentPosition(points) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(panel('Activity')).toHaveAttribute('hidden')
    // Still mounted, so the earnings chart gets its numbers.
    expect(panel('Activity')).toContainElement(screen.getByTestId('activity-list'))
    expect(panel('Activity')).toHaveTextContent('Earnings, 30 days')
  })

  it('keeps the quests in their half of the row while the points are still read', async () => {
    m.points = { info: null, loading: true }
    renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    const quests = await screen.findByTestId('quests')
    expect(quests).toHaveAttribute('data-pending', 'true')
    expect(quests.closest('.wallet-v2__quests-row')).toContainElement(screen.getByTestId('helper'))
  })

  it('no quests at all when this server has no points', async () => {
    m.points = { info: null, loading: false }
    renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    expect(await screen.findByTestId('helper')).toBeInTheDocument()
    expect(screen.queryByTestId('quests')).toBeNull()
  })

  it("someone else's wallet has no helper score", async () => {
    renderWithProviders(<Wallet />, { route: '/wallet/bob', path: '/wallet/:user' })
    expect(await screen.findByRole('tab', { name: /General/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByTestId('helper')).toBeNull()
  })

  it('Activity shows the history and puts ?tab=activity in the address', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await user.click(await screen.findByRole('tab', { name: /Activity/ }))
    expect(panel('Activity')).not.toHaveAttribute('hidden')
    expect(panel('General')).toHaveAttribute('hidden')
    expect(location()).toBe('/wallet/alice?tab=activity')
    await user.click(screen.getByRole('tab', { name: /General/ }))
    expect(location()).toBe('/wallet/alice')
  })

  it('?tab=activity opens on Activity', async () => {
    renderWithProviders(<Wallet />, { route: '/wallet/alice?tab=activity', path: '/wallet/:user' })
    expect(await screen.findByRole('tab', { name: /Activity/ })).toHaveAttribute('aria-selected', 'true')
    expect(panel('General')).toHaveAttribute('hidden')
  })

  it("the points tile's history opens Activity on the Points filter", async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await user.click(await screen.findByTestId('points-tile'))
    expect(screen.getByRole('tab', { name: /Activity/ })).toHaveAttribute('aria-selected', 'true')
    expect(m.filter).toBe('points')
  })

  it('the clock in the top bar opens Activity', async () => {
    const { user } = renderWithProviders(<Wallet />, { route: '/wallet/alice', path: '/wallet/:user' })
    await user.click(await screen.findByRole('button', { name: 'Activity' }))
    expect(screen.getByRole('tab', { name: /Activity/ })).toHaveAttribute('aria-selected', 'true')
    expect(location()).toBe('/wallet/alice?tab=activity')
  })
})
