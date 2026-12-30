// @vitest-environment jsdom
// The OBS dock's live controls (/obs/chat?dock=1&control=<dock key>): the dock
// trades its key for a dock session and shows Chat, Polls and raids, and Boosts
// (payout locked). Without a key, or with an old one, it is the chat only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'

const API = 'https://live.example'
const roomInfo = vi.hoisted(() => ({ metadata: '' }))
const data = vi.hoisted(() => ({ handlers: new Map() }))
const META = JSON.stringify({ boost: { enabled: true, minBoostUsd: 1, creatorPayoutAccount: 'badadib' } })

vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: ({ children }) => <div data-testid="lk-room">{children}</div>,
  useParticipants: () => [],
  useRoomInfo: () => ({ metadata: roomInfo.metadata }),
  useDataChannel: (topic, handler) => { data.handlers.set(topic, handler) },
}))
// Like the SDK's useChat: messages live in the mounted component only.
const chat = vi.hoisted(() => ({ listeners: new Set(), boostListeners: new Set() }))
const seen = { provider: [], live: [], boost: [], relay: [] }
vi.mock('@snapie/hangouts-react', async () => {
  const { useState, useEffect } = await import('react')
  // The GPU relay's hook and text helpers are the SDK's own (plain modules),
  // so the dock talks to the mocked server below like it does to the real one.
  const relayLib = await vi.importActual('@snapie/hangouts-react/dist/lib/gpuRelay.js')
  const { readReadAloudPacket } = await vi.importActual('@snapie/hangouts-react/dist/lib/dataTrust.js')
  const { useGpuRelay } = await vi.importActual('@snapie/hangouts-react/dist/hooks/useGpuRelay.js')
  return {
    useChat: () => {
      const [messages, setMessages] = useState([])
      useEffect(() => {
        const add = (m) => setMessages((list) => [...list, m])
        chat.listeners.add(add)
        return () => { chat.listeners.delete(add) }
      }, [])
      return { messages }
    },
    useBoosts: () => {
      const [boosts, setBoosts] = useState([])
      useEffect(() => {
        const add = (b) => setBoosts((list) => [...list, b])
        chat.boostListeners.add(add)
        return () => { chat.boostListeners.delete(add) }
      }, [])
      return { boosts }
    },
    resolveStreamCap: () => ({ capMs: 4 * 3600 * 1000 }),
    BoostAlerts: () => null,
    HangoutsProvider: (props) => { seen.provider.push(props); return props.children },
    StudioLivePanel: (props) => { seen.live.push(props); return <div data-testid="live-panel" /> },
    BoostSettingsPanel: (props) => { seen.boost.push(props); return <div data-testid="boost-panel" /> },
    useGpuRelay,
    readReadAloudPacket,
    describeGpuRelay: relayLib.describeGpuRelay,
    fillGpuRelayLabel: relayLib.fillGpuRelayLabel,
  }
})

let sessionStatus
let offline = false
const RELAY_OFF = { enabled: false, eligible: false, state: 'off', since: null, gpu: null, location: null, encoder: null, error: null, idleMinutesLeft: null }
let relayStatus = RELAY_OFF
let clips = { room: null, count: 0, clippers: 0 }
let vod = {}
function installFetch() {
  globalThis.fetch = vi.fn(async (url, init) => {
    const u = String(url)
    const ok = (body) => ({ ok: true, status: 200, json: async () => body })
    if (u.includes('/overlay/')) return ok(offline ? { live: false, room: null } : { live: true, room: 'badadib-live' })
    if (u.endsWith('/dock/clips')) { seen.clipsAuth = init?.headers?.Authorization; return ok(clips) }
    if (u.includes('/api/embed?v=badadib/badadib-old')) return ok(vod)
    if (u.endsWith('/listen')) return ok({ token: 'tok' })
    if (u.endsWith('/dock/session')) {
      seen.sessionBody = JSON.parse(init.body)
      return sessionStatus === 200 ? ok({ token: 'dock-tok', username: 'badadib' }) : { ok: false, status: sessionStatus, json: async () => ({}) }
    }
    if (u.endsWith('/gpu-relay/warm') || u.endsWith('/gpu-relay/status')) {
      seen.relay.push({ path: u.slice(API.length), method: init?.method, auth: init?.headers?.Authorization })
      return ok(relayStatus)
    }
    if (u.endsWith('/boost/summary')) return ok({ goal: null, count: 0, totalHbd: 0, top: [] })
    if (u.includes('/rooms/badadib-live')) return ok({ host: 'badadib', liveAt: new Date().toISOString(), boost: { enabled: true, minBoostUsd: 3, creatorPayoutAccount: 'badadib' } })
    if (u.includes('/premium/')) return ok({ premium: true })
    return { ok: false, status: 404, json: async () => ({}) }
  })
}

