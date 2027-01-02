// The content plan's pure parts (src/lib/contentPlan.js): days as strings, the
// month grid for either week start, the entries from projects, scheduled posts,
// premieres and what went out, the weekly rhythm, the tray, what is due, and
// the calendar file.
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_PLAN, addDays, byDay, cadenceMax, dayKey, dueNow, hasPeriod, hasRhythm, isPlanDate, isPlanTime, localSlot, monthCounts, monthGrid, normalisePlan,
  parseDay, planEntry, planIcs, premiereEntry, publishedShortEntry, publishedVideoEntry, rhythmOf, scheduledEntry,
  shiftMonth, unplanned, weekCounts, weekStartOf, weekdayOrder,
} from '../../../src/lib/contentPlan'

const project = (extra) => ({ id: 'p1', owner: 'badadib', role: 'owner', title: 'Why bees dance', stage: 'idea', kind: 'video', color: '', planDate: '', planTime: '', updatedAt: '2027-01-01T10:00:00Z', ...extra })

describe('days', () => {
  it('reads and writes calendar days, refusing days that do not exist', () => {
    expect(dayKey(new Date(2027, 0, 5))).toBe('2027-01-05')
    expect(parseDay('2027-02-28').getDate()).toBe(28)
    expect(parseDay('2027-02-30')).toBeNull()
    expect(parseDay('2027-1-5')).toBeNull()
    expect(isPlanDate('2028-02-29')).toBe(true)
    expect(isPlanDate('')).toBe(false)
    expect(isPlanTime('18:30')).toBe(true)
    expect(isPlanTime('24:00')).toBe(false)
    expect(isPlanTime('7:00')).toBe(false)
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(shiftMonth({ year: 2027, month: 0 }, -1)).toEqual({ year: 2026, month: 11 })
  })

  it('starts a week on Monday or Sunday', () => {
    // 2027-01-13 is a Wednesday.
    expect(weekStartOf('2027-01-13', 1)).toBe('2027-01-11')
    expect(weekStartOf('2027-01-13', 0)).toBe('2027-01-10')
    expect(weekStartOf('2027-01-11', 1)).toBe('2027-01-11')
    expect(weekdayOrder(1)).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(weekdayOrder(0)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('lays a month out in whole weeks', () => {
    // January 2027 starts on a Friday and ends on a Sunday.
    const mon = monthGrid(2027, 0, 1)
    expect(mon[0][0]).toBe('2026-12-28')
    expect(mon.at(-1).at(-1)).toBe('2027-01-31')
    expect(mon).toHaveLength(5)
    const sun = monthGrid(2027, 0, 0)
    expect(sun[0][0]).toBe('2026-12-27')
    expect(sun.at(-1)).toContain('2027-01-31')
    expect(sun.every((w) => w.length === 7)).toBe(true)
  })

  it('puts a timestamp on the viewer\'s own day and clock', () => {
    const at = new Date(2027, 0, 13, 18, 5)
    expect(localSlot(at.toISOString())).toEqual({ day: '2027-01-13', time: '18:05' })
    expect(localSlot('nope')).toBeNull()
    expect(localSlot(null)).toBeNull()
  })
})

describe('entries', () => {
  it('a project with a day is planned; without a day or dropped it is not', () => {
    expect(planEntry(project({ planDate: '2027-01-13', planTime: '18:00', kind: 'short', color: 'red' }))).toMatchObject({
      key: 'plan:p1', type: 'plan', day: '2027-01-13', time: '18:00', kind: 'short', href: '/scripts/p1', stage: 'idea', color: 'red', role: 'owner',
    })
    expect(planEntry(project({ planDate: '2027-01-13', planTime: 'x' })).time).toBe('')
    expect(planEntry(project())).toBeNull()
    expect(planEntry(project({ planDate: '2027-01-13', stage: 'dropped' }))).toBeNull()
    expect(planEntry(project({ planDate: '2027-01-13', kind: 'weird' })).kind).toBe('video')
  })

  it('scheduled posts, premieres and what went out come with their own links', () => {
    const at = new Date(2027, 0, 14, 9, 0).toISOString()
    expect(scheduledEntry({ id: 's1', permlink: 'x', title: 'Tomorrow', scheduledOn: at, kind: 'short' })).toMatchObject({
      type: 'scheduled', day: '2027-01-14', time: '09:00', kind: 'short', href: '/draft?show=scheduled',
    })
    expect(premiereEntry({ owner: 'badadib', permlink: 'big-one', title: 'Big one', startAt: at })).toMatchObject({
      type: 'premiere', day: '2027-01-14', href: '/watch?v=badadib/big-one',
    })
    expect(publishedVideoEntry({ owner: 'badadib', permlink: 'v1', title: 'Out', created_at: at })).toMatchObject({
      type: 'published', kind: 'video', href: '/watch?v=badadib/v1',
    })
    expect(publishedVideoEntry({ owner: 'badadib', permlink: 'v2', title: 'Stream', created_at: at, isOpenpodStream: true }).kind).toBe('live')
    expect(publishedShortEntry({ owner: 'badadib', permlink: 's9', hive_title: 'Snap', createdAt: at })).toMatchObject({
      type: 'published', kind: 'short', title: 'Snap', href: '/shorts?v=badadib/s9',
    })
    expect(scheduledEntry({ id: 's2' })).toBeNull()
    expect(premiereEntry({ startAt: at })).toBeNull()
  })

  it('groups by day: no time first, then by time', () => {
    const days = byDay([
      { key: 'a', type: 'plan', day: '2027-01-13', time: '18:00', title: 'Evening' },
      { key: 'b', type: 'plan', day: '2027-01-13', time: '', title: 'Sometime' },
      { key: 'c', type: 'scheduled', day: '2027-01-13', time: '09:00', title: 'Morning' },
      { key: 'd', type: 'plan', day: '2027-01-14', time: '', title: 'Next day' },
      null,
    ])
    expect(days.get('2027-01-13').map((e) => e.key)).toEqual(['b', 'c', 'a'])
    expect(days.get('2027-01-14')).toHaveLength(1)
  })
})

describe('the rhythm', () => {
  it('normalises what the server says, or nothing', () => {
    const weeks = { video: 'week', short: 'week', audio: 'week', live: 'week' }
    expect(normalisePlan(null)).toEqual({ cadence: { video: 0, short: 0, audio: 0, live: 0 }, period: weeks, weekStart: 1 })
    expect(normalisePlan({ cadence: { video: 2, short: 99, audio: -1, live: 'x' }, weekStart: 0 })).toEqual({
      cadence: { video: 2, short: 21, audio: 0, live: 0 }, period: weeks, weekStart: 0,
    })
    // Per month holds up to 60; an unknown period is a week.
    expect(normalisePlan({ cadence: { video: 45, short: 45 }, period: { video: 'month', short: 'year' } })).toMatchObject({
      cadence: { video: 45, short: 21 }, period: { video: 'month', short: 'week' },
    })
    expect(normalisePlan({ cadence: { video: 99 }, period: { video: 'month' } }).cadence.video).toBe(60)
    expect([cadenceMax('week'), cadenceMax('month'), cadenceMax()]).toEqual([21, 60, 21])
    expect(hasPeriod({ video: 2, short: 0 }, { video: 'month', short: 'week' }, 'month')).toBe(true)
    expect(hasPeriod({ video: 2, short: 0 }, { video: 'month', short: 'week' }, 'week')).toBe(false)
    expect(hasPeriod({ video: 2 }, undefined, 'week')).toBe(true)
    expect(hasRhythm(DEFAULT_PLAN.cadence)).toBe(false)
    expect(hasRhythm({ short: 1 })).toBe(true)
  })

  it('counts a week\'s posts per kind, without counting a published project twice or someone else\'s', () => {
    const entries = [
      { type: 'plan', day: '2027-01-11', kind: 'video', stage: 'script' },
      { type: 'plan', day: '2027-01-12', kind: 'video', stage: 'published' },
      { type: 'published', day: '2027-01-12', kind: 'video' },
      { type: 'scheduled', day: '2027-01-17', kind: 'short' },
      { type: 'plan', day: '2027-01-18', kind: 'short', stage: 'idea' },
      { type: 'plan', day: '2027-01-13', kind: 'short', stage: 'idea', role: 'edit' },
    ]
    expect(weekCounts(entries, '2027-01-11')).toEqual({ video: 2, short: 1, audio: 0, live: 0 })
    expect(rhythmOf(weekCounts(entries, '2027-01-11'), { video: 2, short: 3, audio: 0, live: 0 })).toEqual([
      { kind: 'video', have: 2, goal: 2, missing: 0 },
      { kind: 'short', have: 1, goal: 3, missing: 2 },
    ])
  })

  it('a kind counted per month shows in the month, not in the weeks', () => {
    const entries = [
      { type: 'published', day: '2027-01-05', kind: 'video' },
      { type: 'plan', day: '2027-01-20', kind: 'video', stage: 'script' },
      { type: 'plan', day: '2027-02-01', kind: 'video', stage: 'idea' },
      { type: 'scheduled', day: '2027-01-12', kind: 'short' },
      { type: 'plan', day: '2027-01-31', kind: 'short', stage: 'idea', role: 'edit' },
    ]
    expect(monthCounts(entries, 2027, 0)).toEqual({ video: 2, short: 1, audio: 0, live: 0 })
    const cadence = { video: 4, short: 3, audio: 0, live: 0 }
    const period = { video: 'month', short: 'week', audio: 'week', live: 'week' }
    expect(rhythmOf(monthCounts(entries, 2027, 0), cadence, period, 'month')).toEqual([{ kind: 'video', have: 2, goal: 4, missing: 2 }])
    expect(rhythmOf(weekCounts(entries, '2027-01-11'), cadence, period, 'week')).toEqual([{ kind: 'short', have: 1, goal: 3, missing: 2 }])
    // Without periods every kind is weekly.
    expect(rhythmOf({}, cadence).map((r) => r.kind)).toEqual(['video', 'short'])
  })
})

describe('lists', () => {
  it('the tray holds projects without a day that are still coming up, newest first', () => {
    const list = unplanned([
      project({ id: 'a', updatedAt: '2027-01-01T00:00:00Z' }),
      project({ id: 'b', updatedAt: '2027-01-05T00:00:00Z' }),
      project({ id: 'c', planDate: '2027-01-20' }),
      project({ id: 'd', stage: 'published' }),
      project({ id: 'e', stage: 'dropped' }),
    ])
    expect(list.map((p) => p.id)).toEqual(['b', 'a'])
  })

  it('what is due today, and what was left behind', () => {
    const { today, overdue } = dueNow([
      project({ id: 'a', planDate: '2027-01-13' }),
      project({ id: 'b', planDate: '2027-01-10' }),
      project({ id: 'c', planDate: '2027-01-10', stage: 'published' }),
      project({ id: 'd', planDate: '2027-01-20' }),
      project({ id: 'e' }),
    ], '2027-01-13')
    expect(today.map((p) => p.id)).toEqual(['a'])
    expect(overdue.map((p) => p.id)).toEqual(['b'])
  })
})

describe('the calendar file', () => {
  it('has planned and scheduled entries (all day or at their time), not what went out', () => {
    const ics = planIcs([
      { key: 'plan:p1', type: 'plan', day: '2027-01-13', time: '', title: 'Bees, honey; wax', href: '/scripts/p1' },
      { key: 'scheduled:s1', type: 'scheduled', day: '2027-01-14', time: '09:30', title: 'Morning', href: '/draft?show=scheduled' },
      { key: 'published:badadib/v1', type: 'published', day: '2027-01-12', time: '10:00', title: 'Out', href: '/watch?v=badadib/v1' },
    ], { origin: 'https://3speak.tv', now: new Date('2027-01-13T10:00:00Z'), name: 'Content plan' })
    const lines = ics.split('\r\n')
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(2)
    expect(lines).toContain('DTSTART;VALUE=DATE:20270113')
    expect(lines).toContain('DTEND;VALUE=DATE:20270114')
    expect(lines).toContain('DTSTART:20270114T093000')
    expect(lines).toContain('SUMMARY:Bees\\, honey\\; wax')
    expect(lines).toContain('URL:https://3speak.tv/scripts/p1')
    expect(lines).toContain('DTSTAMP:20270113T100000Z')
    expect(ics).not.toContain('SUMMARY:Out')
  })

  it('folds long lines at 75 characters', () => {
    const ics = planIcs([{ key: 'plan:p1', type: 'plan', day: '2027-01-13', time: '', title: 'x'.repeat(200), href: '/scripts/p1' }])
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75)
    expect(ics).toContain('\r\n x')
  })
})
