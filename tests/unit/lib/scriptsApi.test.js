// The checker's /scripts routes as the site calls them (src/lib/scriptsApi.js):
// every call goes to CHECKER_URL/scripts as the signed-in account with the
// session vouch (X-Points-* headers), and a refusal comes back as a
// ScriptsApiError whose code says what to do (stale carries their copy, limit
// the number, invalid the field). Nothing here touches the network.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const http = vi.hoisted(() => ({ fn: null }))
vi.mock('axios', () => ({ default: (...a) => http.fn(...a) }))
const auth = vi.hoisted(() => ({ fn: null }))
vi.mock('../../../src/utils/pointsApi', () => ({ pointsAuthHeaders: (...a) => auth.fn(...a) }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test' }))
const vouch = vi.hoisted(() => ({ fn: null }))
vi.mock('../../../src/lib/sessionVouch', () => ({ fetchSessionVouch: (...a) => vouch.fn(...a) }))

const api = await import('../../../src/lib/scriptsApi.js')

const HEADERS = { 'X-Points-User': 'badadib', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '7' }
const refuse = (status, data) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data } })

beforeEach(() => {
  auth.fn = vi.fn(async () => HEADERS)
  http.fn = vi.fn(async () => ({ data: { ok: true } }))
  vouch.fn = vi.fn(async (_action, user) => ({ user, signature: 'WSIG', timestamp: 9 }))
  api._resetScriptsAuth()
})

describe('requests', () => {
  it('lists, creates, reads, patches and deletes at CHECKER_URL/scripts with the vouch headers', async () => {
    await api.listScripts('badadib')
    await api.createScript('badadib', { title: 'Why bees dance' })
    await api.getScript('badadib', 'p1')
    await api.patchScript('badadib', 'p1', { stage: 'script' })
    await api.deleteScript('badadib', 'p1')
    // Reads never ask the wallet; writes may sign in once (a wallet login whose session is gone).
    expect(auth.fn.mock.calls.map(([, o]) => o.signIn)).toEqual([false, true, false, true, true])
    expect(auth.fn.mock.calls.every(([u]) => u === 'badadib')).toBe(true)
    const calls = http.fn.mock.calls.map(([c]) => [c.method, c.url, c.data])
    expect(calls).toEqual([
      ['get', 'https://checker.test/scripts', undefined],
      ['post', 'https://checker.test/scripts', { title: 'Why bees dance' }],
      ['get', 'https://checker.test/scripts/p1', undefined],
      ['patch', 'https://checker.test/scripts/p1', { stage: 'script' }],
      ['delete', 'https://checker.test/scripts/p1', undefined],
    ])
    for (const [c] of http.fn.mock.calls) {
      expect(c.headers).toEqual(HEADERS)
      expect(c.timeout).toBeGreaterThan(0)
    }
  })

  it('reads and saves the content plan\'s rhythm at CHECKER_URL/script-plan', async () => {
    await api.getPlan('badadib')
    await api.putPlan('badadib', { cadence: { video: 2, short: 3, audio: 0, live: 0 }, weekStart: 1 })
    expect(http.fn.mock.calls.map(([c]) => [c.method, c.url, c.data])).toEqual([
      ['get', 'https://checker.test/script-plan', undefined],
      ['put', 'https://checker.test/script-plan', { cadence: { video: 2, short: 3, audio: 0, live: 0 }, weekStart: 1 }],
    ])
    expect(auth.fn.mock.calls.map(([, o]) => o.signIn)).toEqual([false, true])
    for (const [c] of http.fn.mock.calls) expect(c.headers).toEqual(HEADERS)
  })

  it('saves a part with its rev, pings with the part, and reaches versions, people and comments', async () => {
    await api.putPart('badadib', 'p1', 'shots', { rev: 3, items: [] })
    await api.pingScript('badadib', 'p1', 'script')
    await api.listVersions('badadib', 'p1')
    await api.getVersion('badadib', 'p1', 'v 1')
    await api.saveVersion('badadib', 'p1', 'first draft')
    await api.setCollaborator('badadib', 'p1', 'alice', 'comment')
    await api.removeCollaborator('badadib', 'p1', 'alice')
    await api.listComments('badadib', 'p1')
    await api.addComment('badadib', 'p1', { kind: 'block', id: 'b1' }, 'Shorter?')
    await api.resolveComment('badadib', 'p1', 'c1', true)
    await api.deleteComment('badadib', 'p1', 'c1')
    const calls = http.fn.mock.calls.map(([c]) => [c.method, c.url.replace('https://checker.test/scripts', ''), c.data])
    expect(calls).toEqual([
      ['put', '/p1/shots', { rev: 3, items: [] }],
      ['post', '/p1/ping', { part: 'script' }],
      ['get', '/p1/versions', undefined],
      ['get', '/p1/versions/v%201', undefined],
      ['post', '/p1/versions', { label: 'first draft' }],
      ['put', '/p1/collaborators', { user: 'alice', role: 'comment' }],
      ['delete', '/p1/collaborators/alice', undefined],
      ['get', '/p1/comments', undefined],
      ['post', '/p1/comments', { target: { kind: 'block', id: 'b1' }, text: 'Shorter?' }],
      ['patch', '/p1/comments/c1', { resolved: true }],
      ['delete', '/p1/comments/c1', undefined],
    ])
  })

  it('answers with the body the checker sent', async () => {
    http.fn = vi.fn(async () => ({ data: { mine: [{ id: 'p1' }], shared: [] } }))
    expect(await api.listScripts('badadib')).toEqual({ mine: [{ id: 'p1' }], shared: [] })
  })
})

