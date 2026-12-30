// @vitest-environment jsdom
// The account menu the avatar opens (components/nav/ProfileNav.jsx, 07d + 42b):
// who is signed in with the theme button and a Switch (change account), their
// voting power and resource credits, their places as tiles, the folders that
// hold everything else (Creator tools, Community, Help and 3Speak), and the ways
// it closes (Escape, the backdrop, moving to another page).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'
import i18n from '../../../src/i18n'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/hiveUtils', () => ({ getVotePower: (...a) => m.votePower(...a) }))
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveUrl: () => 'https://api.hive.example/', ensureHealthyNode: async () => 'https://node.example/' }))
vi.mock('../../../src/utils/config', async (importOriginal) => ({ ...(await importOriginal()), adsEnabledFor: () => m.ads, automationsEnabledFor: () => m.automations, narrationEnabledFor: () => m.narration, ENABLE_SUBS: true }))
// null = still asking the checker, then { premium }.
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: (u) => (u ? m.premium : null) }))
vi.mock('../../../src/hooks/useCanImportVideos', () => ({ default: () => false }))
vi.mock('../../../src/hooks/getUserDetails', () => ({ useGetMyQuery: () => ({ data: null }) }))
vi.mock('../../../src/utils/avatarCache', () => ({ useAvatarUrl: (u) => `/img/u/${u}/avatar` }))
vi.mock('../../../src/lib/incubation', () => ({
  fetchBackfillSummary: async () => ({ pending: m.backlog }),
  // A warm-up account's goals (the menu's path block): 1 of 2 done, half way.
  fetchIncubationProgress: async () => ({ tasks: [{ type: 'video', done: false, have: 0, need: 3 }, { type: 'follow', done: true, have: 5, need: 5 }] }),
  onIncubationProgress: () => () => {},
  progressFraction: (tasks) => tasks.filter((t) => t.done).length / tasks.length,
}))
vi.mock('../../../src/lib/referralLinks', () => ({ fetchMyInviteLinks: async () => ({ links: m.invites }) }))
vi.mock('../../../src/lib/translatorApi', () => ({ isTranslatorName: async () => m.translator }))
vi.mock('../../../src/components/LeaderboardBadges/LeaderboardBadges', () => ({ default: () => <a href="/leaderboard?board=views">Top 10 views</a> }))
vi.mock('../../../src/utils/pwaInstall', () => ({ usePwaInstall: () => m.pwa }))
vi.mock('../../../src/context/ChatContext', () => ({ useChat: () => ({ ready: false, warmup: false }) }))
vi.mock('../../../src/lib/shareBountyApi', () => ({ useShareEarnOpen: () => m.shareEarn !== false }))
vi.mock('../../../src/components/Wallet/channelPoints', () => ({
  usePointsInfoStatus: (u) => {
    m.pointsAskedFor.push(u)
    return { info: u && m.points != null ? { balance: m.points } : null, loading: !!u && m.points == null && m.pointsLoading }
  },
}))
vi.mock('../../../src/lib/helperScore', () => ({ useHelperScore: (u) => (u && m.helper ? m.helper : null) }))
vi.mock('../../../src/hooks/useServerUnread', () => ({ useServerUnread: () => ({ unreadCount: 0 }) }))
vi.mock('../../../src/components/SettingsModal/SettingsModal', () => ({ default: ({ isOpen }) => (isOpen ? <div role="dialog" aria-label="Settings" /> : null) }))

const { toast } = await import('sonner')
const { useAppStore } = await import('../../../src/lib/store')
const { default: ProfileNav } = await import('../../../src/components/nav/ProfileNav.jsx')

function GoElsewhere() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate('/somewhere-else')}>Go elsewhere</button>
}

function mount(props = {}) {
  const onclose = vi.fn()
  const openLoginModal = vi.fn()
  const r = renderWithProviders(<><ProfileNav isVisible onclose={onclose} openLoginModal={openLoginModal} {...props} /><GoElsewhere /></>, { route: '/feed' })
  return { ...r, onclose, openLoginModal, menu: () => screen.getByRole('dialog', { name: 'Account menu' }) }
}

