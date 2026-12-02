// @vitest-environment jsdom
// Witness voting (src/page/Witnesses.jsx) from stand-in Hive node answers.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

const call = vi.fn()
const broadcast = vi.fn()
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveClient: () => ({ call }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ broadcastWithAioha: (...a) => broadcast(...a), KeyTypes: { Active: 'active', Posting: 'posting' } }))
vi.mock('../../../src/utils/avatarCache', () => ({ useAvatarUrl: (n) => `/img/u/${n}/avatar/small` }))
let me = 'fan'
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => sel({ user: me }) }))
const { default: Witnesses, isInactiveWitness, feedTone, witnessProfile, applyPending } = await import('../../../src/page/Witnesses.jsx')

const HEAD = 100_000_000
const NULL_KEY = 'STM1111111111111111111111111111111114T1Anm'
const now = new Date().toISOString().slice(0, 19)
const witness = (owner, over = {}) => ({
  owner, votes: '1000000000000000', signing_key: 'STM5real', last_confirmed_block_num: HEAD - 10,
  running_version: '1.28.9', last_hbd_exchange_update: now, hbd_exchange_rate: { base: '0.034 HBD', quote: '1.000 HIVE' }, ...over,
})
const list = [
  witness('alpha'),
  witness('off', { signing_key: NULL_KEY }),
  witness('beta', { running_version: '1.28.6' }),
  witness('sleepy', { last_confirmed_block_num: HEAD - 900_000 }),
]

const LONG = 'I run a full API node, a seed node and a price feed, and I build tools for Hive. ' + 'More about my work here. '.repeat(6)
const PROFILES = {
  alpha: { witness_description: 'Building Hive since day one.' },
  beta: { witness_description: LONG, witness_owner: 'betaowner' },
}

function answer({ votes = ['beta', 'off', 'gone'], proxy = '' } = {}) {
  call.mockImplementation(async (api, method, params) => {
    if (method === 'get_witnesses_by_vote') return list
    if (method === 'get_dynamic_global_properties') return { head_block_number: HEAD, total_vesting_shares: '2000.000000 VESTS', total_vesting_fund_hive: '1000.000 HIVE' }
    if (method === 'get_accounts') {
      return params[0].map((name) => (name === me
        ? { name, witness_votes: votes, proxy }
        : { name, posting_json_metadata: JSON.stringify({ profile: PROFILES[name] || {} }) }))
    }
    if (method === 'get_witness_by_account') return witness(params[0], { signing_key: NULL_KEY })
    throw new Error(`unexpected ${method}`)
  })
}

beforeEach(() => { call.mockReset(); broadcast.mockReset(); me = 'fan' })

describe('witness helpers', () => {
  it('calls a witness inactive when switched off or silent for 30 days', () => {
    expect(isInactiveWitness(witness('a'), HEAD)).toBe(false)
    expect(isInactiveWitness(witness('a', { signing_key: NULL_KEY }), HEAD)).toBe(true)
    expect(isInactiveWitness(witness('a', { last_confirmed_block_num: HEAD - 864_001 }), HEAD)).toBe(true)
    expect(isInactiveWitness(witness('a', { last_confirmed_block_num: 0 }), HEAD)).toBe(true)
  })
  it('reads the witness text from posting metadata, else the old json_metadata', () => {
    expect(witnessProfile({ name: 'a', posting_json_metadata: '{"profile":{"witness_description":" Hi ","witness_owner":"@Bob"}}' })).toEqual({ about: 'Hi', owner: 'bob' })
    expect(witnessProfile({ name: 'a', posting_json_metadata: '{"profile":{}}', json_metadata: '{"profile":{"witness_description":"Old"}}' })).toEqual({ about: 'Old', owner: '' })
    expect(witnessProfile({ name: 'a', posting_json_metadata: 'not json', json_metadata: '' })).toEqual({ about: '', owner: '' })
    // owner = the account itself says nothing new
    expect(witnessProfile({ name: 'a', posting_json_metadata: '{"profile":{"witness_owner":"a"}}' }).owner).toBe('')
  })
  it('lets signed votes win over the node until it agrees or 3 minutes pass', () => {
    const t = 1_000_000
    const pending = new Map([['off', { approve: false, until: t + 1000 }], ['alpha', { approve: true, until: t + 1000 }]])
    expect(applyPending(['beta', 'off'], pending, t)).toEqual(['beta', 'alpha'])
    expect(pending.size).toBe(2)
    // the node caught up on one: that one is no longer pending
    expect(applyPending(['alpha', 'beta', 'off'], pending, t)).toEqual(['alpha', 'beta'])
    expect([...pending.keys()]).toEqual(['off'])
    // too old: the node's answer wins again
    expect(applyPending(['beta', 'off'], pending, t + 2000)).toEqual(['beta', 'off'])
    expect(pending.size).toBe(0)
  })

  it('grades the price feed age', () => {
    const t0 = Date.UTC(2026, 0, 10)
    expect(feedTone(new Date(t0 - 3600e3), t0)).toBe('ok')
    expect(feedTone(new Date(t0 - 3 * 86400e3), t0)).toBe('late')
    expect(feedTone(new Date(t0 - 8 * 86400e3), t0)).toBe('stale')
    expect(feedTone(null, t0)).toBe('stale')
  })
})

const tab = (name) => screen.getByRole('tab', { name: new RegExp(`^${name}`) })
const render = (props = {}, route = '/witnesses') => renderWithProviders(<Witnesses {...props} />, { route, path: '/witnesses' })

