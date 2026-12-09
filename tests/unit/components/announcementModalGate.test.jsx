// @vitest-environment jsdom
// The 3Speak announcement popup (components/Announcement/AnnouncementModal)
// shares the one-prompt slot (utils/welcomeGate): it waits while another
// prompt is up, holds the slot while it is on screen, and Escape closes it
// like the other popups (but not with an unsent reply in the box).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'
import { useAppStore } from '../../../src/lib/store'
import { setPromptActive, isAnyPromptActive } from '../../../src/utils/welcomeGate'

const ann = vi.hoisted(() => ({ seen: [] }))
vi.mock('../../../src/lib/announcements', () => ({
  readSeenAnnouncement: () => 0,
  markAnnouncementSeen: (n) => { ann.seen.push(n) },
  fetchAnnouncements: async () => ({ announcement: { number: 7, message: 'Hello from 3Speak', canRespond: true }, personal: null }),
  sendAnnouncementReply: vi.fn(),
}))
vi.mock('../../../src/components/TranslateButton/TranslateButton', () => ({ default: () => null }))

const { default: AnnouncementModal } = await import('../../../src/components/Announcement/AnnouncementModal.jsx')

const dialog = () => screen.queryByRole('dialog', { name: 'Announcement from 3Speak' })

describe('AnnouncementModal and the prompt slot', () => {
  beforeEach(() => {
    ann.seen.length = 0
    useAppStore.setState({ authenticated: true, authChecked: true, user: 'badadib', incubationHandle: null, appUpdatedFrom: null })
  })
  afterEach(() => { setPromptActive('other', false) })

  it('waits while another prompt holds the slot, then opens and holds it', async () => {
    setPromptActive('other', true)
    renderWithProviders(<AnnouncementModal />)
    await act(async () => {})
    await act(async () => {})
    expect(dialog()).not.toBeInTheDocument()
    act(() => setPromptActive('other', false))
    await waitFor(() => expect(dialog()).toBeInTheDocument())
    expect(isAnyPromptActive('other')).toBe(true)
  })

  it('Escape closes it and frees the slot, unless a reply is typed', async () => {
    renderWithProviders(<AnnouncementModal />)
    await waitFor(() => expect(dialog()).toBeInTheDocument())
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hi' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(dialog()).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
    expect(ann.seen).toEqual([7])
    expect(isAnyPromptActive()).toBe(false)
  })
})
