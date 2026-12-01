// @vitest-environment jsdom
// The small mark on avatars (components/PremiumBadge, HiveAvatar, AvatarBadge):
// the badge an account wears from the points shop wins over the 3Speak Pro
// mark; Pro alone shows Pro; neither shows nothing. Badges come from one
// site-wide roster read (GET /points/cosmetics/worn), not a read per avatar.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, act } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const pro = vi.hoisted(() => ({ names: new Set() }))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumBadge: (u) => pro.names.has(u) }))

const { default: PremiumBadge } = await import('../../../src/components/PremiumBadge/PremiumBadge.jsx')
const { default: AvatarBadge } = await import('../../../src/components/HiveAvatar/AvatarBadge.jsx')
const { notifyCosmeticsChanged } = await import('../../../src/lib/cosmetics.js')

let worn
let reads
beforeEach(() => {
  pro.names = new Set(['propal', 'both'])
  worn = { both: { badge: 'badge-pizza' }, fan: { badge: 'badge-taco', frame: 'frame-gold' } }
  reads = 0
  vi.stubEnv('VITE_POINTS_API_URL', 'https://live.test')
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.endsWith('/points/cosmetics/worn')) { reads += 1; return { ok: true, json: async () => ({ worn }) } }
    return { ok: false, json: async () => ({}) }
  }))
  notifyCosmeticsChanged('nobody') // a fresh roster per test
})

describe('the avatar mark', () => {
  it('a worn badge wins over Pro; Pro alone is Pro; neither is nothing; one roster read for all', async () => {
    renderWithProviders(<>
      <PremiumBadge username="both" />
      <PremiumBadge username="fan" />
      <PremiumBadge username="propal" />
      <PremiumBadge username="plain" />
    </>)
    expect(await screen.findByRole('img', { name: 'Pizza' })).toHaveTextContent('🍕')
    expect(screen.getByRole('img', { name: 'Taco' })).toHaveTextContent('🌮')
    expect(screen.getAllByRole('img', { name: '3Speak Pro' })).toHaveLength(1)
    expect(reads).toBe(1)
  })

  it('AvatarBadge is the same mark as a corner chip, and follows a new wear', async () => {
    renderWithProviders(<AvatarBadge username="fan" />)
    expect(await screen.findByRole('img', { name: 'Taco' })).toHaveClass('avatar-badge', 'is-cosmetic')
    worn = { fan: { badge: 'badge-octopus' } }
    act(() => { notifyCosmeticsChanged('fan') })
    await waitFor(() => expect(screen.getByRole('img', { name: 'Octopus' })).toBeTruthy())
  })
})
