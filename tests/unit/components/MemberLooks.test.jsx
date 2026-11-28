// @vitest-environment jsdom
// Member colour + badge next to names under a channel's video (one batched
// /memberships/looks call per thread, components/memberships/MemberLooks.jsx),
// and the members wall on a profile (MembersWall.jsx).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule({ KeyTypes: { Posting: 'posting', Active: 'active' } }))

const lib = await import('../../../src/lib/memberships')
const { MemberLooksProvider, useMemberLook, collectAuthors } = await import('../../../src/components/memberships/MemberLooks.jsx')
const { default: MemberBadge } = await import('../../../src/components/memberships/MemberBadge.jsx')
const { default: MembersWall } = await import('../../../src/components/memberships/MembersWall.jsx')

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

function Name({ who }) {
  const look = useMemberLook(who)
  return (
    <div data-testid={`row-${who}`}>
      <span style={look ? { '--member-color': look.color } : undefined} className={look ? 'member-name' : ''}>{who}</span>
      {look && <MemberBadge look={look} channel={look.channel} />}
    </div>
  )
}

const THREAD = [
  { author: { username: 'alice' }, children: [{ author: { username: 'bob' }, children: [{ author: { username: 'alice' } }] }] },
  { author: { username: 'carol' }, children: [] },
]

beforeEach(() => lib.forgetMemberships())

describe('member looks in a comment thread', () => {
  it('collects every author once, nested replies included', () => {
    expect([...collectAuthors(THREAD)].sort()).toEqual(['alice', 'bob', 'carol'])
  })

  it('asks the checker once for the whole thread and badges the members', async () => {
    const fetch = vi.fn(async () => json({ success: true, users: { alice: { color: '#ff0055', badgeName: 'Fox Den', months: 1 }, bob: { color: '#ff0055', badgeName: 'Fox Den', months: 14 } } }))
    vi.stubGlobal('fetch', fetch)
    renderWithProviders(
      <MemberLooksProvider channel="badadib" comments={THREAD}>
        <Name who="alice" /><Name who="bob" /><Name who="carol" />
      </MemberLooksProvider>,
    )
    expect(await screen.findByText('14 months')).toBeInTheDocument()
    expect(screen.getByText('1 month')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(1)
    const url = new URL(fetch.mock.calls[0][0])
    expect(url.pathname).toMatch(/\/memberships\/looks$/)
    expect(url.searchParams.get('channel')).toBe('badadib')
    expect(url.searchParams.get('users').split(',').sort()).toEqual(['alice', 'bob', 'carol'])
    expect(screen.getByTestId('row-carol').querySelector('.member-badge')).toBeNull()
    expect(screen.getByTestId('row-alice').querySelector('.member-name').style.getPropertyValue('--member-color')).toBe('#ff0055')
  })

  it('no channel, no request', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    renderWithProviders(<MemberLooksProvider channel={null} comments={THREAD}><Name who="alice" /></MemberLooksProvider>)
    await new Promise((r) => setTimeout(r, 20))
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('MembersWall', () => {
  const settings = (wall) => ({ success: true, channel: 'badadib', enabled: true, color: '#13c4d6', badgeName: 'Crew', perks: { wall }, offers: [], paidPlaylists: [] })

  it('lists members with their badge when the creator shows the wall', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).includes('/members?')
      ? json({ success: true, wall: true, members: [{ member: 'alice', since: '2026-06-01T00:00:00Z', months: 5 }, { member: 'bob', since: '2026-11-20T00:00:00Z', months: 0 }] })
      : json(settings(true)))))
    renderWithProviders(<MembersWall channel="badadib" />)
    expect(await screen.findByText('alice')).toBeInTheDocument()
    expect(screen.getByText('Members of @badadib')).toBeInTheDocument()
    expect(screen.getByText('2 members')).toBeInTheDocument()
    expect(screen.getByText('5 months')).toBeInTheDocument()
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.getAllByText('Crew')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /alice/ })).toHaveAttribute('href', '/@alice')
  })

  it('renders nothing when the wall is off', async () => {
    const fetch = vi.fn(async () => json(settings(false)))
    vi.stubGlobal('fetch', fetch)
    const { container } = renderWithProviders(<MembersWall channel="badadib" />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container.querySelector('.members-wall')).toBeNull()
    expect(fetch.mock.calls.some(([u]) => String(u).includes('/members?'))).toBe(false)
  })
})
