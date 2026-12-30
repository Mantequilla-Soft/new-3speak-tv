// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/hooks/useMyPlaylists', () => ({ useMyPlaylists: () => ({ data: [{ id: 'p1', name: 'Watch Later' }] }) }))
vi.mock('../../../src/lib/askBot', () => ({ OPEN_ASK_BOT_EVENT: 'ask', useAskBotStatus: () => ({ data: { enabled: true } }) }))
vi.mock('../../../src/hooks/useHiveNotifications', () => ({ useHiveNotifications: () => ({ unreadCount: 0 }) }))
vi.mock('../../../src/components/nav/useAccountMenu', () => ({
  default: () => ({
    creatorItems: [{ key: 'stats', to: '/profile?tab=stats', icon: 'monitoring', label: 'Analytics' }],
    communityItems: [
      { key: 'live', to: '/live', icon: 'sensors', label: 'Live' },
      { key: 'rankings', to: '/leaderboard', icon: 'leaderboard', label: 'Rankings' },
    ],
    helpItems: [{ key: 'faq', to: '/faq', icon: 'help', label: 'FAQ' }],
    helpAfter: null, votingPower: '90.00', rc: '80.00', pointsInfo: null, helper: null, premium: null,
  }),
}))

const { useAppStore } = await import('../../../src/lib/store')
const { useSimpleUi } = await import('../../../src/lib/simpleLayout')
const { default: SimpleFold } = await import('../../../src/components/Simple/SimpleFold.jsx')
const { default: SimplePanels } = await import('../../../src/components/Simple/SimplePanels.jsx')
const { default: SimpleMenu } = await import('../../../src/components/Simple/SimpleMenu.jsx')
const { default: SimpleMenuButton, SimpleContentButton } = await import('../../../src/components/Simple/SimpleMenuButton.jsx')
const { default: LayoutChoice } = await import('../../../src/components/Simple/LayoutChoice.jsx')
const { default: InfiniteSentinel } = await import('../../../src/components/InfiniteSentinel/InfiniteSentinel.jsx')

const setLayout = (l) => act(() => useAppStore.getState().setLayout(l))

beforeEach(() => {
  setLayout('full')
  act(() => useSimpleUi.setState({ menuOpen: false, layoutOpen: false, unread: 0 }))
})

describe('the layout choice', () => {
  it('starts on Full and is kept in the browser and on <html>', async () => {
    const { user } = renderWithProviders(<LayoutChoice />)
    expect(screen.getByRole('radio', { name: /Full/ })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('radio', { name: /Simple/ }))
    expect(document.documentElement).toHaveAttribute('data-layout', 'simple')
    expect(JSON.parse(localStorage.getItem('user-store')).state.layout).toBe('simple')
    await user.click(screen.getByRole('radio', { name: /Full/ }))
    expect(document.documentElement).not.toHaveAttribute('data-layout')
  })
})

describe('SimpleFold', () => {
  it('is only its children in the full layout', () => {
    const { container } = renderWithProviders(<SimpleFold label="More"><p>inside</p></SimpleFold>)
    expect(container.querySelector('.simple-fold')).toBeNull()
    expect(screen.getByText('inside')).toBeInTheDocument()
  })
  it('is a closed button in the simple one', async () => {
    setLayout('simple')
    const { user } = renderWithProviders(<SimpleFold label="More"><p>inside</p></SimpleFold>)
    const head = screen.getByRole('button', { name: 'More' })
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('inside')).toBeNull()
    await user.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('inside')).toBeInTheDocument()
  })
})

describe('SimplePanels', () => {
  it('names each panel with its count and keeps a mounted one while closed', async () => {
    const onToggle = vi.fn()
    const { user } = renderWithProviders(
      <SimplePanels label="Panels" open={new Set()} onToggle={onToggle} tabs={[
        { id: 'discussion', label: 'Discussion', simpleLabel: 'Comments', count: 3, keepMounted: true, content: <p>draft</p> },
        false,
        { id: 'voters', label: 'Voters', content: <p>names</p> },
      ]} />,
    )
    expect(screen.getByText('draft')).not.toBeVisible()
    expect(screen.queryByText('names')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Comments (3)' }))
    expect(onToggle).toHaveBeenCalledWith('discussion', true)
  })
})

describe('the two simple menus', () => {
  const open = (state, menuKind = 'menu') => {
    act(() => { useAppStore.setState(state); useAppStore.getState().setLayout('simple'); useSimpleUi.setState({ menuOpen: true, menuKind, unread: 4 }) })
    return renderWithProviders(<SimpleMenu openLoginModal={vi.fn()} />)
  }
  const hasLinks = (menu, links) => {
    for (const [name, href] of links) expect(menu.getByRole('link', { name })).toHaveAttribute('href', href)
  }
  it('Content holds what there is to watch, and what a member kept', () => {
    open({ user: 'badadib', authenticated: true }, 'content')
    const menu = within(screen.getByRole('dialog', { name: 'Content' }))
    expect(menu.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Watch', 'Discover', 'Community', 'Yours'])
    hasLinks(menu, [['Shorts', '/shorts'], ['Live', '/live'], ['Spotlight', '/?show=spotlight'], ['Rankings', '/leaderboard'], ['Playlists', '/profile?tab=playlists'], ['Watch Later', '/playlist/p1']])
    expect(menu.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(menu.queryByRole('link', { name: 'Wallet' })).toBeNull()
  })
  it('each button opens its own menu', async () => {
    const { user } = renderWithProviders(<><SimpleContentButton /><SimpleMenuButton /></>)
    await user.click(screen.getByRole('button', { name: 'Content' }))
    expect(useSimpleUi.getState()).toMatchObject({ menuOpen: true, menuKind: 'content' })
    expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(screen.getByRole('button', { name: 'Menu' }))
    expect(useSimpleUi.getState()).toMatchObject({ menuOpen: true, menuKind: 'menu' })
  })
  it('Menu holds the account, money, creator tools, settings and help', async () => {
    const { user } = open({ user: 'badadib', authenticated: true })
    const menu = within(screen.getByRole('dialog', { name: 'Menu' }))
    hasLinks(menu, [['My Channel', '/profile'], ['Studio', '/draft'], ['Wallet', '/wallet/badadib'], ['Analytics', '/profile?tab=stats'], ['FAQ', '/faq']])
    expect(menu.getByRole('link', { name: /Notifications/ })).toHaveTextContent('4 new')
    await user.click(menu.getByRole('button', { name: /Layout/ }))
    expect(useSimpleUi.getState()).toMatchObject({ menuOpen: false, layoutOpen: true })
  })
  it('offers a visitor Log in, and nothing that needs an account', () => {
    open({ user: null, authenticated: false })
    const menu = within(screen.getByRole('dialog', { name: 'Menu' }))
    expect(menu.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
    expect(menu.queryByRole('link', { name: 'Wallet' })).toBeNull()
    expect(menu.queryByRole('link', { name: 'Studio' })).toBeNull()
  })
})

describe('the end of a list', () => {
  it('is a Show more button in the simple layout', async () => {
    setLayout('simple')
    const more = vi.fn()
    const { user } = renderWithProviders(<InfiniteSentinel hasMore loading={false} onLoadMore={more} />)
    expect(more).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(more).toHaveBeenCalledTimes(1)
  })
})
