// @vitest-environment jsdom
// Joining a channel (components/memberships/JoinMembershipDialog.jsx): the
// states a viewer sees, from a stand-in checker answer and stand-in payments.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule({ KeyTypes: { Posting: 'posting', Active: 'active' } }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/utils/vscContract', () => ({
  IS_VSC_TESTNET: false,
  callSubsContract: vi.fn(async () => ({ success: true, result: 'tx' })),
  pollTxStatus: vi.fn(async () => ({ status: 'success', result: 'ok' })),
  buildTransferIntent: vi.fn(),
  getVscBalance: vi.fn(async () => ({ hive: 0, hbd: 0 })),
  depositAndCallContract: vi.fn(),
}))
vi.mock('../../../src/lib/memberships', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, payOfferNative: vi.fn(async () => ({ status: 'success' })), joinWithPoints: vi.fn() }
})

const lib = await import('../../../src/lib/memberships')
const { useAppStore } = await import('../../../src/lib/store')
const { default: JoinMembershipDialog } = await import('../../../src/components/memberships/JoinMembershipDialog.jsx')

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
const SETTINGS = {
  success: true, channel: 'badadib', enabled: true, color: '#ff0055', badgeName: 'Fox Den', shopDiscountPct: 10,
  perks: { chatOnly: true, earlyAccess: true, polls: false, stories: false, emotes: false, newMemberAlert: false, wall: true },
  offers: [
    { offerId: 4, asset: 'hbd', intervals: [{ interval: 'monthly', price: 5 }, { interval: 'yearly', price: 50 }] },
    { offerId: 6, asset: 'token:vsc1BjSH1ed6mATyc9gCeJSuHW9PERd2x1Bv7p', intervals: [{ interval: 'monthly', price: 500 }] },
  ],
  paidPlaylists: [],
}

function stubChecker({ settings = SETTINGS, member = false } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = String(url)
    if (u.includes('/memberships/check')) return json(member ? { success: true, member: true, since: '2026-08-01T00:00:00Z', months: 3, color: '#ff0055', badgeName: 'Fox Den' } : { success: true, member: false })
    if (u.includes('/memberships/')) return settings ? json(settings) : json({ success: false, error: 'memberships are not enabled' }, 404)
    return json({})
  }))
}

beforeEach(() => {
  lib.forgetMemberships()
  useAppStore.setState({ user: 'viewer1' })
  lib.payOfferNative.mockClear()
  lib.joinWithPoints.mockReset()
})

describe('JoinMembershipDialog', () => {
  it('shows the plans and perks, and pays HBD the Pro way', async () => {
    stubChecker()
    const { user } = renderWithProviders(<JoinMembershipDialog open onClose={() => {}} channel="badadib" />)
    expect(await screen.findByRole('radio', { name: /Yearly/ })).toBeInTheDocument()
    expect(screen.getByText('Members-only chat during streams')).toBeInTheDocument()
    expect(screen.getByText('10% off this channel\'s points shop items')).toBeInTheDocument()
    expect(screen.queryByText('Members-only polls')).not.toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /Yearly/ }))
    await user.click(screen.getByRole('button', { name: 'Join for 50 HBD' }))
    await waitFor(() => expect(lib.payOfferNative).toHaveBeenCalledWith(expect.objectContaining({ user: 'viewer1', offerId: 4, interval: 'yearly', price: 50, asset: 'hbd' })))
    expect(await screen.findByText('Welcome! You are now a member of @badadib.')).toBeInTheDocument()
  })

  it('3SP goes through the points route; token_required shows the clear message', async () => {
    stubChecker()
    lib.joinWithPoints.mockResolvedValue({ ok: false, code: 'token_required', message: 'x' })
    const { user } = renderWithProviders(<JoinMembershipDialog open onClose={() => {}} channel="badadib" />)
    await user.click(await screen.findByRole('tab', { name: '3SP' }))
    await user.click(screen.getByRole('button', { name: 'Join for 500 3SP' }))
    expect(lib.joinWithPoints).toHaveBeenCalledWith(expect.objectContaining({ user: 'viewer1', channel: 'badadib', offerId: 6, interval: 'monthly' }))
    // No points session is handed over: the lib asks for the session vouch itself.
    expect(lib.joinWithPoints.mock.calls[0][0]).not.toHaveProperty('login')
    expect(await screen.findByText('Paying with 3Speak Points opens soon. Use HBD or HIVE for now.')).toBeInTheDocument()
  })

  it('a channel without memberships (or the feature off) says so, with no pay button', async () => {
    stubChecker({ settings: null })
    renderWithProviders(<JoinMembershipDialog open onClose={() => {}} channel="badadib" />)
    expect(await screen.findByText('This channel is not taking members right now.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Join for/ })).not.toBeInTheDocument()
  })

  it('signed out: asks to sign in', async () => {
    useAppStore.setState({ user: null })
    stubChecker()
    renderWithProviders(<JoinMembershipDialog open onClose={() => {}} channel="badadib" />)
    expect(await screen.findByText('Sign in to join this channel.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Join for/ })).not.toBeInTheDocument()
  })

  it('a member sees their badge and months, and can add time', async () => {
    stubChecker({ member: true })
    renderWithProviders(<JoinMembershipDialog open onClose={() => {}} channel="badadib" />)
    expect(await screen.findByText('Member of @badadib')).toBeInTheDocument()
    expect(await screen.findByText('3 months')).toBeInTheDocument()
    expect(screen.getByText('Fox Den')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add more time' })).toBeInTheDocument()
  })
})
