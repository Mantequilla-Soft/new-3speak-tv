// @vitest-environment jsdom
// Loading placeholders on the profile pages and the shared card grids: while a
// list is on its way, a skeleton in the list's own classes holds its place
// (aria-busy, named "Loading…"), and the real content replaces it. The boxes in
// it are what the dither driver (utils/ditherSkeleton.js) animates.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('axios', () => {
  const axios = { get: (...a) => m.get(...a), post: async () => ({ data: {} }), interceptors: { request: { use: () => {} }, response: { use: () => {} } } }
  axios.create = () => axios
  return { default: axios }
})
vi.mock('../../../src/utils/hangoutsEndpoints', async (orig) => ({ ...(await orig()), fetchAllEndpoints: async () => [] }))
vi.mock('../../../src/utils/hiveUtils', async (orig) => ({
  ...(await orig()),
  getFollowers: (...a) => m.followers(...a),
  getFollowing: async () => [],
}))
vi.mock('../../../src/lib/supports', async (orig) => ({
  ...(await orig()),
  fetchSupports: (...a) => m.supports(...a),
  fetchSupportsGiven: (...a) => m.supports(...a),
  useSupported: () => ({ data: null }),
}))
vi.mock('../../../src/lib/snaps', async (orig) => ({ ...(await orig()), fetchSnaps: (...a) => m.snaps(...a) }))
vi.mock('../../../src/utils/spotlight', async (orig) => ({ ...(await orig()), fetchSpotlight: (...a) => m.spotlight(...a) }))
vi.mock('../../../src/utils/hiveNode', async (orig) => ({ ...(await orig()), getHiveClient: () => ({ call: async () => null }) }))
vi.mock('../../../src/hive-api/hiveApi', async (orig) => ({ ...(await orig()), getAccounts: async () => [] }))

const { default: PlaylistCard } = await import('../../../src/components/Cards/PlaylistCard.jsx')
const { default: CardSkeleton } = await import('../../../src/components/Cards/CardSkeleton.jsx')
const { default: ProfileSkeleton } = await import('../../../src/components/Userprofilepage/ProfileSkeleton.jsx')
const { default: ProfileStats } = await import('../../../src/components/ProfileHeader/ProfileStats.jsx')
const { default: ProfileStreams } = await import('../../../src/components/Userprofilepage/ProfileStreams.jsx')
const { default: UserAudioList } = await import('../../../src/components/Userprofilepage/UserAudioList.jsx')
const { default: Follower } = await import('../../../src/components/Userprofilepage/Follower.jsx')
const { default: SupportersList } = await import('../../../src/components/Supporters/SupportersList.jsx')
const { default: CommunitySnaps } = await import('../../../src/components/Userprofilepage/CommunitySnaps.jsx')
const { default: Spotlight } = await import('../../../src/page/Spotlight.jsx')
const { default: SpotlightEditor } = await import('../../../src/components/Spotlight/SpotlightEditor.jsx')

// A promise the test settles when it wants the data to arrive.
function deferred() {
  let resolve
  const promise = new Promise((r) => { resolve = r })
  return { promise, resolve }
}
const never = () => new Promise(() => {})
// The outermost loading region (a grid inside a page skeleton is named too).
const busy = () => {
  const [el] = screen.getAllByLabelText('Loading…')
  expect(el).toHaveAttribute('aria-busy', 'true')
  return el
}

beforeEach(() => {
  m.get = vi.fn(never)
  m.followers = vi.fn(never)
  m.supports = vi.fn(never)
  m.snaps = vi.fn(never)
  m.spotlight = vi.fn(never)
})

