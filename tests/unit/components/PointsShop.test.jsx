// @vitest-environment jsdom
// The points shop on the site: the wallet's grouped "What you can do with your
// points" list (pointsSpend.js, PointsTile.jsx), the shop window and its tabs
// (components/Shop), the one-tap buys where a limit shows (BuyWithPoints), the
// history labels of shop spends, and the helpers (lib/pointsShop.js,
// lib/cosmetics.js). Every buy is POST /points/shop/buy with the session vouch.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, fireEvent, waitFor } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders, toastMessages } from './_render.jsx'

const m = vi.hoisted(() => ({ user: 'badadib', premium: { premium: false } }))
// 3Speak Pro pays the catalog's proPrice for badges and frames (owner 2026-12-20).
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => m.premium }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
// Who asks the points server: the session vouch.
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: async (user) => ({ user, signature: 'SIG', timestamp: 7 }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ broadcastWithAioha: vi.fn() }))
vi.mock('../../../src/lib/store', () => ({
  useAppStore: Object.assign((sel) => (sel ? sel({ user: m.user }) : { user: m.user }), { getState: () => ({ user: m.user }) }),
}))

const { toast } = await import('sonner')
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { default: ShopDialog } = await import('../../../src/components/Shop/ShopDialog.jsx')
const { default: BuyWithPoints } = await import('../../../src/components/Shop/BuyWithPoints.jsx')
const { buildSpendRows } = await import('../../../src/components/Wallet/pointsSpend.js')
const { parseVideoRef } = await import('../../../src/components/Shop/useShopAction.js')
const { wornLook } = await import('../../../src/lib/cosmetics.js')
const { shopRefOf } = await import('../../../src/lib/shopItems.js')

const SHOP = {
  items: {
    highlight: { enabled: true, price: 500 },
    readaloud: { enabled: true, price: 1000 },
    suggestpoll: { enabled: true, price: 2000 },
    reward: { enabled: true, min: 100 },
    bounty: { enabled: true, min: 100 },
    stickers: { enabled: true, price: 1000 },
    minutes: { enabled: true, price: 10000, minutes: 30 },
    cosmetic: { enabled: true, items: { 'color-gold': { kind: 'color', price: 2000 }, 'badge-star': { kind: 'badge', price: 3000 } } },
    proday: { enabled: true, price: 20000, hours: 24 },
    audiolong: { enabled: true, price: 5000, minutes: 20, days: 30 },
    streakfreeze: { enabled: true, price: 1000 },
    storyfreeze: { enabled: true, price: 1000 },
    request: { enabled: true, min: 1000, openDays: 14, reviewDays: 7 },
    spotlight: { enabled: true, min: 20000, step: 1000 },
    publishslot: { enabled: true, price: 25000 },
    story48: { enabled: true, price: 2000 },
    premierefront: { enabled: true, price: 500 },
    encode: { enabled: true, price: 5000 },
  },
  cosmetics: {},
}

let buys, puts, calls, heads, balance
let shopDown = 0
const json = (body, ok = true, status = 200) => ({ ok, status, json: async () => body })
beforeEach(() => {
  m.user = 'badadib'
  m.premium = { premium: false }
  buys = []
  puts = []
  calls = []
  heads = {}
  balance = 100000
  // The points server (the checker in production).
  vi.stubEnv('VITE_POINTS_API_URL', 'https://live.test')
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    calls.push(url)
    heads[url.replace('https://live.test', '')] = init.headers || {}
    if (url.endsWith('/points/shop/buy')) {
      const body = JSON.parse(init.body)
      buys.push({ body, auth: init.headers['X-Points-User'] && `${init.headers['X-Points-User']}:${init.headers['X-Points-Signature']}:${init.headers['X-Points-Timestamp']}` })
      if (body.item === 'spotlight' && body.bid < 20000) return json({ message: 'Bid at least 20,000 points.', code: 'too_low' }, false, 409)
      return json({ order: { id: 'so-1', item: body.item, status: 'done', price: 1 }, balance: balance - 1 }, true, 201)
    }
    if (url.endsWith('/points/shop')) return shopDown > 0 ? (shopDown -= 1, json({}, false, 503)) : json(SHOP)
    if (/\/users\/[a-z]+\/points$/.test(url)) return json({ account: m.user, balance, start: 1000, ttlDays: 90, earn: {}, boostMin: 2500 })
    if (url.endsWith('/users/badadib/cosmetics')) return json({ owned: ['color-gold'], equipped: {}, stickers: [] })
    if (url.endsWith('/points/cosmetics')) { puts.push(JSON.parse(init.body)); return json({ owned: ['color-gold'], equipped: { color: 'color-gold' }, stickers: [] }) }
    if (url.endsWith('/points/streak')) return json({ run: 3, today: true, missed: ['2026-11-20'], freezesLeft: 2, perMonth: 2 })
    if (url.endsWith('/points/spotlight')) return json({ week: '2026-W49', endsAt: Date.parse('2026-11-30T00:00:00Z'), min: 20000, step: 1000, top: null })
    if (url.includes('/points/requests?role=')) return json({ requests: [] })
    if (url.endsWith('/points/audio-grants')) return json({ grants: [] })
    if (url.endsWith('/points/stream-extra')) return json({ extraMs: 0 })
    if (url.endsWith('/points/promote/quote')) return json({ enabled: false })
    return json({}, false, 404)
  }))
})
afterEach(() => vi.unstubAllGlobals())

