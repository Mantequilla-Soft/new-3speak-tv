// @vitest-environment jsdom
// What sits over a Short in the player (lib/shortsOverlay.js): the actions behind
// the rail's More tile (Tip, Remix, Promote, Edit, Report, each with the rule it
// had as a rail tile) and the ONE status card the caption shows.
import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders } from '../components/_render.jsx'
import { WatchMoreMenu } from '../../../src/components/playVideo/WatchDock.jsx'
import { SHORT_STATUS_ORDER, pickShortStatus, shortMoreActions } from '../../../src/lib/shortsOverlay.js'

const t = (key, opts) => i18n.t(key, opts)
const ids = ({ tiles, rows }) => [...tiles, ...rows].map((item) => item.id)
const base = { t, user: 'viewer', author: 'creator', authenticated: true, hivePostMissing: false, canRemix: false, reported: false }

describe('the More sheet of the Shorts rail', () => {
  it('somebody else\'s Short: Tip, Remix when allowed, then Report', () => {
    expect(ids(shortMoreActions(base))).toEqual(['share', 'tip', 'report'])
    expect(ids(shortMoreActions({ ...base, canRemix: true }))).toEqual(['share', 'tip', 'remix', 'report'])
  })

  it('your own Short: Promote and Edit, never Tip', () => {
    expect(ids(shortMoreActions({ ...base, user: 'creator', canRemix: false }))).toEqual(['share', 'promote', 'edit', 'report'])
  })

  it('no Hive post: no Tip, Promote or Edit, Report stays', () => {
    expect(ids(shortMoreActions({ ...base, hivePostMissing: true }))).toEqual(['share', 'report'])
    expect(ids(shortMoreActions({ ...base, user: 'creator', hivePostMissing: true }))).toEqual(['share', 'report'])
  })

  it('signed out: Tip (on Lightning) and Report, no owner tools', () => {
    expect(ids(shortMoreActions({ ...base, user: null, authenticated: false }))).toEqual(['share', 'tip', 'report'])
  })

  it('Report is a danger row, on once reported', () => {
    const { rows } = shortMoreActions({ ...base, reported: true })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 'report', icon: 'flag', danger: true, active: true })
  })

  it('in the sheet, a tap runs the action and closes the sheet', () => {
    const onTip = vi.fn()
    const onEdit = vi.fn()
    const onReport = vi.fn()
    const close = vi.fn()
    const own = shortMoreActions({ ...base, user: 'creator', onEdit, onReport })
    const { unmount } = renderWithProviders(<WatchMoreMenu tiles={own.tiles} rows={own.rows} close={close} />)
    expect(screen.getByText('Promote')).toBeInTheDocument()
    expect(screen.queryByText('Tip')).toBeNull()
    fireEvent.click(screen.getByText('Edit'))
    expect(onEdit).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('Report'))
    expect(onReport).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(2)
    unmount()

    const other = shortMoreActions({ ...base, canRemix: true, onTip })
    renderWithProviders(<WatchMoreMenu tiles={other.tiles} rows={other.rows} close={close} />)
    expect(screen.getByText('Remix')).toBeInTheDocument()
    expect(screen.queryByText('Edit')).toBeNull()
    fireEvent.click(screen.getByText('Tip'))
    expect(onTip).toHaveBeenCalledTimes(1)
  })
})

describe('the one status card over a Short\'s caption', () => {
  it('is null with nothing to show', () => {
    expect(pickShortStatus({})).toBeNull()
    expect(pickShortStatus()).toBeNull()
  })

  it('follows the order story, challenge, poll, series, reply-to, source, curated', () => {
    expect(SHORT_STATUS_ORDER).toEqual(['story', 'challenge', 'poll', 'series', 'replyTo', 'source', 'curated'])
    const all = Object.fromEntries(SHORT_STATUS_ORDER.map((kind) => [kind, true]))
    // Take the winner away each time: the next one in line shows.
    for (const kind of SHORT_STATUS_ORDER) {
      expect(pickShortStatus(all)).toBe(kind)
      all[kind] = false
    }
    expect(pickShortStatus(all)).toBeNull()
  })

  it('picks the single one that applies', () => {
    expect(pickShortStatus({ curated: true })).toBe('curated')
    expect(pickShortStatus({ source: true, curated: true })).toBe('source')
    expect(pickShortStatus({ replyTo: true, source: true })).toBe('replyTo')
    expect(pickShortStatus({ poll: true, series: true, replyTo: false })).toBe('poll')
    expect(pickShortStatus({ challenge: true, poll: true })).toBe('challenge')
  })
})