describe('card grid skeletons', () => {
  it('a video grid: card skeletons in the card grid', () => {
    renderWithProviders(<CardSkeleton count={3} />)
    const el = busy()
    expect(el).toHaveClass('card-container')
    expect(el).not.toHaveClass('card-container--shorts')
    expect(el.querySelectorAll('.card.card--skeleton')).toHaveLength(3)
  })

  it('a Shorts grid: 9:16 thumbnails in the Shorts grid', () => {
    renderWithProviders(<CardSkeleton count={4} shorts />)
    const el = busy()
    expect(el).toHaveClass('card-container', 'card-container--shorts')
    expect(el.querySelectorAll('.card-skeleton-thumb--short')).toHaveLength(4)
  })

  it('playlists: skeleton cards in the playlist grid, leading cards kept, then the real cards', () => {
    const { unmount } = renderWithProviders(<PlaylistCard playlists={[]} loading leading={<a href="/wl">Watch later</a>} />)
    const el = busy()
    expect(el).toHaveClass('playlist-card-container')
    expect(el.querySelectorAll('.plc--skeleton .plc-stack .plc-art').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Watch later' })).toBeInTheDocument()
    unmount()
    renderWithProviders(<PlaylistCard playlists={[{ id: 'p1', name: 'Mixtape', owner: 'badadib', items: [], created_at: 0 }]} loading />)
    expect(screen.getByRole('heading', { name: 'Mixtape' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading…')).not.toBeInTheDocument()
  })
})

describe('profile skeletons', () => {
  it('the whole profile: cover, avatar, name, stat chips, tabs and a card grid', () => {
    renderWithProviders(<ProfileSkeleton />)
    const el = busy()
    expect(el).toHaveClass('profile-page-container')
    expect(el.querySelector('.profile-card .profile-header')).toBeInTheDocument()
    expect(el.querySelector('.profile-card .avatar .avatar__inner')).toBeInTheDocument()
    expect(el.querySelector('.profile-skel-name')).toBeInTheDocument()
    expect(el.querySelectorAll('.profile-stats--skeleton .profile-stat-skel')).toHaveLength(3)
    expect(el.querySelector('.ph-tabs .profile-skel-tabs')).toBeInTheDocument()
    expect(el.querySelectorAll('.container-video .card--skeleton').length).toBeGreaterThan(0)
  })

  it('the stat line: chips while the counts load, the stats once they come', async () => {
    const counts = deferred()
    m.get = vi.fn((url) => (url.includes('/counts') ? counts.promise : never()))
    const { container } = renderWithProviders(<ProfileStats username="badadib" />)
    expect(container.querySelectorAll('.profile-stats--skeleton .profile-stat-skel')).toHaveLength(3)
    await act(async () => counts.resolve({ data: { videos: 12, shorts: 0, views: 0 } }))
    expect(await screen.findByText(/videos/)).toBeInTheDocument()
    expect(container.querySelector('.profile-stats--skeleton')).not.toBeInTheDocument()
  })

  it('the stat line: nothing at all when the counts cannot be read', async () => {
    m.get = vi.fn(async () => { throw new Error('down') })
    const { container } = renderWithProviders(<ProfileStats username="badadib" />)
    await vi.waitFor(() => expect(container.querySelector('.profile-stats')).not.toBeInTheDocument(), { timeout: 4000 })
  })

  it('Streams tab: the heading pill and a card grid while the past streams load', () => {
    renderWithProviders(<ProfileStreams user="badadib" />)
    const el = busy()
    expect(el.querySelector('.profile-streams__heading .profile-streams__skel-pill')).toBeInTheDocument()
    expect(el.querySelectorAll('.card--skeleton').length).toBeGreaterThan(0)
  })

  it('Audio tab: tile skeletons in the audio grid, then the tracks', async () => {
    const audio = deferred()
    m.get = vi.fn((url) => (url.includes('/audio?owner=') ? audio.promise : never()))
    renderWithProviders(<UserAudioList user="badadib" limit={4} />)
    const el = busy()
    expect(el).toHaveClass('audio-tile-grid', 'user-audio-list-grid')
    expect(el.querySelectorAll('.audio-tile-skeleton')).toHaveLength(4)
    await act(async () => audio.resolve({ data: { audio: [{ _id: 'a1', owner: 'badadib', permlink: 'a1', title: 'Morning take' }] } }))
    await vi.waitFor(() => expect(screen.queryByLabelText('Loading…')).not.toBeInTheDocument())
    expect(screen.getByText('Morning take')).toBeInTheDocument()
  })

  it('Followers: rows of avatar and two lines, then the names', async () => {
    const list = deferred()
    m.followers = vi.fn(() => list.promise)
    renderWithProviders(<Follower username="badadib" count={{ follower_count: 1, following_count: 0 }} />)
    const el = busy()
    expect(el.querySelectorAll('.users-grid .user-card--skeleton .user-avatar').length).toBeGreaterThan(0)
    await act(async () => list.resolve(['meno']))
    expect(await screen.findByText('@meno')).toBeInTheDocument()
    expect(screen.queryByLabelText('Loading…')).not.toBeInTheDocument()
  })

  it('Supporters: tip rows of avatar, two lines and the amount', () => {
    renderWithProviders(<SupportersList user="badadib" />)
    const el = busy()
    expect(el).toHaveClass('sp-grid')
    expect(el.querySelectorAll('.sp-card--skeleton .sp-card-av').length).toBeGreaterThan(0)
  })

  it('Community: snap cards with an avatar, a name line and the post lines', () => {
    renderWithProviders(<CommunitySnaps user="badadib" />)
    const el = busy()
    expect(el).toHaveClass('snap-list')
    const card = el.querySelector('.snap-card--skeleton')
    expect(card.querySelector('.snap-skel-avatar')).toBeInTheDocument()
    expect(card.querySelectorAll('.snap-skel-line').length).toBeGreaterThanOrEqual(3)
  })

  it('the links page: avatar, name and a stack of links while it loads', () => {
    renderWithProviders(<Spotlight />, { route: '/links/badadib', path: '/links/:handle' })
    const el = busy()
    expect(el.querySelector('.sp-inner .sp-skel-avatar')).toBeInTheDocument()
    expect(el.querySelectorAll('.sp-sections .sp-skel-link')).toHaveLength(5)
  })

  it('the links editor: the header card and the page column while it loads', () => {
    renderWithProviders(<SpotlightEditor username="badadib" />)
    const el = busy()
    expect(el.querySelector('.sp-e-top .sp-e-skel-icon')).toBeInTheDocument()
    expect(el.querySelectorAll('.sp-e-skel-column .sp-e-skel-link')).toHaveLength(5)
  })
})
