// @vitest-environment jsdom
// Links into Settings (lib/settingsLinks.js, components/SettingsModal/SettingsLink.jsx):
// /settings/<tab> addresses, old tab names, the route that sends a typed address
// Home with the tab in the router state, and a link that opens the dialog over
// the current page when the top bar is there to open it.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { renderWithProviders } from '../components/_render.jsx'
import { settingsPath, settingsTab, openSettings, OPEN_SETTINGS_EVENT, SETTINGS_TABS } from '../../../src/lib/settingsLinks'
import SettingsLink, { SettingsRoute } from '../../../src/components/SettingsModal/SettingsLink.jsx'

function StateProbe() {
  const { state } = useLocation()
  return <p data-testid="state">{JSON.stringify(state)}</p>
}

const listeners = []
function listen(fn) {
  window.addEventListener(OPEN_SETTINGS_EVENT, fn)
  listeners.push(fn)
}
afterEach(() => { listeners.splice(0).forEach((fn) => window.removeEventListener(OPEN_SETTINGS_EVENT, fn)) })

describe('settings links', () => {
  it('has five fixed tabs, each with its own address; General is plain /settings', () => {
    expect(SETTINGS_TABS).toEqual(['general', 'feed', 'money', 'privacy', 'about'])
    expect(settingsPath('general')).toBe('/settings')
    expect(settingsPath()).toBe('/settings')
    expect(settingsPath('money')).toBe('/settings/money')
    expect(settingsPath('privacy')).toBe('/settings/privacy')
  })

  it('old tab names resolve to the tab that holds those settings now', () => {
    expect(settingsTab('content')).toBe('feed')
    expect(settingsTab('rewards')).toBe('money')
    expect(settingsTab('connections')).toBe('money')
    expect(settingsTab('Feed')).toBe('feed')
    expect(settingsTab('nope')).toBeNull()
    expect(settingsPath('content')).toBe('/settings/feed')
  })

  it('openSettings says whether anything opened the dialog', () => {
    expect(openSettings('money')).toBe(false)
    const seen = []
    listen((e) => { e.preventDefault(); seen.push(e.detail.tab) })
    expect(openSettings('rewards')).toBe(true)
    expect(seen).toEqual(['money'])
  })

  it.each([
    ['/settings', 'true'],
    ['/settings/money', '"money"'],
    ['/settings/content', '"feed"'],
    ['/settings/bogus', 'true'],
  ])('%s goes Home and asks the top bar to open Settings (%s)', (route, want) => {
    renderWithProviders(
      <Routes>
        <Route path="/settings/:tab?" element={<SettingsRoute />} />
        <Route path="/" element={<StateProbe />} />
      </Routes>,
      { route },
    )
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
    expect(screen.getByTestId('state')).toHaveTextContent(`{"openSettings":${want}}`)
  })

  it('a SettingsLink opens the dialog over the page when the top bar listens', async () => {
    const seen = vi.fn((e) => e.preventDefault())
    listen(seen)
    const { user } = renderWithProviders(<SettingsLink tab="privacy">Privacy settings</SettingsLink>, { route: '/faq' })
    const link = screen.getByRole('link', { name: 'Privacy settings' })
    expect(link).toHaveAttribute('href', '/settings/privacy')
    await user.click(link)
    expect(seen).toHaveBeenCalledTimes(1)
    expect(seen.mock.calls[0][0].detail.tab).toBe('privacy')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/faq$/)
  })

  it('without a top bar a SettingsLink goes to the address instead', async () => {
    const { user } = renderWithProviders(<SettingsLink tab="feed">Feed settings</SettingsLink>, { route: '/faq' })
    await user.click(screen.getByRole('link', { name: 'Feed settings' }))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/settings\/feed$/)
  })
})
