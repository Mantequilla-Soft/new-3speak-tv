// @vitest-environment jsdom
// Wallet > Power up / Power down / Savings / Convert / Delegate
// (components/Wallet/WalletOpModal.jsx): the sheet builds the right operation
// and hands it to the (stand-in) wallet with the active key. Nothing is broadcast.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, act } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule({
  isLoggedIn: vi.fn(() => true),
  KeyTypes: { Active: 'active', Posting: 'posting' },
}))
// 'nobody' has no account; 'offline' can't be checked (no node answered).
vi.mock('../../../src/hive-api/api', () => ({
  handleStateOnHive: vi.fn(async (n) => (n === 'nobody' ? 'free' : n === 'offline' ? 'unknown' : 'taken')),
}))
const api = await import('../../../src/hive-api/api')

const aioha = await import('../../../src/hive-api/aioha')
const { default: WalletOpModal } = await import('../../../src/components/Wallet/WalletOpModal.jsx')

const dgp = { total_vesting_fund_hive: '1000.000 HIVE', total_vesting_shares: '2000000.000000 VESTS', hbd_interest_rate: 1500 }
const state = {
  dgp, hbdPerHive: 0.25, hive: 20, hbd: 5, savingsHive: 0, savingsHbd: 8, hp: 100, freeHp: 90, freeVests: 180000,
  powerDown: null, withdrawals: [{ requestId: 1763200000 }], conversions: [], delegations: [{ delegatee: 'fan', vests: 20000, hp: 10 }],
}
const mount = (mode, extra = {}, props = {}) => {
  const onClose = vi.fn()
  const onDone = vi.fn()
  const r = renderWithProviders(<WalletOpModal mode={mode} user="badadib" state={{ ...state, ...extra }} onClose={onClose} onDone={onDone} {...props} />)
  return { ...r, onClose, onDone }
}
const amountBox = () => screen.getByRole('spinbutton')
const sent = () => aioha.broadcastWithAioha.mock.calls.at(-1)

beforeEach(() => { aioha.broadcastWithAioha.mockClear(); api.handleStateOnHive.mockClear() })

