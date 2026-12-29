// @vitest-environment jsdom
/**
 * /tibfox, typed without the @ (components/BareAccountRedirect): the profile
 * when Hive has the account, the not-found page when it has not or cannot say.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const getAccounts = vi.fn()
vi.mock('../../../src/hive-api/hiveApi', () => ({ getAccounts: (...a) => getAccounts(...a) }))
vi.mock('../../../src/page/NotFound', () => ({ default: () => <div>not-found-page</div> }))

const { default: BareAccountRedirect } = await import('../../../src/components/BareAccountRedirect.jsx')

const where = () => screen.getByTestId('location').textContent

describe('BareAccountRedirect', () => {
  beforeEach(() => { getAccounts.mockReset() })

  it('moves to the profile when the account exists, query kept', async () => {
    getAccounts.mockResolvedValue([{ name: 'tibfox' }])
    renderWithProviders(<BareAccountRedirect name="tibfox" />, { route: '/tibfox?ref=x' })
    await waitFor(() => expect(where()).toBe('/@tibfox?ref=x'))
    expect(getAccounts).toHaveBeenCalledWith(['tibfox'])
  })

  it('shows nothing while Hive answers', () => {
    getAccounts.mockReturnValue(new Promise(() => {}))
    const { container } = renderWithProviders(<BareAccountRedirect name="tibfox" />, { route: '/tibfox' })
    expect(screen.queryByText('not-found-page')).toBeNull()
    expect(container.textContent).toBe('/tibfox')
  })

  it('shows the not-found page when there is no such account', async () => {
    getAccounts.mockResolvedValue([])
    renderWithProviders(<BareAccountRedirect name="nosuchname" />, { route: '/nosuchname' })
    expect(await screen.findByText('not-found-page')).toBeTruthy()
    expect(where()).toBe('/nosuchname')
  })

  it('shows the not-found page when the lookup fails', async () => {
    getAccounts.mockRejectedValue(new Error('node down'))
    renderWithProviders(<BareAccountRedirect name="tibfox" />, { route: '/tibfox' })
    expect(await screen.findByText('not-found-page')).toBeTruthy()
    expect(where()).toBe('/tibfox')
  })
})
