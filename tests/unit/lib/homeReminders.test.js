// The reminder strips' switches (lib/homeReminders.js, store remindersOff): on
// by default, off per strip, kept with the saved settings, and no switch for the
// recap.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { useAppStore } = await import('../../../src/lib/store')
const { HOME_REMINDERS, useReminderOn } = await import('../../../src/lib/homeReminders')

beforeEach(() => {
  useAppStore.setState({ remindersOff: {} })
})

describe('home reminder switches', () => {
  it('lists the seven strips, the recap not among them', () => {
    expect(HOME_REMINDERS.map((r) => r.key)).toEqual(['following', 'live', 'continue', 'shareEarn', 'plan', 'challenge', 'premieres'])
    expect(HOME_REMINDERS.filter((r) => !r.signedIn).map((r) => r.key)).toEqual(['challenge', 'premieres'])
  })

  it('every strip is on by default, also for a store saved before the switches existed', () => {
    const { result } = renderHook(() => useReminderOn('following'))
    expect(result.current).toBe(true)
    act(() => useAppStore.setState({ remindersOff: undefined }))
    expect(result.current).toBe(true)
  })

  it('turns one strip off and back on, leaving the others alone', () => {
    const following = renderHook(() => useReminderOn('following'))
    const live = renderHook(() => useReminderOn('live'))
    act(() => useAppStore.getState().setReminderOn('following', false))
    expect(following.result.current).toBe(false)
    expect(live.result.current).toBe(true)
    expect(useAppStore.getState().remindersOff).toEqual({ following: true })
    act(() => useAppStore.getState().setReminderOn('following', true))
    expect(following.result.current).toBe(true)
    expect(useAppStore.getState().remindersOff).toEqual({})
  })

  it('is kept with the saved settings', () => {
    act(() => useAppStore.getState().setReminderOn('premieres', false))
    const saved = useAppStore.persist.getOptions().partialize(useAppStore.getState())
    expect(saved.remindersOff).toEqual({ premieres: true })
  })
})
