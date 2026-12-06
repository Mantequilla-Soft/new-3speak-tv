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
const { default: AuthorBadge } = await import('../../../src/components/AuthorBadge/AuthorBadge.jsx')
const { default: HiveAvatar } = await import('../../../src/components/HiveAvatar/HiveAvatar.jsx')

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

  it('the author chip rings the picture with the frame the author wears, from the same roster', async () => {
    const { container } = renderWithProviders(<>
      <AuthorBadge author="fan" />
      <AuthorBadge author="plain" />
    </>)
    await waitFor(() => expect(container.querySelector('.author-badge-face')).not.toBeNull())
    const faces = container.querySelectorAll('.author-badge-face')
    expect(faces).toHaveLength(1)
    expect(faces[0]).toHaveClass('avatar-frame', 'is-gold')
    expect(faces[0].querySelector('img')).not.toBeNull()
    expect(container.querySelectorAll('.author-badge-link > img')).toHaveLength(1) // plain: the bare picture
    expect(reads).toBe(1)
    worn = { fan: { frame: 'frame-anim-flames' } }
    act(() => { notifyCosmeticsChanged('fan') })
    await waitFor(() => expect(container.querySelector('.author-badge-face')).toHaveClass('is-anim-flames'))
  })

  it('HiveAvatar rings the picture only when asked (frame), from the same roster', async () => {
    const { container } = renderWithProviders(<>
      <HiveAvatar username="fan" frame />
      <HiveAvatar username="plain" frame />
      <HiveAvatar username="fan" />
    </>)
    await waitFor(() => expect(container.querySelector('.hive-avatar__face')).not.toBeNull())
    const framed = container.querySelectorAll('.hive-avatar--framed')
    expect(framed).toHaveLength(1)
    expect(framed[0].querySelector('.hive-avatar__face')).toHaveClass('avatar-frame', 'is-gold')
    expect(framed[0].querySelector('.hive-avatar__face > img')).not.toBeNull()
    expect(container.querySelectorAll('.hive-avatar > img')).toHaveLength(2) // no frame worn / not asked
    expect(reads).toBe(1)
    worn = { fan: {} }
    act(() => { notifyCosmeticsChanged('fan') })
    await waitFor(() => expect(container.querySelector('.hive-avatar__face')).toBeNull())
  })
})
