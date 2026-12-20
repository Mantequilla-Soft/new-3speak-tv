// @vitest-environment jsdom
// The Earn page (src/page/ShareEarn.jsx, /share-earn): Share & earn's
// placeholders while the pools load, the videos with a pool and a "Copy my link"
// that copies the personal link, a sign-in prompt instead for someone signed out,
// an empty state, and the signed-in account's earnings; all of it only while the
// checker has Share & earn on. Then the referral card and, for referrers, the
// invite links (#invites, the old /invite-links). Plus the wallet's Earn card and
// the share sheet's pool line. The checker is answered here, nothing on the network.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, within, waitFor } from '@testing-library/react'
import { renderWithProviders, stubClipboard, toastMessages } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
const inv = vi.hoisted(() => ({ links: null }))
vi.mock('../../../src/lib/referralLinks', () => ({
  fetchMyInviteLinks: async () => { if (inv.links instanceof Error) throw inv.links; return { links: inv.links || [] } },
  fetchInvitePeople: async () => ({ people: [] }),
}))

const { useAppStore } = await import('../../../src/lib/store')
const { default: axios } = await import('axios')
const { toast } = await import('sonner')
const { _resetShareBounties } = await import('../../../src/lib/shareBountyApi.js')
const { default: ShareEarn } = await import('../../../src/page/ShareEarn.jsx')
const { default: ShareEarningsTile } = await import('../../../src/components/Wallet/ShareEarningsTile.jsx')
const { default: ShareEarnNote } = await import('../../../src/components/ShareBounty/ShareEarnNote.jsx')

const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString()
const bounty = (extra = {}) => ({
  id: 'b1', author: 'badadib', permlink: 'my-video', title: 'My video', thumbnail: '', short: false,
  funded: 12.5, startsAt: inDays(-2), endsAt: inDays(5.04), views: 340, sharers: 9, estRemaining: 11, status: 'active', ...extra,
})

let answers
function answer(url) {
  for (const [part, value] of Object.entries(answers)) {
    if (url.includes(part)) return typeof value === 'function' ? value() : Promise.resolve({ data: value })
  }
  return Promise.reject(new Error(`unexpected ${url}`))
}

let clip = null
beforeEach(() => {
  _resetShareBounties()
  inv.links = null
  answers = {}
  vi.spyOn(axios, 'get').mockImplementation((url) => answer(url))
  useAppStore.setState({ user: null, authenticated: false })
})
afterEach(() => { clip?.restore(); clip = null })

const mount = (props = {}, route = '/share-earn') => renderWithProviders(<ShareEarn openLoginModal={vi.fn()} {...props} />, { route })

describe('the Earn page: Share & earn', () => {
  it('explains how it works in three steps, with the days from the checker', async () => {
    answers['/share-bounties'] = { success: true, enabled: true, days: 7, bounties: [] }
    mount()
    expect(screen.getByRole('heading', { name: 'Earn', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Share & earn', level: 2 })).toBeInTheDocument()
    expect(screen.getByText('Pick a video')).toBeInTheDocument()
    expect(screen.getByText('Share your link')).toBeInTheDocument()
    expect(screen.getByText('Earn HBD')).toBeInTheDocument()
    expect(await screen.findByText('Anyone can put HBD on a video for 7 days.')).toBeInTheDocument()
  })

  it('shows placeholder rows while the pools load', () => {
    answers['/share-bounties'] = () => new Promise(() => {})
    mount()
    const list = screen.getByLabelText('Loading…')
    expect(list).toHaveAttribute('aria-busy', 'true')
    expect(list.querySelectorAll('[class*="skel"]').length).toBeGreaterThan(0)
  })

  it('an empty state when no video has a pool', async () => {
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [] }
    mount()
    expect(await screen.findByText('No videos to share right now')).toBeInTheDocument()
  })

  it('lists the pools and copies the signed-in account\'s personal link', async () => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties/sharer/'] = { success: true, totals: { pending: 0, paid: 0 }, active: [], paid: [] }
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [bounty({ funders: [{ name: 'carol', amount: 10 }, { name: 'badadib', amount: 2.5 }] }), bounty({ id: 'b2', permlink: 'my-short', title: 'My short', short: true, funded: 2 })] }
    const { user } = mount()
    // After the render: user-event puts its own clipboard in place on setup.
    clip = stubClipboard()
    const row = (await screen.findByText('My video')).closest('li')
    expect(within(row).getByText('@badadib')).toBeInTheDocument()
    expect(within(row).getByText('12.5 HBD pool')).toBeInTheDocument()
    expect(within(row).getByText('Views: 340')).toBeInTheDocument()
    expect(within(row).getByText(/^Ends in 5 days$/)).toBeInTheDocument()
    expect(within(row).getByRole('link')).toHaveAttribute('href', '/watch?v=badadib/my-video')
    expect(within(row).getByText('Funded by @carol, @badadib')).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'Copy my link' }))
    expect(clip.writeText).toHaveBeenCalledWith(`${window.location.origin}/watch?v=badadib/my-video&s=alice`)
    expect(toastMessages(toast.success)).toContain('Link copied. Share it anywhere.')

    const shortRow = screen.getByText('My short').closest('li')
    await user.click(within(shortRow).getByRole('button', { name: 'Copy my link' }))
    expect(clip.writeText).toHaveBeenLastCalledWith(`${window.location.origin}/shorts?v=badadib/my-short&s=alice`)
  })

  it('signed out: a sign-in prompt and no link to copy', async () => {
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [bounty()] }
    const openLoginModal = vi.fn()
    const { user } = mount({ openLoginModal })
    clip = stubClipboard()
    expect(screen.getByText('Sign in to get your links')).toBeInTheDocument()
    const row = (await screen.findByText('My video')).closest('li')
    expect(within(row).queryByRole('button', { name: 'Copy my link' })).toBeNull()
    await user.click(within(row).getByRole('button', { name: 'Sign in to share' }))
    expect(openLoginModal).toHaveBeenCalledWith('login')
    expect(screen.queryByText('Your share earnings')).toBeNull()
    expect(clip.writeText).not.toHaveBeenCalled()
  })

  it('a failed load says so with a Retry', async () => {
    answers['/share-bounties'] = () => Promise.reject(new Error('down'))
    mount()
    expect(await screen.findByText('Could not load the videos to share.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('shows the signed-in account\'s pending and paid share earnings, per video', async () => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties/sharer/alice'] = {
      success: true,
      totals: { pending: 1.234, paid: 3 },
      active: [{ ...bounty(), myViews: 21, myEstimate: 1.234 }],
      paid: [{ author: 'bob', permlink: 'old', title: 'Old one', amount: 3, paidAt: inDays(-3) }],
    }
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [] }
    mount()
    const section = (await screen.findByRole('heading', { name: 'Your share earnings' })).closest('section')
    expect(await within(section).findByText('1.234 HBD')).toBeInTheDocument()
    expect(within(section).getByText('Your views: 21')).toBeInTheDocument()
    expect(within(section).getByText('About 1.234 HBD')).toBeInTheDocument()
    expect(within(section).getByText('Old one')).toBeInTheDocument()
    expect(within(section).getAllByText('3 HBD').length).toBeGreaterThan(0)
  })
})

