// @vitest-environment jsdom
// The top bar (components/nav/Nav.jsx, 20a). The logo goes home and the section
// tabs (Home, Shorts, Audio, Live, Groups) are out, unless a member folded them
// away from the account menu; a visitor gets FAQ, Log in, Sign up (Sign up only
// where an account can be made) and Settings (a peek under the gear, a click
// opens the window); a member gets Create, which a resting mouse peeks at (a
// bottom sheet on narrow screens, also opened by the bottom bar's "+"), the
// bell and the account menu.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia, toastMessages, useFakeClock } from './_render.jsx'

const m = vi.hoisted(() => ({ butrauth: true }))
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/utils/config', async (importOriginal) => ({
  ...(await importOriginal()),
  get ENABLE_BUTRAUTH() { return m.butrauth },
}))
vi.mock('../../../src/utils/signupPossible', () => ({ useSignupPossible: () => m.signup }))
vi.mock('../../../src/utils/avatarCache', () => ({ useAvatarUrl: (u) => `/img/u/${u}/avatar/small` }))
vi.mock('../../../src/utils/advertiserAccount', () => ({
  isRememberedAdvertiser: () => m.rememberedAdvertiser,
  rememberAdvertiserAccount: (...a) => m.rememberAdvertiser(...a),
  hasAdvertiserProduct: async () => m.hasProduct,
}))
vi.mock('../../../src/components/nav/NavSearch', () => ({ default: () => <div className="navsearch-wrap"><input aria-label="Search" /></div> }))
vi.mock('../../../src/components/UploadLinks', () => ({ default: ({ heading }) => <a href="/embed-studio" data-heading={heading ? 'yes' : 'no'}>Upload a video</a> }))
vi.mock('../../../src/components/Incubation/NavProgress', () => ({ default: () => null }))
vi.mock('../../../src/hooks/useMyPlaylists', () => ({ useMyPlaylists: () => ({ data: [{ id: 'wl1', name: 'Watch Later' }] }) }))
vi.mock('../../../src/components/Incubation/IncubationBell', () => ({ default: () => <span>Incubation bell</span> }))
// Creator rows by key; only the lookup is faked, the key rule is the real one.
vi.mock('../../../src/utils/creatorSettings', async (importOriginal) => ({
  ...(await importOriginal()),
  useCreatorSettings: (key) => { if (key) m.lookedUp.push(key); return (key && m.rows[key]) || null },
}))
vi.mock('../../../src/components/nav/NotificationBell', () => ({ default: () => <span>Hive bell</span> }))
vi.mock('../../../src/components/Chat/ChatButton', () => ({ default: () => null }))
vi.mock('../../../src/components/PremiumBadge/PremiumBadge', () => ({ default: () => null }))
vi.mock('../../../src/components/SettingsModal/SettingsModal', () => ({
  default: ({ isOpen, dropdown, onClose, initialTab }) => (isOpen ? (
    <div role="dialog" data-tab={initialTab || ''} aria-label={dropdown ? (dropdown.held ? 'Settings (held under the gear)' : 'Settings (peek under the gear)') : 'Settings'}>
      <button type="button" onClick={onClose}>Close settings</button>
    </div>
  ) : null),
}))

const { useAppStore } = await import('../../../src/lib/store')
const { toast: sonner } = await import('sonner')
const { SHORTS_FEED_EVENT } = await import('../../../src/lib/shortsFeedTabs')
const { default: Nav } = await import('../../../src/components/nav/Nav.jsx')

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }
})

function mount(props = {}, opts = {}) {
  const openLoginModal = vi.fn()
  const toggleProfileNav = vi.fn()
  const r = renderWithProviders(<Nav openLoginModal={openLoginModal} toggleProfileNav={toggleProfileNav} profileMenuHover={{}} {...props} />, opts)
  return { ...r, openLoginModal, toggleProfileNav }
}
const logo = () => screen.getAllByRole('link', { name: '3Speak' })[0]
const signIn = (user = 'badadib') => act(() => useAppStore.setState({ authenticated: true, user, authChecked: true }))