beforeEach(() => {
  Object.assign(m, {
    votePower: vi.fn(async () => ({ vp: 8750, rcPercent: 64.321 })),
    ads: false, automations: false, narration: false, backlog: 0, invites: [], translator: false, points: null, pointsLoading: false, pointsAskedFor: [], helper: null, premium: null,
    pwa: { canInstallPrompt: false, isIOS: false, showInstall: false, promptInstall: vi.fn() },
  })
  useAppStore.setState({ user: 'badadib', incubationHandle: null, LogOut: vi.fn() })
  // A phone: the bottom bar shows, so the menu carries Groups, Live and Chat.
  stubMatchMedia(true)
})

// Opens one of the folders by its title.
const openFolder = (user, name) => user.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))
afterEach(() => localStorage.clear())

// Every place the menu leads to, in order: Switch, the tiles, Layout, the open folder's rows.
const entries = (menu) => [...menu.querySelectorAll('.pn-switch, .pn-pro-link, .pn-tile, .pn-layout-row, .pn-item')]

describe('the account menu', () => {
  it('names the account and shows its voting power and resource credits', async () => {
    const { menu } = mount()
    expect(within(menu()).getByText('@badadib')).toBeInTheDocument()
    expect(within(menu()).getByRole('link', { name: 'My channel' })).toHaveAttribute('href', '/profile')
    expect(await within(menu()).findByText('87.50%')).toBeInTheDocument()
    expect(within(menu()).getByText('64.32%')).toBeInTheDocument()
    expect(m.votePower).toHaveBeenCalledWith('badadib')
  })

  it('shows the 3Speak Points balance beside the meters, short, linking to the wallet', async () => {
    m.points = 4209
    const { menu } = mount()
    // Label and balance in one row, the balance short; the full number in the tooltip.
    const link = within(menu()).getByRole('link', { name: '4.2K' })
    expect(link).toHaveAttribute('href', '/wallet')
    expect(link.getAttribute('title')).toContain('4,209')
    expect(link.closest('.pn-meter')).toHaveTextContent('Points')
    expect(link.closest('.pn-meters')).toHaveClass('has-points')
  })

  it('without a points balance there is no third column', () => {
    const { menu } = mount()
    expect(within(menu()).queryByRole('button', { name: 'About Points' })).toBeNull()
    expect(menu().querySelector('.pn-meters')).not.toHaveClass('has-points')
  })

  it('while the balance loads its place is held, so the helper score never starts in the points column', () => {
    m.pointsLoading = true
    m.helper = { percent: 29, maxPercent: 33, days: 30, helped: 12, comments: 7, remixes: 1, boosts: 3, tags: 2 }
    const { menu } = mount()
    const meters = menu().querySelector('.pn-meters')
    expect(meters).toHaveClass('has-points')
    const cells = [...meters.querySelectorAll('.pn-meter')]
    expect(cells.map((c) => c.className)).toEqual(['pn-meter', 'pn-meter is-rc', 'pn-meter is-points', 'pn-meter is-helper'])
    expect(cells[2]).toHaveAttribute('aria-busy', 'true')
    expect(cells[2]).toHaveTextContent('Points')
    expect(cells[2].querySelector('.pn-points-skel')).not.toBeNull()
    expect(within(cells[2]).queryByRole('link')).toBeNull()
  })

  it('a points server without a balance for the account: no Points place once the read is done', () => {
    m.pointsLoading = false
    const { menu } = mount()
    expect(menu().querySelector('.pn-meter.is-points')).toBeNull()
  })

  it('keeps reading points after the menu closes, so the next open shows the balance at once', async () => {
    m.points = 4209
    function OpenClose() {
      const [open, setOpen] = useState(true)
      return <><ProfileNav isVisible={open} onclose={vi.fn()} /><button type="button" onClick={() => setOpen((o) => !o)}>Open or close</button></>
    }
    const { user } = renderWithProviders(<OpenClose />, { route: '/feed' })
    await user.click(screen.getByRole('button', { name: 'Open or close' }))
    expect(m.pointsAskedFor.at(-1)).toBe('badadib')
    // Another account, its menu not opened yet: nothing read for it.
    act(() => useAppStore.setState({ user: 'someoneelse' }))
    expect(m.pointsAskedFor.at(-1)).toBeNull()
  })

  it('shows the helper score beside the points, two rows of two', () => {
    m.points = 4209
    m.helper = { percent: 18, maxPercent: 33, days: 30, helped: 12, comments: 7, remixes: 1, boosts: 3, tags: 2 }
    const { menu } = mount()
    const meters = menu().querySelector('.pn-meters')
    expect(meters).toHaveClass('has-points')
    expect(meters).toHaveClass('has-helper')
    const tile = meters.querySelector('.pn-meter.is-helper')
    expect(tile).toHaveTextContent(/Helper.*\+18%/)
    // The bar fills toward the +33% max; no explainer text in the menu itself.
    expect(tile.querySelector('.pn-meter-fill').style.width).toMatch(/^54\.5/)
    expect(within(menu()).queryByText(/up to \+33%/)).toBeNull()
  })

  it('the helper (i) opens a popup with what counts and what this account did', async () => {
    m.helper = { percent: 18, maxPercent: 33, days: 30, helped: 12, comments: 7, remixes: 1, boosts: 3, tags: 2 }
    const onhold = vi.fn()
    const { user, onclose } = mount({ onhold })
    await user.click(screen.getByRole('button', { name: 'About Helper' }))
    const dialog = screen.getByRole('dialog', { name: 'Helper' })
    // A hover peek stays open behind it.
    expect(onhold).toHaveBeenCalled()
    expect(within(dialog).getByText('Yours now: +18%')).toBeInTheDocument()
    expect(within(dialog).getByText(/up to \+33%/)).toBeInTheDocument()
    expect(within(dialog).getByText(/It looks at the last 30 days/)).toBeInTheDocument()
    expect(within(dialog).getByText('Creators you helped in the last 30 days: 12')).toBeInTheDocument()
    expect(within(dialog).queryByRole('link', { name: 'Open the wallet' })).toBeNull()
    expect(within(dialog).getByText('Comments').closest('li')).toHaveTextContent('7')
    expect(within(dialog).getByText('Boosts').closest('li')).toHaveTextContent('3')
    // Escape closes the popup, not the menu under it.
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Helper' })).toBeNull()
    expect(onclose).not.toHaveBeenCalled()
  })

  it('voting power and resource credits each have an (i) that explains them', async () => {
    const { user, onclose } = mount()
    await screen.findByText('87.50%')
    await user.click(screen.getByRole('button', { name: 'About Voting power' }))
    let dialog = screen.getByRole('dialog', { name: 'Voting power' })
    expect(within(dialog).getByText('Yours now: 87.50%')).toBeInTheDocument()
    expect(within(dialog).getByText(/refills by 20% a day/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open the wallet' })).toHaveAttribute('href', '/wallet')
    await user.click(within(dialog).getByRole('button', { name: /close/i }))
    expect(screen.queryByRole('dialog', { name: (n) => n !== 'Account menu' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'About Resource credits' }))
    dialog = screen.getByRole('dialog', { name: 'Resource credits' })
    expect(within(dialog).getByText('Yours now: 64.32%')).toBeInTheDocument()
    expect(within(dialog).getByText(/Hive has no fees/)).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Open the wallet' })).toHaveAttribute('href', '/wallet')
    expect(onclose).not.toHaveBeenCalled()
  })

  it('the points (i) says how to earn and spend them and leads to the wallet', async () => {
    m.points = 4209
    const { user, onclose } = mount()
    await user.click(screen.getByRole('button', { name: 'About Points' }))
    const dialog = screen.getByRole('dialog', { name: 'Points' })
    expect(within(dialog).getByText('Yours now: 4,209')).toBeInTheDocument()
    expect(within(dialog).getByText(/weekly quests/)).toBeInTheDocument()
    const wallet = within(dialog).getByRole('link', { name: 'Open the wallet' })
    expect(wallet).toHaveAttribute('href', '/wallet')
    await user.click(wallet)
    expect(screen.queryByRole('dialog', { name: (n) => n !== 'Account menu' })).toBeNull()
    expect(onclose).toHaveBeenCalled()
  })

  it('without a helper score there is no helper tile', () => {
    const { menu } = mount()
    expect(menu().querySelector('.pn-meter.is-helper')).toBeNull()
    expect(within(menu()).queryByRole('button', { name: 'About Helper' })).toBeNull()
    expect(menu().querySelector('.pn-meters')).not.toHaveClass('has-helper')
  })

  it('shows the Hive node in use, without the scheme', async () => {
    const { user } = mount()
    await openFolder(user, 'Help and 3Speak')
    expect(await screen.findByText('node.example')).toBeInTheDocument()
  })

  // Issue #563: a followed "Powered by Hive" link to hive.io.
  it('links to hive.io as "Powered by Hive", followed (no nofollow / ugc / sponsored)', () => {
    mount()
    const link = screen.getByRole('link', { name: 'Powered by Hive' })
    expect(link).toHaveAttribute('href', 'https://hive.io')
    expect(link.getAttribute('rel')).not.toMatch(/nofollow|ugc|sponsored/)
  })

  it('keeps "Powered by Hive" in English in every language, like the site footer', async () => {
    await i18n.changeLanguage('de')
    try {
      mount()
      expect(screen.getByRole('link', { name: 'Powered by Hive' })).toHaveAttribute('href', 'https://hive.io')
    } finally {
      await i18n.changeLanguage('en')
    }
  })

  it('lists the pages every member gets, as menu items', () => {
    const { menu } = mount()
    // The visible label only: the Material Symbols glyph is ligature text.
    const label = (el) => (el.querySelector('.pn-label, .pn-folder-title') || el).textContent.trim()
    const items = entries(menu()).map(label)
    expect(items).toEqual([
      // Settings is the sixth tile, in place of Badges (owner 2026-11-21); then
      // Creator tools, the folder open at first (owner 2026-11-22, design 6).
      'Switch', 'Channel', 'Studio', 'Wallet', 'Playlists', 'History', 'Settings',
      // Full or Simple (2026-12-30).
      'Layout',
      // Memberships: the test accounts (badadib is one) while it is under test.
      // Curation left the profile's tab bar for here.
      'Analytics', 'Comment inbox', 'Curation', 'Memberships',
    ])
  })

  it('opens one folder at a time, and a closed one names what is inside', async () => {
    const { user, menu } = mount()
    const head = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
    expect(head('Creator tools')).toHaveAttribute('aria-expanded', 'true')
    expect(head('Community')).toHaveTextContent('Groups, Live, Chat, Moments, Rankings, Weekly challenge, Earn')
    expect(head('Help and 3Speak')).toHaveTextContent('About 3Speak, FAQ, Discord, X, Telegram')
    await openFolder(user, 'Community')
    expect(head('Community')).toHaveAttribute('aria-expanded', 'true')
    expect(head('Creator tools')).toHaveAttribute('aria-expanded', 'false')
    expect(within(menu()).queryByRole('link', { name: 'Analytics' })).toBeNull()
    expect(within(menu()).getByRole('link', { name: 'Rankings' })).toHaveAttribute('href', '/leaderboard')
    expect(within(menu()).getByRole('link', { name: 'Weekly challenge' })).toHaveAttribute('href', '/challenge')
    expect(within(menu()).getByRole('link', { name: 'Earn' })).toHaveAttribute('href', '/share-earn')
    expect(within(menu()).getByRole('link', { name: 'Live' })).toHaveAttribute('href', '/live')
    // Tapping the open one closes it.
    await openFolder(user, 'Community')
    expect(head('Community')).toHaveAttribute('aria-expanded', 'false')
  })

  it('Earn is listed once the checker has Share & earn on, in place of Share & earn', () => {
    mount()
    const head = screen.getByRole('button', { name: /^Community/ })
    expect(head).toHaveTextContent('Weekly challenge, Earn')
    expect(head).not.toHaveTextContent('Share & earn')
  })

  it('Earn is not listed while Share & earn is off, for an account without invite links', () => {
    m.shareEarn = false
    mount()
    const head = screen.getByRole('button', { name: /^Community/ })
    expect(head).toHaveTextContent('Groups, Live, Chat, Moments, Rankings, Weekly challenge')
    expect(head).not.toHaveTextContent(/\bEarn\b/)
    m.shareEarn = true
  })

  it('a referrer with invite links gets Earn even while Share & earn is off, and no separate Invite links', async () => {
    m.shareEarn = false
    m.invites = [{ code: 'a' }]
    const { user, menu } = mount()
    await openFolder(user, 'Community')
    expect(await within(menu()).findByRole('link', { name: 'Earn' })).toHaveAttribute('href', '/share-earn')
    expect(within(menu()).queryByRole('link', { name: 'Invite links' })).toBeNull()
    m.shareEarn = true
  })

  it('an incubating account gets no Earn, even with Share & earn on', () => {
    act(() => useAppStore.setState({ user: null, incubationHandle: 'newbie' }))
    mount()
    expect(screen.getByRole('button', { name: /^Community/ })).not.toHaveTextContent(/\bEarn\b/)
  })

  it('keeps the folder last opened open the next time', async () => {
    const first = mount()
    await openFolder(first.user, 'Help and 3Speak')
    first.unmount()
    mount()
    expect(screen.getByRole('button', { name: /^Help and 3Speak/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '/faq')
  })

  it('on a desktop Community holds no Groups, Live or Chat: the top bar has Groups, Live and Chat', async () => {
    stubMatchMedia(false)
    const { user, menu } = mount()
    await openFolder(user, 'Community')
    const names = entries(menu()).map((el) => (el.querySelector('.pn-label, .pn-folder-title') || el).textContent.trim())
    expect(names).toContain('Rankings')
    for (const gone of ['Groups', 'Live', 'Chat']) expect(names).not.toContain(gone)
  })

  it('an account with no creator pages has no Creator tools folder', () => {
    useAppStore.setState({ user: null, incubationHandle: 'newbie' })
    mount()
    expect(screen.queryByRole('button', { name: /^Creator tools/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Community/ })).toBeInTheDocument()
  })

  it('the comment inbox is the Comments tab of your own profile', () => {
    const { menu } = mount()
    expect(within(menu()).getByRole('link', { name: 'Comment inbox' })).toHaveAttribute('href', '/profile?tab=comments')
  })

  it('Curation is the Curation view of your own profile (it left the tab bar)', () => {
    const { menu } = mount()
    expect(within(menu()).getByRole('link', { name: 'Curation' })).toHaveAttribute('href', '/profile?tab=curation')
  })

  it('adds Automations (closed beta) only for the accounts in it', () => {
    m.automations = true
    const { menu } = mount()
    expect(within(menu()).getByRole('link', { name: 'Automations' })).toHaveAttribute('href', '/automations')
  })

  it('adds Narrate a post (blog to podcast) only for the accounts it is open for', () => {
    m.narration = true
    const { menu } = mount()
    expect(within(menu()).getByRole('link', { name: 'Narrate a post' })).toHaveAttribute('href', '/narrate')
  })

  it('adds Advertise, the translation editor and the publish backlog for those who have them (invite links are on Earn)', async () => {
    m.ads = true
    m.invites = [{ code: 'a' }]
    m.translator = true
    m.backlog = 3
    const { menu } = mount()
    expect(await within(menu()).findByRole('link', { name: /Publish backlog/ })).toHaveTextContent('3')
    expect(within(menu()).getByRole('link', { name: 'Advertise' })).toHaveAttribute('href', '/advertise')
    expect(within(menu()).queryByRole('link', { name: 'Invite links' })).toBeNull()
    expect(await within(menu()).findByRole('link', { name: 'Edit translations' })).toHaveAttribute('href', '/translate')
  })

  it('an account still incubating gets no wallet, meters or analytics', () => {
    act(() => useAppStore.setState({ user: null, incubationHandle: 'newbie' }))
    const { menu } = mount()
    expect(within(menu()).getByText('@newbie')).toBeInTheDocument()
    expect(within(menu()).queryByRole('button', { name: 'Wallet' })).not.toBeInTheDocument()
    expect(within(menu()).queryByRole('link', { name: 'Analytics' })).not.toBeInTheDocument()
    expect(within(menu()).queryByRole('link', { name: 'Comment inbox' })).not.toBeInTheDocument()
    expect(within(menu()).queryByRole('link', { name: 'Curation' })).not.toBeInTheDocument()
    expect(within(menu()).queryByText('VP')).not.toBeInTheDocument()
  })

  it('an account still incubating sees its path to a Hive account instead (owner 2026-11-12)', async () => {
    act(() => useAppStore.setState({ user: null, incubationHandle: 'newbie' }))
    const { menu } = mount()
    expect(await within(menu()).findByText('Your path to a Hive account')).toBeInTheDocument()
    expect(within(menu()).getByText('1 of 2 done')).toBeInTheDocument()
    expect(within(menu()).getByText('50%')).toBeInTheDocument()
    expect(within(menu()).getByRole('link', { name: /Your path to a Hive account/ })).toHaveAttribute('href', '/profile')
  })

  it('a Hive account has no path block', () => {
    const { menu } = mount()
    expect(within(menu()).queryByText('Your path to a Hive account')).not.toBeInTheDocument()
  })

  it('Wallet opens the member\'s wallet and closes the menu', async () => {
    const { user, onclose } = mount()
    await user.click(screen.getByRole('button', { name: 'Wallet' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/wallet/badadib')
    expect(onclose).toHaveBeenCalled()
  })

  it('Settings opens the settings window', async () => {
    const { user, onclose } = mount()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    // Settings loads on first open (code-split), so wait for it.
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    expect(onclose).toHaveBeenCalled()
  })

  it('Change account opens the login window', async () => {
    const { user, onclose, openLoginModal } = mount()
    await user.click(screen.getByRole('button', { name: 'Change account' }))
    expect(onclose).toHaveBeenCalled()
    expect(openLoginModal).toHaveBeenCalledTimes(1)
  })

  it('has no Log out (Switch covers changing account, owner 2026-11-12)', () => {
    localStorage.setItem('manteauth_login', 'true')
    mount()
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull()
  })

  it('closes on Escape, on the backdrop, and when the page changes, but not on a click inside', async () => {
    const { user, onclose, menu } = mount()
    await user.click(within(menu()).getByText('@badadib'))
    expect(onclose).not.toHaveBeenCalled()
    await user.keyboard('{Escape}')
    expect(onclose).toHaveBeenCalledTimes(1)
    await user.click(document.querySelector('.profilenav-container'))
    expect(onclose).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: 'Go elsewhere' }))
    await waitFor(() => expect(onclose).toHaveBeenCalledTimes(3))
  })

  it('following one of the badges closes the menu', async () => {
    const { user, onclose } = mount()
    await user.click(screen.getByRole('link', { name: 'Top 10 views' }))
    expect(onclose).toHaveBeenCalled()
  })

  it('on an iPhone, Install explains the Share-sheet way', async () => {
    m.pwa = { canInstallPrompt: false, isIOS: true, showInstall: true, promptInstall: vi.fn() }
    const { user } = mount()
    await openFolder(user, 'Help and 3Speak')
    await user.click(screen.getByRole('button', { name: 'Install App' }))
    expect(toast).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ description: expect.stringMatching(/Add to Home Screen/) }))
    expect(m.pwa.promptInstall).not.toHaveBeenCalled()
  })

  it('elsewhere, Install asks the browser to install the app', async () => {
    m.pwa = { canInstallPrompt: true, isIOS: false, showInstall: true, promptInstall: vi.fn() }
    const { user } = mount()
    await openFolder(user, 'Help and 3Speak')
    await user.click(screen.getByRole('button', { name: 'Install App' }))
    expect(m.pwa.promptInstall).toHaveBeenCalledTimes(1)
  })

  it('has no "Hide pages" switch any more (owner 2026-11-12)', () => {
    mount()
    expect(screen.queryByRole('button', { name: /Hide pages|Show pages/ })).toBeNull()
  })

  it('the moon button by Switch turns dark mode on and off', async () => {
    act(() => useAppStore.getState().setTheme('dark'))
    const { user } = mount()
    const moon = screen.getByRole('switch', { name: 'Dark theme' })
    expect(moon).toHaveAttribute('aria-checked', 'true')
    expect(moon).toHaveAttribute('title', 'Switch to light mode')
    await user.click(moon)
    expect(useAppStore.getState().theme).toBe('light')
    expect(screen.getByRole('switch', { name: 'Dark theme' })).toHaveAttribute('aria-checked', 'false')
  })

  it('offers Get 3Speak Pro under the meters to an account without Pro, linking to the plans', async () => {
    m.premium = { premium: false }
    const { user, onclose, menu } = mount()
    const link = within(menu()).getByRole('link', { name: /Get 3Speak Pro/ })
    expect(link).toHaveAttribute('href', '/wallet/badadib#pro')
    // Right after the meters, before the tiles.
    expect(link.closest('.pn-pro').previousElementSibling).toHaveClass('pn-meters')
    await user.click(link)
    expect(onclose).toHaveBeenCalled()
  })

  it('does not offer Pro to a Pro account, nor while the answer is not in yet', () => {
    m.premium = { premium: true }
    const { unmount } = mount()
    expect(screen.queryByRole('link', { name: /Get 3Speak Pro/ })).toBeNull()
    unmount()
    m.premium = null
    mount()
    expect(screen.queryByRole('link', { name: /Get 3Speak Pro/ })).toBeNull()
  })

  it('its x hides Get 3Speak Pro on this device, and the menu stays open', async () => {
    m.premium = { premium: false }
    const { user, onclose, unmount } = mount()
    await user.click(screen.getByRole('button', { name: 'Hide on this device' }))
    expect(screen.queryByRole('link', { name: /Get 3Speak Pro/ })).toBeNull()
    expect(onclose).not.toHaveBeenCalled()
    expect(localStorage.getItem('3speak_pro_cta_hidden')).toBe('1')
    unmount()
    mount()
    expect(screen.queryByRole('link', { name: /Get 3Speak Pro/ })).toBeNull()
  })

  it('no Get 3Speak Pro during the warm-up (no Hive account yet)', () => {
    m.premium = { premium: false }
    useAppStore.setState({ user: null, incubationHandle: 'newbie' })
    mount()
    expect(screen.queryByRole('link', { name: /Get 3Speak Pro/ })).toBeNull()
  })

  it('links to 3Speak on Discord, X and Telegram in new tabs, in the Help folder', async () => {
    const { user } = mount()
    await openFolder(user, 'Help and 3Speak')
    for (const name of ['3Speak on Discord', '3Speak on X', '3Speak on Telegram']) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('target', '_blank')
    }
  })
})
