// The Home side panel's All tab (components/HomeActivity, owner 2026-12-27): every
// other tab's rows in one list, and the Moments and Quotes tabs next to it.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import { mergeActivity, ALL_ROWS } from '../../../src/components/HomeActivity/mergeActivity.js'

const h = vi.hoisted(() => ({ live: [], snaps: [], recent: { stashes: [], quotes: [] }, get: vi.fn() }))
vi.mock('axios', async (orig) => { const real = await orig(); return { ...real, default: { ...real.default, get: h.get } } })
vi.mock('../../../src/lib/snaps', () => ({ fetchCommunityFeed: async () => ({ snaps: h.snaps }) }))
vi.mock('../../../src/lib/playlistsFeed', () => ({ fetchPlaylistsFeed: async () => ({ playlists: [] }) }))
vi.mock('../../../src/hooks/useLiveStreams', () => ({ useLiveStreams: () => h.live }))
vi.mock('../../../src/hive-api/api', async (orig) => ({ ...(await orig()), getCommunity: async () => ({ title: 'Gaming Photography' }) }))
vi.mock('../../../src/lib/moments', async (orig) => ({ ...(await orig()), fetchRecent: async () => h.recent }))

const { useAppStore } = await import('../../../src/lib/store')
const { default: HomeActivity } = await import('../../../src/components/HomeActivity/HomeActivity.jsx')

const ago = (hours) => new Date(Date.now() - hours * 3600e3).toISOString()
const stash = { owner: 'badadib', key: 'cool-stories', name: 'Cool stories', added: 2, moment: { author: 'badadib', permlink: 're-1', stash: 'Cool stories', start: 59, end: 89, note: 'pretty cool story', created: ago(2), source_author: 'tibfox', source_permlink: 'v', video: { title: 'My last video', thumbnail: null } } }
const quote = { author: 'badadib', permlink: 'q1', line: 'I had the plan', words: 'okay pretty cool', image: 'https://images.hive.blog/q.png', source_author: 'tibfox', source_permlink: 'v', start: 61, created: ago(3) }
const bodies = () => [...document.querySelectorAll('.home-activity__body')].map((el) => el.textContent)

beforeEach(() => {
  h.live = []
  h.snaps = [{ owner: 'meno', permlink: 's1', body: 'Good morning', created: ago(1) }, { owner: 'badadib', permlink: 'q1', body: 'okay pretty cool', created: ago(3) }]
  h.recent = { stashes: [stash], quotes: [quote] }
  h.get.mockReset().mockImplementation(async (url) => {
    if (url.includes('/feeds/stream-vods')) return { data: { videos: [{ author: 'mes', permlink: 'v1', title: 'Math Q/A', created: ago(4), duration: 60 }, { author: 'old', permlink: 'v2', title: 'Months old', created: ago(2000), duration: 60 }] } }
    if (url.includes('/feeds/communities/activity')) return { data: { communities: { 'hive-1': { week: 5, latest: [{ title: 'A photo walk', created: ago(5) }] }, 'hive-2': { week: 0, latest: [{ title: 'Long quiet', created: ago(900) }] } } } }
    return { data: {} }
  })
  act(() => useAppStore.setState({ user: 'alice', incubationHandle: null }))
})

describe('the All tab', () => {
  it('is open first and holds every kind, newest first, a quote card once', async () => {
    renderWithProviders(<HomeActivity />)
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
    await screen.findByText('Good morning')
    expect(bodies()).toEqual(['Good morning', 'pretty cool story', 'okay pretty cool', 'Math Q/A', 'A photo walk'])
    expect(screen.getByRole('img', { name: 'I had the plan' })).toBeInTheDocument()
    expect(screen.getByText('saved to Cool stories', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'pretty cool story' })).toHaveAttribute('href', '/moments/badadib/cool-stories?m=re-1')
  })

  it('whoever is live now is on top', async () => {
    h.live = [{ roomName: 'r1', author: 'krakenNN', title: 'Live now', created_at: ago(8), views: 3 }]
    renderWithProviders(<HomeActivity />)
    await screen.findByText('Good morning')
    expect(bodies()[0]).toBe('Live now')
  })

  it('shows rows, not skeletons, when one source never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    h.get.mockImplementation((url) => (url.includes('/feeds/communities') ? new Promise(() => {}) : Promise.resolve({ data: {} })))
    renderWithProviders(<HomeActivity />)
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(2600) })
    expect(screen.getByText('Good morning')).toBeInTheDocument()
    vi.useRealTimers()
  })
})

describe('Moments and Quotes', () => {
  it('have a tab each', async () => {
    const { user } = renderWithProviders(<HomeActivity />)
    await user.click(await screen.findByRole('tab', { name: 'Moments' }))
    expect(bodies()).toEqual(['pretty cool story'])
    expect(screen.getByRole('link', { name: /See all/i })).toHaveAttribute('href', '/moments')
    await user.click(screen.getByRole('tab', { name: 'Quotes' }))
    expect(within(screen.getByRole('tabpanel')).getAllByRole('link', { name: /I had the plan|okay pretty cool/ })[0]).toHaveAttribute('href', '/post/badadib/q1')
  })

  it('have none while there is nothing in them', async () => {
    h.recent = { stashes: [], quotes: [] }
    renderWithProviders(<HomeActivity />)
    await screen.findByText('Good morning')
    expect(screen.queryByRole('tab', { name: 'Moments' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Quotes' })).toBeNull()
  })
})

it('mergeActivity: dates without a zone are UTC, and the list has an end', () => {
  const row = (key, at) => ({ kind: 'snap', key, who: 'a', at, data: { permlink: key } })
  const now = Date.parse('2026-12-27T12:00:00Z')
  expect(mergeActivity({ community: [row('a', '2026-12-27T10:00:00'), row('b', '2026-12-27T11:00:00Z')] }, now).map((r) => r.key)).toEqual(['b', 'a'])
  expect(mergeActivity({ community: Array.from({ length: 90 }, (_, i) => row(`x${i}`, ago(i))) })).toHaveLength(ALL_ROWS)
  expect(mergeActivity({})).toEqual([])
})
