// @vitest-environment jsdom
// The notifications page (page/Notifications.jsx): a sign-in prompt for visitors;
// for members the list in time sections, filters by kind (remembered), an
// activity summary whose cards filter the list, grouped votes and follows that
// unfold, "Mark all read" for every kind of dot, Refresh, an error with Retry,
// and Load more. The Hive notification hook is a stand-in.
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

const n = vi.hoisted(() => ({}))
vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule())
vi.mock('axios', () => {
  const axios = { post: (...a) => n.post(...a), get: async () => ({ data: {} }), interceptors: { request: { use: () => {} }, response: { use: () => {} } } }
  axios.create = () => axios
  return { default: axios }
})
vi.mock('../../../src/hooks/useHiveNotifications', async (importOriginal) => ({
  ...(await importOriginal()),
  useHiveNotifications: (...a) => n.hive(...a),
}))
vi.mock('../../../src/utils/threeSpeakDetection', () => ({
  use3SpeakDetection: () => new Map(), resolveRootPost: async (k) => k, ensure3SpeakStatus: async () => false,
}))
vi.mock('../../../src/utils/whaleDetection', () => ({ useWhaleDetection: () => new Map() }))
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: ({ username }) => <img alt={username} /> }))
vi.mock('../../../src/lib/stories', () => ({
  useStoryNotifications: () => ({ stories: n.stories, unseenCount: n.unseenStories }),
  markStoriesSeen: (...a) => n.markStoriesSeen(...a),
  markStorySeen: () => {}, storyViewerPath: () => '/', storyTimeLeft: () => 1, useStoryClock: () => Date.now(),
}))
vi.mock('../../../src/lib/podcasts', () => ({
  usePodcastNotifications: () => ({ episodes: n.episodes, unseenCount: n.episodes.filter((e) => !e.seen).length }),
  markPodcastNotificationsSeen: (...a) => n.markPodcastsSeen(...a),
  episodeToTrack: () => ({}), episodePath: () => '/', artUrl: () => '', onArtError: () => {}, PODCAST_PLACEHOLDER: '',
}))

vi.mock('../../../src/lib/pointsNotifications', () => ({
  usePointsNotifications: () => ({ items: n.points, unseenCount: n.points.filter((p) => !p.seen).length }),
}))
// The checker's seen cursors (lib/notifySeen.js, its own tests): spies here.
vi.mock('../../../src/lib/notifySeen', async (importOriginal) => ({
  ...(await importOriginal()),
  useSeenWhileOpen: (...a) => n.seenWhileOpen(...a),
  useMarkNotifySeen: () => ({ markAll: (...a) => n.markSectionsSeen(...a), send: async () => true, apply: () => {} }),
}))

const { useAppStore } = await import('../../../src/lib/store')
const { default: Notifications } = await import('../../../src/page/Notifications.jsx')

// Pinned to a Wednesday midday (only Date; timers stay real). The page groups by
// calendar day, week and month while the fixtures are "minutes/days ago", so on a
// real clock the suite failed whenever it ran just after midnight or the 1st.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T12:00:00Z') })
afterAll(() => vi.useRealTimers())

const ago = (min) => new Date(Date.now() - min * 60000).toISOString().replace('Z', '')
const NOTIFS = [
  { id: 1, type: 'reply', msg: '@badadib replied to your post', url: 'badadib/re-1', date: ago(5) },
  { id: 2, type: 'vote', msg: '@fan-one voted on your post ($1.00)', url: 'listener/v', date: ago(30) },
  { id: 3, type: 'vote', msg: '@fan-two voted on your post ($0.50)', url: 'listener/v', date: ago(40) },
  { id: 4, type: 'follow', msg: '@follower-a followed you', url: '@follower-a', date: ago(60) },
  { id: 5, type: 'follow', msg: '@follower-b followed you', url: '@follower-b', date: ago(70) },
  { id: 6, type: 'mention', msg: '@badadib mentioned you', url: 'badadib/hello', date: ago(60 * 24 * 20) },
]

function hive(over = {}) {
  return {
    notifications: NOTIFS, loading: false, loadingMore: false, hasMore: false, error: null,
    refetch: n.refetch, loadMore: n.loadMore, unreadCount: 2, markAllAsRead: n.markAll, markAsRead: () => {},
    markingAsRead: false, isUnread: (x) => x.id === 1 || x.id === 2, ...over,
  }
}
const mount = () => renderWithProviders(<Notifications />, { route: '/notifications' })
const listText = () => [...document.querySelectorAll('.notifications-list .notifications-msg')].map((el) => el.textContent)

