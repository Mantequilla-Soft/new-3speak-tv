// @vitest-environment jsdom
/**
 * The follow feed's "Sort by" (components/FollowFeedSort, on the Home Following
 * tab since the /follow-feed page went): Recommended or Newest first, kept in
 * the persisted app store for the next visit.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { default: FollowFeedSort } = await import('../../../src/components/FollowFeedSort/FollowFeedSort.jsx')
const { useAppStore } = await import('../../../src/lib/store')

beforeEach(() => useAppStore.setState({ followFeedSort: 'recommended' }))

describe('Follow feed sort', () => {
  it('opens on the saved order', () => {
    useAppStore.setState({ followFeedSort: 'newest' })
    renderWithProviders(<FollowFeedSort />)
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('newest')
  })

  it('Newest first is kept in the store', async () => {
    const { user } = renderWithProviders(<FollowFeedSort />)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'newest')
    expect(useAppStore.getState().followFeedSort).toBe('newest')
    expect(JSON.parse(localStorage.getItem('user-store')).state.followFeedSort).toBe('newest')
  })

  it('an unknown value falls back to Recommended', () => {
    useAppStore.getState().setFollowFeedSort('oldest')
    expect(useAppStore.getState().followFeedSort).toBe('recommended')
  })
})
