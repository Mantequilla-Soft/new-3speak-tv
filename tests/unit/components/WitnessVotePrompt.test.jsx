// @vitest-environment jsdom
// "Your witness votes ... Every vote counts." (components/WitnessVotePrompt), owner 2026-12-02: an
// account with Hive reputation above 60 whose witness votes go to inactive
// witnesses, or that uses fewer than 30, is asked to check them. It explains
// what witnesses are, links to /witnesses and after a close waits 14 days, unless more votes
// went to inactive witnesses or unused since. Only a button closes it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, fireEvent } from '@testing-library/react'
import { renderWithProviders, useFakeClock } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'
import { setPromptActive } from '../../../src/utils/welcomeGate'

const HEAD = 100_000_000
const NULL_KEY = 'STM1111111111111111111111111111111114T1Anm'
const live = (owner) => ({ owner, signing_key: 'STM7abc', last_confirmed_block_num: HEAD - 50 })

let rep
let account
let witnesses
const call = vi.fn(async (api, method) => {
  if (method === 'get_accounts') return [account]
  if (method === 'get_dynamic_global_properties') return { head_block_number: HEAD }
  if (method === 'find_witnesses') return { witnesses }
  throw new Error(`unexpected ${api}.${method}`)
})
vi.mock('../../../src/utils/hiveNode', async (orig) => ({ ...(await orig()), getHiveClient: () => ({ call }) }))
vi.mock('../../../src/utils/reputation', () => ({ getUserReputation: vi.fn(async () => rep) }))

const { default: WitnessVotePrompt } = await import('../../../src/components/WitnessVotePrompt/WitnessVotePrompt.jsx')

const ASKED_KEY = '3speak_witness_prompt_closed'
const names = (n) => Array.from({ length: n }, (_, i) => `w${i}`)
const dialog = () => screen.queryByRole('dialog', { name: 'Your witness votes' })

async function mountAndWait(route = '/') {
  const view = renderWithProviders(<WitnessVotePrompt />, { route })
  await act(async () => { vi.advanceTimersByTime(2600) })
  await act(async () => {})
  await act(async () => {})
  return view
}

const decideCookies = () => localStorage.setItem('3speak_cookie_consent', JSON.stringify({ version: 3, essential: true, functional: true, advertising: false, decidedAt: new Date().toISOString() }))

beforeEach(() => {
  localStorage.clear()
  decideCookies()
  call.mockClear()
  rep = 65
  account = { name: 'badadib', proxy: '', witness_votes: names(30) }
  witnesses = names(30).map(live)
  useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null })
  useFakeClock()
})
afterEach(() => {
  vi.useRealTimers()
  setPromptActive('other', false)
})

describe('who is asked', () => {
  it('rep above 60 with votes on inactive witnesses: says how many and explains witnesses', async () => {
    witnesses[3] = { ...live('w3'), signing_key: NULL_KEY }
    witnesses[7] = { ...live('w7'), last_confirmed_block_num: HEAD - 900_000 }
    await mountAndWait()
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByText('2 of your witness votes go to inactive witnesses.')).toBeInTheDocument()
    expect(screen.queryByText(/You use/)).toBeNull()
    expect(screen.getByText(/Witnesses run Hive/)).toBeInTheDocument()
    expect(screen.getByText(/keeps Hive decentralized/)).toBeInTheDocument()
    expect(screen.getByText('Every vote counts.')).toBeInTheDocument()
  })

  it('a vote on a witness that no longer exists counts as inactive', async () => {
    witnesses = witnesses.filter((w) => w.owner !== 'w5')
    await mountAndWait()
    expect(screen.getByText('1 of your witness votes goes to an inactive witness.')).toBeInTheDocument()
  })

  it('rep above 60 with fewer than 30 votes', async () => {
    account.witness_votes = names(22)
    witnesses = names(22).map(live)
    await mountAndWait()
    expect(screen.getByText('You use 22 of your 30 witness votes.')).toBeInTheDocument()
  })

  it('no votes at all: asked, without a witness lookup', async () => {
    account.witness_votes = []
    await mountAndWait()
    expect(screen.getByText('You use 0 of your 30 witness votes.')).toBeInTheDocument()
    expect(call).not.toHaveBeenCalledWith('database_api', 'find_witnesses', expect.anything())
  })

  it('not with all 30 votes on active witnesses', async () => {
    await mountAndWait()
    expect(dialog()).toBeNull()
  })

  it('not with rep 60 or below, and the account is not looked up', async () => {
    rep = 60
    account.witness_votes = []
    await mountAndWait()
    expect(dialog()).toBeNull()
    expect(call).not.toHaveBeenCalled()
  })

  it('not while a proxy votes for them', async () => {
    account = { ...account, proxy: 'someone', witness_votes: [] }
    await mountAndWait()
    expect(dialog()).toBeNull()
  })

  it('not on the witness page, not for warm-up accounts, not while another prompt is up', async () => {
    account.witness_votes = []
    const first = await mountAndWait('/witnesses')
    expect(dialog()).toBeNull()
    first.unmount()

    useAppStore.setState({ authenticated: true, user: null, incubationHandle: 'badadib' })
    const second = await mountAndWait()
    expect(dialog()).toBeNull()
    second.unmount()

    useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null })
    setPromptActive('other', true)
    await mountAndWait()
    expect(dialog()).toBeNull()
  })

  it('waits while the cookie banner is unanswered, then shows', async () => {
    account.witness_votes = []
    localStorage.removeItem('3speak_cookie_consent')
    await mountAndWait()
    expect(dialog()).toBeNull()
    expect(call).not.toHaveBeenCalled()
    decideCookies()
    await act(async () => { vi.advanceTimersByTime(2600) })
    await act(async () => {})
    await act(async () => {})
    expect(dialog()).toBeInTheDocument()
  })
})

