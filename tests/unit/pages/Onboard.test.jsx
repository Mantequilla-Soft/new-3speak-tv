// @vitest-environment jsdom
// /onboard (page/Onboard/Onboard.jsx): where the ingest service sends someone
// whose upload is held until they connect a Hive account. It explains, asks for
// consent, starts the Butter Auth popup with the token, and shows the result.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor, act } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'
import Onboard from '../../../src/page/Onboard/Onboard.jsx'

const popup = vi.hoisted(() => ({ open: vi.fn(async () => true) }))
vi.mock('../../../src/utils/butrauthPopup', () => ({ openButrauthPopup: popup.open }))

const TOKEN = 'eyJzIjoib25ib2FyZCJ9AAAAAAAAAAAA.' + 'a'.repeat(43)
const PK = 'ab'.repeat(32)

function mockInfo(status, body) {
  globalThis.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }))
}

beforeEach(() => { popup.open.mockClear(); sessionStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

const render = () => renderWithProviders(<Onboard />, { route: `/onboard?t=${encodeURIComponent(TOKEN)}`, path: '/onboard' })

describe('Onboard', () => {
  it('Nostr upload: consent gates the button, which opens Butter Auth with the token and login_hint', async () => {
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, partner: null, upload: { id: 'u1', title: 'My clip', held_until: Date.now() + 3600e3 }, can_create_account: true, already_linked: false })
    const { user } = render()
    expect(await screen.findByText(/uploaded a video from a Nostr app/)).toBeInTheDocument()
    expect(screen.getByText(/My clip/)).toBeInTheDocument()
    expect(screen.getByText(/same Nostr key/)).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Continue' })
    expect(button).toBeDisabled()
    await user.click(screen.getByRole('checkbox'))
    await user.click(button)
    expect(popup.open).toHaveBeenCalledWith({ signup: true, onboard: TOKEN, nostr: true })
    expect(globalThis.fetch).toHaveBeenCalledWith(`/api/onboard/info?t=${encodeURIComponent(TOKEN)}`, expect.anything())
  })

  it('partner upload names the partner in the consent; no free account means link only', async () => {
    mockInfo(200, { provider: 'discourse', requires_nostr_pubkey: null, partner: { id: 'p1', name: 'Example Forum' }, upload: null, can_create_account: false, already_linked: false })
    const { user } = render()
    expect(await screen.findByText(/uploaded a video on Example Forum/)).toBeInTheDocument()
    expect(screen.getByText(/Deleting the original post on Example Forum/)).toBeInTheDocument()
    expect(screen.getByText(/link a Hive account you already have/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(popup.open).toHaveBeenCalledWith({ signup: false, onboard: TOKEN, nostr: false })
  })

  it('shows the result the popup reports back', async () => {
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, upload: { id: 'u1', title: 'x' }, can_create_account: true, already_linked: false })
    render()
    await screen.findByRole('checkbox')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'butrauth_login_result', newValue: JSON.stringify({ username: 'alice', onboarding: { ok: true, hive_account: 'alice', released: 1 } }) }))
    })
    expect(await screen.findByText(/published as @alice/)).toBeInTheDocument()
  })

  it('a key mismatch and an expired link get their own messages', async () => {
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, upload: null, can_create_account: true, already_linked: false })
    render()
    await screen.findByRole('checkbox')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'butrauth_login_result', newValue: JSON.stringify({ username: 'bob', onboarding: { ok: false, code: 'nostr_key_mismatch' } }) }))
    })
    expect(await screen.findByText(/different Nostr key/)).toBeInTheDocument()

    mockInfo(409, { code: 'token_used' })
    render()
    await waitFor(() => expect(screen.getAllByText(/expired or was already used/).length).toBeGreaterThan(0))
  })

  it('picks up the result a full-page login left behind', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: true, hive_account: 'carol', released: 0 }))
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, upload: null, can_create_account: true, already_linked: false })
    render()
    expect(await screen.findByText(/linked to @carol/)).toBeInTheDocument()
  })
})

// The route must be in the MAIN route table: the popup-only table near the top
// of App() renders for /callback?state=popup alone, so a route there is never
// reached (it shipped that way once and /onboard showed the 404 page).
describe('/onboard route', () => {
  it('is in the main app routes, not the login-popup ones', async () => {
    const fs = await import('node:fs')
    const src = fs.readFileSync(`${process.cwd()}/src/App.jsx`, 'utf8')
    const route = '<Route path="/onboard" element={<Onboard />} />'
    expect(src.split(route).length - 1).toBe(1)
    expect(src.indexOf(route)).toBeGreaterThan(src.indexOf('<HangoutContextProvider'))
  })
})
