// @vitest-environment jsdom
// Free vs Pro in the wallet's Pro panel (components/Wallet/ProCompareTable +
// proCompare.js): three groups of rows, each with what a free account and a Pro
// account get, the stream caps read from the SDK so the table cannot drift.
// The groups are tabs over the table, each counting its perks; General is open
// first (owner 2026-12-20).
import { describe, it, expect } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import i18n from '../../../src/i18n'
import ProCompareTable from '../../../src/components/Wallet/ProCompareTable.jsx'
import { PRO_COMPARE_GROUPS, proCompareGroups, durationCell } from '../../../src/components/Wallet/proCompare.js'
import { FREE_STREAM_CAP_MS, PRO_STREAM_CAP_MS } from '@snapie/hangouts-react/dist/lib/streamLimits.js'

// The two cells of a row, as read out: a check or a dash (icons, hidden from
// screen readers) reads as Included / Not included.
const cells = (name) => {
  const row = screen.getByRole('rowheader', { name }).closest('tr')
  return within(row).getAllByRole('cell').map((c) => {
    const copy = c.cloneNode(true)
    copy.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove())
    return copy.textContent
  })
}

// A group's tab, by the group's name (its perk count follows the name).
const tab = (name) => screen.getByRole('tab', { name: new RegExp(`^${name}\\s*\\d+$`) })
// Every row of every group, read tab by tab.
const showTab = (name) => fireEvent.click(tab(name))

describe('Free vs Pro table', () => {
  it('has a Free and a Pro column and a tab per group', () => {
    render(<ProCompareTable />)
    expect(screen.getByRole('columnheader', { name: 'Free' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Pro' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((el) => el.textContent.replace(/^[a-z_]+/, ''))).toEqual(['General4', 'Uploads8', 'Live streaming9'])
    expect(screen.getByText('New benefits are added to your plan automatically.')).toBeInTheDocument()
  })

  it('opens on General; another tab shows only its own rows', () => {
    render(<ProCompareTable askBot />)
    expect(tab('General')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'General' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'No ads' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'Videos a day' })).toBeNull()
    // The count on each tab: the bot's row makes General 5.
    expect(tab('General')).toHaveTextContent(/5$/)
    showTab('Uploads')
    expect(tab('Uploads')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel', { name: 'Uploads' })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'Videos a day' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'No ads' })).toBeNull()
    expect(screen.getAllByRole('rowheader')).toHaveLength(8)
  })

  it('shows the free limits and what Pro lifts', () => {
    render(<ProCompareTable />)
    expect(cells('No ads')).toEqual(['Not included', 'Included'])
    expect(cells('Platform and encoder fee')).toEqual(['11%', '0%'])
    showTab('Uploads')
    expect(cells('Videos a day')).toEqual(['1', 'Unlimited'])
    expect(cells('Shorts a day')).toEqual(['3', 'Unlimited'])
    expect(cells('Audio uploads a day')).toEqual(['2', 'Unlimited'])
    expect(cells('Audio length')).toEqual(['20 min', 'No limit'])
    expect(cells('YouTube imports')).toEqual(['480p', '1080p'])
    expect(cells('Landscape video editor')).toEqual(['Not included', 'Included'])
    showTab('Live streaming')
    expect(cells('Go live from OBS')).toEqual(['Not included', 'Included'])
    expect(cells('Live captions')).toEqual(['Not included', 'Included'])
  })

  it('takes the stream caps from the SDK', () => {
    render(<ProCompareTable />)
    showTab('Live streaming')
    expect(FREE_STREAM_CAP_MS).toBe(30 * 60 * 1000)
    expect(PRO_STREAM_CAP_MS).toBe(4 * 60 * 60 * 1000)
    expect(cells('Stream length')).toEqual(['30 min', '4 hours'])
    expect(cells('Replay length')).toEqual(['30 min', 'Whole stream'])
  })

  it('leaves the Speaky AI row out unless the bot is on', () => {
    const { unmount } = render(<ProCompareTable />)
    expect(screen.queryByRole('rowheader', { name: 'Speaky AI questions a day' })).toBeNull()
    unmount()
    render(<ProCompareTable askBot />)
    expect(cells('Speaky AI questions a day')).toEqual(['10', '50'])
  })

  it('says one hour and many hours', () => {
    expect(durationCell(60 * 60 * 1000)).toEqual({ v: 'hours', count: 1 })
    expect(durationCell(90 * 60 * 1000)).toEqual({ v: 'minutes', n: 90 })
    expect(i18n.t('wallet.proCompare.values.hours', { count: 1 })).toBe('1 hour')
  })

  it('has an English label for every row and value, and no dashes in the copy', () => {
    const all = proCompareGroups({ askBot: true })
    expect(all.flatMap((g) => g.rows)).toHaveLength(PRO_COMPARE_GROUPS.flatMap((g) => g.rows).length)
    for (const g of all) {
      expect(i18n.exists(`wallet.proCompare.groups.${g.id}`)).toBe(true)
      for (const r of g.rows) {
        expect(i18n.exists(`wallet.proCompare.rows.${r.id}`)).toBe(true)
        for (const c of [r.free, r.pro]) {
          if (c && typeof c === 'object' && c.v !== 'res') expect(i18n.exists(`wallet.proCompare.values.${c.v}`, { count: 2 })).toBe(true)
        }
        expect(i18n.t(`wallet.proCompare.rows.${r.id}`)).not.toMatch(/[\u2014\u2013]/)
      }
    }
  })
})
