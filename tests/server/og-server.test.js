// The share-card sidecar (server/og-server.cjs): /oembed validation and sizing, and
// the Open Graph HTML crawlers get. Hive and checker lookups are answered from
// fixtures (see helpers/preload.cjs); Discord/Telegram teaser videos (ffmpeg) and
// the live transcript/comment lookups are not exercised.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import { startOg } from './helpers/server.js'

const hivePost = (author, permlink, extra = {}) => ({
  url: 'https://api.hive.blog',
  method: 'POST',
  body: { method: 'bridge.get_post', params: { author, permlink } },
  json: {
    result: {
      author,
      permlink,
      title: 'Cooking with <b>fire</b> & friends',
      body: 'A long enough description of this video so that it reads like a real post body.',
      json_metadata: { app: '3speak/0.3.0', tags: ['cooking'], video: { info: { duration: 125 } }, image: ['https://images.3speak.tv/thumb.jpg'] },
      created: '2026-01-02T03:04:05',
      children: 0,
      stats: {},
      ...extra,
    },
  },
})

const FIXTURES = {
  fetch: [
    hivePost('alice', 'my-video'),
    hivePost('alice', 'spicy', { json_metadata: { app: '3speak/0.3.0', tags: ['nsfw'] } }),
    {
      url: 'https://checker.test.invalid/videodetails/alice/short1',
      json: { owner: 'alice', permlink: 'short1', embed_title: 'A short', thumbnail_url: 'https://images.3speak.tv/s.jpg', duration: 20 },
    },
    // A snap: the short's Hive post is a reply titled after its container, and
    // the checker knows it by that post as well as by its asset id.
    hivePost('alice', 'snap-post', {
      parent_author: 'peak.snaps',
      title: 'RE: Snaps Container // 10/23/2026',
      body: 'https://play.3speak.tv/embed?v=alice/snapasset\n\nMy dog learns to surf\n\nmore text',
    }),
    {
      url: 'https://checker.test.invalid/videodetails/alice/snap-post',
      json: { owner: 'alice', permlink: 'snapasset', short: true, embed_url: '@alice/snap-post', thumbnail_url: 'https://images.3speak.tv/s2.jpg', duration: 15 },
    },
    // Hive's node is down for this one.
    { url: 'https://api.hive.blog', method: 'POST', body: { method: 'bridge.get_post', params: { author: 'bob', permlink: 'flaky' } }, status: 502, json: {} },
    // Lists: a tag with videos, a tag with none, a community.
    {
      url: 'https://checker.test.invalid/videos/tag/cooking?page=1&limit=40&type=videos',
      json: { total: 2, videos: [
        { owner: 'alice', permlink: 'my-video', title: 'Cooking with fire', duration: 125, images: { thumbnail: 'https://images.3speak.tv/thumb.jpg' } },
        { owner: 'alice', permlink: 'spicy-one', title: 'Something nsfw', isNsfwContent: true },
      ] },
    },
    { url: 'https://checker.test.invalid/videos/tag/emptytag?page=1&limit=40&type=videos', json: { total: 0, videos: [] } },
    {
      url: 'https://api.hive.blog', method: 'POST', body: { method: 'bridge.get_community', params: { name: 'hive-100001' } },
      json: { result: { name: 'hive-100001', title: 'Cooks', about: 'People who cook on camera.', subscribers: 1200, lang: 'en' } },
    },
    {
      url: 'https://api.hive.blog', method: 'POST', body: { method: 'bridge.get_community', params: { name: 'hive-100002' } },
      json: { error: { code: -32602, message: 'Assert Exception:given community name is not valid' } },
    },
    // A creator profile.
    {
      url: 'https://api.hive.blog', method: 'POST', body: { method: 'bridge.get_profile', params: { account: 'alice' } },
      json: { result: { name: 'alice', metadata: { profile: { name: 'Alice Cook', about: 'I cook on camera every Sunday.' } }, stats: { followers: 10 } } },
    },
    { url: 'https://checker.test.invalid/check/alice', json: { banned: false } },
    { url: 'https://checker.test.invalid/user/alice/counts', json: { videos: 3, shorts: 1 } },
    { url: 'https://checker.test.invalid/user/alice/trailer', json: { trailer: { author: 'alice', permlink: 'my-video' } } },
    { url: 'https://checker.test.invalid/feeds/community/hive-100001/new?page=1&limit=40', json: { videos: [{ owner: 'alice', permlink: 'my-video', title: 'Cooking with fire' }] } },
    // The post stands, the video does not: confirmed gone on every gateway.
    hivePost('alice', 'gone-video'),
    { url: 'https://checker.test.invalid/videodetails/alice/gone-video', json: { owner: 'alice', permlink: 'gone-video', status: 'published', unavailable: true } },
    // Two voice snaps with the app's stand-in title: one with no caption, one with.
    hivePost('carol', 'snap-bare', { parent_author: 'peak.snaps', title: '', body: 'https://audio.3speak.tv/play?a=bare1' }),
    hivePost('carol', 'snap-said', { parent_author: 'peak.snaps', title: '', body: 'Practicing bass for a new song, re-recording it tonight\n\nhttps://audio.3speak.tv/play?a=said1' }),
    {
      url: 'https://checker.test.invalid/audio?owner=carol&limit=100',
      json: { audio: [
        { owner: 'carol', permlink: 'bare1', title: 'Audio Snap by carol', post_permlink: 'snap-bare', status: 'published', audio_cid: 'QmBare', category: 'voice_message' },
        { owner: 'carol', permlink: 'said1', title: 'Audio Snap by carol', post_permlink: 'snap-said', status: 'published', audio_cid: 'QmSaid', category: 'voice_message' },
      ] },
    },
    // A badge, a live room, an invite, the trending feed.
    { url: 'https://checker.test.invalid/badges/badge-100001', json: { account: 'badge-100001', title: 'Good Cook', description: 'Given to people who cook on camera.', recipients: 12 } },
    { url: 'https://checker.test.invalid/badges/', prefix: true, status: 404, json: { error: 'not found' } },
    { url: 'https://live.test.invalid/rooms/meno-abc1234', json: { name: 'meno-abc1234', title: 'Room', host: 'meno', mode: 'standalone', post: { title: 'Building share cards', description: 'Coding live.' } } },
    { url: 'https://live.test.invalid/rooms/meno-room001', json: { name: 'meno-room001', title: 'Hangout night', host: 'meno', mode: 'conference' } },
    { url: 'https://live.test.invalid/rooms/', prefix: true, status: 404, json: { message: 'Room not found' } },
    { url: 'https://3speak.tv/api/referral/invite/abcde12345', json: { valid: true, referrer: 'alice', fastTrack: false } },
    { url: 'https://3speak.tv/api/referral/invite/', prefix: true, json: { valid: false } },
    { url: 'https://checker.test.invalid/feeds/trendingSorted?limit=40', json: { videos: [{ owner: 'alice', permlink: 'my-video', title: 'Cooking with fire', images: { thumbnail: 'https://images.3speak.tv/thumb.jpg' } }] } },
    // 3Speak videos posted from other Hive apps: no `video` metadata, no 3Speak
    // app name. One the checker knows, one only the player link in the body
    // gives away, and a plain text post from the same kind of app.
    hivePost('dave', 'ecency-video', {
      body: 'A walk along the beach at sunset, with the food stalls opening for the night.',
      json_metadata: { app: 'ecency/4.3.9-vision', tags: ['food'], image: ['https://images.ecency.com/DQmX/thumb.jpg'] },
    }),
    { url: 'https://checker.test.invalid/videodetails/dave/ecency-video', json: { owner: 'dave', permlink: 'ecency-video', status: 'published', embed_url: '@dave/ecency-video', thumbnail_url: 'https://images.3speak.tv/dave.jpg', duration: 90 } },
    hivePost('dave', 'skate-link', {
      body: 'Night session at the station.\n\nhttps://play.3speak.tv/embed?v=dave/xyz789',
      json_metadata: { app: 'skatehive', tags: ['skatehive'] },
    }),
    hivePost('dave', 'just-words', {
      body: 'Some thoughts on the week, no video in here, only a long enough text to read.',
      json_metadata: { app: 'peakd/2026.10.1', tags: ['life'] },
    }),
    // IPFS thumbnails, stored as ipfs:// and as a full gateway address.
    hivePost('erin', 'ipfs-thumb', {
      json_metadata: { app: '3speak/0.3.0', tags: ['music'], video: { info: { duration: 60, sourceMap: [{ type: 'thumbnail', url: 'ipfs://bafkreid35b2rrxw4gh56b3rpxpegpwtvd3pav7kgwooovnfndnpy5uuada' }] } } },
    }),
    hivePost('erin', 'gateway-thumb', {
      json_metadata: { app: '3speak/0.3.0', tags: ['music'], video: { info: { duration: 60 } }, image: ['https://ipfs.3speak.tv/ipfs/QmRqNYX1tghNHzKuXg5FmTajes8qwxc7FAMWSdFxJbvBY7'] },
    }),
    // The weekly Shorts challenge (checker shorts_challenges)
    { url: 'https://checker.test.invalid/shorts-challenges', json: { success: true, week: '2026-W48', current: { week: '2026-W48', tag: 'challenge2026w48', theme: 'workspace', texts: { en: { title: 'Your workspace', prompt: 'Show where you create.' }, de: { title: 'Dein Arbeitsplatz', prompt: 'x' } }, starts_at: '2026-11-22T00:00:00.000Z', ends_at: '2026-11-28T23:59:59.999Z' }, next: null, past: [] } },
    { url: 'https://checker.test.invalid/shorts-challenges/2026-W49', json: { success: true, challenge: { week: '2026-W49', texts: { en: { title: 'One skill in 60 seconds', prompt: 'Teach one thing you know well.' } }, starts_at: '2026-11-29T00:00:00.000Z', ends_at: '2026-12-05T23:59:59.999Z' } } },
    { url: 'https://checker.test.invalid/shorts-challenges/2031-W02', status: 404, json: { success: false } },
    // Idea shorts (checker idea_shorts): one live, one the checker does not list.
    {
      url: 'https://checker.test.invalid/idea-shorts/idea-sprouting-f04ad1',
      json: { idea: { id: 'idea-sprouting-f04ad1', title: 'Grow Fresh Sprouts in a Jar', kind: 'how_to', thumbnailUrl: 'https://ipfs-audio.3speak.tv/ipfs/QmIdeaThumb/thumb.jpg', source: { title: 'Sprouting', url: 'https://en.wikipedia.org/w/index.php?oldid=1' } } },
    },
    { url: 'https://checker.test.invalid/idea-shorts/idea-gone-000000', status: 404, json: { error: 'not found' } },
    // 2026-12-20 cards: a banned creator, a Shorts sound, a text post, a topic.
    {
      url: 'https://api.hive.blog', method: 'POST', body: { method: 'bridge.get_profile', params: { account: 'mallory' } },
      json: { result: { name: 'mallory', metadata: { profile: { name: 'Mallory' } }, stats: {} } },
    },
    { url: 'https://checker.test.invalid/check/mallory', json: { banned: true } },
    {
      url: 'https://checker.test.invalid/sounds/short_alice_sunset-beat?limit=1',
      json: { success: true, sound: { id: 'short_alice_sunset-beat', kind: 'short', title: 'Sunset beat', artist: '@alice', account: 'alice' }, original: { author: 'alice', permlink: 'sunset-beat', owner: 'alice', embed_permlink: 'abcd1234', title: 'Sunset beat' }, uses: 3, shorts: [] },
    },
    { url: 'https://checker.test.invalid/sounds/', prefix: true, status: 404, json: { success: false, error: 'not_found' } },
    hivePost('dave', 'week-notes', {
      title: 'Notes from the week',
      body: 'Some thoughts on the week, no video in here, only a long enough text to read.',
      json_metadata: { app: 'peakd/2026.10.1', tags: ['life'], image: ['https://files.peakd.com/file/notes.jpg'] },
    }),
    { url: 'https://translate.test.invalid/subtitles/search?topic=gaming&sort=newest&limit=40', json: { hits: [] } },
    // Every other video id: the checker has no such video.
    { url: 'https://checker.test.invalid/videodetails/', prefix: true, status: 404, json: { error: 'Video not found' } },
    // Anything else on Hive: no such post.
    { url: 'https://api.hive.blog', method: 'POST', json: { result: null } },
  ],
}

