// @vitest-environment jsdom
// The Moments pages (page/Moments): an account's stashes, one stash with the swipe
// player in the address, following, and the hub.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from '../components/_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const h = vi.hoisted(() => ({ stashes: vi.fn(), stash: vi.fn(), following: vi.fn(), follow: vi.fn(), remove: vi.fn(), saved: vi.fn(), recent: vi.fn(), end: null }))
vi.mock('../../../src/lib/moments', async (orig) => ({ ...(await orig()), fetchStashes: h.stashes, fetchStash: h.stash, fetchFollowing: h.following, followStash: h.follow, removeMoment: h.remove, fetchSavedFrom: h.saved, fetchRecent: h.recent }))
vi.mock('../../../src/components/playVideo/InlineVideoPlayer', () => ({
  default: ({ author, permlink, range, onRangeEnd }) => { h.end = onRangeEnd; return <div data-testid="player">{`${author}/${permlink} ${range.start}-${range.end}`}</div> },
}))
vi.mock('../../../src/components/tooltip/CardVoteTooltip', () => ({ default: () => null }))

const { default: Moments } = await import('../../../src/page/Moments.jsx')

const moment = (n, over = {}) => ({
  author: 'badadib', permlink: `re-${n}`, source_author: 'creator', source_permlink: `talk-${n}`, start: 60 * n, end: 60 * n + 30,
  note: `Reason ${n}`, stash: 'Creator tips', stash_key: 'creator-tips', video: { title: `Talk ${n}`, thumbnail: null, duration: 3600, media: 'video' }, created: '2026-12-20T10:00:00.000Z', ...over,
})
const stash = { owner: 'badadib', key: 'creator-tips', name: 'Creator tips', count: 2, followers: 3, covers: [], latest: '2026-12-20T10:00:00.000Z' }
const show = (route) => renderWithProviders(
  <Routes><Route path="/moments" element={<Moments />} /><Route path="/moments/:user" element={<Moments />} /><Route path="/moments/:user/:stash" element={<Moments />} /><Route path="*" element={null} /></Routes>,
  { route },
)
const place = () => screen.getByTestId('location').textContent

beforeEach(() => {
  useAppStore.setState({ user: 'viewer1' })
  h.stashes.mockReset().mockResolvedValue({ stashes: [stash], saved: 0 })
  h.saved.mockReset().mockResolvedValue({ items: [], page: 1, hasMore: false })
  h.recent.mockReset().mockResolvedValue({ stashes: [], quotes: [] })
  h.stash.mockReset().mockResolvedValue({ stash, items: [moment(1), moment(2)], page: 1, hasMore: false })
  h.following.mockReset().mockResolvedValue({ stashes: [], items: [] })
  h.follow.mockReset().mockResolvedValue({ following: true, followers: 4 })
  h.remove.mockReset().mockResolvedValue(true)
  Element.prototype.scrollTo = vi.fn()
})

describe('an account', () => {
  it('lists its stashes', async () => {
    show('/moments/badadib')
    expect(await screen.findByRole('link', { name: /Creator tips/ })).toHaveAttribute('href', '/moments/badadib/creator-tips')
    expect(screen.getByText(/2 moments · 3 followers/)).toBeInTheDocument()
  })

  it('says so when there are none, and when the list cannot be read', async () => {
    h.stashes.mockResolvedValueOnce({ stashes: [], saved: 0 })
    const r = show('/moments/@Badadib')
    expect(await screen.findByText('@badadib has not saved any moments yet')).toBeInTheDocument()
    r.unmount()
    h.stashes.mockRejectedValueOnce(new Error('down'))
    show('/moments/badadib')
    expect(await screen.findByText('Could not load the moments')).toBeInTheDocument()
  })
})