beforeEach(() => {
  stubMatchMedia((q) => q === '(min-width: 641px)')
  Object.assign(m, {
    butrauth: true, signup: { loading: false, possible: true }, rememberedAdvertiser: false, hasProduct: false,
    rememberAdvertiser: vi.fn(), rows: {}, lookedUp: [],
  })
  useAppStore.setState({ authenticated: false, user: null, authChecked: true, incubationHandle: null, initializeTheme: () => {} })
  localStorage.clear()
})

describe('the top bar: the section tabs', () => {
  it('shows Home, Shorts, Audio, Live and Groups, marks the current one, and the logo goes home', () => {
    mount({}, { route: '/audio' })
    expect(logo()).toHaveAttribute('href', '/')
    const tabs = document.getElementById('nav-tabs')
    expect(within(tabs).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Home', '/'], ['Shorts', '/shorts'], ['Audio', '/audio'], ['Live', '/live'], ['Groups', '/groups'],
    ])
    expect(within(tabs).getByRole('link', { name: 'Audio' })).toHaveClass('active')
    expect(within(tabs).getByRole('link', { name: 'Home' })).not.toHaveClass('active')
  })

  // "Hide pages" is gone (owner 2026-11-12): an old saved choice is ignored.
  it('a member who once folded the tabs away sees them again', () => {
    localStorage.setItem('3speak_nav_tabs_open', 'false')
    signIn()
    mount()
    expect(document.getElementById('nav-tabs')).not.toBeNull()
  })

  // Owner 2026-12-28: like Shorts, Audio and Groups, no chevron; a mouse resting
  // on it shows the menu, a click opens All Playlists.
  it('a member gets Playlists after the sections: a resting mouse shows Watch Later, Watch History, All Playlists; a click opens All Playlists', async () => {
    signIn()
    useFakeClock()
    try {
      const { user } = mount({}, { fakeTimers: true })
      const tabs = document.getElementById('nav-tabs')
      const playlists = within(tabs).getByRole('link', { name: 'Playlists' })
      expect(playlists).toHaveAttribute('href', '/profile?tab=playlists')
      expect(playlists.querySelector('.material-symbols-rounded')).toBeNull()
      expect(playlists.textContent).toBe('Playlists')
      await user.hover(playlists)
      act(() => { vi.advanceTimersByTime(250) })
      const rows = within(screen.getByRole('menu', { name: 'Playlists' })).getAllByRole('menuitem')
        .map((el) => el.textContent.replace(/^[a-z_]+/, '').trim())
      expect(rows).toEqual(['Watch Later', 'Watch History', 'All Playlists'])
      await user.click(playlists)
      expect(screen.getByTestId('location').textContent).toBe('/profile?tab=playlists')
      expect(playlists).toHaveClass('active')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a visitor has no Playlists tab', () => {
    mount()
    expect(within(document.getElementById('nav-tabs')).queryByRole('link', { name: 'Playlists' })).toBeNull()
  })

  it('a visitor always sees them', () => {
    localStorage.setItem('3speak_nav_tabs_open', 'false')
    mount()
    expect(document.getElementById('nav-tabs')).not.toBeNull()
  })
})

