// @vitest-environment jsdom
// The boost goal over a stream (the SDK's own component): "Goal reached!" shows
// for a few seconds, and goes when the host raises the goal in that time.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { RoomContext } from '@livekit/components-react'
import { Room, RoomEvent } from 'livekit-client'
import { StreamBoostGoal } from '@snapie/hangouts-react'

const meta = (targetHbd, goalHbd, reachedAt) => JSON.stringify({
  boost: { enabled: true, goal: { title: 'mic', targetHbd, position: 'bottom' } },
  boostStats: {
    count: 1, totalHbd: goalHbd, goalHbd, supporters: [],
    ...(reachedAt ? { goalReachedAt: reachedAt, goalReachedFor: targetHbd } : {}),
  },
})

describe('boost goal celebration', () => {
  let room
  const see = (metadata) => act(() => {
    room.roomInfo = { name: 'badadib-live', metadata }
    room.emit(RoomEvent.RoomMetadataChanged, metadata)
  })
  beforeEach(() => {
    vi.useFakeTimers()
    room = new Room()
    render(<RoomContext.Provider value={room}><StreamBoostGoal /></RoomContext.Provider>)
    see(meta(0.2, 0))
    see(meta(0.2, 0.3, new Date().toISOString()))
  })
  afterEach(() => { vi.useRealTimers() })

  it('ends by itself', () => {
    expect(screen.getByText('Goal reached!')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(7000) })
    expect(screen.queryByText('Goal reached!')).not.toBeInTheDocument()
  })

  it('ends when the host raises the goal while it shows, and comes back for the next reach', () => {
    see(meta(0.5, 0.3))
    expect(screen.queryByText('Goal reached!')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '0.5')
    see(meta(0.5, 0.6, new Date(Date.now() + 1000).toISOString()))
    expect(screen.getByText('Goal reached!')).toBeInTheDocument()
  })
})