describe('Witnesses page', () => {
  it('shows three tabs with counts and opens on your votes', async () => {
    answer()
    render()
    expect(await screen.findByRole('tab', { name: /^Your votes/ })).toHaveAttribute('aria-selected', 'true')
    expect(tab('Your votes')).toHaveTextContent('3/30')
    expect(tab('Inactive votes')).toHaveTextContent('2')
    expect(tab('Active witnesses')).toHaveTextContent('2')
    // your votes: beta (#2) first, then the inactive ones without a position
    const panel = screen.getByRole('tabpanel')
    expect([...panel.querySelectorAll('.witnesses__name a')].map((a) => a.textContent)).toEqual(['@beta', '@off', '@gone'])
    // a voted witness outside the top list is fetched on its own
    expect(call).toHaveBeenCalledWith('condenser_api', 'get_witness_by_account', ['gone'])
    // the profiles (witness text) come in one batch after the list: active witnesses + own votes
    // (this is the first render, so the session cache is still empty)
    await waitFor(() => expect(call).toHaveBeenCalledWith('condenser_api', 'get_accounts', [['alpha', 'beta', 'gone', 'off']]))
  })

  it('lists active witnesses by position on their tab', async () => {
    answer()
    render()
    fireEvent.click(await screen.findByRole('tab', { name: /^Active witnesses/ }))
    const panel = screen.getByRole('tabpanel')
    expect([...panel.querySelectorAll('.witnesses__pos')].map((n) => n.textContent)).toEqual(['#1', '#2'])
    expect(panel.textContent).not.toMatch(/@sleepy|@off/)
    expect(panel.textContent).toMatch('1.28.6')
    expect(screen.getByRole('searchbox', { name: 'Find a witness' })).toBeInTheDocument()
  })

  it('shows each witness avatar, its own text, who runs it and More / Less on long text', async () => {
    answer()
    render({}, '/witnesses?tab=active')
    expect(await screen.findByText('Building Hive since day one.')).toBeInTheDocument()
    const panel = screen.getByRole('tabpanel')
    expect([...panel.querySelectorAll('.witnesses__avatar img')].map((i) => i.getAttribute('src'))).toEqual(['/img/u/alpha/avatar/small', '/img/u/beta/avatar/small'])
    expect(screen.getByRole('link', { name: 'Run by @betaowner' })).toHaveAttribute('href', '/@betaowner')
    const more = screen.getByRole('button', { name: 'More' })
    fireEvent.click(more)
    expect(more).toHaveAttribute('aria-expanded', 'true')
    expect(more).toHaveTextContent('Less')
  })

  it('opens the tab named in the address', async () => {
    answer()
    render({}, '/witnesses?tab=inactive')
    expect(await screen.findByRole('button', { name: 'Remove 2 inactive votes' })).toBeInTheDocument()
    expect(tab('Inactive votes')).toHaveAttribute('aria-selected', 'true')
  })

  it('removes every inactive vote in one transaction', async () => {
    answer()
    broadcast.mockResolvedValue({ success: true })
    render()
    fireEvent.click(await screen.findByRole('tab', { name: /^Inactive votes/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove 2 inactive votes' }))
    await waitFor(() => expect(broadcast).toHaveBeenCalledTimes(1))
    const [ops, key] = broadcast.mock.calls[0]
    expect(key).toBe('active')
    expect(ops).toEqual([
      ['account_witness_vote', { account: 'fan', witness: 'off', approve: false }],
      ['account_witness_vote', { account: 'fan', witness: 'gone', approve: false }],
    ])
    expect(await screen.findByText('None of your votes are on inactive witnesses.')).toBeInTheDocument()
  })

  it('keeps signed removals on screen while the node still shows the old votes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      answer()   // the node keeps answering with the votes from before
      broadcast.mockResolvedValue({ success: true })
      render()
      fireEvent.click(await screen.findByRole('tab', { name: /^Inactive votes/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Remove 2 inactive votes' }))
      expect(await screen.findByText('None of your votes are on inactive witnesses.')).toBeInTheDocument()
      const before = call.mock.calls.length
      await act(async () => { vi.advanceTimersByTime(6500) })
      await waitFor(() => expect(call.mock.calls.length).toBeGreaterThan(before))
      await act(async () => {})
      expect(screen.getByText('None of your votes are on inactive witnesses.')).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /^Your votes/ })).toHaveTextContent('1/30')
    } finally {
      vi.useRealTimers()
    }
  })

  it('votes for an active witness', async () => {
    answer()
    broadcast.mockResolvedValue({ success: true })
    render()
    fireEvent.click(await screen.findByRole('tab', { name: /^Active witnesses/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Vote' }))
    await waitFor(() => expect(broadcast).toHaveBeenCalledWith([['account_witness_vote', { account: 'fan', witness: 'alpha', approve: true }]], 'active'))
  })

  it('points an account without votes to the active list', async () => {
    answer({ votes: [] })
    render()
    expect(await screen.findByText('You have not voted for any witness yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Active witnesses' }))
    expect(tab('Active witnesses')).toHaveAttribute('aria-selected', 'true')
  })

  it('blocks voting while a proxy is set and offers to clear it', async () => {
    answer({ proxy: 'someone' })
    broadcast.mockResolvedValue({ success: true })
    render({}, '/witnesses?tab=active')
    expect(await screen.findByText('Your witness votes follow @someone')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vote' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Stop using proxy' }))
    await waitFor(() => expect(broadcast).toHaveBeenCalledWith([['account_witness_proxy', { account: 'fan', proxy: '' }]], 'active'))
  })

  it('shows only the active list signed out, with a login prompt', async () => {
    me = null
    answer()
    const openLoginModal = vi.fn()
    render({ openLoginModal })
    expect(await screen.findByRole('tabpanel', { name: 'Active witnesses' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Vote' })[0])
    expect(openLoginModal).toHaveBeenCalledWith('login')
    expect(broadcast).not.toHaveBeenCalled()
  })
})
