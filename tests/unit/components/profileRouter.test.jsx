// @vitest-environment jsdom
// ProfileRouter (src/components/Incubation/ProfileRouter.jsx): /@name opens the
// warm-up page or the Hive profile. A warm-up handle is not a reservation on Hive,
// so a name the warm-up service still calls incubating but that now exists on
// chain (registered through another app) opens the Hive profile. A warm-up
// account 3Speak banned (contentcreators `~handle`) shows "not available".
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({
  profile: vi.fn(),
  onHive: vi.fn(),
  settings: vi.fn(),
  store: { incubationHandle: null },
}))

vi.mock('../../../src/lib/incubation', () => ({ fetchIncubationProfile: h.profile }))
vi.mock('../../../src/hive-api/api', () => ({ handleStateOnHive: h.onHive }))
// The real key + flag rules (copied: the module pulls in the app config and i18n).
vi.mock('../../../src/utils/creatorSettings', () => ({
  creatorKey: (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null),
  isBanned: (s) => s?.banned === true,
  getCreatorSettings: h.settings,
}))
vi.mock('react-i18next', async (orig) => ({ ...(await orig()), useTranslation: () => ({ t: (k) => k, i18n: { language: 'en' } }) }))
vi.mock('../../../src/lib/store', () => ({
  useAppStore: (selector) => (selector ? selector(h.store) : h.store),
}))
vi.mock('../../../src/components/Incubation/IncubatingProfile', () => ({
  default: ({ handle }) => createElement('div', null, `warm-up:${handle}`),
}))
vi.mock('../../../src/components/Userprofilepage/ProfileSkeleton', () => ({
  default: () => createElement('div', null, 'profile skeleton'),
}))
vi.mock('../../../src/utils/lazyRoute', () => ({
  default: () => ({ user }) => createElement('div', null, `hive:${user}`),
}))

const { default: ProfileRouter } = await import('../../../src/components/Incubation/ProfileRouter.jsx')

const open = (name) => render(
  createElement(MemoryRouter, { initialEntries: [`/user/${name}`] },
    createElement(Routes, null,
      createElement(Route, { path: '/user/:user', element: createElement(ProfileRouter) }),
      createElement(Route, { path: '/profile', element: createElement('div', null, 'own profile') }))))

beforeEach(() => {
  h.profile.mockReset()
  h.onHive.mockReset()
  h.settings.mockReset()
  h.settings.mockResolvedValue(null)
  h.store = { incubationHandle: null }
})

describe('ProfileRouter', () => {
  it('shows the profile skeleton, not a blank page, while it asks', async () => {
    let answer
    h.profile.mockReturnValue(new Promise((r) => { answer = r }))
    open('waiting3')
    expect(screen.getByText('profile skeleton')).toBeTruthy()
    answer({ status: 'none' })
    expect(await screen.findByText('hive:waiting3')).toBeTruthy()
    expect(screen.queryByText('profile skeleton')).toBeNull()
  })

  it('a warm-up handle with no Hive account opens the warm-up page', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('free')
    open('newbie1')
    expect(await screen.findByText('warm-up:newbie1')).toBeTruthy()
    expect(h.onHive).toHaveBeenCalledWith('newbie1')
  })

  it('a warm-up handle that now exists on Hive opens the Hive profile', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('taken')
    open('registered2')
    expect(await screen.findByText('hive:registered2')).toBeTruthy()
  })

  it('a failed Hive lookup keeps the warm-up page', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('unknown')
    open('flaky3')
    expect(await screen.findByText('warm-up:flaky3')).toBeTruthy()
  })

  it('graduated and unknown names open the Hive profile without asking Hive', async () => {
    h.profile.mockResolvedValueOnce({ status: 'graduated', hiveUsername: 'grad4' })
    open('grad4')
    expect(await screen.findByText('hive:grad4')).toBeTruthy()

    h.profile.mockRejectedValueOnce(new Error('404'))
    open('plainhive5')
    expect(await screen.findByText('hive:plainhive5')).toBeTruthy()
    await waitFor(() => expect(h.onHive).not.toHaveBeenCalled())
  })

  it('a banned warm-up account shows "not available" instead of the page', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('free')
    h.settings.mockResolvedValue({ username: '~banned7', banned: true, canUpload: false })
    open('banned7')
    expect(await screen.findByText('profile.page.notAvailable')).toBeTruthy()
    expect(screen.getByText('profile.page.goHome')).toBeTruthy()
    expect(screen.queryByText('warm-up:banned7')).toBeNull()
    expect(h.settings).toHaveBeenCalledWith('~banned7')
  })

  it('an upload block alone, or a failed check, still shows the warm-up page', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('free')
    h.settings.mockResolvedValueOnce({ username: '~blocked8', banned: false, canUpload: false })
    open('blocked8')
    expect(await screen.findByText('warm-up:blocked8')).toBeTruthy()

    h.settings.mockResolvedValueOnce(null)
    open('checkfail9')
    expect(await screen.findByText('warm-up:checkfail9')).toBeTruthy()
  })

  it('a banned name that now exists on Hive opens the Hive profile', async () => {
    h.profile.mockResolvedValue({ status: 'incubating' })
    h.onHive.mockResolvedValue('taken')
    h.settings.mockResolvedValue({ banned: true })
    open('nowhive10')
    expect(await screen.findByText('hive:nowhive10')).toBeTruthy()
  })

  it('your own warm-up handle goes to /profile', async () => {
    h.store = { incubationHandle: 'me6' }
    h.profile.mockResolvedValue({ status: 'incubating' })
    open('me6')
    expect(await screen.findByText('own profile')).toBeTruthy()
  })
})
