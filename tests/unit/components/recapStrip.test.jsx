// The yearly recap's Home card ("Your year on 3Speak is ready"): only in the
// recap season, only signed in, only with uploads in the last 12 months;
// "Show" opens /recap, "Hide" keeps it away for that recap year. No popup.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'

const h = vi.hoisted(() => ({ stats: vi.fn() }))
vi.mock('../../../src/lib/leaderboardData', async (orig) => ({ ...(await orig()), fetchUserLeaderboardStats: h.stats }))

const { default: RecapStrip } = await import('../../../src/components/Recap/RecapStrip.jsx')
const { recapSeasonOpen, RECAP_SEASON, RECAP_YEAR } = await import('../../../src/lib/recapSeason.js')

const IN_SEASON = RECAP_SEASON.from + 3 * 86400000
const BEFORE = RECAP_SEASON.from - 86400000

beforeEach(() => {
  localStorage.clear()
  useAppStore.setState({ user: 'badadib' })
  h.stats.mockReset().mockResolvedValue({ stats: { video_uploads: 4, short_uploads: 2 } })
  vi.spyOn(Date, 'now').mockReturnValue(IN_SEASON)
})

afterEach(() => vi.restoreAllMocks())

describe('recapSeasonOpen', () => {
  it('opens on Dec 20 and closes after January', () => {
    expect(recapSeasonOpen(BEFORE, '3speak.tv')).toBe(false)
    expect(recapSeasonOpen(RECAP_SEASON.from, '3speak.tv')).toBe(true)
    expect(recapSeasonOpen(RECAP_SEASON.until - 1, '3speak.tv')).toBe(true)
    expect(recapSeasonOpen(RECAP_SEASON.until, '3speak.tv')).toBe(false)
  })

  it('preview shows it early, but not after the season', () => {
    expect(recapSeasonOpen(BEFORE, 'preview.3speak.tv')).toBe(true)
    expect(recapSeasonOpen(RECAP_SEASON.until, 'preview.3speak.tv')).toBe(false)
  })
})

describe('RecapStrip', () => {
  it('in season, signed in, with uploads: the card with Show to /recap', async () => {
    renderWithProviders(<RecapStrip />)
    const card = await screen.findByRole('region', { name: 'Your year on 3Speak' })
    expect(card.textContent).toContain('is ready')
    expect(screen.getByRole('link', { name: 'Show' }).getAttribute('href')).toBe('/recap')
    expect(h.stats).toHaveBeenCalledWith('badadib', '365d')
  })

  it('nothing before the season (on the live site)', async () => {
    Date.now.mockReturnValue(BEFORE)
    renderWithProviders(<RecapStrip />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('region', { name: 'Your year on 3Speak' })).toBeNull()
    expect(h.stats).not.toHaveBeenCalled()
  })

  it('nothing signed out, and nothing without uploads in the year', async () => {
    useAppStore.setState({ user: null })
    const { unmount } = renderWithProviders(<RecapStrip />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('region', { name: 'Your year on 3Speak' })).toBeNull()
    unmount()

    useAppStore.setState({ user: 'badadib' })
    h.stats.mockResolvedValue({ stats: { video_uploads: 0, short_uploads: 0 } })
    renderWithProviders(<RecapStrip />)
    await waitFor(() => expect(h.stats).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('region', { name: 'Your year on 3Speak' })).toBeNull()
  })

  it('Hide removes it and keeps it away for that recap year', async () => {
    const { unmount } = renderWithProviders(<RecapStrip />)
    await screen.findByRole('region', { name: 'Your year on 3Speak' })
    await userEvent.click(screen.getByRole('button', { name: 'Hide the recap from Home' }))
    expect(screen.queryByRole('region', { name: 'Your year on 3Speak' })).toBeNull()
    expect(localStorage.getItem('3speak-recap-card-hidden')).toBe(String(RECAP_YEAR))
    unmount()

    renderWithProviders(<RecapStrip />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('region', { name: 'Your year on 3Speak' })).toBeNull()
  })
})
