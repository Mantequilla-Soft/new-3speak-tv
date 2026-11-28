// @vitest-environment jsdom
// Wallet > Activity > In progress (components/Wallet/WalletPending.jsx in a tab
// of TrxHistory): the running power down, savings withdrawals, conversions and
// delegations as rows, the undo buttons on your own wallet only, and the count
// on the tab.
import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const broadcast = vi.fn(async () => ({ success: true }))
vi.mock('../../../src/hive-api/aioha', () => ({ broadcastWithAioha: (...a) => broadcast(...a), KeyTypes: { Active: 'active', Posting: 'posting' } }))
vi.mock('../../../src/utils/hiveNode', () => ({
  getHiveClient: () => ({ database: { getAccountHistory: vi.fn(async () => []), getDynamicGlobalProperties: vi.fn() } }),
}))
const { default: WalletPending, pendingCount } = await import('../../../src/components/Wallet/WalletPending.jsx')
const { default: TrxHistory } = await import('../../../src/components/Wallet/TrxHistory.jsx')

const state = {
  powerDown: { weeklyHp: 10, weeksLeft: 12, next: '2026-12-01T10:00:00Z' },
  withdrawals: [{ requestId: 7, amount: 5, symbol: 'HBD', complete: '2026-11-30T10:00:00Z' }],
  conversions: [{ kind: 'hbd', requestId: 3, amount: 2, symbol: 'HBD', date: '2026-11-29T10:00:00Z' }],
  delegations: [{ delegatee: 'badadib', hp: 50 }],
}

describe('In progress', () => {
  it('one row for each running thing, with its undo on your own wallet', () => {
    const onChanged = vi.fn()
    renderWithProviders(<WalletPending user="alice" state={state} own onChanged={onChanged} />)
    expect(screen.getByText('Power down: 10.000 HP a week, 12 weeks left')).toBeTruthy()
    expect(screen.getByText('From savings: 5.000 HBD')).toBeTruthy()
    expect(screen.getByText('Converting 2.000 HBD to HIVE')).toBeTruthy()
    expect(screen.getByText('Delegated to @badadib: 50.000 HP')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(broadcast).toHaveBeenCalledWith([['withdraw_vesting', { account: 'alice', vesting_shares: '0.000000 VESTS' }]], 'active')
  })

  it('someone else\'s wallet has no buttons', () => {
    renderWithProviders(<WalletPending user="alice" state={state} />)
    expect(screen.getByText('From savings: 5.000 HBD')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says so when nothing is in progress', () => {
    renderWithProviders(<WalletPending user="alice" state={{}} own />)
    expect(screen.getByText('Nothing in progress.')).toBeTruthy()
    expect(pendingCount({})).toBe(0)
    expect(pendingCount(null)).toBe(0)
    expect(pendingCount(state)).toBe(4)
  })

  it('is a tab of Activity with its count, next to Hive', async () => {
    const onFilter = vi.fn()
    const { rerender } = renderWithProviders(
      <TrxHistory user="alice" pending={<WalletPending user="alice" state={state} own />} pendingCount={4} filter="all" onFilter={onFilter} />,
    )
    expect(screen.getByRole('tab', { name: 'Hive' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByText('From savings: 5.000 HBD')).toBeNull()
    const tab = screen.getByRole('tab', { name: /In progress/ })
    expect(tab.textContent).toContain('4')
    fireEvent.click(tab)
    expect(onFilter).toHaveBeenCalledWith('pending')
    rerender(<TrxHistory user="alice" pending={<WalletPending user="alice" state={state} own />} pendingCount={4} filter="pending" onFilter={onFilter} />)
    expect(screen.getByText('From savings: 5.000 HBD')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: 'Sent' })).toBeNull()
  })
})
