// Age-restricted YouTube videos (server/youtube-import.cjs): YouTube hands them only
// to a signed-in adult account, so the importer flags them in the list, refuses
// them before downloading, and does not retry one that slipped through. A stub
// checker answers on loopback, the Data API is a stubbed fetch and yt-dlp a fake
// script: nothing reaches YouTube, the checker or Mongo.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import express from 'express'

const require = createRequire(import.meta.url)
const CHANNEL = 'UCaaaaaaaaaaaaaaaaaaaaaa'
const ADULT = 'AgeRestrict'
const PLAIN = 'PlainVideo1'
// Rated fine by the Data API, but yt-dlp still meets YouTube's age check.
const SLIPPED = 'SlippedAge1'
const AGE_ERROR = 'ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate for some users. Use --cookies-from-browser or --cookies for the authentication.'

let checker
let importer
let server
let base
let work
let realFetch

const ytVideo = (id) => ({
  id,
  snippet: { channelId: CHANNEL, channelTitle: 'Me', title: `Video ${id}`, publishedAt: '2026-12-01T00:00:00Z', liveBroadcastContent: 'none', thumbnails: {} },
  contentDetails: { duration: 'PT3M', contentRating: id === ADULT ? { ytRating: 'ytAgeRestricted' } : {} },
  status: { privacyStatus: 'public', madeForKids: false },
})

beforeAll(async () => {
  const stub = express()
  stub.get('/verify/links/:user', (req, res) => res.json({ links: [{ platform: 'youtube', platform_username: CHANNEL, verified: true }] }))
  await new Promise((r) => { checker = stub.listen(0, '127.0.0.1', r) })

  work = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-import-age-'))
  const fakeYtdlp = path.join(work, 'yt-dlp')
  fs.writeFileSync(fakeYtdlp, `#!/bin/sh\necho "WARNING: [youtube] x: This video is age-restricted; some (or all) formats may be missing without authentication."\necho "${AGE_ERROR}" >&2\nexit 1\n`)
  fs.chmodSync(fakeYtdlp, 0o755)

  realFetch = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url))
    if (u.hostname !== 'www.googleapis.com') return realFetch(url, opts)
    if (u.pathname.endsWith('/videos')) {
      const items = u.searchParams.get('id').split(',').map(ytVideo)
      return new Response(JSON.stringify({ items }), { headers: { 'content-type': 'application/json' } })
    }
    if (u.pathname.endsWith('/playlistItems')) {
      const items = [ADULT, PLAIN].map((videoId) => ({ contentDetails: { videoId } }))
      return new Response(JSON.stringify({ items, pageInfo: { totalResults: 2 } }), { headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 404 })
  }

  process.env.SOCIAL_VERIFIER_URL = `http://127.0.0.1:${checker.address().port}`
  process.env.YOUTUBE_API_KEY = 'test-key'
  process.env.YTDLP_BIN = fakeYtdlp
  process.env.YTDLP_PROXY = ''
  process.env.YT_IMPORT_DIR = path.join(work, 'jobs')
  process.env.YT_IMPORT_STORE = path.join(work, 'imports.json')
  process.env.YTDLP_AUTO_UPDATE = 'false'
  process.env.IMPORT_LIBRARY_MONGODB_URI = ''
  process.env.MONGODB_URI = ''
  // A fresh copy, so the key and the fake yt-dlp above are the ones it reads.
  delete require.cache[require.resolve('../../server/youtube-import.cjs')]
  importer = require('../../server/youtube-import.cjs')
  const app = express()
  app.use(express.json())
  importer.mountYoutubeImport(app, { resolveUser: async (req) => req.headers['x-test-user'] || null })
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r) })
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(() => {
  globalThis.fetch = realFetch
  checker?.close()
  server?.close()
  if (work) fs.rmSync(work, { recursive: true, force: true })
})

async function call(method, url, body) {
  const headers = { 'x-test-user': 'alice' }
  if (body) headers['content-type'] = 'application/json'
  const r = await realFetch(`${base}${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, body: await r.json().catch(() => null) }
}

describe('age-restricted YouTube videos', () => {
  it('are marked in the channel list', async () => {
    const res = await call('GET', `/api/yt-import/videos?channel=${CHANNEL}`)
    expect(res.status).toBe(200)
    const byId = Object.fromEntries(res.body.videos.map((v) => [v.id, v.ageRestricted]))
    expect(byId).toEqual({ [ADULT]: true, [PLAIN]: false })
  })

  it('are refused before any download, with their own code', async () => {
    const res = await call('POST', '/api/yt-import/jobs', { videoId: ADULT })
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: importer._test.AGE_MESSAGE, errorCode: 'age_restricted' })
  })

  it('one that only yt-dlp finds age-checked fails with that code and a plain message', async () => {
    const started = await call('POST', '/api/yt-import/jobs', { videoId: SLIPPED })
    expect(started.status).toBe(200)
    let job
    for (let i = 0; i < 100; i += 1) {
      job = (await call('GET', `/api/yt-import/jobs/${started.body.id}`)).body
      if (job.status === 'failed') break
      await new Promise((r) => setTimeout(r, 20))
    }
    expect(job).toMatchObject({ status: 'failed', errorCode: 'age_restricted', error: importer._test.AGE_MESSAGE, attempt: 1 })
  })
})

describe('helpers', () => {
  it('reads the age rating from the Data API', () => {
    const { shapeVideo } = importer._test
    expect(shapeVideo(ytVideo(ADULT)).ageRestricted).toBe(true)
    expect(shapeVideo(ytVideo(PLAIN)).ageRestricted).toBe(false)
    expect(shapeVideo({ id: PLAIN }).ageRestricted).toBe(false)
  })

  it("tells YouTube's age check from its bot check, and never retries the age check", () => {
    const { errorCodeFromLog, RETRYABLE } = importer._test
    expect(errorCodeFromLog(AGE_ERROR)).toBe('age_restricted')
    expect(errorCodeFromLog("ERROR: [youtube] x: Sign in to confirm you're not a bot.")).toBe('bot_check')
    // The warning alone (yt-dlp may still get the file through the embedded player) is no failure code.
    expect(errorCodeFromLog('WARNING: [youtube] x: This video is age-restricted; some (or all) formats may be missing')).toBe('download_failed')
    expect(RETRYABLE.has('age_restricted')).toBe(false)
    expect(RETRYABLE.has('bot_check')).toBe(true)
  })
})
