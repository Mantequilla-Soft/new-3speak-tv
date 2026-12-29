// @vitest-environment jsdom
// Idea shorts as a Home strip (components/IdeasStrip): for everyone, "Try it"
// to /ideas, and "Hide" keeps it away for good in this browser. No Settings
// switch (owner 2026-12-29).
import { describe, it, expect, beforeEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { useAppStore } = await import('../../../src/lib/store')
const { default: IdeasStrip, IDEAS_STRIP_HIDDEN_KEY } = await import('../../../src/components/IdeasStrip/IdeasStrip.jsx')
const { HOME_REMINDERS } = await import('../../../src/lib/homeReminders')

beforeEach(() => {
  localStorage.clear()
  useAppStore.setState({ authenticated: false, user: null })
})

describe('IdeasStrip', () => {
  it('tells what Ideas are, with Ideas in bold, and Try it opens /ideas, signed out too', () => {
    const { container } = renderWithProviders(<IdeasStrip />)
    expect(screen.getByRole('region', { name: 'Ideas on 3Speak' })).toBeInTheDocument()
    expect(container.querySelector('.nff-summary b')).toHaveTextContent('Ideas')
    expect(container.querySelector('.nff-summary')).toHaveTextContent('Ideas: get inspired by how-tos based on your interests')
    expect(screen.getByRole('link', { name: 'Try it' })).toHaveAttribute('href', '/ideas')
  })

  it('shows signed in as well', () => {
    useAppStore.setState({ authenticated: true, user: 'fan' })
    renderWithProviders(<IdeasStrip />)
    expect(screen.getByRole('region', { name: 'Ideas on 3Speak' })).toBeInTheDocument()
  })

  it('Hide keeps it away for good, also on the next visit', () => {
    const { unmount } = renderWithProviders(<IdeasStrip />)
    fireEvent.click(screen.getByRole('button', { name: "Don't show this again" }))
    expect(screen.queryByRole('region', { name: 'Ideas on 3Speak' })).toBeNull()
    expect(localStorage.getItem(IDEAS_STRIP_HIDDEN_KEY)).toBe('1')
    unmount()
    renderWithProviders(<IdeasStrip />)
    expect(screen.queryByRole('region', { name: 'Ideas on 3Speak' })).toBeNull()
  })

  it('has no switch among the reminder settings', () => {
    expect(HOME_REMINDERS.some((r) => /idea/i.test(r.key))).toBe(false)
  })
})