describe('a creator whose videos others saved from', () => {
  it('without a stash of their own: the saved parts, playable', async () => {
    h.stashes.mockResolvedValue({ stashes: [], saved: 1 })
    h.saved.mockResolvedValue({ items: [moment(1)], page: 1, hasMore: false })
    const { user } = show('/moments/creator')
    expect(await screen.findByText("Saved from @creator's videos")).toBeInTheDocument()
    expect(screen.queryByText('Stashes')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Play: Reason 1' }))
    expect(screen.getByTestId('player')).toHaveTextContent('creator/talk-1')
    expect(place()).toBe('/moments/creator?m=re-1')
  })

  it('asks for them only when there are some', async () => {
    show('/moments/badadib')
    expect(await screen.findByText('Stashes')).toBeInTheDocument()
    expect(h.saved).not.toHaveBeenCalled()
  })
})

describe('a stash', () => {
  it('a tap opens the swipe player on that moment, close leaves the address clean', async () => {
    const { user } = show('/moments/badadib/creator-tips')
    await user.click(await screen.findByRole('button', { name: 'Play: Reason 2' }))
    const deck = screen.getByRole('dialog', { name: 'Moments' })
    expect(place()).toBe('/moments/badadib/creator-tips?m=re-2')
    // One player only, on the card on screen.
    expect(within(deck).getAllByTestId('player')).toHaveLength(1)
    expect(within(deck).getByTestId('player')).toHaveTextContent('creator/talk-2 120-150')
    await user.click(within(deck).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(place()).toBe('/moments/badadib/creator-tips'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('at the end of the part it offers the rest of the original', async () => {
    const { user } = show('/moments/badadib/creator-tips?m=re-1')
    await screen.findByTestId('player')
    const { act } = await import('@testing-library/react')
    act(() => h.end())
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Watch from here' })[0])
    expect(place()).toBe('/@creator/talk-1?t=60')
  })

  it('a shared moment further down is loaded', async () => {
    h.stash.mockImplementation(async (_o, _k, page) => (page === 1
      ? { stash, items: [moment(1)], page: 1, hasMore: true }
      : { stash, items: [moment(2)], page: 2, hasMore: false }))
    show('/moments/badadib/creator-tips?m=re-2')
    expect(await screen.findByTestId('player')).toHaveTextContent('talk-2')
  })

  it('follow and its limit', async () => {
    const { user } = show('/moments/badadib/creator-tips')
    await user.click(await screen.findByRole('button', { name: /Follow/ }))
    expect(h.follow).toHaveBeenCalledWith({ user: 'viewer1', owner: 'badadib', stash: 'creator-tips', follow: true })
  })

  it('a followed one can be unfollowed', async () => {
    h.following.mockResolvedValue({ stashes: [stash], items: [] })
    const { user } = show('/moments/badadib/creator-tips')
    await user.click(await screen.findByRole('button', { name: /Following/ }))
    expect(h.follow.mock.calls[0][0].follow).toBe(false)
  })

  it('your own: no follow button, and a moment can be taken out after asking', async () => {
    useAppStore.setState({ user: 'badadib' })
    const { user } = show('/moments/badadib/creator-tips?m=re-1')
    await screen.findByTestId('player')
    expect(screen.queryByRole('button', { name: /^Follow/ })).toBeNull()
    await user.click(screen.getAllByRole('button', { name: 'Take out of stash' })[0])
    expect(h.remove).not.toHaveBeenCalled()
    const ask = screen.getByRole('dialog', { name: 'Take this moment out of the stash?' })
    await user.click(within(ask).getByRole('button', { name: 'Take out of stash' }))
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith('badadib', 're-1'))
  })

  it('somebody else has no button to take it out', async () => {
    show('/moments/badadib/creator-tips?m=re-1')
    await screen.findByTestId('player')
    expect(screen.queryByRole('button', { name: 'Take out of stash' })).toBeNull()
  })

  it('one that is not there', async () => {
    h.stash.mockResolvedValue(null)
    show('/moments/badadib/nope')
    expect(await screen.findByText('This stash is empty or does not exist')).toBeInTheDocument()
  })
})

describe('the hub', () => {
  it('shows what is new in the followed stashes', async () => {
    h.following.mockResolvedValue({ stashes: [stash], items: [moment(1)] })
    show('/moments?tab=following')
    expect(await screen.findByText('Reason 1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '@badadib · Creator tips' })).toHaveAttribute('href', '/moments/badadib/creator-tips')
  })

  it('without a session it says so, and Retry may sign in', async () => {
    h.following.mockRejectedValueOnce(new Error('session')).mockRejectedValueOnce(new Error('session'))
    const { user } = show('/moments?tab=following')
    await user.click(await screen.findByRole('button', { name: 'Retry' }, { timeout: 5000 }))
    h.following.mockResolvedValue({ stashes: [stash], items: [moment(1)] })
    await waitFor(() => expect(h.following).toHaveBeenCalledWith('viewer1', { signIn: true }))
  }, 10000)

  it('your own stashes on the other tab', async () => {
    const { user } = show('/moments')
    await user.click(screen.getByRole('tab', { name: 'My stashes' }))
    expect(h.stashes).toHaveBeenCalledWith('viewer1')
    expect(place()).toBe('/moments?tab=mine')
  })

  it('opens on what is new, signed out too', async () => {
    useAppStore.setState({ user: null })
    h.recent.mockResolvedValue({ stashes: [{ owner: 'badadib', key: 'creator-tips', name: 'Creator tips', added: 3, moment: moment(1) }], quotes: [] })
    show('/moments')
    expect(await screen.findByText('Reason 1')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(h.following).not.toHaveBeenCalled()
  })

  it('says how to start when there is nothing new', async () => {
    show('/moments')
    expect(await screen.findByText('No new moments yet')).toBeInTheDocument()
  })
})
