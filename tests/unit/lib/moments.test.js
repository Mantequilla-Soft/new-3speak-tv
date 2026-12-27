// @vitest-environment jsdom
// Moments (src/lib/moments.js): the part picked in the player, the Hive comment it
// is posted as, and the checker calls around it.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), comment: vi.fn(), headers: vi.fn(), call: vi.fn() }))
vi.mock('axios', async (orig) => ({ default: Object.assign(Object.create((await orig()).default), { get: h.get, post: h.post, put: h.put }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ commentWithAioha: h.comment }))
vi.mock('../../../src/utils/pointsApi', () => ({ pointsAuthHeaders: h.headers }))
vi.mock('../../../src/utils/hiveNode', () => ({ getHiveClient: () => ({ call: h.call }) }))

const M = await import('../../../src/lib/moments')

beforeEach(() => {
  localStorage.clear()
  for (const f of Object.values(h)) f.mockReset()
  h.comment.mockResolvedValue({ success: true })
  h.post.mockResolvedValue({ data: { success: true } })
  h.headers.mockResolvedValue({ 'X-Points-User': 'badadib' })
})

describe('the part', () => {
  it('starts as the last 30 seconds', () => {
    expect(M.defaultRange(890.7, 3600)).toEqual({ start: 860, end: 890 })
    expect(M.defaultRange(12, 3600)).toEqual({ start: 0, end: 12 })
    expect(M.defaultRange(0, 3600)).toEqual({ start: 0, end: 30 })
    expect(M.defaultRange(1, 20)).toEqual({ start: 0, end: 20 })
    expect(M.defaultRange(5000, 3600)).toEqual({ start: 3570, end: 3600 })
  })

  it('the handles move within a minute and a half each side, inside the video', () => {
    expect(M.trimWindow({ start: 860, end: 890 }, 3600)).toEqual({ from: 770, to: 980 })
    expect(M.trimWindow({ start: 0, end: 12 }, 40)).toEqual({ from: 0, to: 40 })
  })

  it('stays between 3 seconds and 2 minutes, the other handle follows', () => {
    const win = { from: 770, to: 980 }
    const r = { start: 860, end: 890 }
    expect(M.moveHandle(r, 'start', 870, win)).toEqual({ start: 870, end: 890 })
    expect(M.moveHandle(r, 'start', 889, win)).toEqual({ start: 889, end: 892 })
    expect(M.moveHandle(r, 'end', 980, win)).toEqual({ start: 860, end: 980 })
    expect(M.moveHandle({ start: 780, end: 890 }, 'end', 980, win)).toEqual({ start: 860, end: 980 })
    expect(M.moveHandle({ start: 860, end: 980 }, 'start', 770, win)).toEqual({ start: 770, end: 890 })
    expect(M.moveHandle(r, 'end', 0, win)).toEqual({ start: 770, end: 773 })
    expect(M.moveHandle(r, 'start', 5000, win)).toEqual({ start: 977, end: 980 })
  })

  it('takes the words said in it', () => {
    const cues = [{ start: 0, end: 5, text: 'before' }, { start: 9, end: 12, text: ' one ' }, { start: 12, end: 20, text: 'two' }, { start: 30, end: 31, text: 'after' }]
    expect(M.wordsIn(cues, { start: 10, end: 30 })).toBe('one two')
    expect(M.wordsIn(null, { start: 10, end: 30 })).toBe('')
    expect(M.wordsIn([{ start: 0, end: 9, text: 'whole words only' }], { start: 0, end: 9 }, 13)).toBe('whole words…')
  })
})

describe('stash names', () => {
  // The same cases as 3speakchecks tests/moments.test.js: both sides must agree.
  it.each([
    ['Creator tips', 'creator-tips'], ['  Creator   TIPS! ', 'creator-tips'], ['เคล็ดลับ วิดีโอ', 'เคล็ดลับ-วิดีโอ'],
    ['创作者 技巧', '创作者-技巧'], ['Ünïcode & more', 'ünïcode-more'], ['🔥🔥', ''], ['', ''], [null, ''],
  ])('%j has the address %j', (name, key) => { expect(M.stashKey(name)).toBe(key) })

  it('offers each stash once, the last used first', () => {
    M.rememberStash('badadib', 'Funny')
    M.rememberStash('badadib', 'Creator tips')
    M.rememberStash('badadib', 'funny')
    expect(M.recentStashes('badadib')).toEqual(['funny', 'Creator tips'])
    expect(M.recentStashes('someone')).toEqual([])
    expect(M.mergeStashNames(M.recentStashes('badadib'), ['Creator Tips', 'New', '🔥'])).toEqual(['funny', 'Creator tips', 'New'])
  })
})

describe('the comment', () => {
  const at = { author: 'creator', permlink: 'podcast-1', start: 860, end: 890, note: '  Why   small creators\nshould ignore views. ', stash: 'Creator tips', now: 1 }

  it('is a timed comment with the part and the stash in its metadata', () => {
    const c = M.momentComment(at)
    expect(c.permlink).toBe('re-podcast-1-1')
    expect(c.body).toBe('Why small creators should ignore views.\n<br><sup>replied to [14:20](https://3speak.tv/watch?v=creator/podcast-1&t=860) on [3speak.tv](https://3speak.tv)</sup>\n\nhttps://play.3speak.tv/watch?v=creator/podcast-1--t860')
    expect(c.metadata.parentTimestamp).toBe(860)
    expect(c.metadata['3speak']).toEqual({ moment: { start: 860, end: 890, stash: 'Creator tips' } })
    expect(M.momentOfMeta(c.metadata)).toEqual({ start: 860, end: 890, stash: 'Creator tips' })
    expect(M.momentOfMeta(JSON.stringify(c.metadata))).toEqual({ start: 860, end: 890, stash: 'Creator tips' })
  })

  it('keeps the permlink inside what Hive takes', () => {
    expect(M.momentComment({ ...at, permlink: 'x'.repeat(255), now: 1790000000000 }).permlink.length).toBeLessThanOrEqual(255)
  })

  it('an ordinary comment is no moment', () => {
    for (const meta of [null, '{broken', {}, { parentTimestamp: 5 }, { '3speak': { moment: { start: 5, end: 9, stash: '🔥' } } }, { '3speak': { moment: { start: 9, end: 5, stash: 'a' } } }]) {
      expect(M.momentOfMeta(meta)).toBeNull()
    }
  })
})

describe('saving and taking out', () => {
  it('posts under the video, remembers the stash and tells the checker', async () => {
    const r = await M.saveMoment({ user: 'badadib', author: 'creator', permlink: 'podcast-1', start: 860, end: 890, note: 'n', stash: 'Creator tips' })
    expect(h.comment.mock.calls[0].slice(0, 2)).toEqual(['creator', 'podcast-1'])
    expect(await r.listed).toBe(true)
    expect(h.post.mock.calls[0][1]).toEqual({ author: 'badadib', permlink: r.permlink })
    expect(M.recentStashes('badadib')).toEqual(['Creator tips'])
  })

  it('a refused broadcast saves nothing', async () => {
    h.comment.mockResolvedValueOnce({ success: false })
    await expect(M.saveMoment({ user: 'badadib', author: 'creator', permlink: 'p', start: 0, end: 9, note: 'n', stash: 'a' })).rejects.toThrow()
    expect(h.post).not.toHaveBeenCalled()
    expect(M.recentStashes('badadib')).toEqual([])
  })

  it('asks again while Hive does not know the comment yet, not after a clear no', async () => {
    h.post.mockRejectedValueOnce({ response: { status: 404, data: { retry: true } } }).mockResolvedValueOnce({ data: { success: true } })
    expect(await M.registerMoment('badadib', 'p', { delayMs: 0 })).toBe(true)
    h.post.mockReset().mockRejectedValue({ response: { status: 400, data: {} } })
    expect(await M.registerMoment('badadib', 'p', { delayMs: 0 })).toBe(false)
    expect(h.post).toHaveBeenCalledTimes(1)
  })

  it('a save the checker did not hear of is finished on the next visit', async () => {
    h.post.mockRejectedValue(new Error('network'))
    expect(await M.registerMoment('badadib', 'p1', { attempts: 1 })).toBe(false)
    expect(await M.retryPending()).toBe(false)
    h.post.mockReset().mockResolvedValue({ data: { success: true } })
    expect(await M.retryPending()).toBe(true)
    expect(h.post.mock.calls.map((c) => c[1])).toEqual([{ author: 'badadib', permlink: 'p1' }])
    expect(await M.retryPending()).toBe(false)
    expect(h.post).toHaveBeenCalledTimes(1)
  })

  it('taking it out edits the comment: same words, same time, no moment', async () => {
    const c = M.momentComment({ author: 'creator', permlink: 'podcast-1', start: 860, end: 890, note: 'n', stash: 'a' })
    h.call.mockResolvedValue({ author: 'badadib', parent_author: 'creator', parent_permlink: 'podcast-1', title: '', body: c.body, json_metadata: JSON.stringify({ ...c.metadata, '3speak': { ...c.metadata['3speak'], other: 1 } }) })
    expect(await M.removeMoment('badadib', c.permlink)).toBe(true)
    const [pa, pp, permlink, , body, meta] = h.comment.mock.calls[0]
    expect([pa, pp, permlink, body]).toEqual(['creator', 'podcast-1', c.permlink, c.body])
    expect(meta).toMatchObject({ parentTimestamp: 860, tags: ['3speak'], '3speak': { other: 1 } })
    expect(meta['3speak'].moment).toBeUndefined()
    expect(h.post.mock.calls[0][1].expect).toBe('removed')
  })
})

describe('reading and following', () => {
  it('a stash that is not there is null, a broken checker is an error', async () => {
    h.get.mockRejectedValueOnce({ response: { status: 404 } })
    expect(await M.fetchStash('badadib', 'nope')).toBeNull()
    h.get.mockRejectedValueOnce(new Error('network'))
    await expect(M.fetchStash('badadib', 'a')).rejects.toThrow('network')
  })

  it('following goes with the session, and not without one', async () => {
    h.put.mockResolvedValue({ data: { following: true, followers: 1 } })
    await M.followStash({ user: 'badadib', owner: 'other1', stash: 'a', follow: true })
    expect(h.put.mock.calls[0][2].headers).toEqual({ 'X-Points-User': 'badadib' })
    h.headers.mockResolvedValue(null)
    await expect(M.followStash({ user: 'badadib', owner: 'other1', stash: 'a', follow: true })).rejects.toThrow('session')
    await expect(M.fetchFollowing('badadib')).rejects.toThrow('session')
    expect(h.put).toHaveBeenCalledTimes(1)
  })

  it('addresses', () => {
    const m = { source_author: 'creator', source_permlink: 'podcast-1', start: 860, end: 890 }
    expect(M.watchFromPath(m)).toBe('/@creator/podcast-1?t=860')
    expect(M.watchFromPath({ ...m, start: 0 })).toBe('/@creator/podcast-1')
    expect(M.clipPath(m)).toBe('/@creator/podcast-1?clip=860-890')
    expect(M.stashPath('badadib', 'Creator tips', 're-x-1')).toBe('/moments/badadib/creator-tips?m=re-x-1')
  })
})
