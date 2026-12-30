// Retries of a YouTube download (server/youtube-import.cjs): the bot check gets more
// attempts than other failures, with a growing pause, and a cancelled import never
// starts again. The Data API is a stubbed fetch and yt-dlp a fake script that logs
// each run: nothing leaves this machine.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import express from 'express'

const require = createRequire(import.meta.url)
const CHANNEL = 'UCaaaaaaaaaaaaaaaaaaaaaa'
const BLOCKED = 'AlwaysBlock' // bot check every time
const SEVENTH = 'SeventhGood' // bot check six times, then the file
const FORBID = 'AlwaysForbd' // HTTP 403 every time
const CANCEL = 'CancelledOn' // cancelled during the pause

const ENV = {
  YOUTUBE_API_KEY: 'test-key', YTDLP_PROXY: 'http://127.0.0.1:{port:10000-20000}', YTDLP_AUTO_UPDATE: 'false',
  YTDLP_MAX_ATTEMPTS: '', YTDLP_BOT_CHECK_MAX_ATTEMPTS: '', YTDLP_COOKIES: '', YTDLP_EXTRA_ARGS: '',
  YT_IMPORT_ALERT_WEBHOOK: '', PROXY_TRAFFIC_WEBHOOK: '', IMPORT_LIBRARY_MONGODB_URI: '', MONGODB_URI: '',
}
let checker
let server
let base
let work
let realFetch

function loadImporter(pauses) {
  vi.stubEnv('YTDLP_BOT_CHECK_PAUSES_MS', pauses)
  delete require.cache[require.resolve('../../server/youtube-import.cjs')]
  return require('../../server/youtube-import.cjs')
}

beforeAll(async () => {
  const stub = express()
  stub.get('/verify/links/:user', (req, res) => res.json({ links: [{ platform: 'youtube', platform_username: CHANNEL, verified: true }] }))
  await new Promise((r) => { checker = stub.listen(0, '127.0.0.1', r) })

  work = fs.mkdtempSync(path.join(os.tmpdir(), 'yt-import-retry-'))
  const fakeYtdlp = path.join(work, 'yt-dlp')
  // The last argument is the watch URL; the job dir is the working directory.
  fs.writeFileSync(fakeYtdlp, `#!/bin/sh
for url; do :; done
id="\${url##*v=}"
echo run >> "${work}/$id.runs"
n=$(wc -l < "${work}/$id.runs")
if [ "$id" = "${FORBID}" ]; then echo "ERROR: unable to download video data: HTTP Error 403: Forbidden" >&2; exit 1; fi
if [ "$id" = "${SEVENTH}" ] && [ "$n" -ge 7 ]; then echo video > "$id.mp4"; exit 0; fi
echo "ERROR: [youtube] $id: Sign in to confirm you're not a bot." >&2
exit 1
`)
  fs.chmodSync(fakeYtdlp, 0o755)

  realFetch = globalThis.fetch
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url))
    if (u.hostname === '127.0.0.1') return realFetch(url, opts)
    if (u.hostname === 'www.googleapis.com' && u.pathname.endsWith('/videos')) {
      const items = u.searchParams.get('id').split(',').map((id) => ({
        id,
        snippet: { channelId: CHANNEL, channelTitle: 'Me', title: id, publishedAt: '2026-12-01T00:00:00Z', liveBroadcastContent: 'none', thumbnails: {} },
        contentDetails: { duration: 'PT3M', contentRating: {} },
        status: { privacyStatus: 'public', madeForKids: false },
      }))
      return new Response(JSON.stringify({ items }), { headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 404 })
  }

  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
  const checkerUrl = `http://127.0.0.1:${checker.address().port}`
  vi.stubEnv('SOCIAL_VERIFIER_URL', checkerUrl)
  vi.stubEnv('CHECKER_URL', checkerUrl)
  vi.stubEnv('YTDLP_BIN', fakeYtdlp)
  vi.stubEnv('YT_IMPORT_DIR', path.join(work, 'jobs'))
  vi.stubEnv('YT_IMPORT_STORE', path.join(work, 'imports.json'))
  vi.stubEnv('PROXY_TRAFFIC_STATE', path.join(work, 'proxy-traffic.json'))
  const importer = loadImporter('5,10,150')
  const app = express()
  app.use(express.json())
  importer.mountYoutubeImport(app, { resolveUser: async (req) => req.headers['x-test-user'] || null })
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r) })
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(() => {
  globalThis.fetch = realFetch
  vi.unstubAllEnvs()
  checker?.close()
  server?.close()
  if (work) fs.rmSync(work, { recursive: true, force: true })
})

const runs = (id) => {
  try { return fs.readFileSync(path.join(work, `${id}.runs`), 'utf8').trim().split('\n').length } catch { return 0 }
}
async function call(method, url, body) {
  const headers = { 'x-test-user': 'alice', 'content-type': 'application/json' }
  const r = await realFetch(`${base}${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, body: await r.json().catch(() => null) }
}
async function importUntilSettled(videoId) {
  const started = await call('POST', '/api/yt-import/jobs', { videoId })
  expect(started.status).toBe(200)
  return vi.waitFor(async () => {
    const { body } = await call('GET', `/api/yt-import/jobs/${started.body.id}`)
    expect(['done', 'failed']).toContain(body.status)
    return body
  }, { timeout: 8000, interval: 25 })
}

describe('retrying a blocked YouTube download', () => {
  it('gets the video on a seventh attempt, past the old limit of five', async () => {
    expect(await importUntilSettled(SEVENTH)).toMatchObject({ status: 'done', attempt: 7, errorCode: null })
    expect(runs(SEVENTH)).toBe(7)
  }, 10000)

  it('gives up on the bot check after eight attempts', async () => {
    expect(await importUntilSettled(BLOCKED)).toMatchObject({ status: 'failed', attempt: 8, errorCode: 'bot_check' })
    expect(runs(BLOCKED)).toBe(8)
  }, 10000)

  it('still gives up on other failures after five', async () => {
    expect(await importUntilSettled(FORBID)).toMatchObject({ status: 'failed', attempt: 5, errorCode: 'forbidden' })
    expect(runs(FORBID)).toBe(5)
  }, 10000)

  it('does not start again when cancelled during a pause', async () => {
    const started = await call('POST', '/api/yt-import/jobs', { videoId: CANCEL })
    // The third pause is the long one.
    await vi.waitFor(() => expect(runs(CANCEL)).toBe(3), { timeout: 5000, interval: 5 })
    await new Promise((r) => setTimeout(r, 50))
    expect((await call('DELETE', `/api/yt-import/jobs/${started.body.id}`)).status).toBe(200)
    await new Promise((r) => setTimeout(r, 400))
    expect(runs(CANCEL)).toBe(3)
  }, 10000)
})

describe('retryPause', () => {
  it('grows the default pauses to a minute, for the bot check only', () => {
    const { retryPause } = loadImporter('')._test
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => retryPause('bot_check', n, n)))
      .toEqual([3000, 6000, 12000, 24000, 45000, 60000, 60000, null])
    expect(retryPause('forbidden', 4, 3)).toBe(0)
    expect(retryPause('forbidden', 5, 4)).toBe(null)
    // Pauses follow the bot checks met, not the attempts made.
    expect(retryPause('bot_check', 4, 1)).toBe(3000)
    expect(retryPause('age_restricted', 1, 0)).toBe(null)
  })
})
