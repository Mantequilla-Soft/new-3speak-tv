// @vitest-environment jsdom
// Edit profile (components/WelcomePrompt/ProfileEditModal.jsx): on the signed-in
// account's own Hive profile it is tabbed: Profile (the form, Save changes), then
// Linked profiles, Support links and Lightning (they save on their own, so only
// Close). `section="links"` opens it on Linked profiles (the "+" tile).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, fireEvent } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ seen: [] }))
vi.mock('../../../src/utils/profileMeta', () => ({ fetchProfile: async () => ({ name: 'Bad Adib' }) }))
vi.mock('../../../src/utils/avatarCache', () => ({ reconcileAvatarOverride: () => {} }))
vi.mock('../../../src/components/WelcomePrompt/ProfileFields', () => ({
  useProfileEditor: () => ({ form: {}, seed: m.seed, setField: () => {}, pickImage: () => {}, uploading: false, saving: false, save: async () => true }),
  default: () => <p>profile form</p>,
}))
vi.mock('../../../src/components/LinksPayouts/LinksPayouts', () => ({
  default: ({ part }) => { m.seen.push(part); return <section aria-label="Links & payouts" /> },
}))

const { useAppStore } = await import('../../../src/lib/store')
const { default: ProfileEditModal } = await import('../../../src/components/WelcomePrompt/ProfileEditModal.jsx')

beforeEach(() => {
  m.seen = []
  m.seed = vi.fn()
  act(() => useAppStore.setState({ user: 'badadib', authenticated: true }))
})

const links = () => screen.queryByRole('region', { name: 'Links & payouts' })

describe('Edit profile: tabs', () => {
  it('opens on Profile with Save changes; the link tabs show their part and only Close', async () => {
    renderWithProviders(<ProfileEditModal open username="badadib" onClose={() => {}} />)
    expect(await screen.findByText('profile form')).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((b) => b.textContent)).toEqual(['Profile', 'Linked profiles', 'Support links', 'Lightning tips'])
    expect(links()).toBeNull()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Support links' }))
    expect(await screen.findByRole('region', { name: 'Links & payouts' })).toBeInTheDocument()
    expect(m.seen.at(-1)).toBe('support-links')
    expect(screen.queryByText('profile form')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull()
  })

  it('opened for the links, it starts on Linked profiles', async () => {
    renderWithProviders(<ProfileEditModal open username="BadAdib" section="links" onClose={() => {}} />)
    await screen.findByRole('region', { name: 'Links & payouts' })
    expect(m.seen.at(-1)).toBe('social')
    expect(screen.getByRole('tab', { name: 'Linked profiles' })).toHaveAttribute('aria-selected', 'true')
  })

  it('is not there for another account\'s profile', async () => {
    renderWithProviders(<ProfileEditModal open username="someoneelse" onClose={() => {}} />)
    await screen.findByText('profile form')
    expect(links()).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('is not there for an incubating account (its own profile store, no Hive account)', async () => {
    act(() => useAppStore.setState({ user: null }))
    renderWithProviders(<ProfileEditModal open username="newbie" loadProfile={async () => ({})} onSave={async () => true} onClose={() => {}} />)
    await screen.findByText('profile form')
    expect(links()).toBeNull()
  })
})
