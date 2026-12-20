// @vitest-environment jsdom
// Gift a Pro day (components/Wallet/ProGiftCard, owner 2026-12-20): a paying
// 3Speak Pro member gives a friend 24 hours of Pro once a month (checker
// GET/POST /points/pro/gift). Nothing shows for anyone else, for a checker
// without the route, or with gifts switched off.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import i18n from '../../../src/i18n'

const m = vi.hoisted(() => ({ premium: { premium: true }, fetch: null, success: null }))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => m.premium }))
vi.mock('../../../src/utils/pointsApi', () => ({ pointsAuthedFetch: (...a) => m.fetch(...a) }))
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ success: (...a) => m.success(...a), error: vi.fn() }) }))

const { default: ProGiftCard, parseGiftStatus, giftErrorText } = await import('../../../src/components/Wallet/ProGiftCard.jsx')

const err = (code, status = 400) => Object.assign(new Error(code), { code, status })
const CAN = { canGift: true, reason: null, nextAt: null, last: null }
const NEXT_AT = Date.UTC(2027, 0, 19, 12, 0)
const USED = { canGift: false, reason: 'used', nextAt: NEXT_AT, last: { to: 'badadib', at: Date.UTC(2026, 11, 20, 12, 0) } }

// Answers by method: GET the status, POST the gift.
const server = ({ get = CAN, post = { to: 'badadib', expiresAt: 1 } } = {}) => {
  const calls = []
  m.fetch = vi.fn(async (o) => {
    calls.push(o)
    const r = o.method === 'POST' ? post : (typeof get === 'function' ? get(calls) : get)
    if (r instanceof Error) throw r
    return r
  })
  return calls
}

const typeTo = (v) => fireEvent.change(screen.getByLabelText('Hive account'), { target: { value: v } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Send/ }))

beforeEach(() => {
  m.premium = { premium: true }
  m.success = vi.fn()
})

describe('parseGiftStatus', () => {
  it('cleans the checker answer; anything else is null', () => {
    expect(parseGiftStatus(USED)).toEqual(USED)
    expect(parseGiftStatus({ canGift: true, nextAt: 'x', last: { to: '' } })).toEqual(CAN)
    expect(parseGiftStatus({ canGift: false, reason: 'used', last: { to: 'badadib' } }).last).toEqual({ to: 'badadib', at: null })
    for (const r of [null, 'x', {}, { canGift: 'yes' }]) expect(parseGiftStatus(r)).toBeNull()
  })
})

describe('giftErrorText', () => {
  const t = i18n.t.bind(i18n)
  it('says each server code; anything else is the general line', () => {
    expect(giftErrorText(t, err('invalid'), 'x')).toBe('Enter a Hive account name.')
    expect(giftErrorText(t, err('self'), 'x')).toBe("You can't gift a Pro day to yourself.")
    expect(giftErrorText(t, err('not_pro', 403), 'x')).toBe('Gifts are for 3Speak Pro members.')
    expect(giftErrorText(t, err('not_subscriber', 403), 'x')).toBe('Gifting a Pro day comes with a paid 3Speak Pro subscription.')
    expect(giftErrorText(t, err('used', 409), 'x')).toBe("You already gave this month's Pro day.")
    expect(giftErrorText(t, err('no_account', 404), 'badadib')).toBe('There is no Hive account @badadib.')
    expect(giftErrorText(t, err('already_pro', 409), 'badadib')).toBe('@badadib already has 3Speak Pro.')
    expect(giftErrorText(t, err('banned', 403), 'x')).toBe("This gift can't be sent.")
    expect(giftErrorText(t, err('unavailable', 503), 'x')).toBe('Gifts are not available right now. Please try again later.')
    expect(giftErrorText(t, err('session'), 'x')).toBe('Could not sign in to 3Speak Points. Please try again.')
    expect(giftErrorText(t, err('boom', 500), 'x')).toBe('The gift did not go through. Please try again.')
    expect(giftErrorText(t, null, 'x')).toBe('The gift did not go through. Please try again.')
  })
})