describe('the Earn page: Share & earn switched off', () => {
  it('leaves out every part of Share & earn once the checker says it is off', async () => {
    answers['/share-bounties'] = { success: true, enabled: false, bounties: [] }
    mount()
    expect(screen.getByRole('heading', { name: 'Earn', level: 1 })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Pick a video')).toBeNull())
    expect(screen.queryByRole('heading', { name: 'Videos to share' })).toBeNull()
  })

  it('a signed-in account still has its referral card, but no Share & earn switch', async () => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties'] = { success: true, enabled: false, bounties: [] }
    mount()
    expect(screen.getByRole('heading', { name: 'Invite people to 3Speak' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your referral link' })).toHaveValue(`${window.location.host}/?ref=alice`)
    await waitFor(() => expect(screen.queryByText('Pick a video')).toBeNull())
    expect(screen.queryByRole('switch', { name: 'Let others fund Share & earn on my videos' })).toBeNull()
  })
})

describe('the Earn page: the cards from Settings and invite links', () => {
  beforeEach(() => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties/sharer/'] = { success: true, totals: { pending: 0, paid: 0 }, active: [], paid: [] }
    answers['/share-bounties/prefs/'] = { success: true, acceptOthers: true }
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [] }
  })

  it('holds the referral card and the Share & earn switch for your own videos', async () => {
    mount()
    expect(screen.getByRole('heading', { name: 'Invite people to 3Speak' })).toBeInTheDocument()
    expect(await screen.findByRole('switch', { name: 'Let others fund Share & earn on my videos' })).toBeInTheDocument()
  })

  it('no invite links section for someone 3Speak has not made a referrer', async () => {
    mount()
    await screen.findByRole('heading', { name: 'Invite people to 3Speak' })
    await act(async () => {})
    expect(screen.queryByRole('heading', { name: 'Invite links' })).toBeNull()
  })

  it('a referrer sees their invite links with this month\'s numbers', async () => {
    inv.links = [{ id: 'l1', url: 'https://3speak.tv/invite/abc', leftThisMonth: 3, usedThisMonth: 2, limit: 5, accountsCreated: 1, peopleInvited: 2, resetsAt: '2027-01-01', status: 'active' }]
    mount()
    const section = (await screen.findByRole('heading', { name: 'Invite links' })).closest('section')
    expect(section).toHaveAttribute('id', 'invites')
    expect(within(section).getByRole('textbox', { name: /invite link/i })).toHaveValue('3speak.tv/invite/abc')
    expect(within(section).getByText('used of 5')).toBeInTheDocument()
  })

  it('the old /invite-links address (#invites) says when there are no links', async () => {
    mount({}, '/share-earn#invites')
    const section = (await screen.findByRole('heading', { name: 'Invite links' })).closest('section')
    expect(await within(section).findByText('No invite links yet')).toBeInTheDocument()
  })

  it('signed out: no referral card and no invite links, just the sign-in prompt', async () => {
    useAppStore.setState({ user: null, authenticated: false })
    mount({}, '/share-earn#invites')
    expect(screen.getByText('Sign in to get your links')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Invite people to 3Speak' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Invite links' })).toBeNull()
  })
})

