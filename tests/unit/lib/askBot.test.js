// Ask 3Speak chat bot (src/lib/askBot.js): the deep-chat handler that sends the
// turns to the checker and streams the answer back. fetch and the session vouch
// are fakes; the stream is a ReadableStream of server-sent events.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ vouch: { user: 'alice', signature: 'SIG', timestamp: 42 } }))
vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: async () => h.vouch }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test' }))

const { toTurns, readEvents, makeAskBotHandler } = await import('../../../src/lib/askBot.js')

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