describe('the buttons', () => {
  it('"Check my votes" opens the inactive tab when there are inactive votes', async () => {
    witnesses[0] = { ...live('w0'), signing_key: NULL_KEY }
    await mountAndWait()
    fireEvent.click(screen.getByRole('button', { name: 'Check my votes' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/witnesses?tab=inactive')
    expect(dialog()).toBeNull()
  })

  it('"Check my votes" opens the active list when votes are only unused', async () => {
    account.witness_votes = names(10)
    witnesses = names(10).map(live)
    await mountAndWait()
    fireEvent.click(screen.getByRole('button', { name: 'Check my votes' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/witnesses?tab=active')
  })

  it('"Not now" closes it and it stays away for 14 days while nothing gets worse', async () => {
    account.witness_votes = names(20)
    witnesses = names(20).map(live)
    const view = await mountAndWait()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(dialog()).toBeNull()
    expect(JSON.parse(localStorage.getItem(ASKED_KEY)).badadib).toMatchObject({ inactive: 0, unused: 10 })
    view.unmount()

    const again = await mountAndWait()
    expect(dialog()).toBeNull()
    again.unmount()

    const DAY = 24 * 60 * 60 * 1000
    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: { at: Date.now() - 13 * DAY, inactive: 0, unused: 10 } }))
    const day13 = await mountAndWait()
    expect(dialog()).toBeNull()
    day13.unmount()

    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: { at: Date.now() - 15 * DAY, inactive: 0, unused: 10 } }))
    await mountAndWait()
    expect(dialog()).toBeInTheDocument()
  })

  it('asks again inside the 14 days when more votes go to inactive witnesses', async () => {
    witnesses[0] = { ...live('w0'), signing_key: NULL_KEY }
    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: { at: Date.now() - 60000, inactive: 0, unused: 0 } }))
    await mountAndWait()
    expect(screen.getByText('1 of your witness votes goes to an inactive witness.')).toBeInTheDocument()
  })

  it('asks again inside the 14 days when more votes are unused, not when fewer', async () => {
    account.witness_votes = names(25)
    witnesses = names(25).map(live)
    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: { at: Date.now() - 60000, inactive: 0, unused: 8 } }))
    const fewer = await mountAndWait()
    expect(dialog()).toBeNull()
    fewer.unmount()

    localStorage.setItem(ASKED_KEY, JSON.stringify({ badadib: { at: Date.now() - 60000, inactive: 0, unused: 2 } }))
    await mountAndWait()
    expect(screen.getByText('You use 25 of your 30 witness votes.')).toBeInTheDocument()
  })

  it('a click beside it does not close it; only a button does', async () => {
    account.witness_votes = []
    await mountAndWait()
    fireEvent.mouseDown(document.querySelector('.v2-dialog'))
    expect(dialog()).toBeInTheDocument()
    expect(localStorage.getItem(ASKED_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(dialog()).toBeNull()
    expect(localStorage.getItem(ASKED_KEY)).not.toBeNull()
  })
})