// Owner 2026-12-28: a mouse resting on Shorts, Audio or Groups shows that page's
// own tabs (as the Playlists menu looks), to land on one directly; a click on
// the tab itself opens the page as before.
describe('the top bar: the tab menus of Shorts, Audio and Groups', () => {
  const tab = (name) => within(document.getElementById('nav-tabs')).getByRole('link', { name })
  // The rows of the menu under a tab, without their icon names.
  const rowsOf = (name) => within(screen.getByRole('menu', { name })).getAllByRole('menuitem')
    .map((el) => el.textContent.replace(/^[a-z_]+/, '').trim())
  const row = (name) => screen.getByRole('menuitem', { name: new RegExp(`${name}$`) })
  const here = () => screen.getByTestId('location').textContent
  async function peekAt(name, route = '/') {
    const r = mount({}, { route, fakeTimers: true })
    await r.user.hover(tab(name))
    act(() => { vi.advanceTimersByTime(250) })
    return r
  }

  beforeEach(() => {
    useFakeClock()
    useAppStore.setState({ shortsFeedMode: 'discover', interests: [] })
    sonner.error.mockClear()
  })
  afterEach(() => { vi.useRealTimers() })

  it('a mouse resting on Shorts shows Discover, My interests and Ideas; a click on the tab still opens the page', async () => {
    const { user } = mount({}, { route: '/audio', fakeTimers: true })
    await user.hover(tab('Shorts'))
    expect(screen.queryByRole('menu', { name: 'Shorts' })).toBeNull()
    act(() => { vi.advanceTimersByTime(250) })
    expect(rowsOf('Shorts')).toEqual(['Discover', 'My interests', 'Ideas'])
    await user.click(tab('Shorts'))
    expect(here()).toBe('/shorts')
    expect(useAppStore.getState().shortsFeedMode).toBe('discover')
  })

  it('from another page, the picked Shorts tab is kept and the feed opens on it', async () => {
    const { user } = await peekAt('Shorts', '/audio')
    await user.click(row('Ideas'))
    expect(useAppStore.getState().shortsFeedMode).toBe('ideas')
    expect(here()).toBe('/shorts')
  })

  it('on the Shorts feed, the page is asked to switch (it starts the tab at its top); a creator\'s feed goes to the main feed', async () => {
    const asked = vi.fn()
    window.addEventListener(SHORTS_FEED_EVENT, asked)
    try {
      const { user, unmount } = await peekAt('Shorts', '/shorts')
      await user.click(row('Ideas'))
      expect(asked.mock.calls.map(([e]) => e.detail)).toEqual(['ideas'])
      expect(useAppStore.getState().shortsFeedMode).toBe('discover')
      expect(here()).toBe('/shorts')
      unmount()

      const again = await peekAt('Shorts', '/shorts?user=badadib')
      await again.user.click(row('Ideas'))
      expect(asked).toHaveBeenCalledTimes(1)
      expect(useAppStore.getState().shortsFeedMode).toBe('ideas')
      expect(here()).toBe('/shorts')
    } finally {
      window.removeEventListener(SHORTS_FEED_EVENT, asked)
    }
  })

  it('My interests needs interests picked first: it says so, with the way to Settings, and stays', async () => {
    const { user, unmount } = await peekAt('Shorts', '/audio')
    await user.click(row('My interests'))
    expect(toastMessages(sonner.error)).toEqual(["You haven't picked any interests yet — choose them in Settings"])
    expect(sonner.error.mock.calls[0][1].action.label).toBe('Settings')
    expect(useAppStore.getState().shortsFeedMode).toBe('discover')
    expect(here()).toBe('/audio')
    unmount()

    useAppStore.setState({ interests: ['music'] })
    const again = await peekAt('Shorts', '/audio')
    await again.user.click(row('My interests'))
    expect(useAppStore.getState().shortsFeedMode).toBe('interests')
    expect(here()).toBe('/shorts')
  })

  it('Audio offers Mine, Discover and New uploads, each its own view of the page', async () => {
    const { user } = await peekAt('Audio')
    expect(rowsOf('Audio')).toEqual(['Mine', 'Discover', 'New uploads'])
    await user.click(row('New uploads'))
    expect(here()).toBe('/audio?view=new')
  })

  it('Groups offers Communities and Badges, and Joined to a member', async () => {
    const { user, unmount } = await peekAt('Groups')
    expect(rowsOf('Groups')).toEqual(['Communities', 'Badges'])
    await user.click(row('Badges'))
    expect(here()).toBe('/groups?tab=badges')
    unmount()

    signIn()
    const member = await peekAt('Groups')
    expect(rowsOf('Groups')).toEqual(['Communities', 'Joined', 'Badges'])
    await member.user.click(row('Joined'))
    expect(here()).toBe('/groups?tab=joined')
  })

  it('Home and Live have no menu', async () => {
    const { user } = mount({}, { fakeTimers: true })
    for (const name of ['Home', 'Live']) {
      await user.hover(tab(name))
      act(() => { vi.advanceTimersByTime(250) })
    }
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('the top bar for a visitor', () => {
  it('offers FAQ, Log in and Sign up', async () => {
    const { user, openLoginModal } = mount()
    expect(screen.getAllByRole('link', { name: 'Frequently asked questions' })[0]).toHaveAttribute('href', '/faq')
    await user.click(screen.getByRole('button', { name: /Log in/ }))
    expect(openLoginModal).toHaveBeenLastCalledWith('login')
    await user.click(screen.getByRole('button', { name: 'Sign up' }))
    expect(openLoginModal).toHaveBeenLastCalledWith('signup')
  })

  it('drops Sign up where no account can be made from this network', () => {
    m.signup = { loading: false, possible: false }
    mount()
    expect(screen.getByRole('button', { name: /Log in/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('shows no Sign up while that is still being checked', () => {
    m.signup = { loading: true, possible: true }
    mount()
    expect(screen.queryByRole('button', { name: 'Sign up' })).not.toBeInTheDocument()
  })

  it('shows no login buttons before the stored session has been read', () => {
    act(() => useAppStore.setState({ authChecked: false }))
    mount()
    expect(screen.queryByRole('button', { name: /Log in/ })).not.toBeInTheDocument()
  })

  it('a click on the gear opens the settings window', async () => {
    const { user } = mount()
    await user.click(document.querySelector('.nav-settings-btn'))
    // Settings loads on first open (code-split), so wait for it.
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('a mouse resting on the gear peeks at settings under it, and a click holds it there', async () => {
    useFakeClock()
    try {
      const { user } = mount({}, { fakeTimers: true })
      const gear = document.querySelector('.nav-settings-btn')
      await user.hover(gear)
      act(() => { vi.advanceTimersByTime(250) })
      expect(screen.getByRole('dialog', { name: 'Settings (peek under the gear)' })).toBeInTheDocument()
      await user.click(gear)
      expect(screen.getByRole('dialog', { name: 'Settings (held under the gear)' })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the top bar for a member', () => {
  beforeEach(() => signIn())

  it('opens Settings when /settings sent the visit Home (issue #579), once', async () => {
    const { user } = mount({}, { route: { pathname: '/', state: { openSettings: true } } })
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(screen.queryByRole('dialog', { name: 'Settings' })).not.toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('opens Settings on the tab /settings/<tab> asked for', async () => {
    mount({}, { route: { pathname: '/', state: { openSettings: 'money' } } })
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toHaveAttribute('data-tab', 'money')
  })

  it('a Settings link inside the app opens the dialog on its tab over the current page; one without a tab opens it plain', async () => {
    const { openSettings } = await import('../../../src/lib/settingsLinks')
    const { user } = mount({}, { route: '/faq' })
    let handled
    act(() => { handled = openSettings('feed') })
    expect(handled).toBe(true)
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toHaveAttribute('data-tab', 'feed')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/faq$/)
    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    act(() => { openSettings() })
    expect(await screen.findByRole('dialog', { name: 'Settings' })).toHaveAttribute('data-tab', '')
  })

  it('shows the Hive bell, or the incubation bell for an account still incubating', () => {
    const { unmount } = mount()
    expect(screen.getByText('Hive bell')).toBeInTheDocument()
    unmount()
    act(() => useAppStore.setState({ incubationHandle: 'newbie' }))
    mount()
    expect(screen.getByText('Incubation bell')).toBeInTheDocument()
  })

  it('shows Advertise to an advertiser account only', async () => {
    const { unmount } = mount()
    await act(async () => {})
    expect(screen.queryByRole('link', { name: 'Advertise' })).not.toBeInTheDocument()
    unmount()
    m.hasProduct = true
    mount()
    expect(await screen.findByRole('link', { name: 'Advertise' })).toHaveAttribute('href', '/advertise')
    expect(m.rememberAdvertiser).toHaveBeenCalledWith('badadib')
  })

  it('opens the account menu from the avatar', async () => {
    const { user, toggleProfileNav } = mount()
    await user.click(document.querySelector('.nav-avatar-wrap img'))
    expect(toggleProfileNav).toHaveBeenCalledTimes(1)
  })

  it('drops Create for a warm-up user whose ~<handle> row blocks uploads', () => {
    act(() => useAppStore.setState({ user: null, incubationHandle: 'newbie' }))
    const { unmount } = mount()
    expect(screen.getByTitle('Create')).toBeInTheDocument()
    unmount()
    m.rows['~newbie'] = { canUpload: false }
    mount()
    expect(screen.queryByTitle('Create')).not.toBeInTheDocument()
    expect(m.lookedUp).toContain('~newbie')
  })

  it('keeps Create for a Hive account even when blocked (the entries show the support notice)', () => {
    m.rows.badadib = { canUpload: false }
    mount()
    expect(screen.getByTitle('Create')).toBeInTheDocument()
    expect(m.lookedUp).toEqual([])
  })

  it('a click on Create keeps its menu open, a second click closes it', async () => {
    const { user } = mount()
    const share = screen.getByTitle('Create')
    await user.click(share)
    expect(screen.getByRole('link', { name: 'Upload a video' })).toBeInTheDocument()
    // The desktop flyout names the tiles on top; the sheet has its "Create" title instead.
    expect(screen.getByRole('link', { name: 'Upload a video' })).toHaveAttribute('data-heading', 'yes')
    await user.click(share)
    expect(document.querySelector('.nav-upload-flyout')).toHaveClass('nav-upload-flyout--leaving')
  })

  it('a mouse resting on Create peeks at its menu', async () => {
    useFakeClock()
    try {
      const { user } = mount({}, { fakeTimers: true })
      await user.hover(screen.getByTitle('Create'))
      expect(screen.queryByRole('link', { name: 'Upload a video' })).not.toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(250) })
      expect(screen.getByRole('link', { name: 'Upload a video' })).toBeInTheDocument()
      await user.unhover(screen.getByTitle('Create'))
      act(() => { vi.advanceTimersByTime(500) })
      expect(screen.queryByRole('link', { name: 'Upload a video' })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('on a narrow screen Create opens a bottom sheet with a close button', async () => {
    stubMatchMedia((q) => q === '(max-width: 1024px)')
    const { user } = mount()
    await user.click(screen.getByTitle('Create'))
    const sheet = screen.getByRole('dialog', { name: 'Create' })
    expect(within(sheet).getByRole('link', { name: 'Upload a video' })).toBeInTheDocument()
    expect(within(sheet).getByRole('link', { name: 'Upload a video' })).toHaveAttribute('data-heading', 'no')
    await user.click(within(sheet).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Create' })).not.toBeInTheDocument()
  })

  // BUG: three of the bar's controls are not buttons: the Share trigger is a
  // <div onClick> (Nav.jsx:182), the settings gear an <svg onClick> (:513, :548) and the
  // account avatar a <span onClick> (:514). None takes keyboard focus or has a
  // role, so from the keyboard there is no way to upload, open Settings or reach
  // the account menu (and log out).
  it('BUG: Create and the account menu are buttons a keyboard can reach (Settings is in the account menu)', () => {
    mount()
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /account|profile|menu/i })).toBeInTheDocument()
  })

  it('the bottom bar\'s "+" opens the Create menu', async () => {
    stubMatchMedia((q) => q === '(max-width: 1024px)')
    mount()
    act(() => { window.dispatchEvent(new CustomEvent('3speak:open-create')) })
    expect(within(screen.getByRole('dialog', { name: 'Create' })).getByRole('link', { name: 'Upload a video' })).toBeInTheDocument()
  })
})

afterEach(() => vi.useRealTimers())
