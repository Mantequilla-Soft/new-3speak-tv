// @vitest-environment jsdom
// The bell's points section (src/components/nav/PointsNotifications.jsx): one row
// per item, "+300 points: <the wallet history label>", the day's activity as the
// labels it is made of, transfers with who sent them, the unseen wash, and every
// row and the "Points history" link leading to the wallet's points history.
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import i18n from '../../../src/i18n'

const { default: PointsNotifications } = await import('../../../src/components/nav/PointsNotifications.jsx')
const { pointsNotifLabel, POINTS_HISTORY_PATH } = await import('../../../src/components/nav/pointsNotifLabel.js')

const at = '2026-11-28T10:00:00.000Z'
const item = (over) => ({ id: over.kind, points: 100, count: 1, at, seen: true, ...over })
const t = i18n.t.bind(i18n)
const rows = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.podcast-notif-msg').textContent)

describe('points notifications', () => {
  it('draws nothing without items', () => {
    const { container } = renderWithProviders(<PointsNotifications items={[]} />)
    expect(container.querySelector('.points-notifs-section')).toBeNull()
  })

  it('says the amount and what it was for', () => {
    renderWithProviders(<PointsNotifications items={[
      item({ id: 'q', kind: 'quest', points: 300 }),
      item({ id: 'a', kind: 'activity', points: 340, count: 12, kinds: { chat: 40, watch: 300 } }),
      item({ id: 'tr', kind: 'transfer', points: 500, from: 'badadib' }),
      item({ id: 'f', kind: 'followers', points: 1000, ref: '100' }),
      item({ id: 'p', kind: 'pwa', points: 1 }),
    ]} />)
    expect(rows()).toEqual([
      '+300 points: Weekly quest done: Weekly quest',
      '+340 points: Watched streams, Chatted',
      '+500 points: From @badadib',
      '+1,000 points: Reached 100 followers',
      '+1 point: Installed the app',
    ])
  })

  it('a merged row shows how many, and a row missing the account it names shows the amount alone', () => {
    renderWithProviders(<PointsNotifications items={[
      item({ id: 'f2', kind: 'finish', points: 40, count: 2 }),
      item({ id: 'c', kind: 'clip', points: 50, count: 2 }),
      item({ id: 'c1', kind: 'clip', points: 25, ref: 'badadib' }),
      item({ id: 'tr', kind: 'transfer', points: 10 }),
      item({ id: 'zz', kind: 'brand-new-kind', points: 5 }),
    ]} />)
    expect(rows()).toEqual([
      '+40 points: Watched a video to the end (×2)',
      '+50 points (×2)',
      '+25 points: Clipped a stream by @badadib',
      '+10 points',
      '+5 points',
    ])
  })

  it('an activity day without a breakdown still says what it is', () => {
    expect(pointsNotifLabel(t, i18n, { kind: 'activity', points: 20 })).toBe('Watching, listening and chatting')
  })

  it('unseen rows get the wash; a row and the link open the points history', async () => {
    const onOpen = vi.fn()
    const { user } = renderWithProviders(<PointsNotifications onOpen={onOpen} items={[item({ id: 'q', kind: 'quest', seen: false }), item({ id: 'p', kind: 'pwa' })]} />)
    const section = screen.getByRole('list', { name: 'Points you earned' })
    expect(within(section).getAllByRole('listitem').map((li) => li.classList.contains('podcast-notif--unseen'))).toEqual([true, false])
    expect(screen.getByRole('link', { name: 'Points history' })).toHaveAttribute('href', POINTS_HISTORY_PATH)
    expect(POINTS_HISTORY_PATH).toBe('/wallet?points=open')
    await user.click(within(section).getAllByRole('listitem')[0])
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('location')).toHaveTextContent('/wallet?points=open')
  })
})
