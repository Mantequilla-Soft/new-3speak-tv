// @vitest-environment jsdom
// Edit profile (components/WelcomePrompt/ProfileEditModal.jsx): the profile form,
// and under it Links & payouts (linked profiles, support links, Lightning), only
// for the signed-in account's own Hive profile. `section="links"` asks for the
// links to come into view (the profile's "+" tile, /profile?edit=links).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ seen: [] }))
vi.mock('../../../src/utils/profileMeta', () => ({ fetchProfile: async () => ({ name: 'Bad Adib' }) }))
vi.mock('../../../src/utils/avatarCache', () => ({ reconcileAvatarOverride: () => {} }))
vi.mock('../../../src/components/WelcomePrompt/ProfileFields', () => ({
  useProfileEditor: () => ({ form: {}, seed: m.seed, setField: () => {}, pickImage: () => {}, uploading: false, saving: false, save: async () => true }),
  default: () => <p>profile form</p>,
}))
vi.mock('../../../src/components/LinksPayouts/LinksPayouts', () => ({
  default: ({ scrollIntoView }) => { m.seen.push(scrollIntoView); return <section aria-label="Links & payouts" /> },
}))

const { useAppStore } = await import('../../../src/lib/store')
const { default: ProfileEditModal } = await import('../../../src/components/WelcomePrompt/ProfileEditModal.jsx')

beforeEach(() => {
  m.seen = []
  m.seed = vi.fn()
  act(() => useAppStore.setState({ user: 'badadib', authenticated: true }))
})

const links = () => screen.queryByRole('region', { name: 'Links & payouts' })

describe('Edit profile: Links & payouts', () => {
  it('sits under the form on your own profile', async () => {
    renderWithProviders(<ProfileEditModal open username="badadib" onClose={() => {}} />)
    expect(await screen.findByRole('region', { name: 'Links & payouts' })).toBeInTheDocument()
    expect(screen.getByText('profile form')).toBeInTheDocument()
    expect(m.seen.at(-1)).toBe(false)
  })

  it('is scrolled to when opened for the links', async () => {
    renderWithProviders(<ProfileEditModal open username="BadAdib" section="links" onClose={() => {}} />)
    await screen.findByRole('region', { name: 'Links & payouts' })
    expect(m.seen.at(-1)).toBe(true)
  })

  it('is not there for another account\'s profile', async () => {
    renderWithProviders(<ProfileEditModal open username="someoneelse" onClose={() => {}} />)
    await screen.findByText('profile form')
    expect(links()).toBeNull()
  })

  it('is not there for an incubating account (its own profile store, no Hive account)', async () => {
    act(() => useAppStore.setState({ user: null }))
    renderWithProviders(<ProfileEditModal open username="newbie" loadProfile={async () => ({})} onSave={async () => true} onClose={() => {}} />)
    await screen.findByText('profile form')
    expect(links()).toBeNull()
  })
})
