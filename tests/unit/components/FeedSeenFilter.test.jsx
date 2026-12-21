// @vitest-environment jsdom
/**
 * The "Watched videos" filter on Home's For you and Following tabs
 * (components/FeedSeenFilter): opens on the Settings switch, overrides it for
 * that one feed, kept in the persisted app store for the next visit.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { default: FeedSeenFilter } = await import('../../../src/components/FeedSeenFilter/FeedSeenFilter.jsx')
const { useAppStore } = await import('../../../src/lib/store')

const select = () => screen.getByRole('combobox', { name: 'Watched videos' })

beforeEach(() => useAppStore.setState({ hideWatched: true, feedSeen: {} }))

describe('Watched videos filter', () => {
  it('opens on the Settings switch', () => {
    renderWithProviders(<FeedSeenFilter feed="home" />)
    expect(select()).toHaveValue('hide')
  })

  it('Show watched overrides Settings for this feed only, and is kept', async () => {
    const { user } = renderWithProviders(<FeedSeenFilter feed="home" />)
    await user.selectOptions(select(), 'show')
    expect(select()).toHaveValue('show')
    expect(useAppStore.getState().feedSeen).toEqual({ home: 'show' })
    expect(useAppStore.getState().hideWatched).toBe(true)
    expect(JSON.parse(localStorage.getItem('user-store')).state.feedSeen).toEqual({ home: 'show' })
  })

  it('can hide watched videos on a feed while Settings shows them', async () => {
    useAppStore.setState({ hideWatched: false })
    const { user } = renderWithProviders(<FeedSeenFilter feed="discover" />)
    expect(select()).toHaveValue('show')
    await user.selectOptions(select(), 'hide')
    expect(useAppStore.getState().feedSeen).toEqual({ discover: 'hide' })
  })

  it('picking the Settings value again removes the override', async () => {
    useAppStore.setState({ feedSeen: { home: 'show' } })
    const { user } = renderWithProviders(<FeedSeenFilter feed="home" />)
    await user.selectOptions(select(), 'hide')
    expect(useAppStore.getState().feedSeen).toEqual({})
  })

  it('changing the Settings switch drops every feed override', () => {
    useAppStore.setState({ feedSeen: { home: 'show', discover: 'show' } })
    useAppStore.getState().setHideWatched(false)
    expect(useAppStore.getState().feedSeen).toEqual({})
  })

  it('setting the switch to the value it already has keeps the overrides', () => {
    useAppStore.setState({ feedSeen: { home: 'show' } })
    useAppStore.getState().setHideWatched(true)
    expect(useAppStore.getState().feedSeen).toEqual({ home: 'show' })
  })
})
