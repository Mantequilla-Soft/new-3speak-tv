// @vitest-environment jsdom
// The Points boards on /leaderboard (src/page/Leaderboard.jsx), owner 2026-12-02:
// "Points balance" (what each account holds now, the same in every time range)
// and "Points earned" (inside the chosen range), under their own Points group,
// served by the checker's /leaderboard like every other board.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

vi.mock('../../../src/hive-api/api', () => ({ getRelationshipBetweenAccounts: vi.fn(async () => ({ follows: false })) }))
vi.mock('../../../src/hive-api/aioha', () => ({ followWithAioha: vi.fn(), isLoggedIn: () => false }))
vi.mock('../../../src/utils/avatarCache', () => ({ useAvatarUrl: (n) => `/img/u/${n}/avatar/small` }))
vi.mock('../../../src/components/Supporters/PointsSupporters', () => ({ PointsSupportersBoard: () => null }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: (sel) => sel({ user: null }) }))
const { default: Leaderboard } = await import('../../../src/page/Leaderboard.jsx')

const people = [['cal', 900, 10], ['abe', 400, 350], ['bea', 400, 120], ['dan', 50, 5]]
let asked = []
beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = new URL(url)
    asked.push(u.pathname + u.search)
    if (u.pathname === '/leaderboard/topics') return { ok: true, json: async () => ({ success: true, topics: ['gaming'] }) }
    const metric = u.searchParams.get('metric')
    const rows = [...people].sort((a, b) => (metric === 'points_earned' ? b[2] - a[2] : b[1] - a[1]))
    return {
      ok: true,
      json: async () => ({
        success: true, window: u.searchParams.get('window'), metric, page: 1, limit: 50, total: rows.length, has_more: false,
        entries: rows.map(([user, bal, earned], i) => ({ rank: i + 1, user, points_balance: bal, points_earned: earned })),
      }),
    }
  }))
})

describe('the Points boards', () => {
  it('a Points group with both boards; the balance board says the range does not change it', async () => {
    renderWithProviders(<Leaderboard />, { route: '/leaderboard?metric=points_balance' })
    const group = await screen.findByRole('group', { name: 'Points' })
    expect(group).toHaveTextContent('Points balance')
    expect(group).toHaveTextContent('Points earned')
    expect(screen.getByText('Points balance: points held right now, the same in every time range.')).toBeInTheDocument()
    await screen.findByText('900')
    expect(asked).toContain('/leaderboard?window=7d&metric=points_balance&limit=50&page=1')
    // No topic boards for points.
    expect(screen.queryByRole('button', { name: /gaming/i })).toBeNull()
  })

  it('"Points earned" asks the checker for that board in the chosen range', async () => {
    renderWithProviders(<Leaderboard />, { route: '/leaderboard?metric=points_balance&window=30d' })
    await screen.findByText('900')
    fireEvent.click(screen.getByRole('button', { name: 'Points earned' }))
    await waitFor(() => expect(asked).toContain('/leaderboard?window=30d&metric=points_earned&limit=50&page=1'))
    expect(await screen.findByText('Points earned: points earned in this time range, not counting points sent to them.')).toBeInTheDocument()
    await screen.findByText('350')
  })
})