let og
beforeAll(async () => { og = await startOg({ fixtures: FIXTURES, env: { OG_HANGOUTS_APIS: 'https://live.test.invalid' } }) })
afterAll(async () => { await og?.stop() })

const oembed = (params) => og.rawRequest(`/oembed?${new URLSearchParams(params)}`, { headers: { Host: '3speak.tv' } })
const crawl = (path, ua = 'Twitterbot/1.0', host = '3speak.tv') => og.rawRequest(path, { headers: { Host: host, 'User-Agent': ua } })
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const canonical = (html) => { const m = /<link rel="canonical" href="([^"]*)"/.exec(html); return m && m[1] }
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap((m) => { const d = JSON.parse(m[1]); return Array.isArray(d) ? d : [d] })
const meta = (html, property) => {
  const m = new RegExp(`<meta (?:property|name)="${property}" content="([^"]*)"`).exec(html)
  return m && m[1]
}

describe('og sidecar', () => {
  it('answers its health probe', async () => {
    const r = await og.rawRequest('/og-health')
    expect(r.status).toBe(200)
    expect(JSON.parse(r.text)).toEqual({ ok: true })
  })
})

describe('/oembed', () => {
  it('only speaks JSON', async () => {
    const r = await oembed({ url: 'https://3speak.tv/watch?v=alice/my-video', format: 'xml' })
    expect(r.status).toBe(501)
    expect(r.text).toBe('Only format=json is supported')
  })

  it('refuses URLs that are not 3Speak videos without looking anything up', async () => {
    og.clearNetLog()
    for (const url of ['', 'not a url', 'https://youtube.com/watch?v=alice/my-video', 'https://3speak.tv.evil.example/watch?v=alice/my-video', 'https://3speak.tv/about', 'https://3speak.tv/watch?v=novideo', 'javascript:alert(1)']) {
      const r = await oembed({ url })
      expect(r.status, url).toBe(404)
      expect(r.text).toBe('Not a 3Speak video URL')
    }
    expect(og.netLog()).toEqual([])
  })

  it('404s a video that does not exist', async () => {
    const r = await oembed({ url: 'https://3speak.tv/watch?v=alice/nothing-here' })
    expect(r.status).toBe(404)
    expect(r.text).toBe('Video not found')
  })

  it('describes a video as an embeddable 16:9 player', async () => {
    const r = await oembed({ url: 'https://3speak.tv/watch?v=alice/my-video' })
    expect(r.status).toBe(200)
    expect(r.headers['access-control-allow-origin']).toBe('*')
    const body = JSON.parse(r.text)
    expect(body).toMatchObject({
      version: '1.0', type: 'video', provider_name: '3Speak', author_name: 'alice',
      title: 'Cooking with <b>fire</b> & friends', width: 640, height: 360,
    })
    expect(body.html).toContain('src="https://play.3speak.tv/watch?v=alice/my-video&amp;mode=iframe"')
    expect(body.html).toContain('title="3Speak video: Cooking with &lt;b&gt;fire&lt;/b&gt; &amp; friends"')
    expect(body.html).not.toContain('<b>')
  })

  it('shrinks the player to maxwidth and maxheight, keeping the ratio', async () => {
    const url = 'https://3speak.tv/watch?v=alice/my-video'
    const size = async (p) => { const b = JSON.parse((await oembed({ url, ...p })).text); return [b.width, b.height] }
    expect(await size({ maxwidth: '320' })).toEqual([320, 180])
    expect(await size({ maxheight: '90' })).toEqual([160, 90])
    expect(await size({ maxwidth: '2000' })).toEqual([640, 360])
    expect(await size({ maxwidth: 'abc', maxheight: '-5' })).toEqual([640, 360])
  })

  it('gives a short a 9:16 player', async () => {
    const r = await oembed({ url: 'https://3speak.tv/shorts?v=alice/short1', maxwidth: '180' })
    const body = JSON.parse(r.text)
    expect([body.width, body.height]).toEqual([180, 320])
    expect(body.title).toBe('A short')
  })

  it('refuses to embed an NSFW video', async () => {
    const r = await oembed({ url: 'https://3speak.tv/watch?v=alice/spicy' })
    expect(r.status).toBe(401)
    expect(r.text).toBe('This video cannot be embedded')
  })
})

