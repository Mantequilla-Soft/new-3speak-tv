// @vitest-environment jsdom
/**
 * The retired feed pages open the matching Home tab (components/FeedTabRedirect):
 * /home-feed, /follow-feed and /firstupload redirect to it. /new and /trend keep
 * their address (search engines index them) and show Home with that tab;
 * signed in, /trend opens the Discover page (its trending list).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/page/HomeGrouped', () => ({ default: ({ tab }) => <p>home with tab {tab}</p> }))

const { FeedTabRedirect, TrendRoute, NewRoute } = await import('../../../src/components/FeedTabRedirect.jsx')
const { useAppStore } = await import('../../../src/lib/store')

const Old = () => (
  <Routes>
    <Route path="/home-feed" element={<FeedTabRedirect tab="home" />} />
    <Route path="/follow-feed" element={<FeedTabRedirect tab="following" />} />
    <Route path="/new" element={<NewRoute />} />
    <Route path="/firstupload" element={<FeedTabRedirect tab="new" />} />
    <Route path="/trend" element={<TrendRoute />} />
    <Route path="*" element={null} />
  </Routes>
)
const where = () => screen.getByTestId('location').textContent

beforeEach(() => useAppStore.setState({ authenticated: false }))

describe('old feed pages', () => {
  it.each([
    ['/home-feed', '/?tab=home'],
    ['/follow-feed', '/?tab=following'],
    ['/firstupload', '/?tab=new'],
  ])('%s -> %s', (from, to) => {
    renderWithProviders(<Old />, { route: from })
    expect(where()).toBe(to)
  })

  it('keeps the query of the old address', () => {
    renderWithProviders(<Old />, { route: '/follow-feed?utm_source=newsletter' })
    expect(where()).toBe('/?utm_source=newsletter&tab=following')
  })

  it.each([
    ['/new?utm_source=x', 'new'],
    ['/trend', 'trending'],
  ])('%s stays at its address and shows Home with the %s tab', (from, tab) => {
    renderWithProviders(<Old />, { route: from })
    expect(where()).toBe(from)
    expect(screen.getByText(`home with tab ${tab}`)).toBeInTheDocument()
  })

  it('signed in, /trend opens the Discover page', () => {
    useAppStore.setState({ authenticated: true })
    renderWithProviders(<Old />, { route: '/trend?utm_source=x' })
    expect(where()).toBe('/discover?utm_source=x')
  })
})
