// @vitest-environment jsdom
/**
 * Second addresses that move to their page's one address (components/AliasRedirects),
 * query kept.
 */
import { describe, it, expect } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from './_render.jsx'

const { CurationRedirect, BadgeAliasRedirect, LinksAliasRedirect, IdeasRedirect } = await import('../../../src/components/AliasRedirects.jsx')
const { useAppStore } = await import('../../../src/lib/store')

const where = () => screen.getByTestId('location').textContent
const App = () => (
  <Routes>
    <Route path="/curation/:user" element={<CurationRedirect />} />
    <Route path="/badge/:account" element={<BadgeAliasRedirect />} />
    <Route path="/:handle/links" element={<LinksAliasRedirect />} />
    <Route path="/ideas" element={<IdeasRedirect />} />
    <Route path="*" element={null} />
  </Routes>
)

describe('alias redirects', () => {
  it('/curation/:user opens the Curation view of that profile', () => {
    renderWithProviders(<App />, { route: '/curation/BadAdib?ref=x' })
    expect(where()).toBe('/@badadib?ref=x&tab=curation')
  })

  it('/badge/:account moves to /b/:account, the address PeakD shares', () => {
    renderWithProviders(<App />, { route: '/badge/hive-badge?x=1' })
    expect(where()).toBe('/b/hive-badge?x=1')
  })

  it('/@handle/links moves to /links/handle', () => {
    renderWithProviders(<App />, { route: '/@alice/links?utm_source=bio' })
    expect(where()).toBe('/links/alice?utm_source=bio')
  })

  it('/ideas opens the Shorts feed on its Ideas tab, topic cleared, query kept', async () => {
    useAppStore.setState({ shortsFeedMode: 'discover', ideasTopic: 'music' })
    renderWithProviders(<App />, { route: '/ideas?idea=idea-flea-market-dc6674' })
    await waitFor(() => expect(where()).toBe('/shorts?idea=idea-flea-market-dc6674'))
    expect(useAppStore.getState().shortsFeedMode).toBe('ideas')
    expect(useAppStore.getState().ideasTopic).toBe(null)
  })
})