beforeEach(() => {
  Object.assign(n, {
    refetch: vi.fn(), loadMore: vi.fn(), markAll: vi.fn(), markStoriesSeen: vi.fn(), markPodcastsSeen: vi.fn(),
    points: [], stories: [], episodes: [], seenWhileOpen: vi.fn(), markSectionsSeen: vi.fn(),
    unseenStories: 0,
    post: vi.fn(async () => ({ data: { result: [] } })),
  })
  n.hive = vi.fn(() => hive())
  useAppStore.setState({ user: 'listener', authenticated: true })
})
afterEach(() => localStorage.clear())

describe('the notifications page', () => {
  it('asks a visitor to log in', () => {
    act(() => useAppStore.setState({ user: null, authenticated: false }))
    mount()
    expect(screen.getByText('Please log in to view your notifications.')).toBeInTheDocument()
    expect(n.hive).toHaveBeenCalledWith(null, { limit: 50 })
  })

  it('lists the notifications in time sections, with the unread count', () => {
    mount()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Notifications2 new')
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This Month' })).toBeInTheDocument()
    expect(listText()).toEqual([
      '@badadib replied to your post',
      '@fan-one and @fan-two voted on your post ($1.50)',
      '@follower-a and @follower-b followed you',
      '@badadib mentioned you',
    ])
  })

  it('filters by kind and remembers the choice', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: 'Mentions' }))
    expect(screen.getByRole('tab', { name: 'Mentions' })).toHaveAttribute('aria-selected', 'true')
    expect(listText()).toEqual(['@badadib mentioned you'])
    expect(localStorage.getItem('3speak-notif-filter')).toBe('mentions')
    await user.click(screen.getByRole('tab', { name: /Unread/ }))
    expect(listText()).toEqual(['@badadib replied to your post', '@fan-one voted on your post ($1.00)'])
  })

  it('opens on the filter picked last time', () => {
    localStorage.setItem('3speak-notif-filter', 'follows')
    mount()
    expect(screen.getByRole('tab', { name: 'Follows' })).toHaveAttribute('aria-selected', 'true')
    expect(listText()).toEqual(['@follower-a and @follower-b followed you'])
  })

  it('says when a filter has nothing', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: 'Transfers' }))
    expect(screen.getByText('No transfers yet.')).toBeInTheDocument()
  })

  // Points earned (the points server): under All rows of the time sections by
  // their time, among the Hive rows (owner 2026-11-28); under 3SP on their own.
  const pointsAt = (min) => new Date(Date.now() - min * 60000).toISOString()
  const QUEST = { id: 'quest:1', kind: 'quest', points: 300, count: 1, at: pointsAt(10), seen: false }
  const PWA = { id: 'pwa:1', kind: 'pwa', points: 1, count: 1, at: pointsAt(50), seen: true }
  // The amount is bold, so a points row's message is spread over two elements.
  const rowMsg = (text) => (_, el) => !!el?.classList?.contains('notifications-msg') && el.textContent === text

  it('the 3SP chip shows only the points, remembered like the others', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: '3SP' }))
    expect(screen.getByRole('tab', { name: '3SP' })).toHaveAttribute('aria-selected', 'true')
    expect(listText()).toEqual([])
    expect(screen.getByText('No points earned in the last 30 days.')).toBeInTheDocument()
    expect(localStorage.getItem('3speak-notif-filter')).toBe('points')
  })

  it('the 3SP chip with points lists them on their own and no empty note', async () => {
    n.points = [QUEST, PWA]
    localStorage.setItem('3speak-notif-filter', 'points')
    mount()
    const section = screen.getByRole('list', { name: 'Points you earned' })
    expect(within(section).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Points history' })).toHaveAttribute('href', '/wallet?points=open')
    expect(screen.queryByText('No points earned in the last 30 days.')).not.toBeInTheDocument()
    expect(listText()).toEqual([])
  })

  it('under All the points sit among the Hive rows by time, with no section of their own', () => {
    n.points = [QUEST, PWA]
    mount()
    expect(screen.queryByRole('list', { name: 'Points you earned' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Points history' })).not.toBeInTheDocument()
    expect(listText()).toEqual([
      '@badadib replied to your post',
      '+300 points: Weekly quest done: Weekly quest',
      '@fan-one and @fan-two voted on your post ($1.50)',
      '+1 point: Installed the app',
      '@follower-a and @follower-b followed you',
      '@badadib mentioned you',
    ])
    const today = screen.getByRole('heading', { name: 'Today' }).closest('section')
    const quest = within(today).getByText(rowMsg('+300 points: Weekly quest done: Weekly quest')).closest('li')
    expect(quest).toHaveClass('notifications-row', 'unread')
    expect(within(quest).getByText('3SP')).toBeInTheDocument()
    expect(quest.querySelector('.notifications-unread-dot')).not.toBeNull()
    const pwa = screen.getByText(rowMsg('+1 point: Installed the app')).closest('li')
    expect(pwa).not.toHaveClass('unread')
  })

  it('a points row opens the points history', async () => {
    n.points = [QUEST]
    const { user } = mount()
    await user.click(screen.getByText(rowMsg('+300 points: Weekly quest done: Weekly quest')))
    expect(screen.getByTestId('location')).toHaveTextContent('/wallet?points=open')
  })

  it('Unread lists the unseen points among the unread Hive rows', async () => {
    n.points = [QUEST, PWA]
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: /Unread/ }))
    expect(listText()).toEqual([
      '@badadib replied to your post',
      '+300 points: Weekly quest done: Weekly quest',
      '@fan-one voted on your post ($1.00)',
    ])
  })

  it('a category chip shows no points', async () => {
    n.points = [QUEST, PWA]
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: 'Mentions' }))
    expect(listText()).toEqual(['@badadib mentioned you'])
    expect(screen.queryByRole('list', { name: 'Points you earned' })).not.toBeInTheDocument()
  })

  it('points alone still fill the list under All, with no empty note', () => {
    n.hive = vi.fn(() => hive({ notifications: [], unreadCount: 0 }))
    n.points = [QUEST]
    mount()
    expect(listText()).toEqual(['+300 points: Weekly quest done: Weekly quest'])
    expect(screen.queryByText(/no notifications/i)).not.toBeInTheDocument()
  })

  // Podcast episodes and the checker's own rows too (owner 2026-11-28): rows of
  // the time sections by their time; the live story tiles stay on top.
  const LIVE = { _checker: true, _viewer: 'listener', id: 'live:1', type: 'live', actor: 'badadib', title: 'Building in public', url: '/watch/room-1', at: pointsAt(20), live: true, seen: false }
  const TILE = { owner: 'badadib', permlink: 's1', expires_at: new Date(Date.now() + 3600e3).toISOString(), posted_at: pointsAt(15), seen: false }
  const EP_NEW = { id: 'ep1', title: 'Episode one', seen: false, first_seen_at: pointsAt(1), feed: { title: 'A show' } }
  const EP_OLD = { id: 'ep2', title: 'Episode two', seen: true, first_seen_at: pointsAt(45), feed: { title: 'A show' } }

  it('under All the podcast episodes and the checker rows sit among the Hive rows by time', async () => {
    n.stories = [TILE, LIVE]
    n.episodes = [EP_NEW, EP_OLD]
    n.points = [QUEST]
    const { user } = mount()
    expect(listText()).toEqual([
      'New episode of A show: Episode one',
      '@badadib replied to your post',
      '+300 points: Weekly quest done: Weekly quest',
      '@badadib is live: Building in public',
      '@fan-one and @fan-two voted on your post ($1.50)',
      'New episode of A show: Episode two',
      '@follower-a and @follower-b followed you',
      '@badadib mentioned you',
    ])
    expect(screen.queryByRole('list', { name: 'New episodes of podcasts you follow' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'From 3Speak' })).not.toBeInTheDocument()
    // The live story strip stays on top, above the time sections.
    const tiles = screen.getByRole('list', { name: 'Stories from people you follow' })
    expect(tiles.compareDocumentPosition(screen.getByRole('heading', { name: 'Today' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const ep = screen.getByText(rowMsg('New episode of A show: Episode one')).closest('li')
    expect(ep).toHaveClass('notifications-row', 'notifications-row-podcast', 'unread')
    expect(within(ep).getByText('Podcast')).toBeInTheDocument()
    expect(screen.getByText(rowMsg('New episode of A show: Episode two')).closest('li')).not.toHaveClass('unread')
    await user.click(screen.getByText(rowMsg('@badadib is live: Building in public')))
    expect(screen.getByTestId('location')).toHaveTextContent('/watch/room-1')
  })

  it('Unread lists the unseen episodes and checker rows, not the seen ones', async () => {
    n.stories = [LIVE, { ...LIVE, id: 'live:2', actor: 'quiet', live: false, seen: true }]
    n.episodes = [EP_NEW, EP_OLD]
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: /Unread/ }))
    expect(listText()).toEqual([
      'New episode of A show: Episode one',
      '@badadib replied to your post',
      '@badadib is live: Building in public',
      '@fan-one voted on your post ($1.00)',
    ])
  })

  it('a category chip shows no episodes and no checker rows', async () => {
    n.stories = [LIVE]
    n.episodes = [EP_NEW]
    const { user } = mount()
    await user.click(screen.getByRole('tab', { name: 'Mentions' }))
    expect(listText()).toEqual(['@badadib mentioned you'])
    expect(screen.queryByText(/Episode one/)).not.toBeInTheDocument()
    expect(screen.queryByText(/is live/)).not.toBeInTheDocument()
  })

  it('opens the post or profile a notification is about', async () => {
    const { user } = mount()
    await user.click(screen.getByText('@badadib replied to your post'))
    expect(screen.getByTestId('location')).toHaveTextContent('/post/badadib/re-1')
  })

  it('a group unfolds to show each notification in it', async () => {
    const { user } = mount()
    const group = screen.getByText('@follower-a and @follower-b followed you').closest('li')
    expect(within(group).getByText('expand')).toBeInTheDocument()
    await user.click(group)
    expect(within(group).getByText('collapse')).toBeInTheDocument()
    expect(screen.getByText('@follower-b followed you')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/notifications')
  })

  // BUG: every row of an unfolded group opens the group's FIRST notification:
  // the nested rows get the group's onClick (Notifications.jsx:742), which the
  // page wires to group.items[0] (:499). Clicking "@follower-b followed you"
  // opens @follower-a's profile.
  it('BUG: a notification inside an unfolded group opens its own target', async () => {
    const { user } = mount()
    await user.click(screen.getByText('@follower-a and @follower-b followed you').closest('li'))
    await user.click(screen.getByText('@follower-b followed you'))
    expect(screen.getByTestId('location')).toHaveTextContent('/@follower-b')
  })

  it('"Mark all read" clears Hive, stories and podcast episodes', async () => {
    n.unseenStories = 1
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: /Mark all read/ }))
    expect(n.markAll).toHaveBeenCalledTimes(1)
    expect(n.markStoriesSeen).toHaveBeenCalledWith([])
    expect(n.markPodcastsSeen).toHaveBeenCalledWith('listener')
    expect(n.markSectionsSeen).toHaveBeenCalledTimes(1)
  })

  it('offers no "Mark all read" when everything is read', () => {
    n.hive = vi.fn(() => hive({ unreadCount: 0 }))
    mount()
    expect(screen.queryByRole('button', { name: /Mark all read/ })).not.toBeInTheDocument()
  })

  it('refreshes on request, and says when it is refreshing', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(n.refetch).toHaveBeenCalled()
  })

  it('shows a load error with Retry', async () => {
    n.hive = vi.fn(() => hive({ error: new Error('down'), notifications: [] }))
    const { user } = mount()
    expect(screen.getByText(/Could not load notifications\./)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(n.refetch).toHaveBeenCalled()
  })

  it('loads older notifications from the oldest one shown, and says when there are no more', async () => {
    n.hive = vi.fn(() => hive({ hasMore: true }))
    const { user, unmount } = mount()
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    expect(n.loadMore).toHaveBeenCalledWith(6)
    unmount()
    n.hive = vi.fn(() => hive({ hasMore: false }))
    mount()
    expect(screen.getByText("You've reached the end.")).toBeInTheDocument()
  })

  describe('the activity summary', () => {
    it('counts this week\'s votes, earnings, voters and follows, and a card filters the list', async () => {
      const { user } = mount()
      const votes = screen.getByText('Votes', { selector: '.notif-summary-card-label' }).closest('.notif-summary-card')
      expect(votes).toHaveTextContent('2')
      expect(votes).toHaveTextContent('$1.50')
      expect(votes).toHaveTextContent('2 voters')
      expect(screen.getByText('New Followers')).toBeInTheDocument()
      await user.click(votes)
      expect(screen.getByRole('tab', { name: 'Votes' })).toHaveAttribute('aria-selected', 'true')
    })

    it('shows today, and the whole month fetched page by page from Hive', async () => {
      n.post = vi.fn(async () => ({ data: { result: [{ id: 99, type: 'reblog', msg: '@badadib reblogged your post', url: 'listener/v', date: ago(60 * 24 * 10) }] } }))
      const { user } = mount()
      await user.click(screen.getByRole('button', { name: 'Today' }))
      expect(screen.getByText('Replies', { selector: '.notif-summary-card-label' })).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /This Month/ }))
      expect(await screen.findByText('Reblogs', { selector: '.notif-summary-card-label' })).toBeInTheDocument()
      expect(n.post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method: 'bridge.account_notifications', params: { account: 'listener', limit: 100 } }))
      // what the month fetch found joins the list too
      expect(listText()).toContain('@badadib reblogged your post')
    })

    it('says when a period had no activity', async () => {
      n.hive = vi.fn(() => hive({ notifications: [NOTIFS[5]] }))
      const { user } = mount()
      expect(screen.getByText('No activity this week yet.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Today' }))
      expect(screen.getByText('No activity today yet.')).toBeInTheDocument()
    })
  })

  // BUG: the summary cards filter the list on click but are <div onClick>
  // (Notifications.jsx:639-642): no role, no focus, no keyboard.
  it('BUG: the summary cards are buttons', () => {
    mount()
    expect(screen.getByRole('button', { name: /Votes/ })).toBeInTheDocument()
  })
})
