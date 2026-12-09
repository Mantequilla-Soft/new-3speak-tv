// @vitest-environment jsdom
// Links & payouts (components/LinksPayouts/LinksPayouts.jsx), the section of
// Edit profile that holds the linked profiles, the support links and the
// Lightning address (moved out of Settings > Connections, 2026-12-09). Same
// save logic and checks as before; the Lightning and support-link modules are
// mocked so each answer and failure can be chosen.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/lib/lightningTip', async (importOriginal) => ({
  ...(await importOriginal()),
  checkLightningAddress: (...a) => m.checkLn(...a),
  readOwnLightningAddress: (...a) => m.readLn(...a),
  saveOwnLightningAddress: (...a) => m.saveLn(...a),
}))
vi.mock('../../../src/lib/supportLinks', async (importOriginal) => ({
  ...(await importOriginal()),
  readSupportLinks: (...a) => m.readLinks(...a),
  saveSupportLinks: (...a) => m.saveLinks(...a),
}))
vi.mock('../../../src/components/tip-reward/OtherWays', () => ({ SUPPORT_SITE_ICONS: {} }))
vi.mock('../../../src/components/modal/AddSocialLink_modal', () => ({
  default: ({ hiveUsername, inline }) => <p>Linked profiles of {hiveUsername}{inline ? ' (inline)' : ''}</p>,
}))

const { toast } = await import('sonner')
const { useAppStore } = await import('../../../src/lib/store')
const { default: LinksPayoutsSection } = await import('../../../src/components/LinksPayouts/LinksPayouts.jsx')

function mount(props = {}) {
  return renderWithProviders(<LinksPayoutsSection {...props} />)
}

beforeEach(() => {
  Object.assign(m, {
    checkLn: vi.fn(async () => ({})),
    readLn: vi.fn(async () => ''),
    saveLn: vi.fn(async () => {}),
    readLinks: vi.fn(async () => []),
    saveLinks: vi.fn(async () => {}),
  })
  act(() => useAppStore.setState({ user: 'listener', authenticated: true }))
})

describe('Links & payouts', () => {
  it('holds the linked profiles, the support links and the Lightning address under one title', async () => {
    mount()
    expect(screen.getByRole('heading', { name: 'Links & payouts' })).toBeInTheDocument()
    expect(screen.getByText('Linked profiles of listener (inline)')).toBeInTheDocument()
    expect(await screen.findByRole('textbox', { name: 'Support links' })).toBeInTheDocument()
    expect(await screen.findByRole('textbox', { name: 'Your Lightning address' })).toBeInTheDocument()
    expect(screen.getByText(/Each one saves on its own/)).toBeInTheDocument()
  })

  it('shows nothing when nobody is signed in', () => {
    act(() => useAppStore.setState({ user: null, authenticated: false }))
    mount()
    expect(screen.queryByRole('heading', { name: 'Links & payouts' })).not.toBeInTheDocument()
  })

  it('leaves out the Hive parts for an account without a Hive account', async () => {
    m.readLn = vi.fn(async () => { throw new Error('no account') })
    m.readLinks = vi.fn(async () => { throw new Error('no account') })
    mount()
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Your Lightning address' })).not.toBeInTheDocument())
    expect(screen.queryByRole('textbox', { name: 'Support links' })).not.toBeInTheDocument()
  })

  describe('Support: the Lightning address', () => {
    it('tips go to v4v.app by default', async () => {
      mount()
      expect(await screen.findByText('Tips go to listener@v4v.app')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    })

    it('refuses something that is not a Lightning address', async () => {
      const { user } = mount()
      const input = await screen.findByRole('textbox', { name: 'Your Lightning address' })
      await waitFor(() => expect(input).toBeEnabled())
      await user.type(input, 'not-an-address{Enter}')
      expect(screen.getByText(/That's not a Lightning address/)).toBeInTheDocument()
      expect(m.saveLn).not.toHaveBeenCalled()
    })

    it('checks an address answers before saving it, lower-cased', async () => {
      const { user } = mount()
      const input = await screen.findByRole('textbox', { name: 'Your Lightning address' })
      await waitFor(() => expect(input).toBeEnabled())
      await user.type(input, 'Me@Wallet.example')
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(m.checkLn).toHaveBeenCalledWith('me@wallet.example')
      expect(m.saveLn).toHaveBeenCalledWith('listener', 'me@wallet.example')
      expect(await screen.findByText('Tips go to me@wallet.example')).toBeInTheDocument()
      expect(toastMessages(toast.success)).toContain('Lightning tips now go to your own address')
    })

    it('does not save an address that does not answer', async () => {
      m.checkLn = vi.fn(async () => { throw new Error('404') })
      const { user } = mount()
      const input = await screen.findByRole('textbox', { name: 'Your Lightning address' })
      await waitFor(() => expect(input).toBeEnabled())
      await user.type(input, 'me@wallet.example{Enter}')
      expect(await screen.findByText(/did not answer as a Lightning address/)).toBeInTheDocument()
      expect(m.saveLn).not.toHaveBeenCalled()
    })

    it('goes back to v4v.app from an own address', async () => {
      m.readLn = vi.fn(async () => 'me@wallet.example')
      const { user } = mount()
      await user.click(await screen.findByRole('button', { name: 'Use v4v.app again' }))
      expect(m.checkLn).not.toHaveBeenCalled()
      expect(m.saveLn).toHaveBeenCalledWith('listener', '')
      expect(await screen.findByText('Tips go to listener@v4v.app')).toBeInTheDocument()
    })
  })

  describe('Support: other ways to support', () => {
    it('adds a supported page, normalised, and clears the box', async () => {
      const { user } = mount()
      const input = await screen.findByRole('textbox', { name: 'Support links' })
      await waitFor(() => expect(input).toBeEnabled())
      await user.type(input, 'www.ko-fi.com/badadib/')
      await user.click(screen.getByRole('button', { name: 'Add' }))
      expect(m.saveLinks).toHaveBeenCalledWith('listener', ['https://ko-fi.com/badadib'])
      expect(await screen.findByRole('link', { name: 'ko-fi.com/badadib' })).toHaveAttribute('href', 'https://ko-fi.com/badadib')
      expect(input).toHaveValue('')
      expect(toastMessages(toast.success)).toContain('Support links saved')
    })

    it('refuses a link to a site it does not know, and a duplicate', async () => {
      m.readLinks = vi.fn(async () => [{ site: { id: 'kofi', label: 'Ko-fi' }, url: 'https://ko-fi.com/badadib' }])
      const { user } = mount()
      const input = await screen.findByRole('textbox', { name: 'Support links' })
      await waitFor(() => expect(input).toBeEnabled())
      await user.type(input, 'https://example.com/me{Enter}')
      expect(screen.getByText(/Paste the full link to your page/)).toBeInTheDocument()
      await user.clear(input)
      await user.type(input, 'ko-fi.com/badadib{Enter}')
      expect(screen.getByText('That link is already on the list.')).toBeInTheDocument()
      expect(m.saveLinks).not.toHaveBeenCalled()
    })

    it('removes a link from its named button', async () => {
      m.readLinks = vi.fn(async () => [{ site: { id: 'kofi', label: 'Ko-fi' }, url: 'https://ko-fi.com/badadib' }])
      const { user } = mount()
      await user.click(await screen.findByRole('button', { name: 'Remove the Ko-fi link' }))
      expect(m.saveLinks).toHaveBeenCalledWith('listener', [])
      await waitFor(() => expect(screen.queryByRole('link', { name: 'ko-fi.com/badadib' })).not.toBeInTheDocument())
    })
  })
})
