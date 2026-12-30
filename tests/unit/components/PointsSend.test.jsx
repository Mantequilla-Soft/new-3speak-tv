// @vitest-environment jsdom
// Sending 3Speak Points: once the points server says it sends points between
// accounts (awards config `transfer`), the wallet's Send window
// (TransferModal.jsx) gets a Points chip next to HBD and HIVE, and the points
// row (PointsTile.jsx) a send button and "Send points to someone" / "Tip a
// creator with points" rows that open it. On Points the window checks the name
// and the amount, then posts to /points/transfer with the session vouch
// (lib/pointsTransfer.js): whole points, no memo, no active key.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, fireEvent, waitFor } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({}))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/api', () => ({ isAccountValid: (...a) => m.valid(...a) }))
vi.mock('../../../src/hive-api/aioha', () => ({
  broadcastWithAioha: (...a) => m.broadcast(...a),
  transferWithAioha: (...a) => m.transfer(...a),
  isLoggedIn: () => true,
}))
// Who asks the points server: the session vouch.
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: (...a) => m.vouch(...a) }))
vi.mock('../../../src/components/Wallet/QrScanSheet', () => ({
  default: ({ onResult }) => (
    <div role="dialog" aria-label="camera">
      <button type="button" onClick={() => onResult('https://3speak.tv/wallet?send=points&to=alice&amount=250')}>scan a points request</button>
    </div>
  ),
}))

const { toast } = await import('sonner')
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { default: TransferModal } = await import('../../../src/components/Wallet/TransferModal.jsx')
const { buildSpendRows } = await import('../../../src/components/Wallet/pointsSpend.js')
const { splitPoints } = await import('../../../src/components/Wallet/channelPoints.js')
const { POINTS_CHANGED } = await import('../../../src/utils/pointsApi.js')

const info = (balance) => ({ account: 'badadib', balance, start: 1000, ttlDays: 90, earn: {}, boostMin: 2500 })
let posts
beforeEach(() => {
  posts = []
  m.valid = vi.fn(async (name) => name !== 'nobody')
  m.broadcast = vi.fn()
  m.transfer = vi.fn()
  m.vouch = vi.fn(async (user) => ({ user, signature: 'SIG', timestamp: 7 }))
  // The points server (the checker in production).
  vi.stubEnv('VITE_POINTS_API_URL', 'https://live.test')
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (url.endsWith('/points/transfer')) {
      posts.push({ body: JSON.parse(init.body), headers: init.headers })
      return { ok: true, status: 201, json: async () => ({ balance: 5500, to: 'alice', amount: 500 }) }
    }
    return { ok: false, json: async () => ({}) }
  }))
})
afterEach(() => vi.unstubAllGlobals())

const openList = () => fireEvent.click(screen.getByRole('button', { name: /What you can do with your points/ }))
const send = (props = {}) => renderWithProviders(
  <TransferModal showModal={props.showModal || vi.fn()} selectedCoin={{ name: props.coin || 'POINTS' }} balances={{ hive: 10, hbd: 5 }}
    points={'points' in props ? props.points : { balance: 600 }} user="badadib" initial={props.initial} />,
)

