// @vitest-environment jsdom
// One "Go live" in the Create menu: the create form (page/OpenPods) opens on a
// solo stream and offers Solo / Group on top (components/openpods/LiveModePicker).
// The choice sets the mode the form, its steps and the studio tabs key off, as
// the old two menu entries did; an old ?mode=conference link still opens Group.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import i18n from '../../../src/i18n'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({
  lobby: [],
  sessionToken: 'tok',
  canBroadcast: true,
  store: { authenticated: true, user: 'badadib', getEffectiveTheme: () => 'dark' },
}))
vi.mock('@snapie/hangouts-react', () => ({
  HangoutsProvider: ({ children }) => children,
  RoomLobby: (props) => {
    m.lobby.push(props)
    return <div data-testid="lobby" data-mode={props.defaultMode} data-stepped={String(!!props.stepped)} data-open={String(!!props.defaultCreateOpen)} />
  },
  canBroadcast: () => m.canBroadcast,
  isInAppBrowser: () => false,
}))
vi.mock('@snapie/hangouts-react/src/styles/hangouts.css', () => ({}))
vi.mock('@aioha/react-ui', () => ({ useAioha: () => ({ aioha: null, provider: null, user: null }) }))
vi.mock('../../../src/context/HangoutContext', () => ({
  useHangout: () => ({ openRoom: vi.fn(), activeRoom: null, sessionToken: m.sessionToken, sessionLoading: false, hangoutsUser: 'badadib', retryLogin: vi.fn() }),
}))
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => (sel ? sel(m.store) : m.store) }))
vi.mock('../../../src/hive-api/aioha', () => ({ broadcastWithAioha: vi.fn(), getOperationUser: () => 'badadib' }))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => ({ premium: false }) }))
vi.mock('../../../src/utils/config', async (importOriginal) => ({ ...(await importOriginal()), OPENPODS_STANDALONE: true, openpodsEnabledFor: () => true }))
vi.mock('../../../src/utils/hangoutsEndpoints', () => ({
  defaultEndpoint: () => ({ api: 'https://api.test', lk: 'wss://lk.test' }),
  pickLeastLoadedEndpoint: () => new Promise(() => {}),
  fetchAllEndpoints: () => Promise.resolve([]),
  findRoomEndpoint: () => Promise.resolve({ api: 'https://api.test' }),
}))
vi.mock('../../../src/utils/openpodAnnounce', () => ({
  postOpenPodAnnouncement: vi.fn(), setPendingAnnouncement: vi.fn(), setAnnounceConfig: vi.fn(), getAnnounceConfig: vi.fn(),
}))
vi.mock('../../../src/components/openpods/AnnounceOptions', () => ({ default: () => null }))
vi.mock('../../../src/components/studio/MarkdownComposer', () => ({ default: () => null }))
vi.mock('../../../src/components/openpods/StreamTemplates', () => ({
  StreamTemplatesPanel: () => null, SaveAsTemplate: () => null, TemplatePicker: () => null,
}))
vi.mock('../../../src/utils/streamTemplates', () => ({ applyTemplateToSetup: vi.fn() }))

const { default: OpenPods } = await import('../../../src/page/OpenPods.jsx')

const lobby = () => screen.getByTestId('lobby')
const solo = () => screen.getByRole('radio', { name: /Solo/ })
const group = () => screen.getByRole('radio', { name: /Group/ })

describe('OpenPods: Solo / Group on the create form', () => {
  beforeEach(async () => {
    m.lobby = []
    m.sessionToken = 'tok'
    m.canBroadcast = true
    await i18n.changeLanguage('en')
  })

  it('"Go live" opens a solo stream: stepped form, studio tabs, Solo picked', () => {
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1&mode=standalone' })
    expect(lobby()).toHaveAttribute('data-mode', 'standalone')
    expect(lobby()).toHaveAttribute('data-stepped', 'true')
    expect(lobby()).toHaveAttribute('data-open', 'true')
    expect(solo()).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('tab', { name: 'Templates' })).toBeInTheDocument()
  })

  it('no mode asked for: a solo stream too', () => {
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1' })
    expect(lobby()).toHaveAttribute('data-mode', 'standalone')
    expect(solo()).toHaveAttribute('aria-checked', 'true')
  })

  it('Group switches the form to a group chat: single page, no studio tabs, still open', () => {
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1&mode=standalone' })
    fireEvent.click(group())
    expect(lobby()).toHaveAttribute('data-mode', 'conference')
    expect(lobby()).toHaveAttribute('data-stepped', 'false')
    expect(lobby()).toHaveAttribute('data-open', 'true')
    expect(group()).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('tab', { name: 'Templates' })).not.toBeInTheDocument()
    fireEvent.click(solo())
    expect(lobby()).toHaveAttribute('data-mode', 'standalone')
  })

  it('an old Group chat link still opens a group chat', () => {
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1&mode=conference' })
    expect(lobby()).toHaveAttribute('data-mode', 'conference')
    expect(group()).toHaveAttribute('aria-checked', 'true')
  })

  it('a browser that cannot broadcast gets group chats only, with no picker', () => {
    m.canBroadcast = false
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1&mode=standalone' })
    expect(lobby()).toHaveAttribute('data-mode', 'conference')
    expect(screen.queryByRole('radio', { name: /Solo/ })).not.toBeInTheDocument()
  })

  it('no hangouts session yet: no picker (the form is not there either)', () => {
    m.sessionToken = null
    renderWithProviders(<OpenPods />, { route: '/openpods?create=1' })
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })
})
