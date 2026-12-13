// @vitest-environment jsdom
// /onboard (page/Onboard/Onboard.jsx): connects a Nostr key (or a forum account)
// to a 3Speak account. Without a token it is "Connect your Nostr key", where
// blossom.3speak.tv sends a browser; with ?t= it is a held upload's link. One
// button runs Butter Auth as a full-page redirect; the text under it is the
// consent. ManteAuthCallback brings the result back through sessionStorage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'
import Onboard from '../../../src/page/Onboard/Onboard.jsx'

const auth = vi.hoisted(() => ({ redirect: vi.fn(async () => {}) }))
vi.mock('../../../src/utils/butrauthPopup', () => ({ redirectToButrauth: auth.redirect }))

const TOKEN = 'eyJzIjoib25ib2FyZCJ9AAAAAAAAAAAA.' + 'a'.repeat(43)
const PK = 'ab'.repeat(32)

function mockInfo(status, body) {
  globalThis.fetch = vi.fn(async () => ({ ok: status < 400, status, json: async () => body }))
}

beforeEach(() => { auth.redirect.mockClear(); sessionStorage.clear(); globalThis.fetch = vi.fn() })
afterEach(() => { vi.restoreAllMocks() })

const renderToken = () => renderWithProviders(<Onboard />, { route: `/onboard?t=${encodeURIComponent(TOKEN)}`, path: '/onboard' })
const renderConnect = () => renderWithProviders(<Onboard />, { route: '/onboard', path: '/onboard' })

describe('Onboard: connect your Nostr key (no token)', () => {
  it('explains the steps, shows the server address and signs in with Nostr in one click', async () => {
    const { user } = renderConnect()
    expect(screen.getByRole('heading', { name: 'Publish your Nostr videos on 3Speak' })).toBeInTheDocument()
    expect(screen.getByText('https://blossom.3speak.tv')).toBeInTheDocument()
    expect(screen.getByText(/public posts on Hive and stay there/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Sign in with Nostr' }))
    expect(auth.redirect).toHaveBeenCalledWith({ returnTo: '/onboard', signup: true, connect: 'nostr' })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('after sign-in: all set, held videos released, link to the channel', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: true, hive_account: 'dana', released: 1 }))
    renderConnect()
    expect(await screen.findByText(/connected to @dana/)).toBeInTheDocument()
    expect(screen.getByText(/uploaded before are being published/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open your channel' })).toHaveAttribute('href', '/profile')
  })

  it('a login without Nostr explains how to switch, with a retry', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: false, code: 'not_nostr' }))
    const { user } = renderConnect()
    expect(await screen.findByText(/signed in without your Nostr key/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(auth.redirect).toHaveBeenCalledWith({ returnTo: '/onboard', signup: true, connect: 'nostr' })
  })
})

describe('Onboard: a held upload link (?t=)', () => {
  it('Nostr upload: one button signs in with the token and comes back to the same link', async () => {
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, partner: null, upload: { id: 'u1', title: 'My clip', held_until: Math.floor(Date.now() / 1000) + 3600 }, can_create_account: true, already_linked: false })
    const { user } = renderToken()
    expect(await screen.findByText(/uploaded a video from a Nostr app/)).toBeInTheDocument()
    expect(screen.getByText(/My clip/)).toBeInTheDocument()
    expect(screen.getByText(/same Nostr key/)).toBeInTheDocument()
    expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in with Nostr' }))
    expect(auth.redirect).toHaveBeenCalledWith({ returnTo: `/onboard?t=${encodeURIComponent(TOKEN)}`, signup: true, onboard: TOKEN, nostr: true })
    expect(globalThis.fetch).toHaveBeenCalledWith(`/api/onboard/info?t=${encodeURIComponent(TOKEN)}`, expect.anything())
  })

  it('partner upload names the partner in the consent; no free account means link only', async () => {
    mockInfo(200, { provider: 'discourse', requires_nostr_pubkey: null, partner: { id: 'p1', name: 'Example Forum' }, upload: null, can_create_account: false, already_linked: false })
    const { user } = renderToken()
    expect(await screen.findByText(/uploaded a video on Example Forum/)).toBeInTheDocument()
    expect(screen.getByText(/Deleting the original post on Example Forum/)).toBeInTheDocument()
    expect(screen.getByText(/link a Hive account you already have/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(auth.redirect).toHaveBeenCalledWith({ returnTo: `/onboard?t=${encodeURIComponent(TOKEN)}`, signup: false, onboard: TOKEN, nostr: false })
  })

  it('shows the result the sign-in left behind, even though the token is now used', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: true, hive_account: 'alice', released: 1 }))
    mockInfo(409, { code: 'token_used' })
    renderToken()
    expect(await screen.findByText(/published as @alice/)).toBeInTheDocument()
  })

  it('a key mismatch and an expired link get their own messages', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: false, code: 'nostr_key_mismatch' }))
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, upload: null, can_create_account: true, already_linked: false })
    renderToken()
    expect(await screen.findByText(/different Nostr key/)).toBeInTheDocument()

    mockInfo(409, { code: 'token_used' })
    renderToken()
    await waitFor(() => expect(screen.getAllByText(/expired or was already used/).length).toBeGreaterThan(0))
  })

  it('a token link without an upload says the identity is linked', async () => {
    sessionStorage.setItem('onboard_result', JSON.stringify({ ok: true, hive_account: 'carol', released: 0 }))
    mockInfo(200, { provider: 'nostr', requires_nostr_pubkey: PK, upload: null, can_create_account: true, already_linked: false })
    renderToken()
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