describe('the points row', () => {
  it('a send button and two more ways to spend once the server sends points', () => {
    const onSend = vi.fn()
    renderWithProviders(<PointsTile info={info(6000)} own onSend={onSend} />)
    fireEvent.click(screen.getByRole('button', { name: 'Send points' }))
    expect(onSend).toHaveBeenCalledTimes(1)
    openList()
    const list = screen.getByRole('region', { name: 'Channel points' })
    fireEvent.click(within(list).getByRole('tab', { name: /^You and others/ }))
    expect(within(list).getByText('Send points to someone')).toBeTruthy()
    expect(within(list).getByText('Tip a creator with points')).toBeTruthy()
    expect(within(list).getByRole('link', { name: 'Find a video' }).getAttribute('href')).toBe('/')
    fireEvent.click(within(list).getByRole('button', { name: 'Send points' }))
    expect(onSend).toHaveBeenCalledTimes(2)
  })

  it('an older server (no onSend): no send button, no send rows', () => {
    renderWithProviders(<PointsTile info={info(6000)} own />)
    openList()
    expect(screen.queryByRole('button', { name: 'Send points' })).toBeNull()
    expect(screen.queryByText('Send points to someone')).toBeNull()
  })

  it('someone else\'s wallet has no send button', () => {
    renderWithProviders(<PointsTile info={info(6000)} onSend={vi.fn()} onReceive={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Send points' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Receive points' })).toBeNull()
  })

  it('a receive button next to send opens Receive (owner 2026-12-20), also with 0 points', () => {
    const onReceive = vi.fn()
    renderWithProviders(<PointsTile info={info(0)} own onSend={vi.fn()} onReceive={onReceive} />)
    fireEvent.click(screen.getByRole('button', { name: 'Receive points' }))
    expect(onReceive).toHaveBeenCalledTimes(1)
  })

  it('no receive button without onReceive (an older server)', () => {
    renderWithProviders(<PointsTile info={info(6000)} own onSend={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Receive points' })).toBeNull()
  })
})

describe('the Send window on Points', () => {
  it('a Points chip next to HBD and HIVE; on Points no memo and no active key', () => {
    send({ coin: 'HIVE' })
    expect(screen.getByLabelText('Memo')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Points' }))
    expect(screen.queryByLabelText('Memo')).toBeNull()
    expect(screen.getByText('Sent through 3Speak, no active key needed.')).toBeTruthy()
    expect(screen.getByText('Available: 600 points')).toBeTruthy()
  })

  it('no Points chip without points', () => {
    send({ coin: 'HIVE', points: null })
    expect(screen.queryByRole('radio', { name: 'Points' })).toBeNull()
  })

  it('checks the name and the amount before sending anything', async () => {
    send()
    const to = screen.getByLabelText('Recipient Username')
    const amount = screen.getByLabelText('Amount (Points)')
    const go = () => fireEvent.click(screen.getByRole('button', { name: /^Send \d+ points/ }))

    fireEvent.change(to, { target: { value: 'No Such' } }); fireEvent.change(amount, { target: { value: '5' } }); go()
    expect(await screen.findByText('Enter a Hive account name.')).toBeTruthy()
    fireEvent.change(to, { target: { value: '@badadib' } }); go()
    expect(await screen.findByText('You cannot send points to yourself.')).toBeTruthy()
    fireEvent.change(to, { target: { value: 'alice' } }); fireEvent.change(amount, { target: { value: '700' } }); go()
    expect(await screen.findByText('You only have 600 points.')).toBeTruthy()
    fireEvent.change(to, { target: { value: 'nobody' } }); fireEvent.change(amount, { target: { value: '5' } }); go()
    expect(await screen.findByText('There is no Hive account @nobody.')).toBeTruthy()
    expect(posts).toEqual([])
    expect(m.transfer).not.toHaveBeenCalled()
  })

  it('sends with the session vouch, then says so and tells the wallet to read the balance again', async () => {
    const changed = vi.fn()
    window.addEventListener(POINTS_CHANGED, changed)
    const showModal = vi.fn()
    send({ showModal })
    fireEvent.change(screen.getByLabelText('Recipient Username'), { target: { value: '@Alice' } })
    fireEvent.change(screen.getByLabelText('Amount (Points)'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: /Send 500 points to @Alice/i }))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0].body).toEqual({ to: 'alice', amount: 500 })
    expect(posts[0].headers).toMatchObject({ 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' })
    expect(posts[0].headers.Authorization).toBeUndefined()
    expect(m.vouch).toHaveBeenCalledWith('badadib')
    await waitFor(() => expect(toastMessages(toast.success)).toContain('Sent 500 points to @alice.'))
    expect(showModal).toHaveBeenCalledWith(false)
    expect(changed).toHaveBeenCalled()
    window.removeEventListener(POINTS_CHANGED, changed)
  })

  it('a points request opened from a Receive link is filled in', () => {
    send({ initial: { to: 'alice', amount: 250 } })
    expect(screen.getByLabelText('Recipient Username')).toHaveValue('alice')
    expect(screen.getByLabelText('Amount (Points)')).toHaveValue(250)
    expect(screen.getByRole('radio', { name: 'Points' })).toHaveAttribute('aria-checked', 'true')
  })

  it('scanning a points Receive code switches to Points and fills it in', () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn() } })
    send({ coin: 'HBD' })
    fireEvent.click(screen.getByRole('button', { name: 'Scan a QR code' }))
    fireEvent.click(screen.getByRole('button', { name: 'scan a points request' }))
    expect(screen.getByRole('radio', { name: 'Points' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Recipient Username')).toHaveValue('alice')
    expect(screen.getByLabelText('Amount (Points)')).toHaveValue(250)
    delete navigator.mediaDevices
  })
})

describe('buildSpendRows', () => {
  it('lists send and tip only with transfers', () => {
    const t = i18n.t.bind(i18n)
    expect(buildSpendRows(t, { balance: 10, boostMin: 2500 }).map((r) => r.key)).toEqual(['boost', 'predict'])
    expect(buildSpendRows(t, { balance: 10, boostMin: 2500, transfers: true }).map((r) => r.key)).toEqual(['boost', 'predict', 'send', 'tip'])
    expect(buildSpendRows(t, { balance: 0, transfers: true }).find((r) => r.key === 'send').missing).toBe(1)
  })
})

describe('points that can be spent now, and points still being confirmed', () => {
  const token = (onChain, unminted) => ({ ...info(5872), token: { symbol: '3SP', onChain, unminted } })

  it('splits a balance, and not one that is all ready or says nothing', () => {
    expect(splitPoints(token(228, 5644))).toEqual({ ready: 228, waiting: 5644 })
    // A spend still confirming: the chain is behind the balance.
    expect(splitPoints({ balance: 4500, token: { onChain: 5000, unminted: 500 } })).toEqual({ ready: 4000, waiting: 500 })
    expect(splitPoints(token(5872, 0))).toBeNull()
    expect(splitPoints(info(600))).toBeNull()
    expect(splitPoints(null)).toBeNull()
  })

  it('the points row shows both', () => {
    renderWithProviders(<PointsTile info={token(228, 5644)} own onSend={vi.fn()} />)
    expect(screen.getByText('228 ready to spend')).toBeInTheDocument()
    expect(screen.getByText('5,644 being confirmed')).toBeInTheDocument()
  })

  it('the Send window shows both, and Max is what can go now', () => {
    send({ points: { balance: 5872, split: { ready: 228, waiting: 5644 } } })
    expect(screen.getByText('5,644 being confirmed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Max' }))
    expect(screen.getByRole('spinbutton')).toHaveValue(228)
  })

  it('shows neither when all points are ready', () => {
    renderWithProviders(<PointsTile info={token(5872, 0)} own onSend={vi.fn()} />)
    expect(screen.queryByText(/being confirmed|ready to spend/)).not.toBeInTheDocument()
  })
})