describe('WalletOpModal', () => {
  it('powers up for yourself', async () => {
    const { user, onDone, onClose } = mount('powerUp')
    await user.type(amountBox(), '2.5')
    await user.click(screen.getByRole('button', { name: 'Power up 2.5 HIVE' }))
    expect(sent()).toEqual([[['transfer_to_vesting', { from: 'badadib', to: 'badadib', amount: '2.500 HIVE' }]], 'active'])
    expect(onDone).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('refuses more than the balance', async () => {
    const { user } = mount('powerUp')
    await user.type(amountBox(), '21')
    await user.click(screen.getByRole('button', { name: 'Power up 21 HIVE' }))
    expect(screen.getByText('That is more than you have.')).toBeInTheDocument()
    expect(aioha.broadcastWithAioha).not.toHaveBeenCalled()
  })

  it('powers down HP as VESTS', async () => {
    const { user } = mount('powerDown')
    await user.type(amountBox(), '13')
    await user.click(screen.getByRole('button', { name: 'Power down 13 HP' }))
    expect(sent()[0]).toEqual([['withdraw_vesting', { account: 'badadib', vesting_shares: '26000.000000 VESTS' }]])
  })

  it('stops a running power down', async () => {
    const { user } = mount('powerDown', { powerDown: { leftHp: 50, weeklyHp: 5, weeksLeft: 10, next: new Date() } })
    await user.click(screen.getByRole('button', { name: 'Stop the power down' }))
    expect(sent()[0]).toEqual([['withdraw_vesting', { account: 'badadib', vesting_shares: '0.000000 VESTS' }]])
  })

  it('withdraws from savings with a fresh request id', async () => {
    const { user } = mount('savings')
    await user.click(screen.getByRole('tab', { name: 'Withdraw' }))
    await user.type(amountBox(), '3')
    await user.click(screen.getByRole('button', { name: 'Withdraw 3 HBD' }))
    const [[[name, op]]] = sent()
    expect(name).toBe('transfer_from_savings')
    expect(op).toMatchObject({ from: 'badadib', to: 'badadib', amount: '3.000 HBD', memo: '' })
    expect(op.request_id).not.toBe(1763200000)
    expect(Number.isInteger(op.request_id)).toBe(true)
  })

  it('opened from a coin menu: Savings on HIVE deposits HIVE', async () => {
    const { user } = mount('savings', {}, { coin: 'HIVE', sub: 'deposit' })
    expect(screen.getByRole('radio', { name: 'HIVE' })).toHaveAttribute('aria-checked', 'true')
    await user.type(amountBox(), '4')
    await user.click(screen.getByRole('button', { name: 'Deposit 4 HIVE' }))
    expect(sent()[0][0]).toEqual(['transfer_to_savings', expect.objectContaining({ from: 'badadib', to: 'badadib', amount: '4.000 HIVE' })])
  })

  it('opened from the savings card: on Withdraw', () => {
    mount('savings', {}, { coin: 'HBD', sub: 'withdraw' })
    expect(screen.getByRole('tab', { name: 'Withdraw' })).toHaveAttribute('aria-selected', 'true')
  })

  it('converts HIVE to HBD with the collateral warning', async () => {
    const { user } = mount('convert')
    await user.click(screen.getByRole('tab', { name: 'HIVE to HBD' }))
    await user.type(amountBox(), '10')
    expect(screen.getByText(/about 1.188 HBD now/)).toBeInTheDocument()
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Convert 10 HIVE' }))
    expect(sent()[0][0][0]).toBe('collateralized_convert')
    expect(sent()[0][0][1]).toMatchObject({ owner: 'badadib', amount: '10.000 HIVE' })
  })

  it('delegates, checks the account, and removes a delegation', async () => {
    const { user } = mount('delegate')
    await user.type(screen.getByLabelText('Delegate to'), 'nobody')
    await user.type(amountBox(), '5')
    await user.click(screen.getByRole('button', { name: 'Delegate 5 HP to @nobody' }))
    expect(screen.getByText('There is no Hive account with that name.')).toBeInTheDocument()
    expect(aioha.broadcastWithAioha).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(sent()[0]).toEqual([['delegate_vesting_shares', { delegator: 'badadib', delegatee: 'fan', vesting_shares: '0.000000 VESTS' }]])
  })

  it('a new amount for an existing delegation may use the HP already delegated there', async () => {
    const { user } = mount('delegate')
    await user.type(screen.getByLabelText('Delegate to'), 'fan')
    expect(screen.getByText(/You delegate 10.000 HP to @fan now/)).toBeInTheDocument()
    await user.type(amountBox(), '100')
    await user.click(screen.getByRole('button', { name: 'Delegate 100 HP to @fan' }))
    expect(sent()[0]).toEqual([['delegate_vesting_shares', { delegator: 'badadib', delegatee: 'fan', vesting_shares: '200000.000000 VESTS' }]])
  })

  it('sends once when tapped twice while the account is being checked', async () => {
    let answer
    api.handleStateOnHive.mockImplementationOnce(() => new Promise((r) => { answer = r }))
    const { user } = mount('powerUp')
    await user.clear(screen.getByLabelText('To account'))
    await user.type(screen.getByLabelText('To account'), 'friend')
    await user.type(amountBox(), '2')
    const button = screen.getByRole('button', { name: 'Power up 2 HIVE for @friend' })
    // Two taps in one go, before React could re-render the button as busy.
    act(() => { fireEvent.click(button); fireEvent.click(button) })
    expect(button).toBeDisabled()
    await act(async () => { answer('taken') })
    expect(aioha.broadcastWithAioha).toHaveBeenCalledTimes(1)
    expect(api.handleStateOnHive).toHaveBeenCalledTimes(1)
  })

  it('says the account could not be checked when no node answers', async () => {
    const { user } = mount('delegate')
    await user.type(screen.getByLabelText('Delegate to'), 'offline')
    await user.type(amountBox(), '5')
    await user.click(screen.getByRole('button', { name: 'Delegate 5 HP to @offline' }))
    expect(screen.getByText('Could not check that account right now. Try again in a moment.')).toBeInTheDocument()
    expect(aioha.broadcastWithAioha).not.toHaveBeenCalled()
  })

  it('cannot delegate what a running power down still pays out', async () => {
    const { user } = mount('delegate', { delegatableHp: 40, delegatableVests: 80000 })
    expect(screen.getByText('Available: 40.000 HP')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Delegate to'), 'friend')
    await user.type(amountBox(), '50')
    await user.click(screen.getByRole('button', { name: 'Delegate 50 HP to @friend' }))
    expect(screen.getByText('That is more than you have.')).toBeInTheDocument()
    expect(aioha.broadcastWithAioha).not.toHaveBeenCalled()
  })

  it('never sends 0 VESTS from the amount (that would stop the power down)', async () => {
    const { user } = mount('powerDown', { dgp: {} })
    await user.type(amountBox(), '13')
    await user.click(screen.getByRole('button', { name: 'Power down 13 HP' }))
    expect(screen.getByText('Enter an amount above zero.')).toBeInTheDocument()
    expect(aioha.broadcastWithAioha).not.toHaveBeenCalled()
  })

  it('the button names the amount that is signed: cut to 3 decimals', async () => {
    const { user } = mount('powerUp')
    await user.type(amountBox(), '1.0006')
    await user.click(screen.getByRole('button', { name: 'Power up 1 HIVE' }))
    expect(sent()[0]).toEqual([['transfer_to_vesting', { from: 'badadib', to: 'badadib', amount: '1.000 HIVE' }]])
  })
})
