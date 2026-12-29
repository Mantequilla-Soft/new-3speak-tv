// @vitest-environment jsdom
// Share & earn as a Home card (components/ShareBounty/ShareEarnStrip): signed in
// only, only while Share & earn is switched on, never counting the viewer's own
// videos or pools they funded. "Hide" keeps it away until a NEW video gets a pool.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ list: null, enabledArg: [], earnings: {} }))
vi.mock('../../../src/lib/shareBountyApi', async (importOriginal) => ({
  ...(await importOriginal()),
  useShareBounties: (enabled) => { m.enabledArg.push(enabled); return m.list },
  useSharerEarnings: () => m.earnings,
}))
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: () => null }))
const { useAppStore } = await import('../../../src/lib/store')
const { default: ShareEarnStrip } = await import('../../../src/components/ShareBounty/ShareEarnStrip.jsx')
const { HIDDEN_KEY } = await import('../../../src/components/ShareBounty/shareStripHidden.js')
const { rememberShareJoined, readShareJoined } = await import('../../../src/lib/shareJoined.js')

const pool = (id, author = 'alice') => ({ id, author, permlink: `p-${id}`, funded: 2 })
const listOf = (bounties, enabled = true) => ({ loaded: true, error: false, meta: { enabled }, bounties })
const card = (c) => c.querySelector('.share-earn-strip')

beforeEach(() => {
  localStorage.clear()
  m.enabledArg = []
  m.earnings = {}
  m.list = listOf([pool('a'), pool('b', 'bob')])
  useAppStore.setState({ authenticated: true, user: 'fan', remindersOff: {} })
})

describe('ShareEarnStrip', () => {
  it('counts the pools in bold and links to the Share & earn page', () => {
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary b')).toHaveTextContent('2 videos')
    expect(container.querySelector('.nff-summary')).toHaveTextContent('2 videos pay HBD when you share them')
    expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/share-earn')
  })

  it('switched off in Settings: nothing, and the list is not even loaded', () => {
    useAppStore.setState({ remindersOff: { shareEarn: true } })
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(card(container)).toBeNull()
    expect(m.enabledArg).toEqual([])
  })

  it('uses the singular for one pool', () => {
    m.list = listOf([pool('a')])
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD when you share it')
  })

  it('is for signed-in viewers only, and does not even load the list signed out', () => {
    useAppStore.setState({ authenticated: false, user: null })
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(card(container)).toBeNull()
    expect(m.enabledArg.every((e) => e === false)).toBe(true)
  })

  it('shows nothing while Share & earn is switched off, still loading, or failed', () => {
    m.list = listOf([pool('a')], false)
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
    m.list = { loaded: false, error: false, meta: null, bounties: [] }
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
    m.list = { ...listOf([pool('a')]), error: true }
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
  })

  it("leaves out the viewer's own videos, and shows nothing when only those have a pool", () => {
    m.list = listOf([pool('a', 'fan'), pool('b', 'bob')])
    const { container, unmount } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD')
    unmount()
    m.list = listOf([pool('a', '@Fan')])
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
  })

  it('leaves out pools the viewer put money into: a funder earns nothing from sharing them', () => {
    m.list = listOf([{ ...pool('a'), funders: [{ name: 'Fan', amount: 1 }, { name: 'alice', amount: 2 }] }, pool('b', 'bob')])
    const { container, unmount } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD')
    unmount()
    m.list = listOf([{ ...pool('a'), funder: 'fan' }])
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
  })

  it('Hide keeps it away until a new video gets a pool, per account', () => {
    const { container, unmount } = renderWithProviders(<ShareEarnStrip />)
    fireEvent.click(screen.getByRole('button', { name: 'Hide until a new video to share comes in' }))
    expect(card(container)).toBeNull()
    expect(JSON.parse(localStorage.getItem(HIDDEN_KEY('fan')))).toEqual(['a', 'b'])
    unmount()

    // Same pools (a top-up changes nothing): still hidden.
    m.list = listOf([pool('a'), { ...pool('b', 'bob'), funded: 5 }])
    const again = renderWithProviders(<ShareEarnStrip />)
    expect(card(again.container)).toBeNull()
    again.unmount()

    // Another account on this browser still sees it.
    useAppStore.setState({ user: 'other' })
    const other = renderWithProviders(<ShareEarnStrip />)
    expect(card(other.container)).not.toBeNull()
    other.unmount()

    // A new pool brings it back for the account that hid it.
    useAppStore.setState({ user: 'fan' })
    m.list = listOf([pool('a'), pool('b', 'bob'), pool('c', 'carol')])
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).not.toBeNull()
  })

  it('leaves out pools you joined by copying or sharing your link', () => {
    rememberShareJoined('https://3speak.tv/watch?v=alice/p-a&s=fan')
    const { container, unmount } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD')
    unmount()
    rememberShareJoined('https://3speak.tv/watch?v=bob/p-b&s=fan')
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).toBeNull()
  })

  it('leaves out pools the checker already counted views from your link for', () => {
    m.earnings = { data: { active: [{ id: 'b', author: 'bob', permlink: 'p-b', myViews: 3 }] } }
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD')
  })

  it('comes back for a new pool after you joined all the others', () => {
    rememberShareJoined('https://3speak.tv/watch?v=alice/p-a&s=fan')
    rememberShareJoined('https://3speak.tv/watch?v=bob/p-b&s=fan')
    m.list = listOf([pool('a'), pool('b', 'bob'), pool('c', 'carol')])
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('1 video pays HBD')
  })

  it("forgets joined pools that have ended, and someone else's joins never count", () => {
    rememberShareJoined('https://3speak.tv/watch?v=old/gone&s=fan')
    rememberShareJoined('https://3speak.tv/watch?v=alice/p-a&s=other')
    const { container } = renderWithProviders(<ShareEarnStrip />)
    expect(container.querySelector('.nff-summary')).toHaveTextContent('2 videos')
    expect(readShareJoined('fan')).toEqual([])
  })

  it('survives unreadable hidden storage', () => {
    localStorage.setItem(HIDDEN_KEY('fan'), '{nope')
    expect(card(renderWithProviders(<ShareEarnStrip />).container)).not.toBeNull()
  })
})
