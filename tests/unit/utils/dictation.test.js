// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ renew: null, provider: 'keychain' }))
vi.mock('../../../src/hive-api/aioha', () => ({
  establishWalletSession: (...a) => m.renew(...a),
  getCurrentProvider: () => m.provider,
  Providers: { HiveSigner: 'hivesigner' },
}))
const { insertDictated, getDictationToken, resetDictationToken } = await import('../../../src/utils/dictation')

describe('insertDictated', () => {
  it('spaces the words from their neighbours', () => {
    expect(insertDictated('ab', 1, 1, 'X')).toEqual({ text: 'a X b', caret: 3, full: false })
    expect(insertDictated('Hi ', 3, 3, 'X')).toEqual({ text: 'Hi X', caret: 4, full: false })
    expect(insertDictated('Hi.', 2, 2, 'X').text).toBe('Hi X.')
  })
  it('replaces the selection', () => {
    expect(insertDictated('one two three', 4, 7, 'X').text).toBe('one X three')
  })
  it('never goes over the limit and never cuts a word', () => {
    const r = insertDictated('abc', 3, 3, 'hello wonderful world', { max: 12 })
    expect(r).toEqual({ text: 'abc hello', caret: 9, full: true })
    expect(insertDictated('abc', 3, 3, 'hello', { max: 3 })).toEqual({ text: 'abc', caret: 3, full: true })
    expect(insertDictated('', 0, 0, 'hello', { max: 5 }).full).toBe(false)
  })
  it('puts no spaces between Japanese pieces and may cut them anywhere', () => {
    expect(insertDictated('今日は', 3, 3, '晴れです', { max: 5, lang: 'ja-JP' }).text).toBe('今日は晴れ')
  })
})

describe('getDictationToken', () => {
  const answer = (status, body = {}) => ({ ok: status === 200, status, json: async () => body })
  beforeEach(() => { resetDictationToken(); m.renew = vi.fn(async () => true); m.provider = 'keychain' })

  it('asks for the account once and keeps the token while it lasts', async () => {
    const f = vi.fn(async () => answer(200, { token: 'T', exp: Date.now() / 1000 + 300 }))
    vi.stubGlobal('fetch', f)
    expect(await getDictationToken('alice')).toBe('T')
    await getDictationToken('alice')
    expect(f).toHaveBeenCalledTimes(1)
    expect(f.mock.calls[0][0]).toBe('/api/stt-token?scope=dictate&user=alice')
    await getDictationToken('bob')
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('renews a lapsed session once, then asks to sign in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(401)))
    await expect(getDictationToken('alice')).rejects.toMatchObject({ code: 'signin' })
    expect(m.renew).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('says when the account used up its hour', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(429)))
    await expect(getDictationToken('alice')).rejects.toMatchObject({ code: 'limit' })
  })
  it('proves a HiveSigner login with its token', async () => {
    m.provider = 'hivesigner'
    localStorage.setItem('hivesignerToken', 'hs')
    vi.stubGlobal('fetch', vi.fn(async () => answer(200, { token: 'T', exp: 9e9 })))
    await getDictationToken('alice')
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer hs')
  })
})