describe('the wallet\'s Earn card', () => {
  it('shows pending and paid from share links and opens the Earn page', async () => {
    answers['/share-bounties/sharer/alice'] = { success: true, totals: { pending: 0.5, paid: 2 }, active: [], paid: [] }
    renderWithProviders(<ShareEarningsTile user="alice" />)
    const card = screen.getByRole('link', { name: /^Earn/ })
    expect(within(card).getByText(/Your referral and invite links are on Earn too/)).toBeInTheDocument()
    expect(card).toHaveAttribute('href', '/share-earn')
    expect(await within(card).findByText('0.5 HBD')).toBeInTheDocument()
    expect(within(card).getByText('2 HBD')).toBeInTheDocument()
  })
})

describe('the share sheet\'s pool line', () => {
  it('names the pool and when it ends, and points to how it works', () => {
    const onNavigate = vi.fn()
    renderWithProviders(<ShareEarnNote bounty={bounty()} signedIn onNavigate={onNavigate} />)
    expect(screen.getByText(/12.5 HBD pool, ends in 5 days\. Views from your link count for you\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/share-earn')
  })

  it('says who funded the pool, the first two and how many more', () => {
    renderWithProviders(<ShareEarnNote bounty={bounty({ funders: ['carol', 'mallory', 'zed'] })} signedIn />)
    expect(screen.getByText('Funded by @carol, @mallory +1')).toBeInTheDocument()
  })

  it('asks a signed-out viewer to sign in for their own link', async () => {
    renderWithProviders(<ShareEarnNote bounty={bounty()} signedIn={false} />)
    await waitFor(() => expect(screen.getByText(/Sign in to get your own link and earn\./)).toBeInTheDocument())
  })
})

// Pools in HBD, HIVE and points (owner 2026-12-20): every pot shows, and a
// sharer's earnings in each currency.
describe('the Earn page: HIVE and points in pools', () => {
  const pots = { HBD: { funded: 2, estRemaining: 1 }, HIVE: { funded: 50, estRemaining: 40 }, POINTS: { funded: 1000, estRemaining: 900 } }

  it('a pool row names every currency in it', async () => {
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [bounty({ funded: 2, pots })] }
    mount()
    const row = (await screen.findByText('My video')).closest('li')
    expect(within(row).getByText('2 HBD + 50 HIVE + 1,000 points pool')).toBeInTheDocument()
  })

  it('earnings per currency: totals, the estimate per pool and each payout\'s currency', async () => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties/sharer/alice'] = {
      success: true,
      totals: { pending: 0.02, paid: 0 },
      totalsBy: { HBD: { pending: 0.02, paid: 0 }, HIVE: { pending: 0, paid: 1.5 }, POINTS: { pending: 40, paid: 0 } },
      active: [{ ...bounty(), myViews: 4, myEstimate: 0.02, pots: { HBD: { funded: 2, myEstimate: 0.02 }, POINTS: { funded: 1000, myEstimate: 40 } } }],
      paid: [{ author: 'bob', permlink: 'old', title: 'Old one', amount: 1.5, symbol: 'HIVE', paidAt: inDays(-3) }],
    }
    answers['/share-bounties'] = { success: true, enabled: true, bounties: [] }
    mount()
    const section = (await screen.findByRole('heading', { name: 'Your share earnings' })).closest('section')
    expect(await within(section).findByText('0.02 HBD + 40 points')).toBeInTheDocument()
    expect(within(section).getAllByText('1.5 HIVE').length).toBe(2)
    expect(within(section).getByText('About 0.02 HBD + 40 points')).toBeInTheDocument()
  })

  it('the wallet card and the share sheet line show every currency too', async () => {
    answers['/share-bounties/sharer/alice'] = { success: true, totals: { pending: 0, paid: 0 }, totalsBy: { HBD: { pending: 0, paid: 0 }, HIVE: { pending: 2, paid: 0 }, POINTS: { pending: 0, paid: 300 } }, active: [], paid: [] }
    renderWithProviders(<ShareEarningsTile user="alice" />)
    const card = screen.getByRole('link', { name: /^Earn/ })
    expect(await within(card).findByText('2 HIVE')).toBeInTheDocument()
    expect(within(card).getByText('300 points')).toBeInTheDocument()
    renderWithProviders(<ShareEarnNote bounty={bounty({ funded: 2, pots })} signedIn />)
    expect(screen.getByText(/2 HBD \+ 50 HIVE \+ 1,000 points pool, ends in 5 days\./)).toBeInTheDocument()
  })
})
