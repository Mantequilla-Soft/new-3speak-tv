// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ renew: null, provider: 'keychain', info: null }))
vi.mock('../../../src/hive-api/aioha', () => ({
  establishWalletSession: (...a) => m.renew(...a),
  getCurrentProvider: () => m.provider,
  Providers: { HiveSigner: 'hivesigner' },
}))
vi.mock('../../../src/utils/transcribe', async (importOriginal) => ({ ...(await importOriginal()), speechInfo: async () => m.info }))
const { insertDictated, getDictationToken, dictationLanguage } = await import('../../../src/utils/dictation')
const { resetSttTokens } = await import('../../../src/utils/sttClient')

describe('dictationLanguage', () => {
  it("is the speech server's tag when Whisper has the language", async () => {
    m.info = { transcribe: { engine: 'whisper', langs: ['en', 'pt', 'tl'] } }
    expect(await dictationLanguage('pt')).toBe('pt-BR')
    expect(await dictationLanguage('fil')).toBe('fil-PH')
  })
  it("is '' for a language Whisper does not have", async () => {
    m.info = { transcribe: { engine: 'whisper', langs: ['en'] } }
    expect(await dictationLanguage('ar')).toBe('')
  })
  it('is null when the speech server has no Whisper, so no button shows', async () => {
    m.info = { models: [], transcribe: null, live: null }
    expect(await dictationLanguage('en')).toBeNull()
  })
})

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
  beforeEach(() => { resetSttTokens(); m.renew = vi.fn(async () => true); m.provider = 'keychain' })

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
    // for this account, not whichever one was loaded before a switch
    expect(m.renew).toHaveBeenCalledWith('alice')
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
