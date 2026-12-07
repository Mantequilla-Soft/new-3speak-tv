// Speaky AI chat bot (src/lib/askBot.js): the deep-chat handler that sends the
// turns to the checker and streams the answer back. fetch and the session vouch
// are fakes; the stream is a ReadableStream of server-sent events.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ vouch: { user: 'alice', signature: 'SIG', timestamp: 42 } }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: async () => h.vouch }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test' }))

const { toTurns, readEvents, makeAskBotHandler, linkifyAnswer, makeLinkifier, loadChat, saveChatMessage, CHAT_TTL_HOURS } = await import('../../../src/lib/askBot.js')

const t = (key, opts) => (opts && opts.count !== undefined ? `${key}:${opts.count}` : key)
const sse = (...events) => new ReadableStream({
  start(c) {
    const enc = new TextEncoder()
    const all = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
    // Split mid-event, as the network does.
    c.enqueue(enc.encode(all.slice(0, 7)))
    c.enqueue(enc.encode(all.slice(7)))
    c.close()
  },
})
const signals = () => ({
  onResponse: vi.fn(async () => {}), onOpen: vi.fn(), onClose: vi.fn(),
  stopClicked: { listener: () => {} }, newUserMessage: { listener: () => {} },
})

let fetchMock
beforeEach(() => {
  h.vouch = { user: 'alice', signature: 'SIG', timestamp: 42 }
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

describe('helpers', () => {
  it('turns deep-chat messages into user/assistant text turns, dropping empty ones', () => {
    expect(toTurns([{ role: 'ai', text: 'Hi' }, { role: 'user', text: 'q' }, { role: 'user', text: ' ' }, null]))
      .toEqual([{ role: 'assistant', text: 'Hi' }, { role: 'user', text: 'q' }])
    expect(toTurns()).toEqual([])
  })

  it('reads whole events and keeps the unfinished rest', () => {
    expect(readEvents('data: {"text":"a"}\n\ndata: bad\n\nevent: x\n\ndata: {"te'))
      .toEqual({ events: [{ text: 'a' }], rest: 'data: {"te' })
  })
})

describe('makeAskBotHandler', () => {
  it('sends the vouch and the turns, streams the pieces and reports what is left', async () => {
    fetchMock.mockResolvedValue({ ok: true, body: sse({ text: 'Hello ' }, { text: 'there' }, { cut: true }, { done: true, left: 7 }) })
    const onLeft = vi.fn()
    const s = signals()
    await makeAskBotHandler({ user: 'alice', t, onLeft })({ messages: [{ role: 'user', text: 'What is HBD?' }] }, s)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://checker.test/ask-bot/chat')
    expect(JSON.parse(init.body)).toEqual({ user: 'alice', signature: 'SIG', timestamp: 42, messages: [{ role: 'user', text: 'What is HBD?' }] })
    expect(s.onOpen).toHaveBeenCalled()
    expect(s.onResponse.mock.calls.map((c) => c[0].text)).toEqual(['Hello ', 'there', ' … _askBot.cut_'])
    expect(onLeft).toHaveBeenCalledWith(7)
    expect(s.onClose).toHaveBeenCalled()
  })

  it('shows the fixed line for off-topic questions and a failure as text', async () => {
    fetchMock.mockResolvedValue({ ok: true, body: sse({ offTopic: true }, { error: 'failed' }, { done: true, left: 1 }) })
    const s = signals()
    await makeAskBotHandler({ user: 'alice', t })({ messages: [] }, s)
    expect(s.onResponse.mock.calls.map((c) => c[0].text)).toEqual(['askBot.offTopic', 'askBot.failed'])
  })

  it('turns the checker\'s refusals into readable errors', async () => {
    const run = async (status, body) => {
      fetchMock.mockResolvedValueOnce({ ok: false, status, body: null, json: async () => body })
      const s = signals()
      await makeAskBotHandler({ user: 'alice', t, maxChars: 300, dailyLimit: 20 })({ messages: [] }, s)
      return s.onResponse.mock.calls[0][0].error
    }
    expect(await run(429, { error: 'daily_limit', limit: 20 })).toBe('askBot.dailyLimit:20')
    expect(await run(429, { error: 'daily_limit', limit: 10, pro: false, proLimit: 50 })).toBe('askBot.dailyLimitFree:10')
    expect(await run(429, { error: 'daily_limit', limit: 50, pro: true, proLimit: 50 })).toBe('askBot.dailyLimit:50')
    expect(await run(400, { error: 'too_long' })).toBe('askBot.tooLong:300')
    expect(await run(503, { error: 'busy' })).toBe('askBot.busy:20')
    expect(await run(500, {})).toBe('askBot.failed:20')
  })

  it('without a provable session it asks to sign in again, and a network failure is an error', async () => {
    h.vouch = null
    let s = signals()
    await makeAskBotHandler({ user: 'alice', t })({ messages: [] }, s)
    expect(s.onResponse).toHaveBeenCalledWith({ error: 'askBot.sessionFailed' })
    expect(fetchMock).not.toHaveBeenCalled()

    h.vouch = { user: 'alice', signature: 'S', timestamp: 1 }
    fetchMock.mockRejectedValue(new TypeError('offline'))
    s = signals()
    await makeAskBotHandler({ user: 'alice', t })({ messages: [] }, s)
    expect(s.onResponse).toHaveBeenCalledWith({ error: 'askBot.failed' })
  })

  it('Stop aborts the request and just closes the stream', async () => {
    fetchMock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    const s = signals()
    const done = makeAskBotHandler({ user: 'alice', t })({ messages: [] }, s)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    s.stopClicked.listener()
    await done
    expect(s.onClose).toHaveBeenCalled()
    expect(s.onResponse).not.toHaveBeenCalled()
  })
})

describe('help links', () => {
  it('turns bare Discord and Telegram links into named markdown links', () => {
    expect(linkifyAnswer('Ask on Discord (https://discord.com/invite/NSFS2VGj83) or Telegram (https://t.me/threespeak).'))
      .toBe('Ask on [Discord](https://discord.com/invite/NSFS2VGj83) or [Telegram](https://t.me/threespeak).')
  })

  it('leaves markdown links alone and names other links by their address', () => {
    expect(linkifyAnswer('[watch](https://3speak.tv/watch?v=a/b)')).toBe('[watch](https://3speak.tv/watch?v=a/b)')
    expect(linkifyAnswer('see https://hive.io.')).toBe('see [hive.io](https://hive.io).')
  })

  it('a link split across streamed pieces still comes out whole', () => {
    const out = []
    const l = makeLinkifier((x) => out.push(x))
    for (const piece of ['Join ', 'https://t.', 'me/three', 'speak today', '!']) l.push(piece)
    l.end()
    expect(out.join('')).toBe('Join Telegram today!\n\n[Telegram](https://t.me/threespeak)')
  })

  it('a name and its link streamed in separate pieces: the name once in the text, the buttons in a row under it', async () => {
    // As Claude streams it: the name goes out before its link arrives.
    const pieces = ['The 3Speak team is on Discord', ' (', 'https://discord.com/invite/', 'NSFS2VGj83) and', ' Telegram (https://t.me/', 'threespeak). The', ' team button below sends this chat.']
    fetchMock.mockResolvedValue({ ok: true, body: sse(...pieces.map((text) => ({ text })), { done: true, left: 3 }) })
    const s = signals()
    const tt = (key) => (key === 'askBot.teamButton' ? 'Ask the team' : key)
    const onAnswer = vi.fn()
    await makeAskBotHandler({ user: 'alice', t: tt, maxChars: 300, dailyLimit: 10, onAnswer })({ messages: [{ role: 'user', text: 'manager pls' }] }, s)
    const shown = s.onResponse.mock.calls.map(([r]) => r.text).join('')
    // The whole answer as shown is handed on once, to be kept (deep-chat never reports it).
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith(shown)
    expect(shown).toBe('The 3Speak team is on Discord and Telegram. The team button below sends this chat.\n\n[Discord](https://discord.com/invite/NSFS2VGj83) [Telegram](https://t.me/threespeak) [Ask the team](#speaky-team)')
  })

  it('puts Discord, Telegram and "Ask the team" in a row under the answer, and no row without them', () => {
    const out = []
    const l = makeLinkifier((x) => out.push(x), { teamLabel: 'Ask the team' })
    l.push('See https://t.me/threespeak ')
    l.end()
    expect(out.join('')).toBe('See Telegram \n\n[Telegram](https://t.me/threespeak) [Ask the team](#speaky-team)')
    const plain = []
    const p = makeLinkifier((x) => plain.push(x), { teamLabel: 'Ask the team' })
    p.push('Hive has witnesses.')
    p.end()
    expect(plain.join('')).toBe('Hive has witnesses.')
  })
})

describe('button row', () => {
  it('a markdown link to Discord keeps its words, the link goes to the row once', () => {
    const out = []
    const l = makeLinkifier((x) => out.push(x), { teamLabel: 'Ask the team' })
    for (const piece of ['Join ', '[our ', 'Discord](https://discord.gg/abc) or ', 'https://discord.gg/abc ', 'again.']) l.push(piece)
    l.end()
    expect(out.join('')).toBe('Join our Discord or Discord again.\n\n[Discord](https://discord.gg/abc) [Ask the team](#speaky-team)')
  })

  it('an answer that only names Discord and Telegram still gets the row, with the official links', () => {
    const out = []
    const l = makeLinkifier((x) => out.push(x), { teamLabel: 'Ask the team' })
    for (const piece of ['Du erreichst das Team auf Discord', ' und Telegram.']) l.push(piece)
    l.end()
    expect(out.join('')).toBe('Du erreichst das Team auf Discord und Telegram.\n\n[Discord](https://discord.com/invite/NSFS2VGj83) [Telegram](https://t.me/threespeak) [Ask the team](#speaky-team)')
  })

  it('other links stay in the text', () => {
    expect(linkifyAnswer('see https://hive.io', new Map())).toBe('see [hive.io](https://hive.io)')
  })
})

describe('the chat on this device', () => {
  beforeEach(() => localStorage.clear())
  const HOUR = 3600 * 1000

  it('keeps each account\'s messages, oldest first', () => {
    saveChatMessage('alice', { role: 'user', text: 'hi' }, 1000)
    saveChatMessage('alice', { role: 'ai', text: 'hello' }, 2000)
    saveChatMessage('bob', { role: 'user', text: 'yo' }, 2000)
    expect(loadChat('alice', 3000)).toEqual([{ role: 'user', text: 'hi' }, { role: 'ai', text: 'hello' }])
    expect(loadChat('bob', 3000)).toEqual([{ role: 'user', text: 'yo' }])
    expect(loadChat(null)).toEqual([])
  })

  it(`clears a chat ${CHAT_TTL_HOURS} hours after its last message`, () => {
    saveChatMessage('alice', { role: 'user', text: 'hi' }, 0)
    expect(loadChat('alice', CHAT_TTL_HOURS * HOUR - 1)).toHaveLength(1)
    expect(loadChat('alice', CHAT_TTL_HOURS * HOUR)).toEqual([])
    // A new message starts fresh and drops the timed-out chat from storage.
    saveChatMessage('alice', { role: 'user', text: 'again' }, CHAT_TTL_HOURS * HOUR)
    expect(loadChat('alice', CHAT_TTL_HOURS * HOUR)).toEqual([{ role: 'user', text: 'again' }])
  })
})
