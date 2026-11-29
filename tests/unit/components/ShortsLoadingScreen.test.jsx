// @vitest-environment jsdom
// The Shorts loading screen (components/ShortsLoadingScreen): on a phone it fills
// the whole screen with no top bar, and reopening the app on /shorts lands here
// first, so its 3Speak mark is the way home.
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const { default: ShortsLoadingScreen } = await import('../../../src/components/ShortsLoadingScreen/ShortsLoadingScreen.jsx')

describe('ShortsLoadingScreen', () => {
  it('the mark links to the home screen, named for screen readers', () => {
    renderWithProviders(<ShortsLoadingScreen />)
    const home = screen.getByRole('link', { name: 'Go to home page' })
    expect(home).toHaveAttribute('href', '/')
    expect(home.querySelector('img.shorts-loading-screen__logo')).not.toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Loading shorts...')
  })

  it('a tap on the mark leaves /shorts for the home screen', async () => {
    const { user } = renderWithProviders(<ShortsLoadingScreen />, { route: '/shorts?v=bob/abcd1234' })
    expect(screen.getByTestId('location')).toHaveTextContent('/shorts?v=bob/abcd1234')
    await user.click(screen.getByRole('link', { name: 'Go to home page' }))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('the overlay inside the player has the same way home', () => {
    const { container } = renderWithProviders(<ShortsLoadingScreen overlay />)
    expect(container.querySelector('.shorts-loading-screen--overlay')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Go to home page' })).toHaveAttribute('href', '/')
  })
})