describe('crawler cards', () => {
  it('a watch link gets the video\'s Open Graph and Twitter tags', async () => {
    const r = await crawl('/watch?v=alice/my-video')
    expect(r.status).toBe(200)
    expect(r.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(r.headers['cache-control']).toBe('no-store')
    expect(meta(r.text, 'og:title')).toBe('Cooking with &lt;b&gt;fire&lt;/b&gt; &amp; friends')
    expect(meta(r.text, 'og:type')).toBe('video.other')
    expect(meta(r.text, 'og:url')).toBe('https://3speak.tv/@alice/my-video')
    expect(meta(r.text, 'twitter:card')).toBeTruthy()
    expect(r.text).toContain('type="application/json+oembed"')
  })

  it('an NSFW video is carded but kept out of search and has no oEmbed', async () => {
    const r = await crawl('/watch?v=alice/spicy')
    expect(r.text).toMatch(/<meta name="robots" content="noindex/)
    expect(r.text).not.toContain('application/json+oembed')
  })

  it('anything that is not a video gets the generic site card', async () => {
    for (const path of ['/watch?v=alice/nothing-here', '/some/unknown/page']) {
      const r = await crawl(path)
      expect(r.status).toBe(200)
      expect(meta(r.text, 'og:title')).toBe('3Speak: the video platform where creators and viewers earn')
      expect(meta(r.text, 'og:site_name')).toBe('3Speak')
    }
  })

  it('a link preview of a deleted video keeps the generic card, out of the index', async () => {
    const r = await crawl('/watch?v=alice/nothing-here')
    expect(r.status).toBe(200)
    expect(r.text).toMatch(/<meta name="robots" content="noindex/)
  })

  it('a HEAD request gets headers and no body', async () => {
    const r = await og.rawRequest('/watch?v=alice/my-video', { method: 'HEAD', headers: { Host: '3speak.tv', 'User-Agent': 'Twitterbot/1.0' } })
    expect(r.status).toBe(200)
    expect(r.text).toBe('')
  })
})

describe('more share cards', () => {
  const DISCORD = 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'

  it('a page with a fixed card gets it from the host that was asked', async () => {
    const r = await crawl('/faq', DISCORD, 'preview.3speak.tv')
    expect(meta(r.text, 'og:title')).toBe('3S | Frequently asked questions')
    expect(meta(r.text, 'og:image')).toBe('https://preview.3speak.tv/og/faq.jpg')
    expect(meta((await crawl('/embed-studio', DISCORD)).text, 'og:image')).toBe('https://3speak.tv/og/upload.jpg')
  })

  it('the Shorts challenge is carded with the week\'s theme from the checker', async () => {
    let r = await crawl('/challenge', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('3S | Shorts challenge: Your workspace')
    expect(meta(r.text, 'og:description')).toBe('Show where you create. Nov 22 to Nov 28 (UTC). Post a Short on the theme and join with one switch.')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/og/challenge.jpg')
    r = await crawl('/challenge/2026-W49', DISCORD)
    expect(meta(r.text, 'og:title')).toBe('3S | Shorts challenge: One skill in 60 seconds')
    expect(meta(r.text, 'og:description')).toMatch(/^Teach one thing you know well\. Nov 29 to Dec 5 \(UTC\)\. Post a Short/)
  })

  it('a week the checker does not have gets the plain challenge card', async () => {
    const r = await crawl('/challenge/2031-W02', DISCORD)
    expect(meta(r.text, 'og:title')).toBe('3S | Weekly Shorts challenge')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/og/challenge.jpg')
  })

  it('a badge has its own card, title and description', async () => {
    const r = await crawl('/b/badge-100001', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('Good Cook on 3speak.tv')
    expect(meta(r.text, 'og:description')).toBe('Given to people who cook on camera.')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/badge/badge-100001.jpg')
    expect(canonical((await crawl('/badge/badge-100001', DISCORD)).text)).toBe('https://3speak.tv/b/badge-100001')
  })

  it('a live stream is carded as live, kept out of the index; a room that ended is a 404', async () => {
    for (const path of ['/watch/meno-abc1234', '/l/meno-abc1234']) {
      const r = await crawl(path, DISCORD)
      expect(r.status).toBe(200)
      expect(meta(r.text, 'og:title')).toBe('Building share cards (live on 3Speak)')
      expect(meta(r.text, 'og:description')).toBe('Coding live.')
      expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/stream/meno-abc1234.jpg')
      expect(r.text).toMatch(/<meta name="robots" content="noindex/)
    }
    expect(meta((await crawl('/openpods/meno-room001', DISCORD)).text, 'og:description')).toBe('Join @meno&#x27;s room on 3Speak.')
    expect((await crawl('/watch/meno-gone000', GOOGLEBOT)).status).toBe(404)
  })

  it('/openpods/publish is a page, not a room', async () => {
    const r = await crawl('/openpods/publish', DISCORD)
    expect(meta(r.text, 'og:image') || '').not.toContain('/og-card/stream/')
  })

  it("an invite link is carded with the inviter's card under the code; a dead code is not", async () => {
    const r = await crawl('/invite/ABCDE12345', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('@alice invited you to 3Speak')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/invite/abcde12345.jpg')
    expect(r.text).toMatch(/<meta name="robots" content="noindex/)
    expect((await crawl('/invite/zzzzz00000', GOOGLEBOT)).status).toBe(404)
  })
})

describe('cards for the pages that had none (2026-12-20)', () => {
  const DISCORD = 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'
  const PUBLIC = new URL('../../public', import.meta.url).pathname

  it('every feature page has a picture of its own, and the picture is in public/og/', async () => {
    const pages = {
      '/recap': 'recap', '/galaxy': 'galaxy', '/clips': 'clips', '/live': 'live', '/explore': 'explore',
      '/witnesses': 'witnesses', '/downloads': 'downloads', '/translate': 'translate', '/share-earn': 'share-earn',
      '/scripts': 'scripts', '/memberships': 'memberships', '/narrate': 'narrate', '/ad-wizard': 'ad-wizard',
      '/onboard': 'onboard', '/chat': 'chat', '/shorts/stories': 'stories', '/ideas': 'ideas',
    }
    // One short in the stories player keeps its own card.
    expect(meta((await crawl('/shorts/stories?v=alice/snap-post', DISCORD)).text, 'og:image') || '').not.toContain('/og/stories.jpg')
    for (const [path, name] of Object.entries(pages)) {
      const r = await crawl(path, DISCORD)
      expect(r.status, path).toBe(200)
      expect(meta(r.text, 'og:image'), path).toBe(`https://3speak.tv/og/${name}.jpg`)
      expect(meta(r.text, 'og:title'), path).toMatch(/^3S \| /)
      expect(fs.existsSync(`${PUBLIC}/og/${name}.jpg`), name).toBe(true)
    }
  })

  it('one idea short (/shorts?idea=<id>) gets its title, a line on what it is and its drawn card', async () => {
    for (const path of ['/shorts?idea=idea-sprouting-f04ad1', '/ideas?idea=idea-sprouting-f04ad1', '/shorts/?idea=IDEA-SPROUTING-F04AD1']) {
      const r = await crawl(path, DISCORD)
      expect(r.status, path).toBe(200)
      expect(meta(r.text, 'og:title'), path).toBe('Grow Fresh Sprouts in a Jar')
      expect(meta(r.text, 'og:description'), path).toBe('One practical idea in a short video, on 3Speak Ideas. Based on the Wikipedia article \u201cSprouting\u201d.')
      expect(meta(r.text, 'og:image'), path).toMatch(/^https:\/\/3speak\.tv\/api\/og-card\/idea\/idea-sprouting-f04ad1\.jpg/)
      expect(meta(r.text, 'og:url'), path).toBe('https://3speak.tv/shorts?idea=idea-sprouting-f04ad1')
      expect(canonical(r.text), path).toBe('https://3speak.tv/shorts?idea=idea-sprouting-f04ad1')
    }
  })

  it('an idea the checker does not list, or no idea id at all, keeps the plain card', async () => {
    for (const path of ['/shorts?idea=idea-gone-000000', '/shorts?idea=../../etc', '/ideas?idea=nope', '/watch?idea=idea-sprouting-f04ad1']) {
      const r = await crawl(path, DISCORD)
      expect(meta(r.text, 'og:image') || '', path).not.toContain('/og-card/idea/')
      expect(meta(r.text, 'og:title') || '', path).not.toBe('Grow Fresh Sprouts in a Jar')
    }
    expect(meta((await crawl('/ideas?idea=idea-gone-000000', DISCORD)).text, 'og:title')).toBe('3S | Ideas on 3Speak')
  })

  it('a page under a name that shows only your own gets the card of its section', async () => {
    const pages = {
      '/recap/someone': 'recap', '/live/clips/meno-abc1234': 'clips', '/watched/alice': 'watched',
      '/scripts/abc123': 'scripts', '/narrate/my-post': 'narrate',
    }
    for (const [path, name] of Object.entries(pages)) {
      const r = await crawl(path, DISCORD)
      expect(meta(r.text, 'og:image'), path).toBe(`https://3speak.tv/og/${name}.jpg`)
      expect(fs.existsSync(`${PUBLIC}/og/${name}.jpg`), name).toBe(true)
    }
    // Nobody's name on a private page.
    expect(meta((await crawl('/recap/someone', DISCORD)).text, 'og:title')).toBe('3S | Your year on 3Speak')
  })

  it('/about has its own picture for link previews', async () => {
    const r = await crawl('/about', DISCORD)
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/og/about.jpg')
    expect(fs.existsSync(`${PUBLIC}/og/about.jpg`)).toBe(true)
    // The home page keeps the banner.
    expect(meta((await crawl('/', DISCORD)).text, 'og:image')).toBe('https://3speak.tv/og-image.jpg')
  })

  it("someone's galaxy and wallet carry their card; a banned or impossible account is a 404", async () => {
    let r = await crawl('/galaxy/alice', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('Alice Cook&#x27;s Hive galaxy on 3speak.tv')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/galaxy/alice.jpg')
    expect(canonical(r.text)).toBe('https://3speak.tv/galaxy/alice')
    r = await crawl('/wallet/@alice', DISCORD)
    expect(meta(r.text, 'og:title')).toBe('Alice Cook&#x27;s wallet on 3speak.tv')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/wallet/alice.jpg')
    expect(r.text).toMatch(/<meta name="robots" content="noindex/)
    // Search engines get the 404; a link preview gets the generic card for it.
    expect((await crawl('/galaxy/mallory', GOOGLEBOT)).status).toBe(404)
    expect(meta((await crawl('/galaxy/mallory', DISCORD)).text, 'og:image')).toBe('https://3speak.tv/og-image.jpg')
    expect((await crawl('/wallet/A_B', GOOGLEBOT)).status).toBe(404)
  })

  it("a sound carries its card, whose it is and how many Shorts use it; one the checker does not show is a 404", async () => {
    const r = await crawl('/sound/short_alice_sunset-beat', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('Sunset beat on 3speak.tv')
    expect(meta(r.text, 'og:description')).toBe('A sound by @alice. 3 Shorts use it on 3Speak.')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/sound/short_alice_sunset-beat.jpg')
    expect((await crawl('/sound/short_alice_gone', GOOGLEBOT)).status).toBe(404)
    expect((await crawl('/sound/not-a-sound', GOOGLEBOT)).status).toBe(404)
  })

  it('a text post by its /post/ address carries its card; a post that does not exist is a 404', async () => {
    const r = await crawl('/post/dave/week-notes', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('Notes from the week')
    expect(meta(r.text, 'og:type')).toBe('article')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/post/dave/week-notes.jpg')
    expect(canonical(r.text)).toBe('https://3speak.tv/post/dave/week-notes')
    expect((await crawl('/post/dave/nothing-here', GOOGLEBOT)).status).toBe(404)
  })

  it('a topic page carries its topic card', async () => {
    const r = await crawl('/topic/gaming', DISCORD)
    expect(r.status).toBe(200)
    expect(meta(r.text, 'og:title')).toBe('Gaming on 3speak.tv')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/topic/gaming.jpg')
  })
})

describe('search engines', () => {
  it('get a real 404 for a video neither Hive nor the checker has', async () => {
    const r = await crawl('/watch?v=alice/nothing-here', GOOGLEBOT)
    expect(r.status).toBe(404)
    expect(r.text).toMatch(/<meta name="robots" content="noindex/)
  })

  it('get a 404 for a name no Hive account can have, without asking anyone', async () => {
    og.clearNetLog()
    for (const path of ['/watch?v=A_B/x', '/user/A_B', '/t/not%20a%20tag', '/community/hive-x']) {
      const r = await crawl(path, GOOGLEBOT)
      expect(r.status, path).toBe(404)
    }
    expect(og.netLog()).toEqual([])
  })

  it('get a 503 to retry later when Hive cannot answer, never a 404 or noindex', async () => {
    const r = await crawl('/watch?v=bob/flaky', GOOGLEBOT)
    expect(r.status).toBe(503)
    expect(r.headers['retry-after']).toBeTruthy()
  })

  it('see one canonical on 3speak.tv, whichever host or address was asked', async () => {
    const preview = await crawl('/watch?v=alice/my-video', GOOGLEBOT, 'preview.3speak.tv')
    expect(canonical(preview.text)).toBe('https://3speak.tv/@alice/my-video')
    expect(meta(preview.text, 'og:url')).toBe('https://preview.3speak.tv/@alice/my-video')
    const www = await crawl('/watch?v=alice/my-video', GOOGLEBOT, 'www.3speak.tv')
    expect(meta(www.text, 'og:url')).toBe('https://3speak.tv/@alice/my-video')
    const at = await crawl('/@alice/my-video', GOOGLEBOT)
    expect(canonical(at.text)).toBe('https://3speak.tv/@alice/my-video')
  })

  it('see a short as its /shorts page, titled by its caption, however it was reached', async () => {
    for (const path of ['/shorts?v=alice/snap-post', '/watch?v=alice/snap-post', '/shorts/stories?v=alice/snap-post']) {
      const r = await crawl(path, GOOGLEBOT)
      expect(r.status, path).toBe(200)
      expect(canonical(r.text), path).toBe('https://3speak.tv/shorts?v=alice/snapasset')
      expect(r.text, path).toContain('<title>My dog learns to surf - 3Speak</title>')
      // The caption opens with the title: the description says the rest.
      expect(meta(r.text, 'og:description'), path).toBe('more text')
    }
  })

  it('show a short as its drawn 1200x630 card, and keep its own thumbnail for schema.org', async () => {
    for (const path of ['/shorts?v=alice/snap-post', '/shorts?v=alice/short1']) {
      const r = await crawl(path, 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')
      const id = path.endsWith('snap-post') ? 'alice/snapasset' : 'alice/short1'
      expect(meta(r.text, 'og:image'), path).toBe(`https://3speak.tv/api/og-card/short/${id}.jpg`)
      expect(meta(r.text, 'og:image:type'), path).toBe('image/jpeg')
      expect(meta(r.text, 'og:image:width'), path).toBe('1200')
      expect(meta(r.text, 'og:image:height'), path).toBe('630')
      expect(meta(r.text, 'twitter:image'), path).toBe(`https://3speak.tv/api/og-card/short/${id}.jpg`)
      // Shorts get no Discord/Telegram teaser: no og:video, no player card.
      expect(meta(r.text, 'og:video'), path).toBe(null)
      expect(meta(r.text, 'twitter:card'), path).toBe('summary_large_image')
      const video = jsonLd(r.text).find((d) => d['@type'] === 'VideoObject')
      expect(video.thumbnailUrl, path).not.toContain('/api/og-card/')
    }
    // A long video keeps its thumbnail.
    const watch = await crawl('/watch?v=alice/my-video')
    expect(meta(watch.text, 'og:image')).not.toContain('/api/og-card/')
  })

  it('keep a video whose file is confirmed gone out of the index, page still served', async () => {
    const r = await crawl('/watch?v=alice/gone-video', GOOGLEBOT)
    expect(r.status).toBe(200)
    expect(r.text).toMatch(/<meta name="robots" content="noindex, follow"/)
    const ok = await crawl('/watch?v=alice/my-video', GOOGLEBOT)
    expect(ok.text).toMatch(/<meta name="robots" content="index, follow"/)
  })

  it('index a 3Speak video posted from another Hive app, but not a text post from one', async () => {
    const known = await crawl('/@dave/ecency-video', GOOGLEBOT)
    expect(known.status).toBe(200)
    expect(known.text).toMatch(/<meta name="robots" content="index, follow"/)
    const video = jsonLd(known.text).find((d) => d['@type'] === 'VideoObject')
    expect(video.thumbnailUrl).toBe('https://images.3speak.tv/dave.jpg')
    // The checker does not know it: the player link in the body is enough.
    const linked = await crawl('/@dave/skate-link', GOOGLEBOT)
    expect(linked.text).toMatch(/<meta name="robots" content="index, follow"/)
    const words = await crawl('/@dave/just-words', GOOGLEBOT)
    expect(words.text).toMatch(/<meta name="robots" content="noindex, follow"/)
  })

  it('serve IPFS thumbnails from the gateway that has every upload', async () => {
    const stored = jsonLd((await crawl('/watch?v=erin/ipfs-thumb', GOOGLEBOT)).text).find((d) => d['@type'] === 'VideoObject')
    expect(stored.thumbnailUrl).toBe('https://ipfs-audio.3speak.tv/ipfs/bafkreid35b2rrxw4gh56b3rpxpegpwtvd3pav7kgwooovnfndnpy5uuada')
    // A full ipfs.3speak.tv address is moved over too, not wrapped in the Hive image proxy.
    const r = await crawl('/watch?v=erin/gateway-thumb', GOOGLEBOT)
    const video = jsonLd(r.text).find((d) => d['@type'] === 'VideoObject')
    expect(video.thumbnailUrl).toBe('https://ipfs-audio.3speak.tv/ipfs/QmRqNYX1tghNHzKuXg5FmTajes8qwxc7FAMWSdFxJbvBY7')
  })

  it('keep a voice snap with no caption out of the index, but not one that says something', async () => {
    const bare = await crawl('/audio/carol/snap-bare', GOOGLEBOT)
    expect(bare.status).toBe(200)
    expect(bare.text).toMatch(/<meta name="robots" content="noindex/)
    const said = await crawl('/audio/carol/snap-said', GOOGLEBOT)
    expect(said.text).toMatch(/<meta name="robots" content="index, follow"/)
  })

  it('get a VideoObject and a breadcrumb trail on a watch page', async () => {
    const ld = jsonLd((await crawl('/watch?v=alice/my-video', GOOGLEBOT)).text)
    const video = ld.find((d) => d['@type'] === 'VideoObject')
    expect(video).toMatchObject({ url: 'https://3speak.tv/@alice/my-video', duration: 'PT2M5S' })
    const crumbs = ld.find((d) => d['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement.map((i) => i.item)).toEqual([
      'https://3speak.tv/', 'https://3speak.tv/@alice', 'https://3speak.tv/@alice/my-video',
    ])
  })
})

describe('list pages', () => {
  it('a tag page lists its videos as links, NSFW left out', async () => {
    const r = await crawl('/t/Cooking', GOOGLEBOT)
    expect(r.status).toBe(200)
    expect(r.text).toContain('<title>#cooking videos - 3Speak</title>')
    expect(canonical(r.text)).toBe('https://3speak.tv/t/cooking')
    expect(r.text).toContain('href="https://3speak.tv/@alice/my-video"')
    expect(r.text).not.toContain('spicy-one')
    // Two videos: a thin page, kept out of the index but followed.
    expect(r.text).toMatch(/<meta name="robots" content="noindex, follow"/)
    const list = jsonLd(r.text).find((d) => d['@type'] === 'CollectionPage')
    expect(list.mainEntity.itemListElement).toHaveLength(1)
  })

  it('a tag with no videos at all is a 404', async () => {
    expect((await crawl('/t/emptytag', GOOGLEBOT)).status).toBe(404)
  })

  it('a community page has its name, about text and newest videos', async () => {
    const r = await crawl('/community/hive-100001', GOOGLEBOT)
    expect(r.status).toBe(200)
    expect(r.text).toContain('<title>Cooks community - 3Speak</title>')
    expect(r.text).toContain('People who cook on camera.')
    expect(r.text).toContain('href="https://3speak.tv/@alice/my-video"')
    expect(canonical(r.text)).toBe('https://3speak.tv/community/hive-100001')
  })

  it("a community's share card is its own image, '<name> on 3speak.tv' and its Hive about text", async () => {
    const r = await crawl('/community/hive-100001', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')
    expect(r.text).toContain('<meta property="og:title" content="Cooks on 3speak.tv" />')
    expect(r.text).toContain('<meta property="og:description" content="People who cook on camera." />')
    expect(r.text).toContain('<meta property="og:image" content="https://3speak.tv/api/og-card/community/hive-100001.jpg" />')
    expect(r.text).toContain('<meta property="og:image:width" content="1200" />')
    expect(r.text).toContain('<meta name="twitter:title" content="Cooks on 3speak.tv" />')
  })

  it("a profile's share card is its own image, '<display name> on 3speak.tv' and the Hive bio", async () => {
    const r = await crawl('/user/alice')
    expect(r.status).toBe(200)
    expect(r.text).toContain('<title>Alice Cook (@alice) - 3Speak</title>')
    expect(r.text).toContain('<meta property="og:title" content="Alice Cook on 3speak.tv" />')
    expect(r.text).toContain('<meta property="og:description" content="I cook on camera every Sunday." />')
    expect(r.text).toContain('<meta property="og:image" content="https://3speak.tv/api/og-card/user/alice.jpg" />')
    expect(r.text).toContain('<meta name="twitter:card" content="summary_large_image" />')
  })

  it("a profile's share card has no inline player, even on Discord with a channel trailer", async () => {
    const r = await crawl('/user/alice', 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)')
    expect(r.status).toBe(200)
    expect(r.text).toContain('<meta property="og:image" content="https://3speak.tv/api/og-card/user/alice.jpg" />')
    expect(r.text).not.toContain('og:video')
    expect(r.text).not.toContain('twitter:player')
    expect(r.text).not.toContain('json+oembed')
  })

  it("a tag's share card is its own image and '#tag on 3speak.tv'", async () => {
    const r = await crawl('/t/cooking')
    expect(meta(r.text, 'og:title')).toBe('#cooking on 3speak.tv')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/api/og-card/tag/cooking.jpg')
  })

  it("a feed's share card is its fixed image, not the first video's thumbnail", async () => {
    const r = await crawl('/trend')
    expect(meta(r.text, 'og:image')).toBe('https://3speak.tv/og/trend.jpg')
    expect(meta(r.text, 'og:image:width')).toBe('1200')
  })

  it('an unknown community is a 404', async () => {
    expect((await crawl('/community/hive-100002', GOOGLEBOT)).status).toBe(404)
  })
})
