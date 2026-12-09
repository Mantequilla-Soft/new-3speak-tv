// @vitest-environment jsdom
/**
 * Second addresses that move to their page's one address (components/AliasRedirects),
 * query kept.
 */
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from './_render.jsx'

const { CurationRedirect } = await import('../../../src/components/AliasRedirects.jsx')

const where = () => screen.getByTestId('location').textContent
const App = () => (
  <Routes>
    <Route path="/curation/:user" element={<CurationRedirect />} />
    <Route path="*" element={null} />
  </Routes>
)

describe('alias redirects', () => {
  it('/curation/:user opens the Curation view of that profile', () => {
    renderWithProviders(<App />, { route: '/curation/BadAdib?ref=x' })
    expect(where()).toBe('/@badadib?ref=x&tab=curation')
  })
})