describe('errors', () => {
  it('no session vouch: a session error, and nothing is sent', async () => {
    auth.fn = vi.fn(async () => null)
    await expect(api.listScripts('badadib')).rejects.toMatchObject({ name: 'ScriptsApiError', status: 401, code: 'session' })
    expect(http.fn).not.toHaveBeenCalled()
  })

  it('stale carries the part as stored now', async () => {
    const current = { rev: 6, blocks: [{ id: 'b1', kind: 'hook', text: 'Theirs' }], updatedBy: 'alice' }
    http.fn = vi.fn(async () => { throw refuse(409, { message: 'Changed since you loaded it', code: 'stale', current }) })
    const err = await api.putPart('badadib', 'p1', 'script', { rev: 5 }).catch((e) => e)
    expect(err).toBeInstanceOf(api.ScriptsApiError)
    expect(err).toMatchObject({ status: 409, code: 'stale', current, message: 'Changed since you loaded it' })
  })

  it('limit carries the number, invalid the field', async () => {
    http.fn = vi.fn(async () => { throw refuse(409, { message: 'Too many', code: 'limit', limit: 10 }) })
    await expect(api.setCollaborator('badadib', 'p1', 'alice', 'edit')).rejects.toMatchObject({ code: 'limit', limit: 10 })
    http.fn = vi.fn(async () => { throw refuse(400, { message: 'Bad tag', code: 'invalid', field: 'idea.tags[2]' }) })
    await expect(api.patchScript('badadib', 'p1', {})).rejects.toMatchObject({ status: 400, code: 'invalid', field: 'idea.tags[2]' })
  })

  it('a 404 without a code is not_found, a 401 session; no answer at all is network', async () => {
    http.fn = vi.fn(async () => { throw refuse(404, 'Not Found') })
    await expect(api.getScript('badadib', 'p1')).rejects.toMatchObject({ status: 404, code: 'not_found' })
    http.fn = vi.fn(async () => { throw refuse(401, {}) })
    await expect(api.getScript('badadib', 'p1')).rejects.toMatchObject({ code: 'session' })
    http.fn = vi.fn(async () => { throw new Error('Network Error') })
    await expect(api.getScript('badadib', 'p1')).rejects.toMatchObject({ status: 0, code: 'network' })
  })
})

describe('every login type', () => {
  it('a Hive account (wallet, HiveSigner, Butter Auth) goes as its name; the ping and reads never prompt', async () => {
    await api.pingScript('badadib', 'p1', 'script')
    await api.listVersions('badadib', 'p1')
    await api.putPart('badadib', 'p1', 'script', { rev: 1, blocks: [] })
    expect(auth.fn.mock.calls.map(([u, o]) => [u, o.signIn])).toEqual([['badadib', false], ['badadib', false], ['badadib', true]])
    expect(vouch.fn).not.toHaveBeenCalled()
  })

  it('a read the person asked for again (Confirm it is you) may sign in', async () => {
    await api.listScripts('badadib', { interactive: true })
    await api.getScript('badadib', 'p1', { interactive: true })
    expect(auth.fn.mock.calls.map(([, o]) => o.signIn)).toEqual([true, true])
  })

  it('a warm-up account goes as ~handle with the unnamed vouch, asked once a day', async () => {
    await api.listScripts('~newbie')
    await api.createScript('~newbie', { title: 'First idea' })
    expect(auth.fn).not.toHaveBeenCalled()
    expect(vouch.fn).toHaveBeenCalledTimes(1)
    expect(vouch.fn).toHaveBeenCalledWith('progress', '~newbie')
    for (const [c] of http.fn.mock.calls) {
      expect(c.headers).toEqual({ 'X-Points-User': '~newbie', 'X-Points-Signature': 'WSIG', 'X-Points-Timestamp': '9' })
    }
  })

  it('a warm-up session our API will not vouch for is code session, and nothing is sent', async () => {
    vouch.fn = vi.fn(async () => null)
    await expect(api.listScripts('~newbie')).rejects.toMatchObject({ code: 'session', status: 401 })
    expect(http.fn).not.toHaveBeenCalled()
  })

  it('scriptsAccount: the Hive name, else ~handle (lower case), else null', async () => {
    expect(api.scriptsAccount('badadib', 'x')).toBe('badadib')
    expect(api.scriptsAccount(null, 'NewBie')).toBe('~newbie')
    expect(api.scriptsAccount(null, null)).toBe(null)
    await expect(api.scriptsAuthHeaders(null)).resolves.toBe(null)
  })
})
