// @vitest-environment jsdom
/**
 * The channel page (page/ProfilePage): one component for your own channel
 * (/profile) and someone else's (/@user). The header keeps a few actions up
 * front and the rest in More; the tab bar is short, with Videos, Shorts, Audio
 * and Streams as chips in Content, and every old ?tab= still opens its view.
 * What only the owner gets never shows to a visitor, and the other way round.
 * The sections themselves are stand-ins: only the frame is under test.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const h = vi.hoisted(() => ({ follows: false, wall: false, linksHref: null, exists: true, moderated: false }))

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ success: () => {}, error: () => {} }) }))
vi.mock('axios', async (importOriginal) => {
  const real = (await importOriginal()).default
  return { default: Object.assign(Object.create(real), { create: real.create.bind(real), get: vi.fn(async () => ({ data: {} })) }) }
})
vi.mock('../../../src/hive-api/api', () => ({
  getFollowers: async () => ({ follower_count: 1 }),
  getRelationshipBetweenAccounts: async () => ({ follows: h.follows }),
  isAccountValid: async () => h.exists,
}))
vi.mock('../../../src/hive-api/hiveApi', () => ({ fetchUserShortsWithDetails: async () => ({ shorts: [], page: 1, totalPages: 1 }) }))
vi.mock('../../../src/utils/hiddenCreators', () => ({ isCreatorHidden: async () => h.moderated }))
vi.mock('../../../src/utils/userFilters', () => ({
  getHidden: async () => ({ creators: [] }), hideCreator: async () => true, unhideCreator: async () => true, refreshRailsAfterHide: () => {},
}))
vi.mock('../../../src/hooks/useOpenChat', () => ({ useOpenChat: () => () => {} }))
vi.mock('../../../src/hooks/useGalaxyFits', () => ({ default: () => false }))
vi.mock('../../../src/hooks/useContentBatch', () => ({ useContentBatch: () => ({ getContentForVideo: () => null }) }))
vi.mock('../../../src/hooks/useWatchHistory', () => ({ useWatchHistory: () => ({ isWatched: () => false }) }))
vi.mock('../../../src/hooks/useViewCounts', () => ({ default: () => ({ getViewCount: () => 0 }) }))
vi.mock('../../../src/hooks/useUserPlaylists', () => ({ useUserPlaylists: () => ({ data: [], isLoading: false }) }))
vi.mock('../../../src/hooks/useMyPlaylists', () => ({ useMyPlaylists: () => ({ data: [], isLoading: false, refetch: () => {} }) }))
vi.mock('../../../src/hooks/useWatchedVideos', () => ({ useWatchedVideosCount: () => ({ data: 0, isLoading: false }) }))
vi.mock('../../../src/hooks/useMemberships', () => ({ useMembershipSettings: () => ({ data: h.wall ? { perks: { wall: true } } : null }) }))
vi.mock('../../../src/lib/snaps', () => ({ fetchSnaps: async () => ({ total: 0 }) }))
vi.mock('../../../src/lib/supports', () => ({ useSupporters: () => ({ data: { total: 0 } }), useSupported: () => ({ data: { total: 0 } }) }))
vi.mock('../../../src/components/Wallet/channelPoints', () => ({ usePointsInfo: () => null, usePointsShop: () => null }))
vi.mock('../../../src/utils/scheduledPosts', () => ({ fetchScheduledPosts: async () => [], normalizeScheduledForCard: (x) => x }))
vi.mock('../../../src/components/Userprofilepage/useLinksPageHref', () => ({ useLinksPageHref: () => h.linksHref }))
// The header: just its action row, so the test reads what the viewer can do.
vi.mock('../../../src/components/ProfileHeader/ProfileHeader', () => ({ default: ({ nameActions, aside }) => <><div data-testid="actions">{nameActions}</div><div data-testid="aside">{aside}</div></> }))
// Edit profile: whether it is open, and at which section (Links & payouts).
vi.mock('../../../src/components/WelcomePrompt/ProfileEditModal', () => ({
  default: ({ open, section }) => (open ? <div role="dialog" aria-label="Edit your profile" data-section={section || ''} /> : null),
}))
vi.mock('../../../src/components/memberships/JoinMembershipButton', () => ({ default: () => null }))
vi.mock('../../../src/components/NotifyLevel/NotifyLevelButton', () => ({ default: ({ open }) => (open ? <div role="dialog">notify levels</div> : null) }))
vi.mock('../../../src/components/modal/ReportModal', () => ({ default: () => null, isReported: () => false }))
vi.mock('../../../src/components/modal/AddSocialLink_modal', () => ({ default: () => null, SOCIAL_LINKS_CHANGED: 'social-links-changed' }))
vi.mock('../../../src/components/Cards/PlaylistCard', () => ({ default: () => null, PlaylistCardSkeleton: () => null }))
vi.mock('../../../src/components/Userprofilepage/ProfileStreams', () => ({ default: () => <p>streams list</p>, ProfileLiveNow: () => null }))
vi.mock('../../../src/components/Userprofilepage/ProfileOverview', () => ({ default: () => <p>overview</p> }))
vi.mock('../../../src/components/Userprofilepage/UserAudioList', () => ({ default: () => <p>audio list</p> }))
vi.mock('../../../src/components/Userprofilepage/CommunitySnaps', () => ({ default: () => <p>posts list</p> }))
vi.mock('../../../src/components/memberships/MembersWall', () => ({ default: () => <p>members wall</p> }))
vi.mock('../../../src/page/Curation', () => ({ CurationView: () => <p>curation view</p> }))
vi.mock('../../../src/components/CreatorStats/CreatorStats', () => ({ default: () => <p>analytics view</p> }))
vi.mock('../../../src/components/CommentInbox/CommentInbox', () => ({ default: () => <p>comment inbox</p> }))
vi.mock('../../../src/components/Supporters/PointsSupporters', () => ({ default: ({ channel }) => <p>points supporters of {channel}</p> }))
for (const p of [
  'Cards/Card3', 'Cards/CardSkeleton', 'Cards/WatchedPlaylistCard', 'Cards/WatchLaterPlaylistCard',
  'Userprofilepage/Follower', 'Userprofilepage/ProfileSkeleton', 'Userprofilepage/SocialLinks',
  'Userprofilepage/ProfileEmptyState', 'Episodes/ChannelSeries', 'tip-reward/TipModal',
  'Spotlight/SpotlightEditor', 'Premiere/UpcomingPremieres', 'LeaderboardBadges/LeaderboardBadges',
  'Supporters/SupportersList', 'Shop/ShopDialog', 'HiveBadges/HiveBadges',
  'ProfileHeader/ProfileStats', 'Collabs/CollabInvites',
  'modal/EditVideoHintModal', 'PlaylistTypePicker/PlaylistTypePicker',
]) vi.doMock(`../../../src/components/${p}`, () => ({ default: () => null }))

window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })

const { useAppStore } = await import('../../../src/lib/store')
const { default: axios } = await import('axios')
const { default: ProfilePage } = await import('../../../src/page/ProfilePage.jsx')
const inProgressCalls = () => axios.get.mock.calls.filter(([url]) => String(url).includes('/api/upload/in-progress'))
// The Videos list (its paging in `params`), not the stream-recordings count.
const videoListCalls = () => axios.get.mock.calls.filter(([url, config]) => String(url).endsWith('/api/my-videos') && config?.params)

const tabNames = () => within(screen.getByRole('tablist', { name: 'Customize your profile' })).getAllByRole('tab').map((b) => b.textContent)
const selectedTab = () => within(screen.getByRole('tablist', { name: 'Customize your profile' })).getByRole('tab', { selected: true }).textContent
const chips = () => screen.queryByRole('group', { name: 'Content' })
const where = () => screen.getByTestId('location').textContent
const openMore = async (user) => {
  await user.click(screen.getByRole('button', { name: 'More' }))
  return screen.getByRole('menu')
}
const menuLabels = (menu) => within(menu).getAllByRole('menuitem').map((m) => m.textContent.replace(/^[a-z_]+/, ''))

beforeEach(() => {
  h.follows = false
  h.wall = false
  h.linksHref = null
  h.exists = true
  h.moderated = false
  axios.get.mockClear()
  useAppStore.setState({ authenticated: true, user: 'fan', incubationHandle: null })
})

const visit = (route = '/@badadib') => renderWithProviders(<ProfilePage user="badadib" />, { route })

describe('someone else\'s channel', () => {
  it('Follow, Tip and Message up front; the rest in More, without Latest video or Copy link', async () => {
    const { user } = visit()
    const actions = await screen.findByTestId('actions')
    expect(within(actions).getByRole('button', { name: /Follow/ })).toBeInTheDocument()
    expect(within(actions).getByRole('button', { name: 'Tip' })).toBeInTheDocument()
    expect(within(actions).getByRole('button', { name: 'Message' })).toBeInTheDocument()
    expect(within(actions).queryByRole('button', { name: 'Share' })).toBeNull()
    const labels = menuLabels(await openMore(user))
    expect(labels).toEqual(expect.arrayContaining(['Share', 'Wallet', 'Podcast feed (RSS)', 'Curation', 'Report user']))
    expect(labels.join(' ')).not.toMatch(/Latest|Copy profile link|Notify|Analytics/)
  })

  it('Notify is in More once followed, and opens the levels', async () => {
    h.follows = true
    const { user } = visit()
    await screen.findByRole('button', { name: /Following/ })
    await user.click(within(await openMore(user)).getByRole('menuitem', { name: /Notify/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('notify levels')
  })

  it('Links is in More when the links page is only reachable that way', async () => {
    h.linksHref = '/links/badadib'
    const { user } = visit()
    await screen.findByTestId('actions')
    expect(within(await openMore(user)).getByRole('menuitem', { name: /Links/ })).toHaveAttribute('href', '/links/badadib')
  })

  it('a short tab bar; Shorts is a chip of Content and keeps its old address', async () => {
    const { user } = visit('/@badadib?tab=shorts')
    await screen.findByTestId('actions')
    expect(tabNames()).toEqual(['Overview', 'Content', 'Playlists', 'Community'])
    expect(selectedTab()).toBe('Content')
    expect(within(chips()).getByRole('button', { name: 'Shorts' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(chips()).getByRole('button', { name: 'Audio' }))
    expect(where()).toBe('/@badadib?tab=audio')
    expect(await screen.findByText('audio list')).toBeInTheDocument()
  })

  it('Content has Sort by: the order goes to the checker and stays across its chips', async () => {
    const { user } = visit('/@badadib?tab=content')
    await screen.findByTestId('actions')
    const sort = screen.getByRole('combobox', { name: 'Sort by' })
    expect(within(sort).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Newest first', 'Oldest first', 'Most viewed', 'Most votes', 'Highest rewards', 'Most comments', 'Title (A-Z)',
    ])
    expect(videoListCalls().at(-1)[1].params).toMatchObject({ sort: 'newest' })
    await user.selectOptions(sort, 'votes')
    expect(where()).toBe('/@badadib?tab=content&sort=votes')
    await waitFor(() => expect(videoListCalls().at(-1)[1].params).toMatchObject({ sort: 'votes' }))
    await user.click(within(chips()).getByRole('button', { name: 'Shorts' }))
    expect(where()).toBe('/@badadib?tab=shorts&sort=votes')
    await user.click(within(chips()).getByRole('button', { name: 'Audio' }))
    // Audio has no votes: newest first there, plays instead of views.
    const audioSort = screen.getByRole('combobox', { name: 'Sort by' })
    expect(audioSort).toHaveValue('newest')
    expect(within(audioSort).getAllByRole('option').map((o) => o.textContent)).toEqual(['Newest first', 'Oldest first', 'Most played', 'Title (A-Z)'])
  })

  it('the Overview has no Sort by, and its videos stay newest first', async () => {
    const { user } = visit('/@badadib?tab=content&sort=views')
    await screen.findByTestId('actions')
    await waitFor(() => expect(videoListCalls().at(-1)[1].params).toMatchObject({ sort: 'views' }))
    await user.click(screen.getByRole('tab', { name: 'Overview' }))
    expect(where()).toBe('/@badadib')
    expect(screen.queryByRole('combobox', { name: 'Sort by' })).toBeNull()
    await waitFor(() => expect(videoListCalls().at(-1)[1].params).toMatchObject({ sort: 'newest' }))
  })

  it('Community holds the members wall as a chip', async () => {
    h.wall = true
    const { user } = visit('/@badadib?tab=wall')
    expect(await screen.findByText('members wall')).toBeInTheDocument()
    expect(selectedTab()).toBe('Community')
    await user.click(screen.getByRole('button', { name: 'Posts' }))
    expect(where()).toBe('/@badadib?tab=community')
  })

  it('?tab=curation (where /curation/:user leads) shows Curation, marked at the end of the bar', async () => {
    visit('/@badadib?tab=curation')
    expect(await screen.findByText('curation view')).toBeInTheDocument()
    expect(tabNames().at(-1)).toBe('Curation')
    expect(selectedTab()).toBe('Curation')
  })

  it('a visitor\'s ?tab=stats shows nothing and marks no Analytics tab', async () => {
    visit('/@badadib?tab=stats')
    await screen.findByTestId('actions')
    expect(tabNames()).not.toContain('Analytics')
    expect(screen.queryByText('analytics view')).toBeNull()
  })

  it('none of the owner\'s parts: no Edit profile, no Create Playlist, no uploads poll', async () => {
    visit('/@badadib?tab=playlists')
    const actions = await screen.findByTestId('actions')
    expect(within(actions).queryByRole('button', { name: /Edit profile/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Create Playlist' })).toBeNull()
    expect(inProgressCalls()).toHaveLength(0)
  })

  it('a ?tab=comments of someone else shows no inbox', async () => {
    visit('/@badadib?tab=comments')
    await screen.findByTestId('actions')
    expect(screen.queryByText('comment inbox')).toBeNull()
    expect(tabNames()).not.toContain('Comments')
  })

  it('no such account: the 404 card', async () => {
    h.exists = false
    visit()
    expect(await screen.findByText('404')).toBeInTheDocument()
    expect(screen.queryByTestId('actions')).toBeNull()
  })

  it('a moderated creator: "not available" instead of the profile', async () => {
    h.moderated = true
    visit()
    expect(await screen.findByText('This profile is not available.')).toBeInTheDocument()
    expect(screen.queryByTestId('actions')).toBeNull()
  })
})

describe('your own channel', () => {
  beforeEach(() => useAppStore.setState({ authenticated: true, user: 'badadib' }))
  const own = (route = '/profile') => renderWithProviders(<ProfilePage />, { route })

  it('your channel under its public address moves to /profile, the whole query kept', async () => {
    renderWithProviders(<ProfilePage user="BadAdib" />, { route: '/@BadAdib?tab=community&snap=abc' })
    await screen.findByTestId('actions')
    expect(where()).toBe('/profile?tab=community&snap=abc')
  })

  it('no visitor parts (Follow, Tip, Message) and the uploads poll runs', async () => {
    own()
    const actions = await screen.findByTestId('actions')
    expect(within(actions).queryByRole('button', { name: /Follow/ })).toBeNull()
    expect(within(actions).queryByRole('button', { name: 'Tip' })).toBeNull()
    expect(within(actions).queryByRole('button', { name: 'Message' })).toBeNull()
    expect(inProgressCalls().length).toBeGreaterThan(0)
  })

  it('Supporters shows the points supporters to the owner too', async () => {
    own('/profile?tab=supporters')
    expect(await screen.findByText('points supporters of badadib')).toBeInTheDocument()
  })

  it('Playlists has Create Playlist', async () => {
    own('/profile?tab=playlists')
    expect(await screen.findByRole('button', { name: 'Create Playlist' })).toBeInTheDocument()
  })

  it('?create=playlist opens the create dialog on Playlists', async () => {
    own('/profile?create=playlist')
    expect(await screen.findByRole('dialog', { name: 'Create New Playlist' })).toBeInTheDocument()
    expect(where()).toBe('/profile?tab=playlists')
  })

  it('Edit profile opens the profile form at its top', async () => {
    const { user } = own()
    const actions = await screen.findByTestId('actions')
    await user.click(within(actions).getByRole('button', { name: /Edit profile/ }))
    expect(screen.getByRole('dialog', { name: 'Edit your profile' })).toHaveAttribute('data-section', '')
  })

  it('the "+" tile beside the linked profiles opens Edit profile at Links & payouts', async () => {
    const { user } = own()
    await user.click(within(await screen.findByTestId('aside')).getByRole('button', { name: 'Add profile' }))
    expect(screen.getByRole('dialog', { name: 'Edit your profile' })).toHaveAttribute('data-section', 'links')
  })

  it('?edit=links (Settings\' pointer) opens Edit profile at Links & payouts, then drops the param', async () => {
    own('/profile?edit=links&tab=playlists')
    expect(await screen.findByRole('dialog', { name: 'Edit your profile' })).toHaveAttribute('data-section', 'links')
    expect(where()).toBe('/profile?tab=playlists')
  })

  it('Edit profile and Share up front; Customize first in More; no Copy link or Link external', async () => {
    const { user } = own()
    const actions = await screen.findByTestId('actions')
    expect(within(actions).getByRole('button', { name: /Edit profile/ })).toBeInTheDocument()
    expect(within(actions).getByRole('button', { name: 'Share' })).toBeInTheDocument()
    const labels = menuLabels(await openMore(user))
    expect(labels[0]).toBe('Customize profile')
    expect(labels.join(' ')).not.toMatch(/Copy profile link|Link an external profile/)
  })

  it('six tabs: Analytics, Comments and Curation are in the account menu instead', async () => {
    own()
    await screen.findByTestId('actions')
    expect(tabNames()).toEqual(['Overview', 'Content', 'Playlists', 'Community', 'Supporters', 'Links'])
  })

  it.each([
    ['stats', 'Analytics', 'analytics view'],
    ['comments', 'Comments', 'comment inbox'],
    ['curation', 'Curation', 'curation view'],
  ])('/profile?tab=%s still opens it, marked while open', async (tab, label, body) => {
    own(`/profile?tab=${tab}`)
    expect(await screen.findByText(body)).toBeInTheDocument()
    expect(selectedTab()).toBe(label)
  })

  it('picking Videos after Shorts opens the videos list, chips kept', async () => {
    const { user } = own('/profile?tab=shorts')
    await screen.findByTestId('actions')
    await user.click(screen.getByRole('button', { name: 'Videos' }))
    expect(where()).toBe('/profile?tab=content')
    expect(selectedTab()).toBe('Content')
  })

  it.each(['video', 'videos', 'content'])('?tab=%s opens Content on its Videos chip', async (tab) => {
    own(`/profile?tab=${tab}`)
    await screen.findByTestId('actions')
    expect(selectedTab()).toBe('Content')
    expect(within(chips()).getByRole('button', { name: 'Videos' })).toHaveAttribute('aria-pressed', 'true')
  })
})
