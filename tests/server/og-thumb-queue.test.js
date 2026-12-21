// JPEG copies of share-card thumbnails (server/og-video.cjs serveThumb): each new
// image URL is one ffmpeg run, so they go through their own small queue, a full
// queue answers 503 at once, and a source that could not be converted is not
// tried again for ten minutes. The converter is a stand-in; no ffmpeg runs.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
let og
let dir
const saved = {}
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-thumb-test-'))
  for (const [k, v] of Object.entries({ OG_VIDEO_CACHE_DIR: dir, OG_THUMB_MAX_CONCURRENT: '1', OG_THUMB_MAX_QUEUED: '1' })) {
    saved[k] = process.env[k]
    process.env[k] = v
  }
  const file = require.resolve('../../server/og-video.cjs')
  delete require.cache[file]
  og = require(file)
})
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
  fs.rmSync(dir, { recursive: true, force: true })
})

const urlFor = (src) => new URL(`https://3speak.tv/og-video/thumb.jpg?u=${encodeURIComponent(src)}`)
function fakeRes() {
  const res = { status: 0, headers: {}, ended: false }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers || {}; return res }
  res.end = () => { res.ended = true }
  return res
}
const later = (ms, value) => new Promise((r) => setTimeout(() => r(value), ms))

describe('the build queue', () => {
  it('runs at most N at once, keeps M waiting, refuses the next', async () => {
    const schedule = og.makeQueue(2, 1)
    let running = 0
    let most = 0
    const task = () => { running += 1; most = Math.max(most, running); return later(20).then(() => { running -= 1; return 'done' }) }
    const results = await Promise.allSettled([schedule(task), schedule(task), schedule(task), schedule(task)])
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected'])
    expect(results[3].reason.message).toBe('build queue full')
    expect(most).toBe(2)
  })

  it('a task that throws at once still frees its place', async () => {
    const schedule = og.makeQueue(1, 0)
    await expect(schedule(() => { throw new Error('boom') })).rejects.toThrow('boom')
    await expect(schedule(() => Promise.resolve('next'))).resolves.toBe('next')
  })
})

describe('GET /og-video/thumb.jpg', () => {
  it('a burst of new images: one converts, one waits, the rest get 503 with Retry-After', async () => {
    // The conversion only ends when the test says so, so a slow machine cannot
    // let the first one finish before the third request reaches the queue.
    let release
    const gate = new Promise((r) => { release = r })
    let builds = 0
    const build = () => { builds += 1; return gate.then(() => null) }
    const reqs = [1, 2, 3].map((i) => {
      const res = fakeRes()
      return og.serveThumb({ method: 'GET' }, res, urlFor(`https://images.3speak.tv/burst-${i}.webp`), { build }).then(() => res)
    })
    const refused = await Promise.race(reqs)
    expect(refused.status).toBe(503)
    expect(refused.headers['Retry-After']).toBe('30')
    expect(builds).toBe(1)
    release()
    const all = await Promise.all(reqs)
    expect(all.map((r) => r.status).sort()).toEqual([404, 404, 503])
    expect(builds).toBe(2)
  })

  it('one build for the same image asked twice at once; a failed one is not tried again for ten minutes', async () => {
    let t = 1_000_000
    let builds = 0
    const build = () => { builds += 1; return later(10, null) }
    const src = 'https://images.3speak.tv/broken.webp'
    const ask = () => { const res = fakeRes(); return og.serveThumb({ method: 'GET' }, res, urlFor(src), { build, now: () => t }).then(() => res.status) }
    expect(await Promise.all([ask(), ask()])).toEqual([404, 404])
    expect(builds).toBe(1)
    expect(await ask()).toBe(404)
    expect(builds).toBe(1)
    t += 10 * 60 * 1000 + 1
    expect(await ask()).toBe(404)
    expect(builds).toBe(2)
  })

  it('still only our own image hosts, and only GET or HEAD', async () => {
    let builds = 0
    const build = () => { builds += 1; return Promise.resolve(null) }
    const res = fakeRes()
    await og.serveThumb({ method: 'GET' }, res, urlFor('https://example.com/a.webp'), { build })
    expect(res.status).toBe(404)
    const post = fakeRes()
    await og.serveThumb({ method: 'POST' }, post, urlFor('https://images.3speak.tv/a.webp'), { build })
    expect(post.status).toBe(405)
    expect(builds).toBe(0)
  })
})
