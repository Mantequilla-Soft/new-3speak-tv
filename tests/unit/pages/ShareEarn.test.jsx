// @vitest-environment jsdom
// The Share & earn page (src/page/ShareEarn.jsx): placeholders while the pools
// load, the videos with a pool and a "Copy my link" that copies the personal link,
// a sign-in prompt instead for someone signed out, an empty state, and the
// signed-in account's earnings. Plus the wallet's Share earnings card and the
// share sheet's pool line. The checker is answered here, nothing on the network.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import { renderWithProviders, stubClipboard, toastMessages } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())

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
  answers = {}
  vi.spyOn(axios, 'get').mockImplementation((url) => answer(url))
  useAppStore.setState({ user: null, authenticated: false })
})
afterEach(() => { clip?.restore(); clip = null })

const mount = (props = {}) => renderWithProviders(<ShareEarn openLoginModal={vi.fn()} {...props} />, { route: '/share-earn' })

describe('the Share & earn page', () => {
  it('explains how it works in three steps, with the days from the checker', async () => {
    answers['/share-bounties'] = { success: true, days: 7, bounties: [] }
    mount()
    expect(screen.getByRole('heading', { name: 'Share & earn', level: 1 })).toBeInTheDocument()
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
    answers['/share-bounties'] = { success: true, bounties: [] }
    mount()
    expect(await screen.findByText('No videos to share right now')).toBeInTheDocument()
  })

  it('lists the pools and copies the signed-in account\'s personal link', async () => {
    useAppStore.setState({ user: 'alice', authenticated: true })
    answers['/share-bounties/sharer/'] = { success: true, totals: { pending: 0, paid: 0 }, active: [], paid: [] }
    answers['/share-bounties'] = { success: true, bounties: [bounty({ funders: [{ name: 'carol', amount: 10 }, { name: 'badadib', amount: 2.5 }] }), bounty({ id: 'b2', permlink: 'my-short', title: 'My short', short: true, funded: 2 })] }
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
    answers['/share-bounties'] = { success: true, bounties: [bounty()] }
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
    answers['/share-bounties'] = { success: true, bounties: [] }
    mount()
    const section = (await screen.findByRole('heading', { name: 'Your share earnings' })).closest('section')
    expect(await within(section).findByText('1.234 HBD')).toBeInTheDocument()
    expect(within(section).getByText('Your views: 21')).toBeInTheDocument()
    expect(within(section).getByText('About 1.234 HBD')).toBeInTheDocument()
    expect(within(section).getByText('Old one')).toBeInTheDocument()
    expect(within(section).getAllByText('3 HBD').length).toBeGreaterThan(0)
  })
})

describe('the wallet\'s Share earnings card', () => {
  it('shows pending and paid and opens /share-earn', async () => {
    answers['/share-bounties/sharer/alice'] = { success: true, totals: { pending: 0.5, paid: 2 }, active: [], paid: [] }
    renderWithProviders(<ShareEarningsTile user="alice" />)
    const card = screen.getByRole('link', { name: /Share earnings/ })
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