const t = i18n.t.bind(i18n)
const info = (b = balance) => ({ account: 'badadib', balance: b, start: 1000, ttlDays: 90, earn: {}, boostMin: 2500 })

describe('the spend list with the shop', () => {
  it('every way to spend, grouped, each with where it happens', () => {
    const rows = buildSpendRows(t, { balance: 100000, boostMin: 2500, transfers: true, shop: SHOP })
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect([...new Set(rows.map((r) => r.group))]).toEqual(['live', 'channel', 'you'])
    expect(rows.filter((r) => r.group === 'live').map((r) => r.key)).toEqual(
      ['boost', 'predict', 'shop:highlight', 'shop:readaloud', 'shop:suggestpoll', 'shop:bounty', 'shop:stickers', 'shop:reward'])
    expect(by['shop:spotlight']).toMatchObject({ shop: 'spotlight', cost: 20000 })
    expect(by['shop:publishslot']).toMatchObject({ shop: 'creator', cost: 25000 })
    expect(by['shop:story48'].hint).toBe("From your Story's menu")
    // Ads are not paid with points.
    expect(by['shop:adcredit']).toBeUndefined()
    expect(by['shop:cosmetic']).toMatchObject({ shop: 'style', cost: 2000 })
    expect(by.send.send).toBe(true)
    expect(buildSpendRows(t, { balance: 1000, shop: SHOP }).find((r) => r.key === 'shop:proday').missing).toBe(19000)
  })

  it('an item the server switched off is not listed; no shop, no shop rows', () => {
    const off = { items: { ...SHOP.items, proday: { enabled: false, price: 50000 } } }
    expect(buildSpendRows(t, { balance: 1, shop: off }).some((r) => r.key === 'shop:proday')).toBe(false)
    expect(buildSpendRows(t, { balance: 1 }).map((r) => r.key)).toEqual(['predict'])
  })

  it('the shop button sits left of Send in the tile head and opens the shop; only on your own wallet', async () => {
    const { unmount } = renderWithProviders(<PointsTile info={info()} own onSend={vi.fn()} />)
    const shopBtn = await screen.findByRole('button', { name: 'Points shop' })
    const sendBtn = screen.getByRole('button', { name: 'Send points' })
    expect(shopBtn.compareDocumentPosition(sendBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(shopBtn)
    expect(await screen.findByRole('dialog')).toBeTruthy()
    unmount()
    renderWithProviders(<PointsTile info={info()} own={false} />)
    expect(screen.queryByRole('button', { name: 'Points shop' })).toBeNull()
  })

  it('the shop button is there even when the catalog did not load; the window waits and reads it again', async () => {
    shopDown = 1
    renderWithProviders(<PointsTile info={info()} own onSend={vi.fn()} />)
    await waitFor(() => expect(calls.filter((u) => u.endsWith('/points/shop'))).toHaveLength(1))
    fireEvent.click(await screen.findByRole('button', { name: 'Points shop' }))
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByRole('tab', { name: 'Pro' })).toBeTruthy()
    expect(calls.filter((u) => u.endsWith('/points/shop'))).toHaveLength(2)
  })

  it('a shop row opens the shop window on its tab', async () => {
    renderWithProviders(<PointsTile info={info()} own onSend={vi.fn()} />)
    await waitFor(() => expect(calls.some((u) => u.endsWith('/points/shop'))).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: /What you can do with your points/ }))
    const list = await screen.findByRole('region', { name: 'Channel points' })
    expect(within(list).getByRole('tab', { name: /^In live streams/ }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(within(list).getByRole('tab', { name: /^You and others/ }))
    const row = within(list).getByText('A day of 3Speak Pro, for you or as a gift').closest('li')
    fireEvent.click(within(row).getByRole('button', { name: 'Open' }))
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText('24 hours of 3Speak Pro')).toBeTruthy()
    expect(within(dlg).getByRole('tab', { name: 'Pro' }).getAttribute('aria-selected')).toBe('true')
  })
})