describe('Gift a Pro day card', () => {
  it('shows nothing and asks nothing for a free account or a status still loading', async () => {
    server()
    m.premium = { premium: false }
    const { container, rerender } = render(<ProGiftCard user="someone" />)
    m.premium = { loading: true }
    rerender(<ProGiftCard user="someone" />)
    await new Promise((r) => setTimeout(r, 10))
    expect(container).toBeEmptyDOMElement()
    expect(m.fetch).not.toHaveBeenCalled()
  })

  it('shows nothing when the checker has no route, gifts are off, or the answer is not one', async () => {
    for (const get of [err('not_found', 404), err('off', 404), err('session'), { hello: 1 }, { canGift: false, reason: 'not_pro' }]) {
      server({ get })
      const { container, unmount } = render(<ProGiftCard user="someone" />)
      await waitFor(() => expect(m.fetch).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 0))
      expect(container).toBeEmptyDOMElement()
      unmount()
    }
  })

  it('asks the checker with the member session', async () => {
    const calls = server()
    render(<ProGiftCard user="someone" />)
    await screen.findByRole('heading', { name: 'Gift a Pro day' })
    expect(calls[0]).toEqual({ user: 'someone', path: '/points/pro/gift' })
  })

  it('checks the name, confirms, sends, and turns into "your next gift"', async () => {
    let gifted = false
    const calls = server({ get: () => (gifted ? USED : CAN) })
    render(<ProGiftCard user="someone" />)
    await screen.findByLabelText('Hive account')

    typeTo('x')
    submit()
    expect(screen.getByText('Enter a Hive account name.')).toBeInTheDocument()
    typeTo('@SomeOne')
    submit()
    expect(screen.getByText("You can't gift a Pro day to yourself.")).toBeInTheDocument()

    typeTo(' @BadAdib ')
    submit()
    expect(screen.getByText('Give @badadib 24 hours of 3Speak Pro? You can gift one Pro day a month.')).toBeInTheDocument()
    // Cancel goes back to the field, the name kept.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText('Hive account')).toHaveValue(' @BadAdib ')
    submit()
    gifted = true
    fireEvent.click(screen.getByRole('button', { name: /Gift it/ }))

    await screen.findByText(/Your next gift:/)
    expect(calls.find((c) => c.method === 'POST')).toEqual({ user: 'someone', path: '/points/pro/gift', method: 'POST', body: { to: 'badadib' }, signIn: true })
    expect(m.success).toHaveBeenCalledWith('@badadib has 3Speak Pro for 24 hours')
    expect(screen.getByText(/Your last gift went to @badadib on/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Hive account')).toBeNull()
  })

  it('says the server\'s reason under the field', async () => {
    for (const [code, status, text] of [
      ['no_account', 404, 'There is no Hive account @nobody.'],
      ['already_pro', 409, '@nobody already has 3Speak Pro.'],
      ['banned', 403, "This gift can't be sent."],
      ['unavailable', 503, 'Gifts are not available right now. Please try again later.'],
      ['boom', 500, 'The gift did not go through. Please try again.'],
    ]) {
      server({ post: err(code, status) })
      const { unmount } = render(<ProGiftCard user="someone" />)
      await screen.findByLabelText('Hive account')
      typeTo('nobody')
      submit()
      fireEvent.click(screen.getByRole('button', { name: /Gift it/ }))
      expect(await screen.findByText(text)).toBeInTheDocument()
      expect(screen.getByLabelText('Hive account')).toBeInTheDocument()
      expect(m.success).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('reloads the status when the gift was already used this month', async () => {
    let n = 0
    server({ get: () => (n++ === 0 ? CAN : USED), post: err('used', 409) })
    render(<ProGiftCard user="someone" />)
    await screen.findByLabelText('Hive account')
    typeTo('badadib')
    submit()
    fireEvent.click(screen.getByRole('button', { name: /Gift it/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent("You already gave this month's Pro day.")
    expect(screen.getByText(/Your next gift:/)).toBeInTheDocument()
  })

  it('goes away when gifts were switched off meanwhile', async () => {
    server({ post: err('off', 404) })
    const { container } = render(<ProGiftCard user="someone" />)
    await screen.findByLabelText('Hive account')
    typeTo('badadib')
    submit()
    fireEvent.click(screen.getByRole('button', { name: /Gift it/ }))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('a used gift says when the next one comes and who got the last one', async () => {
    server({ get: { ...USED, last: { to: 'badadib' } } })
    render(<ProGiftCard user="someone" />)
    expect(await screen.findByText(/Your next gift:/)).toBeInTheDocument()
    expect(screen.getByText('Your last gift went to @badadib.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Hive account')).toBeNull()
  })

  it('a Pro member on a trial or a gift is told gifts come with a paid subscription', async () => {
    server({ get: { canGift: false, reason: 'not_subscriber' } })
    render(<ProGiftCard user="someone" />)
    expect(await screen.findByText('Gifting a Pro day comes with a paid 3Speak Pro subscription.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Hive account')).toBeNull()
  })
})
