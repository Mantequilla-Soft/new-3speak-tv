// @vitest-environment jsdom
/**
 * The retired feed pages open the matching Home tab (components/FeedTabRedirect):
 * /home-feed, /follow-feed, /new and /firstupload always; /trend the Trending
 * tab signed out and the Discover page (its trending list) signed in.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from './_render.jsx'

const { FeedTabRedirect, TrendRedirect } = await import('../../../src/components/FeedTabRedirect.jsx')
const { useAppStore } = await import('../../../src/lib/store')

const Old = () => (
  <Routes>
    <Route path="/home-feed" element={<FeedTabRedirect tab="home" />} />
    <Route path="/follow-feed" element={<FeedTabRedirect tab="following" />} />
    <Route path="/new" element={<FeedTabRedirect tab="new" />} />
    <Route path="/firstupload" element={<FeedTabRedirect tab="new" />} />
    <Route path="/trend" element={<TrendRedirect />} />
    <Route path="*" element={null} />
  </Routes>
)
const where = () => screen.getByTestId('location').textContent

beforeEach(() => useAppStore.setState({ authenticated: false }))

describe('old feed pages', () => {
  it.each([
    ['/home-feed', '/?tab=home'],
    ['/follow-feed', '/?tab=following'],
    ['/new', '/?tab=new'],
    ['/firstupload', '/?tab=new'],
    ['/trend', '/?tab=trending'],
  ])('%s -> %s', (from, to) => {
    renderWithProviders(<Old />, { route: from })
    expect(where()).toBe(to)
  })

  it('keeps the query of the old address', () => {
    renderWithProviders(<Old />, { route: '/new?utm_source=newsletter' })
    expect(where()).toBe('/?utm_source=newsletter&tab=new')
  })

  it('signed in, /trend opens the Discover page', () => {
    useAppStore.setState({ authenticated: true })
    renderWithProviders(<Old />, { route: '/trend?utm_source=x' })
    expect(where()).toBe('/discover?utm_source=x')
  })
})