async function renderDock(search) {
  window.history.replaceState(null, '', `/obs/chat${search}`)
  vi.stubEnv('VITE_HANGOUTS_TEMPLATES_API_URL', API)
  vi.resetModules()
  await import('../../../src/i18n')
  const { default: ObsChatOverlay } = await import('../../../src/page/ObsChatOverlay.jsx')
  return render(<ObsChatOverlay />)
}

describe('OBS dock controls', () => {
  beforeEach(() => { seen.provider.length = 0; seen.live.length = 0; seen.boost.length = 0; seen.relay.length = 0; relayStatus = RELAY_OFF; sessionStatus = 200; offline = false; clips = { room: null, count: 0, clippers: 0 }; vod = {}; localStorage.clear(); roomInfo.metadata = META; installFetch() })
  afterEach(() => { vi.unstubAllEnvs() })

  it('with the dock key: Chat, Polls and raids, Boosts, signed in as the dock', async () => {
    await renderDock('?key=k1&dock=1&control=badadib.secret')
    fireEvent.click(await screen.findByRole('tab', { name: 'Polls and raids' }))
    expect(seen.sessionBody).toEqual({ key: 'badadib.secret' })
    expect(await screen.findByTestId('live-panel')).toBeInTheDocument()
    expect(seen.live.at(-1).roomName).toBe('badadib-live')
    expect(seen.provider.at(-1)).toMatchObject({ apiBaseUrl: API, sessionToken: 'dock-tok', username: 'badadib' })

    fireEvent.click(screen.getByRole('tab', { name: 'Boosts' }))
    expect(await screen.findByTestId('boost-panel')).toBeInTheDocument()
    expect(seen.boost.at(-1)).toMatchObject({ roomName: 'badadib-live', payoutLocked: true, currentConfig: { minBoostUsd: 1 } })

    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    expect(await screen.findByText(/You are live/)).toBeInTheDocument()
  })

  it('shows boosts in the chat, between the messages, also one that arrives on another tab', async () => {
    const { container } = await renderDock('?key=k1&dock=1&control=badadib.secret')
    await screen.findByRole('tab', { name: 'Boosts' })
    const say = (id, text) => act(() => { chat.listeners.forEach((add) => add({ id, text, identity: 'badadib', name: 'badadib' })) })
    // Its own time (from Hive) is old: the order is when it got here.
    const boost = (b) => act(() => { chat.boostListeners.forEach((add) => add({ asset: 'HBD', sender: 'badadib', timestamp: 1, ...b })) })
    say('1', 'before')
    boost({ id: 'b1', amount: '0.750', message: 'Omg awesome!' })
    say('2', 'after')
    fireEvent.click(screen.getByRole('tab', { name: 'Boosts' }))
    boost({ id: 'b2', amount: '2500', asset: 'POINTS', message: 'Test yooo' })
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    const lines = [...container.querySelectorAll('.obs-chat__msg')]
    expect(lines.map((l) => l.querySelector('.obs-chat__text').textContent)).toEqual(['before', 'Omg awesome!', 'after', 'Test yooo'])
    expect(screen.getByText('0.75 HBD')).toBeVisible()
    expect(screen.getByText('2,500 points')).toBeVisible()
  })

  it('shows a message bought to be read aloud, once, and only from the server', async () => {
    const { container } = await renderDock('?key=k1&dock=1&control=badadib.secret')
    await screen.findByRole('tab', { name: 'Boosts' })
    const packet = (id, message) => new TextEncoder().encode(JSON.stringify({ type: 'readaloud', id, sender: 'badadib', message, timestamp: Date.now() }))
    const send = (payload, from) => act(() => { data.handlers.get('boost')({ payload, from }) })
    send(packet('ra-1', 'Read this out loud'), undefined)
    send(packet('ra-1', 'Read this out loud'), undefined)
    send(packet('ra-2', 'Not paid for'), { identity: 'badadib' })
    expect(screen.getByText('Read this out loud')).toBeVisible()
    expect(container.querySelectorAll('.obs-chat__msg--readaloud')).toHaveLength(1)
    expect(screen.queryByText('Not paid for')).not.toBeInTheDocument()
  })

  it('shows a bought message once when the server also writes it into the chat, and after a reload', async () => {
    const { container } = await renderDock('?key=k1&dock=1&control=badadib.secret')
    await screen.findByRole('tab', { name: 'Boosts' })
    const line = (id, message) => act(() => {
      chat.listeners.forEach((add) => add({ id, text: message, identity: 'badadib', name: 'badadib', system: { kind: 'highlight', from: 'badadib' } }))
    })
    const event = { type: 'readaloud', id: 'ra-1', sender: 'badadib', message: 'Read this out loud', timestamp: Date.now() }
    act(() => { data.handlers.get('boost')({ payload: new TextEncoder().encode(JSON.stringify(event)), from: undefined }) })
    line('ra-1', 'Read this out loud')
    expect(screen.getAllByText('Read this out loud')).toHaveLength(1)
    // From before this dock opened: only the chat has it.
    line('ra-0', 'Bought earlier')
    expect(screen.getByText('Bought earlier')).toBeVisible()
    expect(container.querySelectorAll('.obs-chat__msg--readaloud')).toHaveLength(2)
  })

  it('keeps the messages, and those that arrive while another tab is open', async () => {
    await renderDock('?key=k1&dock=1&control=badadib.secret')
    await screen.findByRole('tab', { name: 'Boosts' })
    const say = (id, text) => act(() => { chat.listeners.forEach((add) => add({ id, text, identity: 'badadib', name: 'badadib' })) })
    say('1', 'before')
    expect(screen.getByText('before')).toBeVisible()
    fireEvent.click(screen.getByRole('tab', { name: 'Boosts' }))
    expect(await screen.findByTestId('boost-panel')).toBeInTheDocument()
    expect(screen.getByText('before')).not.toBeVisible()
    say('2', 'meanwhile')
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    expect(screen.getByText('before')).toBeVisible()
    expect(screen.getByText('meanwhile')).toBeVisible()
    expect(screen.queryByTestId('boost-panel')).toBeNull()
  })

  it('follows new messages at the end; scrolled up it stays, with a button back down', async () => {
    await renderDock('?key=k1&dock=1&control=badadib.secret')
    await screen.findByRole('tab', { name: 'Chat' })
    const say = (id) => act(() => { chat.listeners.forEach((add) => add({ id, text: `m${id}`, identity: 'badadib', name: 'badadib' })) })
    say('1')
    const box = document.querySelector('.obs-chat__scroll')
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 100 })
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 500 })
    say('2')
    expect(box.scrollTop).toBe(500)
    box.scrollTop = 50
    fireEvent.scroll(box)
    say('3')
    expect(box.scrollTop).toBe(50)
    fireEvent.click(screen.getByRole('button', { name: 'Go to the newest messages' }))
    expect(box.scrollTop).toBe(500)
    fireEvent.scroll(box)
    expect(screen.queryByRole('button', { name: 'Go to the newest messages' })).toBeNull()
  })

  it('opens the boost form only on the room\'s real settings, from the server before the room metadata arrives', async () => {
    roomInfo.metadata = ''
    await renderDock('?key=k1&dock=1&control=badadib.secret')
    fireEvent.click(await screen.findByRole('tab', { name: 'Boosts' }))
    expect(await screen.findByTestId('boost-panel')).toBeInTheDocument()
    expect(seen.boost.every((p) => p.currentConfig?.minBoostUsd === 3)).toBe(true)
  })

  it('without a key: the chat only, and no session asked for', async () => {
    await renderDock('?key=k1&dock=1')
    expect(await screen.findByText(/You are live/)).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).endsWith('/dock/session'))).toBe(false)
  })

  it('a reset key: says so, and keeps the chat', async () => {
    sessionStatus = 401
    await renderDock('?key=k1&dock=1&control=badadib.old')
    // The offline view says it too, so wait for the live one first.
    expect(await screen.findByText(/You are live/)).toBeInTheDocument()
    expect(await screen.findByText(/This dock link was reset/)).toBeInTheDocument()
    expect(screen.queryByRole('tab')).toBeNull()
  })

  it('before the stream, a link without a key or with a reset one says how to get the controls', async () => {
    offline = true
    const { unmount } = await renderDock('?key=k1&dock=1')
    expect(await screen.findByText(/This is an old dock link/)).toBeInTheDocument()
    unmount()
    sessionStatus = 401
    await renderDock('?key=k1&dock=1&control=badadib.old')
    expect(await screen.findByText(/This dock link was reset/)).toBeInTheDocument()
    expect(screen.queryByText(/This is an old dock link/)).toBeNull()
  })

  it('over the video (no dock) the key is ignored', async () => {
    await renderDock('?key=k1&control=badadib.secret')
    await screen.findByTestId('lk-room')
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).endsWith('/dock/session'))).toBe(false)
  })

  describe('GPU relay', () => {
    const relay = (over) => ({ ...RELAY_OFF, enabled: true, eligible: true, ...over })

    it('starts the streamer\'s GPU server when the dock opens, with the dock session, and shows it', async () => {
      offline = true
      relayStatus = relay({ state: 'starting', since: Date.now() - 65_000 })
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      expect(await screen.findByText(/Starting a GPU server for your stream \(1:0\d\)/)).toBeInTheDocument()
      expect(screen.getByText('GPU relay')).toBeInTheDocument()
      expect(screen.getByText(/goes straight to 3Speak and does not switch over/)).toBeInTheDocument()
      expect(seen.relay[0]).toEqual({ path: '/gpu-relay/warm', method: 'POST', auth: 'Bearer dock-tok' })
      // Started once, not again for the same dock.
      expect(seen.relay.filter((r) => r.path === '/gpu-relay/warm')).toHaveLength(1)
    })

    it('live through a server that was not ready yet: asks to reconnect OBS', async () => {
      relayStatus = relay({ state: 'ready', gpu: 'RTX 3060', location: 'France, FR', idleMinutesLeft: 9 })
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      expect(await screen.findByText(/Ready: RTX 3060 · France\. Your stream started before it was ready/)).toBeInTheDocument()
    })

    it('live through the server: says so', async () => {
      relayStatus = relay({ state: 'live', gpu: 'RTX 3060', location: 'France, FR' })
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      expect(await screen.findByText('Your stream goes through RTX 3060 · France.')).toBeInTheDocument()
    })

    it('a failed start offers Try again, which starts it again', async () => {
      offline = true
      relayStatus = relay({ state: 'failed', error: 'no_offer' })
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
      await waitFor(() => expect(seen.relay.filter((r) => r.path === '/gpu-relay/warm')).toHaveLength(2))
    })

    it('shows nothing where the relay is off, and asks nothing without the dock key', async () => {
      offline = true
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      await screen.findByText(/Not live right now/)
      await waitFor(() => expect(seen.relay.length).toBeGreaterThan(0))
      expect(screen.queryByText('GPU relay')).toBeNull()
      seen.relay.length = 0
      await renderDock('?key=k1&dock=1')
      await screen.findAllByText(/Not live right now/)
      expect(seen.relay).toHaveLength(0)
    })
  })

  describe('after the stream', () => {
    const PUBLISHED = { success: true, videoUrl: 'https://x/v.m3u8', status: 'published' }

    it('leads to the viewers\' clips once the VOD is up', async () => {
      offline = true
      clips = { room: 'badadib-old', count: 3, clippers: 2 }
      vod = PUBLISHED
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      const link = await screen.findByRole('link', { name: /See the clip suggestions and post them/ })
      expect(link.getAttribute('href')).toMatch(/\/live\/clips\/badadib-old$/)
      expect(seen.clipsAuth).toBe('Bearer dock-tok')
      expect(screen.getByText(/3 clips from 2 viewers/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
      expect(screen.queryByRole('link', { name: /See the clip suggestions/ })).toBeNull()
    })

    it('waits while the VOD is still processing, and shows nothing without viewer clips', async () => {
      offline = true
      clips = { room: 'badadib-old', count: 3, clippers: 2 }
      vod = { ...PUBLISHED, isPlaceholder: true, status: 'processing' }
      await renderDock('?key=k1&dock=1&control=badadib.secret')
      await screen.findByText(/Not live right now/)
      await new Promise((r) => setTimeout(r, 20))
      expect(screen.queryByRole('link', { name: /See the clip suggestions/ })).toBeNull()
    })
  })
})