describe('the shop window', () => {
  const open = (tab, props = {}) => renderWithProviders(<ShopDialog open tab={tab} shop={SHOP} balance={balance} onClose={vi.fn()} {...props} />)

  it('Pro: a day for yourself, or a gift to a valid account', async () => {
    open('pro')
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 20,000 points' }))
    await waitFor(() => expect(buys).toHaveLength(1))
    expect(buys[0]).toEqual({ body: { item: 'proday' }, auth: 'badadib:SIG:7' })
    await waitFor(() => expect(toastMessages(toast.success)).toContain('You have Pro for the next day.'))
    fireEvent.click(screen.getByRole('tab', { name: 'For someone else' }))
    fireEvent.change(screen.getByLabelText('Hive account'), { target: { value: 'Not Valid' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 20,000 points' }))
    expect(await screen.findByText('Enter a Hive account name.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Hive account'), { target: { value: '@Alice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buy for 20,000 points' }))
    await waitFor(() => expect(buys).toHaveLength(2))
    expect(buys[1].body).toEqual({ item: 'proday', to: 'alice' })
  })

  it('Style: no buttons on the tiles; one at the end of a group for what was picked', async () => {
    open('style')
    const colours = await screen.findByRole('region', { name: 'Name colour' })
    await within(colours).findByText('Owned')
    expect(within(colours).queryByRole('button', { name: /^Buy|^Wear/ })).toBeNull()
    // Owned: picking it offers Wear.
    fireEvent.click(within(colours).getByRole('button', { name: 'Try on Gold' }))
    fireEvent.click(within(colours).getByRole('button', { name: 'Wear Gold' }))
    await waitFor(() => expect(puts).toEqual([{ color: 'color-gold' }]))
    expect(within(colours).getByText('Wearing')).toBeTruthy()
    // Not owned: picking it offers Buy, in the group it belongs to.
    const badges = screen.getByRole('region', { name: 'Badge' })
    expect(within(badges).queryByRole('button', { name: /^Buy/ })).toBeNull()
    fireEvent.click(within(badges).getByRole('button', { name: 'Try on Star' }))
    fireEvent.click(within(badges).getByRole('button', { name: 'Buy Star for 3,000 points' }))
    await waitFor(() => expect(buys[0].body).toEqual({ item: 'cosmetic', id: 'badge-star' }))
  })

  it('Style: every group is a grid under one "points each"; animated frames are their own group', async () => {
    SHOP.items.cosmetic.items['badge-rocket'] = { kind: 'badge', price: 3000 }
    SHOP.items.cosmetic.items['frame-fire'] = { kind: 'frame', price: 4000 }
    SHOP.items.cosmetic.items['frame-anim-disco'] = { kind: 'frame', price: 5000 }
    SHOP.items.cosmetic.items['theme-midnight'] = { kind: 'theme', price: 10000 }
    try {
      open('style')
      const badges = await screen.findByRole('region', { name: 'Badge' })
      expect(within(badges).getByText('3,000 points each')).toBeTruthy()
      expect(badges.querySelector('.shop-grid')).toBeTruthy()
      fireEvent.click(within(badges).getByRole('button', { name: 'Try on Rocket' }))
      fireEvent.click(within(badges).getByRole('button', { name: 'Buy Rocket for 3,000 points' }))
      await waitFor(() => expect(buys[0].body).toEqual({ item: 'cosmetic', id: 'badge-rocket' }))
      const frames = screen.getByRole('region', { name: 'Avatar frame' })
      expect(within(frames).getByText('4,000 points each')).toBeTruthy()
      expect(within(frames).getByRole('button', { name: 'Try on Fire frame' })).toBeTruthy()
      const animated = screen.getByRole('region', { name: 'Animated frame' })
      expect(within(animated).getByText('5,000 points each')).toBeTruthy()
      expect(within(animated).getByRole('button', { name: 'Try on Disco' })).toBeTruthy()
      expect(within(frames).queryByRole('button', { name: 'Try on Disco' })).toBeNull()
      expect(screen.getByRole('region', { name: 'Name colour' }).querySelector('.shop-grid')).toBeTruthy()
      // A kind the site no longer draws (profile themes) is not offered.
      expect(screen.queryByText('Midnight')).toBeNull()
    } finally {
      delete SHOP.items.cosmetic.items['badge-rocket']
      delete SHOP.items.cosmetic.items['frame-fire']
      delete SHOP.items.cosmetic.items['frame-anim-disco']
      delete SHOP.items.cosmetic.items['theme-midnight']
    }
  })

  it('Style: a Pro price shows as "Pro: N" for everyone else, and is what a Pro member pays', async () => {
    const star = SHOP.items.cosmetic.items['badge-star']
    star.proPrice = 2400
    try {
      // Free: the regular price, the Pro one beside it; 2,500 points do not cover it.
      const free = open('style', { balance: 2500 })
      let badges = await screen.findByRole('region', { name: 'Badge' })
      expect(within(badges).getByText('3,000 points each')).toBeTruthy()
      expect(within(badges).getByText('Pro: 2,400')).toBeTruthy()
      fireEvent.click(within(badges).getByRole('button', { name: 'Try on Star' }))
      expect(within(badges).getByRole('button', { name: 'Buy Star for 3,000 points' })).toBeDisabled()
      expect(within(badges).getByText('You need 500 more points.')).toBeTruthy()
      free.unmount()

      // Pro: the Pro price, the regular one struck through; 2,500 points cover it.
      m.premium = { premium: true }
      open('style', { balance: 2500 })
      badges = await screen.findByRole('region', { name: 'Badge' })
      expect(within(badges).getByText('2,400 points each')).toBeTruthy()
      expect(badges.querySelector('.shop-group__each s').textContent).toBe('3,000')
      expect(within(badges).queryByText('Pro: 2,400')).toBeNull()
      fireEvent.click(within(badges).getByRole('button', { name: 'Try on Star' }))
      const buy = within(badges).getByRole('button', { name: 'Buy Star for 2,400 points' })
      expect(buy).toBeEnabled()
      expect(within(badges).queryByText(/more points/)).toBeNull()
      fireEvent.click(buy)
      // The same buy request: the checker charges the Pro price by itself.
      await waitFor(() => expect(buys[0].body).toEqual({ item: 'cosmetic', id: 'badge-star' }))
    } finally {
      delete star.proPrice
    }
  })

  it('Style: a status still loading, or a Pro price that is not below the price, changes nothing', async () => {
    const star = SHOP.items.cosmetic.items['badge-star']
    for (const [premium, proPrice] of [[{ loading: true }, 2400], [{ premium: true }, 3000]]) {
      m.premium = premium
      star.proPrice = proPrice
      const { unmount } = open('style')
      const badges = await screen.findByRole('region', { name: 'Badge' })
      expect(within(badges).getByText('3,000 points each')).toBeTruthy()
      expect(badges.querySelector('.shop-group__each s')).toBeNull()
      fireEvent.click(within(badges).getByRole('button', { name: 'Try on Star' }))
      expect(within(badges).getByRole('button', { name: 'Buy Star for 3,000 points' })).toBeTruthy()
      unmount()
    }
    delete star.proPrice
  })

  it('Style: try a style on without buying it, take it off, reset', async () => {
    open('style')
    const preview = await screen.findByRole('region', { name: 'Try it on' })
    await screen.findByText('Owned')
    expect(within(preview).getByText('@badadib')).toBeTruthy()
    const star = screen.getByRole('button', { name: 'Try on Star' })
    expect(star.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(star)
    expect(star.getAttribute('aria-pressed')).toBe('true')
    expect(within(preview).getByText('⭐')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try on Gold' }))
    expect(within(preview).getByText('@badadib').style.color).toBe('rgb(245, 180, 0)')
    fireEvent.click(star)
    expect(within(preview).queryByText('⭐')).toBeNull()
    fireEvent.click(within(preview).getByRole('button', { name: 'Reset' }))
    expect(within(preview).getByText('@badadib').style.color).toBe('')
    expect(within(preview).queryByRole('button', { name: 'Reset' })).toBeNull()
    // Trying on never buys or wears anything.
    expect(buys).toEqual([])
    expect(puts).toEqual([])
  })

  it('Creator: one more publish of the kind picked', async () => {
    open('creator')
    fireEvent.click(screen.getByRole('tab', { name: 'Short' }))
    fireEvent.click(screen.getByRole('button', { name: 'Buy One more publish today for 25,000 points' }))
    await waitFor(() => expect(buys[0].body).toEqual({ item: 'publishslot', kind: 'short' }))
  })

  it('Streaks: freezes the missed sign-in day', async () => {
    open('streak')
    expect(await screen.findByText('Your streak: 3 days. Freezes left this month: 2.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Buy Freeze a missed sign-in day for 1,000 points' }))
    await waitFor(() => expect(buys[0].body).toEqual({ item: 'streakfreeze', day: '2026-11-20' }))
    // The streak read is signed in with the session vouch too.
    expect(heads['/points/streak']).toMatchObject({ 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' })
  })

  it('Spotlight: needs a 3Speak video link and a high enough bid', async () => {
    open('spotlight')
    expect(await screen.findByText('No bids yet. Start at 20,000 points.')).toBeTruthy()
    // Signed in, the spotlight read says who asks (the top bid's `mine`).
    expect(heads['/points/spotlight']).toMatchObject({ 'X-Points-User': 'badadib' })
    fireEvent.change(screen.getByLabelText('Your bid'), { target: { value: '25000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Bid 25,000 points' }))
    expect(await screen.findByText('Paste the link of a 3Speak video.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your video'), { target: { value: 'https://3speak.tv/watch?v=badadib/my-video' } })
    fireEvent.click(screen.getByRole('button', { name: 'Bid 25,000 points' }))
    await waitFor(() => expect(buys[0].body).toEqual({ item: 'spotlight', author: 'badadib', permlink: 'my-video', bid: 25000 }))
  })

  it('Requests: offers points to a creator, prefilled from a profile', async () => {
    open('request', { prefill: { creator: 'alice' } })
    expect(screen.getByLabelText('Creator').value).toBe('alice')
    fireEvent.change(screen.getByLabelText('What video would you like?'), { target: { value: 'A tour of your studio' } })
    fireEvent.click(screen.getByRole('button', { name: 'Offer 1,000 points' }))
    await waitFor(() => expect(buys[0].body).toEqual({ item: 'request', creator: 'alice', text: 'A tour of your studio', amount: 1000 }))
    await waitFor(() => expect(toastMessages(toast.success)).toContain('Your request went to @alice.'))
  })

  it('a refusal shows the server message', async () => {
    open('spotlight')
    await screen.findByText('No bids yet. Start at 20,000 points.')
    fireEvent.change(screen.getByLabelText('Your video'), { target: { value: 'badadib/my-video' } })
    fireEvent.change(screen.getByLabelText('Your bid'), { target: { value: '19000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Your bid' }))
    expect(await screen.findByText('Bid at least 20,000 points.')).toBeTruthy()
  })
})

describe('BuyWithPoints', () => {
  it('shows where the balance covers it, buys, then calls back', async () => {
    const onDone = vi.fn()
    renderWithProviders(<BuyWithPoints item="publishslot" fields={{ kind: 'video' }} label="One more publish today" doneText="Done." onDone={onDone} />)
    const btn = await screen.findByRole('button', { name: /One more publish today for 25,000 points/ })
    fireEvent.click(btn)
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(buys[0].body).toEqual({ item: 'publishslot', kind: 'video' })
  })

  it('nothing for too few points, or signed out', async () => {
    balance = 100
    renderWithProviders(<BuyWithPoints item="publishslot" label="x" />)
    await waitFor(() => expect(calls.some((u) => /\/users\/badadib\/points$/.test(u))).toBe(true))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('button')).toBeNull()
    m.user = null
    renderWithProviders(<BuyWithPoints item="publishslot" label="y" />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('helpers', () => {
  it('parseVideoRef reads watch links, Hive links and the pair', () => {
    expect(parseVideoRef('https://3speak.tv/watch?v=badadib/abc-1')).toEqual({ author: 'badadib', permlink: 'abc-1' })
    expect(parseVideoRef('https://peakd.com/hive-1/@badadib/abc-1')).toEqual({ author: 'badadib', permlink: 'abc-1' })
    expect(parseVideoRef('badadib/abc-1')).toEqual({ author: 'badadib', permlink: 'abc-1' })
    expect(parseVideoRef('hello')).toBeNull()
  })

  it('wornLook merges what is worn; shopRefOf reads a shop ref', () => {
    expect(wornLook({ equipped: { color: 'color-gold', badge: 'badge-star', frame: 'frame-neon' } })).toEqual({ color: '#f5b400', emoji: '⭐', frame: 'neon' })
    expect(wornLook(null)).toEqual({})
    expect(shopRefOf('shop:highlight:alice')).toEqual({ item: 'highlight', what: 'alice' })
    expect(shopRefOf('promote:a/b')).toBeNull()
  })
})
