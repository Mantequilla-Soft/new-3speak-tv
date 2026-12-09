// @vitest-environment jsdom
// The two Settings cards that moved to the Earn page (components/Earn/EarnSections.jsx):
// the member's own referral link with a copy button and what a referral earns,
// and the switch that lets others fund Share & earn on the member's videos
// (only while Share & earn is on at the checker).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { renderWithProviders, stubClipboard, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/lib/shareBountyApi', () => ({
  useShareEarnOpen: () => m.shareEarnOpen === true,
  fetchShareEarnPrefs: (...a) => m.fetchShareEarnPrefs(...a),
  saveShareEarnPrefs: (...a) => m.saveShareEarnPrefs(...a),
}))

const { toast } = await import('sonner')
const { useAppStore } = await import('../../../src/lib/store')
const { ReferralSection, ShareEarnSection } = await import('../../../src/components/Earn/EarnSections.jsx')

function mount() {
  return renderWithProviders(<><ReferralSection /><ShareEarnSection /></>)
}
const sw = (name) => screen.getByRole('switch', { name })
const signIn = (user = 'listener') => act(() => useAppStore.setState({ user, authenticated: true }))

beforeEach(() => {
  Object.assign(m, {
    shareEarnOpen: false,
    fetchShareEarnPrefs: vi.fn(async () => ({ success: true, acceptOthers: true })),
    saveShareEarnPrefs: vi.fn(async (u, v) => ({ success: true, acceptOthers: v })),
  })
  act(() => useAppStore.setState({ user: null, authenticated: false }))
})

describe('the referral card', () => {
  beforeEach(() => signIn('listener'))

  it('shows nothing signed out', () => {
    act(() => useAppStore.setState({ user: null }))
    mount()
    expect(screen.queryByRole('heading', { name: 'Invite people to 3Speak' })).not.toBeInTheDocument()
  })

  it('shows the referral card, with the member\'s own link and what it earns', async () => {
    mount()
    expect(screen.getByRole('heading', { name: 'Invite people to 3Speak' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your referral link' })).toHaveValue(`${window.location.host}/?ref=listener`)
    expect(screen.getByText('3 months')).toBeInTheDocument()
  })

  it('copies the referral link and confirms it', async () => {
    const { user } = mount()
    const clipboard = stubClipboard()
    try {
      await user.click(screen.getByRole('button', { name: 'Copy' }))
      expect(clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/?ref=listener`)
      expect(toastMessages(toast.success)).toContain('Referral link copied')
    } finally { clipboard.restore() }
  })

  it('says when the link could not be copied', async () => {
    const { user } = mount()
    const clipboard = stubClipboard({ fail: true })
    try {
      await user.click(screen.getByRole('button', { name: 'Copy' }))
      expect(toastMessages(toast.error)).toContain('Could not copy the link')
    } finally { clipboard.restore() }
  })

  it('encodes an unusual account name in the link', async () => {
    signIn('a b&c')
    mount()
    expect(screen.getByRole('textbox', { name: 'Your referral link' })).toHaveValue(`${window.location.host}/?ref=a%20b%26c`)
  })
})

describe('Share & earn on my videos', () => {
  beforeEach(() => signIn('listener'))
  const label = 'Let others fund Share & earn on my videos'

  it('is hidden while Share & earn is switched off', async () => {
    mount()
    expect(screen.queryByRole('switch', { name: label })).not.toBeInTheDocument()
    expect(m.fetchShareEarnPrefs).not.toHaveBeenCalled()
  })

  it('reads the setting (on by default) and saves a change', async () => {
    m.shareEarnOpen = true
    const { user } = mount()
    await waitFor(() => expect(sw(label)).toBeEnabled())
    expect(sw(label)).toBeChecked()
    expect(m.fetchShareEarnPrefs).toHaveBeenCalledWith('listener')
    await user.click(sw(label))
    expect(m.saveShareEarnPrefs).toHaveBeenCalledWith('listener', false)
    await waitFor(() => expect(sw(label)).not.toBeChecked())
    expect(toastMessages(toast.success)).toContain('Setting saved.')
  })

  it('shows a stored "no", and puts the switch back when a save fails', async () => {
    m.shareEarnOpen = true
    m.fetchShareEarnPrefs.mockResolvedValue({ success: true, acceptOthers: false })
    m.saveShareEarnPrefs.mockRejectedValue(new Error('nope'))
    const { user } = mount()
    await waitFor(() => expect(sw(label)).toBeEnabled())
    expect(sw(label)).not.toBeChecked()
    await user.click(sw(label))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the setting.')
    expect(sw(label)).not.toBeChecked()
  })
})
