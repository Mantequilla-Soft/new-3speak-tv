// ── ▶️ Batch import (up to 5 videos, fully server side) ───────────────────────
// A creator ticks up to BATCH_MAX of their own videos on /import and fills
// in one form (community, rewards, extra beneficiaries, remix, NSFW, add to blog,
// ads, rolls). Title, description, tags and thumbnail come from each source.
// The server then, one
// video at a time across ALL users (spaced out, so imports never download in a
// burst):
//   download (the importer's own job machinery: same limits, proxy, retries)
//   → thumbnail (source cover, or a frame from the file) to images.hive.blog
//   → upload to the embed service (TUS, encode starts right away)
//   → build the post exactly like the studio does
//   → hand it to the checker's scheduled-posts service, which broadcasts it as
//     @threespeak at its slot and links the video (same path as "schedule post").
// Posts go out POST_SPACING_MS apart (owner's call 2026-10-05: 30 min), the first
// a few minutes after it is ready. Free accounts get one video a day (the free
// plan's daily publish limit, see publishWaitUntil). Publishing as @threespeak needs the creator's
// posting-authority grant, checked when the batch is created and again by the
// checker. Batches live in Mongo (`import-batches` in the threespeak database,
// next to the checker's `scheduled-posts`), one document per batch, written on
// every change and never deleted, so a broken service leaves the full trail for
// fixing (owner's call 2026-10-05). Each document carries `env` (preview / prod):
// a runner only ever touches its own. No Mongo configured = a JSON file instead.
//
// Podcast episodes (a verified RSS feed, platform 'rss') take the audio path
// instead: download → cover → the 3Speak audio service (AUDIO_API_URL with
// AUDIO_API_KEY, the key the audio uploader sends as VITE_3SPEAK_API_KEY) → an
// audio post built like the audio uploader's (AudioUploadModal publishSinglePost)
// → the same scheduled-posts slot. The audio row finds its post through the
// checker's audio sync.

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawn } = require('child_process')
const { Readable } = require('stream')
const tus = require('tus-js-client')

const BATCH_MAX = 5
const POST_SPACING_MS = Number(process.env.IMPORT_BATCH_SPACING_MIN || 30) * 60 * 1000
const FIRST_POST_LEAD_MS = 7 * 60 * 1000 // the checker wants at least 5 min of lead
const ITEM_GAP_MS = [30 * 1000, 90 * 1000] // pause between two items, random in this range
// Just in time (owner's call 2026-10-05): a user's next video is only fetched once
// their previous post is less than this far from its slot, so with 30-minute
// spacing their downloads run ~30 minutes apart instead of back to back. Leaves
// room for download + upload + encode before the slot.
const PREP_AHEAD_MS = Number(process.env.IMPORT_BATCH_PREP_AHEAD_MIN || 20) * 60 * 1000
const SHORTS_MAX_DURATION_SEC = 120
// ⏳ Free plan daily PUBLISH limit (owner 2026-11-25; the batch follows it since
// 2026-11-22). A free Hive account publishes at most 1 video + 3 Shorts per
// rolling 24 hours, compared by publish time (the checker's GET /publish-quota
// answers when the next one may go out). Uploading is not limited any more, so
// the batch no longer waits for the embed service's upload quota: each item is
// scheduled on the checker's next free publish time, and (just in time, like
// PREP_AHEAD_MS) only fetched once that time is less than PREP_AHEAD_MS away.
// A batch of five goes out one video a day. Pro is exempt on the checker, so
// its batches keep POST_SPACING_MS. A waiting item looks again at least every
// QUOTA_RECHECK_MS (someone who gets Pro meanwhile, or a scheduled post of
// theirs that was cancelled and frees the time). Fail open: an unreadable
// quota holds nothing back, and the checker's own 429 at the create names the
// next free time to schedule on instead.
const QUOTA_RECHECK_MS = 60 * 60 * 1000
const QUOTA_SLACK_MS = 60 * 1000 // past the next free time, so its window has really moved on
const PUBLISH_LIMIT_ATTEMPTS = 3 // creates refused by the daily limit before the item fails
const SHORT_DESCRIPTION_MAX = 240
const EMBED_BASE = (process.env.EMBED_API_BASE || 'https://embed2.3speak.tv').replace(/\/+$/, '')
const EMBED_API_KEY = process.env.EMBED_API_KEY || ''
const CHECKER_BASE = (process.env.CHECKER_URL || process.env.SOCIAL_VERIFIER_URL || 'https://checker.3speak.tv').replace(/\/+$/, '')
const CHECKER_API_KEY = process.env.CHECKER_API_KEY || ''
const STORE_FILE = process.env.IMPORT_BATCH_STORE || path.join(__dirname, 'data', 'import-batches.json')
const MONGO_URI = process.env.IMPORT_BATCH_MONGODB_URI || process.env.MONGODB_URI || ''
const MONGO_DB = process.env.IMPORT_BATCH_DATABASE_NAME || process.env.DATABASE_NAME || '' // '' = the URI's own database
const MONGO_COLLECTION = 'import-batches'
const ENV = process.env.IMPORT_BATCH_ENV || 'preview'
const AUDIO_API_URL = (process.env.AUDIO_API_URL || 'https://audio.3speak.tv').replace(/\/+$/, '')
const AUDIO_API_KEY = process.env.AUDIO_API_KEY || ''
// What the audio service takes (src/utils/audioUpload.js SERVICE_FORMATS).
const AUDIO_FORMATS = new Set(['mp3', 'm4a', 'ogg', 'webm', 'wav'])
const AUDIO_APP_NAME = 'new-3speak-tv'
const audioBatchReady = () => !!AUDIO_API_KEY
// The audio service's categories (src/utils/audioUpload.js AUDIO_CATEGORIES).
const AUDIO_TYPES = new Set(['podcast', 'interview', 'audiobook', 'song', 'voice_message'])
// Tags of an audio snap, as the audio uploader writes them (AudioUploadModal HIVE_DEFAULT_TAGS).
const SNAP_AUDIO_TAGS = ['audio', 'three-speak', 'mantequilla']
// A post body stays well under what 3Speak takes (5000): notes + addendum together.
const AUDIO_DESCRIPTION_MAX = 4500
const HIVE_NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://hive-api.arcange.eu']
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36'

// Locked beneficiaries, same rules as src/utils/beneficiaries.js (keep in step):
// non-Pro 10% threespeakfund; 1% encoder.pay for non-Pro and the grandfathered
// Pro payers below.
const LOCKED_FUND = { account: 'threespeakfund', weight: 1000 }
const LOCKED_ENCODER = { account: 'encoder.pay', weight: 100 }
const ENCODER_PREMIUM_PAYERS = new Set([
  'ankalagonchik', 'coolmole', 'eddieespinod', 'eddiespino', 'eddiespinod',
  'joseamenac', 'meno', 'starkerz', 'xvlad', 'mantequilla-soft',
])

const HIVE_NAME_RE = /^[a-z][a-z0-9-.]{2,15}$/
const HIVE_MAX_BENEFICIARIES = 8
const COMMUNITY_RE = /^hive-\d{3,8}$/
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── Store ────────────────────────────────────────────────────────────────────
// Working copy in memory; Mongo (or the file) is the durable record.
const ACTIVE = new Set(['queued', 'downloading', 'uploading', 'scheduling'])
const store = { batches: [] }
let col = null

async function load() {
  let MongoClient = null
  try { ({ MongoClient } = require('mongodb')) } catch { /* no driver: file store */ }
  if (MONGO_URI && MongoClient) {
    const client = new MongoClient(MONGO_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 20000 })
    await client.connect()
    col = client.db(MONGO_DB || undefined).collection(MONGO_COLLECTION)
    await col.createIndex({ env: 1, user: 1, createdAt: -1 }, { name: 'env_user_created' }).catch(() => {})
    // Recent batches plus anything unfinished, however old.
    const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
    const docs = await col.find({ env: ENV, $or: [{ createdAt: { $gt: cutoff } }, { 'items.status': { $in: [...ACTIVE, 'scheduled'] } }] })
      .sort({ createdAt: 1 }).toArray()
    store.batches = docs.map(({ _id, env, updatedAt, ...b }) => ({ ...b, id: _id }))
    console.log(`[import-batch] ${store.batches.length} batches loaded from Mongo (${MONGO_COLLECTION}, env ${ENV})`)
    return
  }
  try { store.batches = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')).batches || [] } catch { store.batches = [] }
  console.log(`[import-batch] ${store.batches.length} batches loaded from ${STORE_FILE} (no Mongo configured)`)
}

// Writes per batch are chained so an older snapshot can never land after a newer one.
const writes = new Map()
function save(b) {
  if (!col) {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true })
    const tmp = `${STORE_FILE}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(store, null, 1))
    fs.renameSync(tmp, STORE_FILE)
    return
  }
  const { id, ...rest } = JSON.parse(JSON.stringify(b)) // snapshot now, write later
  const doc = { ...rest, env: ENV, updatedAt: new Date().toISOString() }
  const next = (writes.get(id) || Promise.resolve())
    .then(() => col.replaceOne({ _id: id }, doc, { upsert: true }))
    .catch((e) => console.warn(`[import-batch] Mongo write for ${id} failed (the next change rewrites it): ${e.message}`))
  writes.set(id, next)
  next.finally(() => { if (writes.get(id) === next) writes.delete(id) })
}
const batchesOf = (user) => store.batches.filter((b) => b.user === user)
// The latest publish slot among this user's imports still waiting to go out (0 = none).
const lastSlotOf = (user) => Math.max(0, ...batchesOf(user).flatMap((x) => x.items)
  .filter((x) => x.status === 'scheduled' && x.scheduledOn).map((x) => Date.parse(x.scheduledOn)))
// The earliest slot the user's next import can take (ms): a few minutes from
// now, and POST_SPACING_MS after their last one still waiting to go out.
const nextSlotOf = (user, now = Date.now()) => {
  const lastSlot = lastSlotOf(user)
  return Math.max(now + FIRST_POST_LEAD_MS, lastSlot ? lastSlot + POST_SPACING_MS : 0)
}
// ── Post building (mirrors EmbedUploadContext's publish step) ────────────────
function slugOf(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 27).replace(/-+$/, '')
}
function permlinkFor(text) {
  // A random suffix, not the studio's Date.now() % 1000: five posts built a minute
  // apart must never collide.
  return `${slugOf(text) || 'import'}-${crypto.randomBytes(3).toString('hex')}`
}
function cleanTag(t) {
  return String(t || '').toLowerCase().replace(/^#/, '').replace(/[^a-z0-9-]/g, '').slice(0, 24)
}
function tagsFor(source, baseTags, nsfw) {
  const fromCaption = [...String(source.description || '').matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1])
  const wanted = [...(source.tags || []), ...fromCaption, ...(nsfw ? ['nsfw'] : [])].map(cleanTag).filter((t) => t.length >= 2)
  const out = [...baseTags]
  for (const t of wanted) {
    if (out.length >= 10) break
    if (!out.includes(t)) out.push(t)
  }
  // `nsfw` must survive the 10-tag cap.
  if (nsfw && !out.includes('nsfw')) out[out.length - 1] = 'nsfw'
  return out
}
function orientationOf(w, h) {
  if (!w || !h) return null
  if (w === h) return 'square'
  return w > h ? 'landscape' : 'vertical'
}
// `encoder: false` for audio: nothing is encoded, so no encoder.pay (as the audio uploader).
function beneficiariesFor(user, premium, extras, { encoder = true } = {}) {
  const m = new Map()
  for (const b of extras) m.set(b.account, Math.max(m.get(b.account) || 0, b.weight))
  if (!premium) m.set(LOCKED_FUND.account, Math.max(m.get(LOCKED_FUND.account) || 0, LOCKED_FUND.weight))
  else m.delete(LOCKED_FUND.account)
  if (!encoder) m.delete(LOCKED_ENCODER.account)
  else if (!premium || ENCODER_PREMIUM_PAYERS.has(user)) m.set(LOCKED_ENCODER.account, Math.max(m.get(LOCKED_ENCODER.account) || 0, LOCKED_ENCODER.weight))
  else m.delete(LOCKED_ENCODER.account)
  // Hive wants them in byte order of the account name.
  return [...m.entries()].map(([account, weight]) => ({ account, weight }))
    .sort((a, b) => (a.account < b.account ? -1 : a.account > b.account ? 1 : 0))
}

function buildPost({ user, source, media, embedUrl, thumbnailUrl, options, isShort, permlink, premium }) {
  const description = isShort
    ? String(source.description || '').slice(0, SHORT_DESCRIPTION_MAX)
    : String(source.description || '')
  const title = isShort ? '' : String(source.title || '').slice(0, 250)
  const watchPath = isShort ? `/shorts?v=${user}/${permlink}` : `/watch?v=${user}/${permlink}`
  // Long-form posts end with the creator's auto-updating banner, linked to their
  // channel: the same line the upload wizard writes (src/context/EmbedUploadContext.jsx).
  // No alt text: PeakD prints it as a caption under the image.
  const banner = isShort ? '' : `\n\n[![](https://3speak.tv/banners/${user}.png)](https://3speak.tv/user/${user})`
  const body = `${embedUrl}\n\n${description}\n\n---\n▶ [Watch on 3speak.tv](https://3speak.tv${watchPath})${banner}`
  const baseTags = isShort ? ['hive-181335'] : [options.community]
  const tags = tagsFor(source, baseTags, options.nsfw)
  let embedOwner = user
  let embedPermlink = ''
  try {
    const [o, p] = (new URL(embedUrl).searchParams.get('v') || '').split('/')
    if (o) embedOwner = o
    if (p) embedPermlink = p
  } catch { /* checked by the caller */ }
  const duration = Math.round(Number(media?.duration) || Number(source.duration) || 0)
  const orientation = orientationOf(media?.width, media?.height)
  const jsonMetadata = {
    app: '3speak/embed',
    format: 'markdown',
    tags,
    ...(thumbnailUrl ? { image: [thumbnailUrl] } : {}),
    links: [embedUrl],
    video: {
      platform: '3speak',
      url: embedUrl,
      reusable: options.reusable !== false,
      ...(thumbnailUrl ? { thumbnail: thumbnailUrl } : {}),
      info: {
        platform: '3speak',
        author: embedOwner,
        permlink: embedPermlink,
        title,
        duration,
        ...(thumbnailUrl ? { sourceMap: [{ url: thumbnailUrl, type: 'thumbnail' }] } : {}),
      },
    },
    oa: { v: 1, object: isShort ? 'MicroPost' : 'Article' },
    ...(orientation ? {
      'threespeak.video': { surface: isShort ? 'shorts' : 'watch', orientation, ...(duration > 0 ? { duration } : {}) },
    } : {}),
    // Same opt-outs as the wizard: no ads at all, or overlays without rolls. The
    // checker mirrors them into the ad rows when it publishes the post. Shorts
    // never carry ads, so they get neither (the wizard does not offer them there).
    ...(isShort ? {} : !options.ads ? { '3speak': { ads: false } } : options.rolls === false ? { '3speak': { rolls: false } } : {}),
    imported_from: {
      platform: source.platform,
      id: String(source.sourceId).replace(/^[a-z]+:/, ''),
      url: source.sourceUrl,
    },
  }
  return {
    title,
    description,
    body,
    tags,
    jsonMetadata,
    embedPermlink,
    beneficiaries: options.payout === 'decline' ? [] : beneficiariesFor(user, premium, options.beneficiaries),
  }
}

const PLACEHOLDER_RE = /\{(title|show|episode|season|date)\}/g
function templateValues(source) {
  const ep = source.episode || {}
  return {
    title: String(source.title || '').trim(),
    show: String(ep.show || '').trim(),
    episode: ep.number != null ? String(ep.number) : '',
    season: ep.season != null ? String(ep.season) : '',
    date: ep.publishedAt ? String(ep.publishedAt).slice(0, 10) : '',
  }
}

/** "{show} #{episode}: {title}" → the episode's values; a missing one leaves no stray separators. */
function renderTemplate(tpl, source) {
  const values = templateValues(source)
  return String(tpl || '')
    .replace(PLACEHOLDER_RE, (_, k) => values[k])
    .replace(/\(\s*\)|\[\s*\]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*([:|·–-])\s*([:|·–-]\s*)+/g, ' $1 ')
    .replace(/^[\s:|·–#-]+|[\s:|·–#-]+$/g, '')
    .replace(/\s+#\s*(?=[:|·–-]|$)/g, '')
    .trim()
}

/**
 * The creator's own description: only the placeholders are filled in. It is
 * markdown (headings, lists, rules, paragraphs), so none of the title's one-line
 * clean-up applies to it.
 */
function renderText(text, source) {
  const values = templateValues(source)
  return String(text || '').replace(PLACEHOLDER_RE, (_, k) => values[k]).trim()
}

/**
 * A podcast episode's post, as the audio uploader writes a single track: cover,
 * the audio's play URL (what readers embed), the description; `audio` and
 * `threespeak.audio` carry the kind of audio. `audioAds: false` only when the
 * form turned ads off (the uploader also writes it only for an explicit choice).
 *
 * `options.audio` (the batch form, automatic imports) shapes it:
 *   { type, fromSource, titleTemplate, useNotes, addendum, text, tags, hashtags }
 * `fromSource` (or no settings at all): the episode's title, its notes, tags from
 * their hashtags; only `type` and `target` count then.
 * `target: 'snap'`: a reply in the snaps feed (to the @peak.snaps container) like
 * the uploader's "Snap comments": no title on Hive, a MicroPost, the snap tags
 * first; `title` stays the episode's for the audio row and the permlink.
 */
function buildAudioPost({ user, source, playUrl, thumbnailUrl, options, premium, duration }) {
  const own = options.audio && options.audio.fromSource !== true
  const a = own ? options.audio : {}
  const typeWanted = options.audio?.type
  const type = AUDIO_TYPES.has(typeWanted) ? typeWanted : 'podcast'
  const snap = options.audio?.target === 'snap'
  const title = (a.titleTemplate ? renderTemplate(a.titleTemplate, source) : String(source.title || '').trim()).slice(0, 250)
    || String(source.title || '').slice(0, 250) || 'Episode'
  const notes = String(source.description || '').trim()
  const addendum = String(a.addendum || '').trim()
  let description
  if (a.useNotes === false) {
    description = renderText(a.text, source) || title
  } else {
    const room = AUDIO_DESCRIPTION_MAX - (addendum ? addendum.length + 2 : 0)
    const cut = notes.length > room ? `${notes.slice(0, Math.max(0, room - 1)).trimEnd()}…` : notes
    description = [cut || title, addendum].filter(Boolean).join('\n\n')
  }
  const cover = thumbnailUrl ? `![${title.replace(/[[\]]/g, '')}](${thumbnailUrl})\n\n` : ''
  const body = `${cover}${playUrl}\n\n${description}`.trim()
  const tagSource = own
    ? { tags: a.tags || [], description: a.hashtags === false ? '' : notes }
    : source
  const tags = tagsFor(tagSource, snap ? SNAP_AUDIO_TAGS : [options.community], options.nsfw)
  const secs = Math.round(Number(duration) || 0)
  const jsonMetadata = {
    app: AUDIO_APP_NAME,
    tags,
    audio: { type },
    oa: { v: 1, object: snap ? 'MicroPost' : 'Article' },
    'threespeak.audio': { type, ...(secs > 0 ? { duration: secs } : {}) },
    ...(thumbnailUrl ? { image: [thumbnailUrl] } : {}),
    ...(options.ads === false ? { '3speak': { audioAds: false } } : {}),
    imported_from: {
      platform: source.platform,
      id: String(source.sourceId).replace(/^[a-z]+:/, ''),
      url: source.sourceUrl,
    },
  }
  return {
    title,
    // What goes on Hive: snaps carry no title, like the rest of the snaps feed.
    postTitle: snap ? '' : title,
    snap,
    description,
    body,
    tags,
    type,
    jsonMetadata,
    beneficiaries: options.payout === 'decline' ? [] : beneficiariesFor(user, premium, options.beneficiaries, { encoder: false }),
  }
}

// ── External steps ───────────────────────────────────────────────────────────
async function fetchBytes(url, ms = 15000) {
  const r = await fetch(url, { headers: { 'User-Agent': BROWSER_UA }, signal: AbortSignal.timeout(ms) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return { buf: Buffer.from(await r.arrayBuffer()), type: (r.headers.get('content-type') || 'image/jpeg').split(';')[0] }
}

function frameFromFile(file, outFile, at = 1) {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-q:v', '3', outFile], { timeout: 30000 })
    p.on('close', (code) => resolve(code === 0 && fs.existsSync(outFile) ? outFile : null))
    p.on('error', () => resolve(null))
  })
}

// Thumbnail bytes: the source's own cover for regular videos and for Instagram /
// TikTok (portrait already); a frame from the file for YouTube Shorts (their
// thumbnails are 16:9) or when the cover cannot be fetched. `keptCover` = the
// importer's kept cover image (import-covers), tried first: the cover links of
// those platforms are signed and die.
async function thumbnailBytes(source, file, isShort, workDir, keptCover) {
  if (source.platform !== 'youtube' && keptCover) {
    const kept = await keptCover(source.sourceId).catch(() => null)
    if (kept?.buf?.length > 2000) return kept
  }
  const tryUrls = []
  if (source.platform === 'youtube') {
    if (!isShort) for (const n of ['maxresdefault', 'sddefault', 'hqdefault']) tryUrls.push(`https://i.ytimg.com/vi/${source.sourceId}/${n}.jpg`)
  } else if (source.thumbUrl) {
    tryUrls.push(source.thumbUrl)
  }
  for (const u of tryUrls) {
    try {
      const got = await fetchBytes(u)
      if (got.buf.length > 2000) return got
    } catch { /* next */ }
  }
  const out = await frameFromFile(file, path.join(workDir, 'thumb.jpg'))
  return out ? { buf: fs.readFileSync(out), type: 'image/jpeg' } : null
}

async function mintUploadToken(user, isShort) {
  const r = await fetch(`${EMBED_BASE}/uploads/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': EMBED_API_KEY },
    body: JSON.stringify({ owner: user, frontend_app: '3speak-tv', short: isShort, gated: false, defer_encode: false }),
    signal: AbortSignal.timeout(20000),
  })
  const d = await r.json().catch(() => ({}))
  // ⏳ Over the free plan's daily video / Short limit (embed API, behind its own
  // flag): final for this item, recorded as `daily_upload_limit` so the batch
  // status can say so in the creator's language (src/page/ImportBatch.jsx).
  if (r.status === 429 && d.code === 'daily_upload_limit') {
    const nextAt = Date.parse(d.next_at)
    throw Object.assign(new Error(`upload token: daily upload limit reached (${d.used ?? '?'} of ${d.limit ?? '?'})`), {
      code: 'daily_upload_limit', nextAt: Number.isFinite(nextAt) ? nextAt : null,
    })
  }
  if (!r.ok || !d.token) throw new Error(`upload token: HTTP ${r.status} ${d.error || ''}`.trim())
  return d
}

/**
 * The checker's GET /publish-quota answer: may `user` publish a `kind` at `at`
 * (ms)? null when unreadable (fail open: not deployed yet, down).
 */
async function publishQuota(user, kind, at) {
  try {
    const q = new URLSearchParams({ kind, at: new Date(at).toISOString() })
    const r = await fetch(`${CHECKER_BASE}/publish-quota/${encodeURIComponent(user)}?${q}`, { signal: AbortSignal.timeout(10000) })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

/**
 * ⏳ The kinds a source may turn out to be: longer than a Short it can only be a
 * regular video; a shorter (or unmeasured) one may be either until downloaded.
 */
const kindsOf = (source) => ((Number(source?.duration) || 0) > SHORTS_MAX_DURATION_SEC ? ['video'] : ['video', 'short'])

/**
 * ⏳ The earliest time (ms) one of these answers (one per kind the source may
 * be, asked for the same time) lets a publish go out, or null = at the time
 * asked for (a kind is free then, exempt, limits off, quota unknown). Taken
 * without a next free time: looks again in QUOTA_RECHECK_MS.
 */
function publishWaitUntil(answers, now = Date.now()) {
  const list = Array.isArray(answers) ? answers : [answers]
  if (!list.length) return null
  const waits = []
  for (const q of list) {
    if (!q || q.success === false || q.enabled !== true || q.exempt || q.allowed !== false) return null
    const at = Date.parse(q.next_free_at)
    waits.push(Number.isFinite(at) ? at : now + QUOTA_RECHECK_MS)
  }
  return Math.min(...waits)
}

/**
 * ⏳ The time to schedule a `kind` on: `slot` (ms) when it is free, else the
 * checker's next free time (a little past it). Fail open: unreadable = `slot`.
 */
async function freePublishSlot(user, kind, slot) {
  const at = publishWaitUntil([await publishQuota(user, kind, slot)], slot)
  return at && at > slot ? at + QUOTA_SLACK_MS : slot
}

/** The embed service's GET /uploads/quota answer for `user`, or null (unreadable: fail open). */
async function embedQuota(user) {
  try {
    const r = await fetch(`${EMBED_BASE}/uploads/quota?owner=${encodeURIComponent(user)}`, {
      headers: { 'X-API-Key': EMBED_API_KEY },
      signal: AbortSignal.timeout(10000),
    })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

/**
 * ⏳ When the embed service will take this source again (ms), or null = now
 * (room left, exempt, limits off, quota unknown). Free Hive accounts have no
 * daily upload cap any more (the embed service answers exempt, reason
 * 'publish_limit'), so this only still holds anything back on an embed service
 * that keeps the old cap: there the batch would otherwise download for
 * nothing. A source that may be either kind only waits when both are used up
 * (a wrong guess is caught by the upload token's own 429, see processItem).
 */
function quotaWaitUntil(quota, source, now = Date.now()) {
  if (!quota || quota.enabled !== true || quota.exempt) return null
  const kinds = kindsOf(source)
  const waits = []
  for (const kind of kinds) {
    const q = quota[kind]
    if (!q || q.limit == null || !(Number(q.remaining) <= 0)) return null
    const at = Date.parse(q.next_at)
    waits.push(Number.isFinite(at) ? at : now + QUOTA_RECHECK_MS)
  }
  const at = Math.min(...waits)
  return at > now ? at : null
}

/**
 * Puts an item back in the queue until `at` (ms): `waitUntil` is what the page
 * shows (the next free publish time), `recheckAt` when the runner looks again:
 * within the hour, and `lead` ms before `at` at the latest (the just-in-time
 * download ahead of a publish time).
 */
function holdItem(it, at, now = Date.now(), { lead = 0 } = {}) {
  const until = Math.max(at || now + QUOTA_RECHECK_MS, now) + QUOTA_SLACK_MS
  Object.assign(it, {
    status: 'queued', progress: 0, jobId: null, error: null,
    waitUntil: new Date(until).toISOString(),
    recheckAt: new Date(Math.max(now, Math.min(until - lead, now + QUOTA_RECHECK_MS))).toISOString(),
  })
  return it
}
const isHeld = (it, now = Date.now()) => Date.parse(it.recheckAt) > now

function tusUpload({ file, token, user, isShort, duration, onProgress }) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(file).size
    let embedUrl = ''
    const upload = new tus.Upload(fs.createReadStream(file), {
      endpoint: `${EMBED_BASE}/uploads`,
      uploadSize: size,
      chunkSize: 8 * 1024 * 1024,
      retryDelays: [0, 3000, 5000, 10000, 20000, 30000, 60000],
      headers: { Authorization: `Bearer ${token}` },
      metadata: {
        filename: path.basename(file),
        filetype: 'video/mp4',
        frontend_app: '3speak-tv',
        owner: user,
        short: isShort ? 'true' : 'false',
        duration: String(Math.round(duration || 0)),
      },
      onAfterResponse(_req, res) {
        const u = res.getHeader('X-Embed-URL')
        if (u) embedUrl = u
      },
      onProgress(sent, total) { if (total) onProgress(sent / total) },
      onError: reject,
      onSuccess: () => resolve(embedUrl),
    })
    upload.start()
  })
}

// The audio service's upload (src/utils/audioUpload.js uploadAudioTo3Speak), from
// the server: the file streamed as multipart, never read into memory whole (a
// three-hour episode is a few hundred MB). → { permlink, playUrl }
//
// `uploadSource: 'rss_import'` marks a podcast episode imported from the creator's
// RSS feed (the batch import and the automatic import, processAudioItem below):
// sent as X-Upload-Source, it keeps those out of the free plan's daily audio
// limit (the audio service honours it only together with its private import
// key). Never set for anything else: an automation's narrate_post / post_audio
// is an ordinary upload and counts.
const UPLOAD_SOURCES = new Set(['rss_import'])
async function uploadAudio({ file, user, title, duration, format, mime, category = 'podcast', onProgress, uploadSource = null }) {
  const boundary = `----3speak-${crypto.randomBytes(12).toString('hex')}`
  const field = (name, value) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
  const head = Buffer.from([
    field('duration', String(Math.max(0, Math.round(duration || 0)))),
    field('format', format),
    field('title', String(title || '').replace(/[\r\n]+/g, ' ')),
    field('category', AUDIO_TYPES.has(category) ? category : 'podcast'),
    `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="recording.${format}"\r\nContent-Type: ${mime}\r\n\r\n`,
  ].join(''))
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  const size = fs.statSync(file).size
  async function* parts() {
    yield head
    let sent = 0
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 1024 * 1024 })) {
      sent += chunk.length
      onProgress?.(sent / size)
      yield chunk
    }
    yield tail
  }
  const r = await fetch(`${AUDIO_API_URL}/api/audio/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`, 'X-API-Key': AUDIO_API_KEY, 'X-User': user,
      ...(UPLOAD_SOURCES.has(uploadSource) ? { 'X-Upload-Source': uploadSource } : {}),
    },
    body: Readable.from(parts()),
    duplex: 'half',
    signal: AbortSignal.timeout(30 * 60 * 1000),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.permlink || !d.playUrl) {
    // ⏳ The free plan's audio limits: not "busy", so never retried as such.
    // Busy or down (other 429s, 5xx): worth another go later; anything else it refused.
    const limit = (r.status === 429 && d.code === 'daily_audio_limit') || (r.status === 413 && d.code === 'audio_too_long') ? d.code : null
    const code = limit || (r.status === 429 || r.status >= 500 ? 'audio_service' : 'audio_rejected')
    throw Object.assign(new Error(`audio upload: HTTP ${r.status} ${d.error || d.message || ''}`.trim()), { code })
  }
  return { permlink: d.permlink, playUrl: String(d.playUrl).replace(/^http:/, 'https:') }
}

// The audio row's cover (what audio tiles and players show), set like the audio
// uploader does (AudioUploadModal pushAudioThumb): the checker's PUT
// /video/thumbnail also covers embed-audio. Never fails the import.
// `signVideoOwner` (deps): the owner's proof the checker wants for it
// (server/video-owner-proof.cjs); the owner started the batch from a verified session.
async function setAudioThumbnail(owner, audioPermlink, thumbnail, signVideoOwner) {
  if (!thumbnail || !CHECKER_API_KEY) return false
  try {
    let ownerProof = null
    try { ownerProof = signVideoOwner ? signVideoOwner({ action: 'thumbnail', owner, permlink: audioPermlink }) : null } catch { ownerProof = null }
    const r = await fetch(`${CHECKER_BASE}/video/thumbnail`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHECKER_API_KEY}` },
      body: JSON.stringify({ owner, permlink: audioPermlink, thumbnail, ...(ownerProof ? { ownerProof } : {}) }),
      signal: AbortSignal.timeout(15000),
    })
    return r.ok
  } catch { return false }
}

// When the embed service deferred the encode anyway, commission it now.
async function commissionEncode(tokenInfo) {
  if (!(tokenInfo.defer_encode === true && tokenInfo.finalize_token && tokenInfo.permlink)) return
  for (const wait of [0, 1000, 2000, 3000, 5000, 8000, 12000]) {
    if (wait) await sleep(wait)
    const r = await fetch(`${EMBED_BASE}/video/${encodeURIComponent(tokenInfo.permlink)}/encode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenInfo.finalize_token}` },
      body: JSON.stringify({ gated: false }),
      signal: AbortSignal.timeout(15000),
    })
    if (r.ok) return
    const d = await r.json().catch(() => ({}))
    if (r.status !== 409 || !['not_awaiting_encode', 'not_pinned'].includes(d.code)) throw new Error(`encode: HTTP ${r.status} ${d.error || ''}`.trim())
  }
  throw new Error('encode: the upload never became ready')
}

// The newest @peak.snaps container: the parent every 3Speak Short replies to.
async function snapsContainer() {
  for (const node of HIVE_NODES) {
    try {
      const r = await fetch(node, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'bridge.get_account_posts', params: { sort: 'posts', account: 'peak.snaps', limit: 1 } }),
        signal: AbortSignal.timeout(8000),
      })
      const post = (await r.json())?.result?.[0]
      if (post?.author && post?.permlink) return { author: post.author, permlink: post.permlink }
    } catch { /* next node */ }
  }
  throw new Error('could not find the Shorts container (@peak.snaps)')
}

// The owner's proof for a scheduled-post write (see server/scheduled-post-proof.cjs),
// signed just before the write: the checker allows 5 minutes. `sign` is the
// deps.signScheduledPost the API passes in. Without one, or when it fails, the
// write goes unsigned, which the checker still takes while
// SCHEDULED_POSTS_REQUIRE_SIGNATURE is off (and refuses with 401 after).
function scheduledPostProof(sign, fields) {
  if (typeof sign !== 'function') return {}
  try {
    const proof = sign(fields)
    if (proof && proof.signature && proof.timestamp) return { signature: proof.signature, timestamp: proof.timestamp }
  } catch (e) {
    console.warn(`[import-batch] could not sign the ${fields.action} of @${fields.owner}/${fields.permlink}: ${e.message}`)
  }
  return {}
}

async function scheduleOnChecker(doc, sign) {
  const proof = scheduledPostProof(sign, { action: 'create', owner: doc.owner, permlink: doc.permlink, scheduledOn: doc.scheduledOn })
  const r = await fetch(`${CHECKER_BASE}/scheduled-posts/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHECKER_API_KEY}` },
    body: JSON.stringify({ ...doc, ...proof }),
    signal: AbortSignal.timeout(20000),
  })
  const d = await r.json().catch(() => ({}))
  // ⏳ The time is taken (the free plan's daily publish limit): the caller picks
  // the checker's next free time and tries again.
  if (r.status === 429 && d.code === 'daily_publish_limit') {
    const nextAt = Date.parse(d.next_free_at)
    throw Object.assign(new Error(`schedule: daily publish limit (${d.kind || '?'}, ${d.limit ?? '?'} per 24 h)`), {
      code: 'daily_publish_limit', nextAt: Number.isFinite(nextAt) ? nextAt : null,
    })
  }
  if (!r.ok) throw new Error(`schedule: HTTP ${r.status} ${d.error || ''}`.trim())
  return d
}

/**
 * ⏳ Schedules `doc` at `slot` (ms) or, when the checker refuses that time over
 * the daily publish limit, on the next free time it names, up to
 * PUBLISH_LIMIT_ATTEMPTS times. Resolves the time it went on.
 */
async function scheduleOnFreeTime(doc, slot, sign) {
  let at = slot
  for (let attempt = 1; ; attempt++) {
    try {
      await scheduleOnChecker({ ...doc, scheduledOn: new Date(at).toISOString() }, sign)
      return at
    } catch (e) {
      if (e.code !== 'daily_publish_limit' || !e.nextAt || attempt >= PUBLISH_LIMIT_ATTEMPTS) throw e
      at = Math.max(at, e.nextAt + QUOTA_SLACK_MS)
    }
  }
}

async function cancelOnChecker(owner, permlink, sign) {
  const proof = scheduledPostProof(sign, { action: 'cancel', owner, permlink })
  const r = await fetch(`${CHECKER_BASE}/scheduled-posts/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHECKER_API_KEY}` },
    body: JSON.stringify({ owner, permlink, ...proof }),
    signal: AbortSignal.timeout(15000),
  })
  return r.ok
}

// What the checker currently says about the user's scheduled posts, by permlink.
// The list is the owner's own: the checker reads it with their session vouch,
// `vouch(user)` → { signature, timestamp } | null (deps.sessionVouch).
async function checkerStatuses(user, vouch) {
  try {
    const v = vouch ? vouch(user) : null
    const headers = v ? { 'X-Points-User': user, 'X-Points-Signature': v.signature, 'X-Points-Timestamp': String(v.timestamp) } : {}
    const r = await fetch(`${CHECKER_BASE}/scheduled-posts/${encodeURIComponent(user)}?limit=100`, { headers, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return {}
    const d = await r.json()
    return Object.fromEntries((d.scheduled_posts || []).map((p) => [p.permlink, { status: p.status, lastError: p.lastError || null, postedAt: p.postedAt || null }]))
  } catch { return {} }
}

// ── Mount ────────────────────────────────────────────────────────────────────
/**
 * deps (from youtube-import.cjs / index.cjs):
 *   auth(req,res) → user | null, mw (limiter array),
 *   resolveSource(user, item) → source spec (ownership checked) | throws {status,message},
 *   startDownload(user, spec) → job, getJob(id) → job, removeJob(job),
 *   canStartDownload(source) → bool, startsToday(user) → number, maxPerDay,
 *   isPremium(user), recordImport(user, sourceId, permlink) → Promise,
 *   knownImports(user) → { imported: {sourceId: permlink}, inBatch: {sourceId: …} },
 *   uploadImage(buf, type) → url, hasPostingGrant(user) → bool,
 *   signScheduledPost({ action, owner, permlink, scheduledOn? }) → { signature, timestamp } | null,
 *   alert({title, color, user, platform, videoId, url, code, message, fields}),
 *   coverFor(sourceId) → { buf, type } | null (kept cover image)
 *   sessionVouch(user) → { signature, timestamp } | null: the day-long session vouch
 *     for the signed-in owner, to read their scheduled posts on the checker
 */
function mountImportBatch(app, deps) {
  const { auth, mw } = deps
  const ready = load().then(() => {
    // A restart loses the in-memory download jobs: anything mid-way starts over.
    for (const b of store.batches) {
      let touched = false
      for (const it of b.items) {
        if (['downloading', 'uploading', 'scheduling'].includes(it.status)) {
          it.status = 'queued'; it.progress = 0; it.jobId = null; touched = true
        }
      }
      if (touched) save(b)
    }
    return true
  }).catch((e) => {
    console.error(`[import-batch] could not load batches, batch import is OFF until a restart: ${e.message}`)
    return false
  })

  const publicBatch = (b, live = {}) => ({
    id: b.id,
    createdAt: b.createdAt,
    ...(b.auto ? { auto: true } : {}),
    options: { community: b.options.community, payout: b.options.payout, nsfw: b.options.nsfw, ads: b.options.ads, rolls: b.options.rolls !== false, reusable: b.options.reusable !== false, reblog: b.options.reblog === true },
    items: b.items.map((it) => {
      const c = it.permlink ? live[it.permlink] : null
      const status = it.status === 'scheduled' && c?.status === 'posted' ? 'posted'
        : it.status === 'scheduled' && c?.status === 'failed' ? 'publish_failed'
          : it.status
      return {
        sourceId: it.source.sourceId,
        platform: it.source.platform,
        title: it.source.title,
        thumbnail: it.thumbnailUrl || it.source.thumbnail || '',
        status,
        progress: Math.round(it.progress || 0),
        error: it.error || c?.lastError || null,
        // A failure's cause, for the few the page words itself (the daily limits)
        ...(it.status === 'failed' && it.errorCode ? { errorCode: it.errorCode } : {}),
        isShort: it.isShort ?? null,
        // ⏳ Waiting for the free plan's next upload (server time, ISO).
        ...(it.status === 'queued' && it.waitUntil ? { waitUntil: it.waitUntil } : {}),
        permlink: it.permlink || null,
        scheduledOn: it.scheduledOn || null,
      }
    }),
  })

  // ── Runner: one item at a time, all users, spaced out ──────────────────────
  let running = false
  async function runner() {
    if (running) return
    running = true
    try {
      for (;;) {
        const waiting = store.batches.flatMap((b) => b.items.map((it) => ({ b, it }))).filter(({ it }) => it.status === 'queued')
        if (!waiting.length) return
        // Items that can start now go first, so a paused (proxied) one does not
        // hold up everyone else's.
        const now = Date.now()
        const ready = waiting.filter(({ b, it }) => !isHeld(it, now) && lastSlotOf(b.user) - now <= PREP_AHEAD_MS)
        const next = ready.find(({ it }) => deps.canStartDownload(it.source)) || ready[0]
        if (!next) { await sleep(60 * 1000); continue } // everyone's next post is still far off
        // ⏳ A free account whose next free publish time is still far off: wait,
        // do not download long before it.
        if (await holdForQuota(next.b, next.it)) continue
        while (!deps.canStartDownload(next.it.source)) await sleep(15000)
        await processItem(next.b, next.it)
        await sleep(ITEM_GAP_MS[0] + crypto.randomInt(ITEM_GAP_MS[1] - ITEM_GAP_MS[0]))
      }
    } finally {
      running = false
    }
  }
  const kick = () => { runner().catch((e) => console.error('[import-batch] runner:', e.message)) }

  const fail = (b, it, code, message) => {
    it.status = 'failed'; it.errorCode = code; it.error = String(message || '').slice(0, 300)
    save(b)
    console.warn(`[import-batch] @${b.user} ${it.source.sourceId} failed (${code}): ${it.error}`)
    deps.alert({
      title: `Batch import failed (${it.source.platform})`, color: 0xe53935, user: b.user, platform: it.source.platform,
      videoId: it.source.sourceId, url: it.source.sourceUrl, code, message: it.error, fields: [{ name: 'Batch', value: b.id }],
    })
  }

  // ⏳ True when the item has to wait (it is held then): its next free publish
  // time (the checker, for each kind it may turn out to be, at the slot it
  // would get) is more than PREP_AHEAD_MS away, or an embed service that still
  // caps uploads has none left. Podcast episodes are not limited.
  async function holdForQuota(b, it) {
    if (it.source.platform === 'rss') return false
    const now = Date.now()
    const slot = nextSlotOf(b.user, now)
    const answers = await Promise.all(kindsOf(it.source).map((kind) => publishQuota(b.user, kind, slot)))
    const freeAt = publishWaitUntil(answers, now)
    const publishAt = freeAt && freeAt - now > PREP_AHEAD_MS ? freeAt : null
    const uploadAt = quotaWaitUntil(await embedQuota(b.user), it.source, now)
    if (!publishAt && !uploadAt) {
      if (it.waitUntil || it.recheckAt) { delete it.waitUntil; delete it.recheckAt; save(b) }
      return false
    }
    if (publishAt && publishAt >= (uploadAt || 0)) holdItem(it, publishAt, now, { lead: PREP_AHEAD_MS })
    else holdItem(it, uploadAt, now)
    save(b)
    console.log(`[import-batch] @${b.user} ${it.source.sourceId} waits for the free plan's next ${publishAt ? 'publish' : 'upload'} (${it.waitUntil})`)
    return true
  }

  async function processItem(b, it) {
    const { user } = b
    // 1. Download through the importer's own jobs.
    it.status = 'downloading'; it.progress = 0; it.error = null; it.startedAt = new Date().toISOString(); save(b)
    let job
    try {
      job = await deps.startDownload(user, it.source)
    } catch (e) { return fail(b, it, 'download_failed', e.message) }
    it.jobId = job.id
    while (['queued', 'downloading'].includes(job.status)) {
      await sleep(3000)
      it.progress = (job.progress || 0) * 0.5
    }
    if (job.status === 'cancelled' || it.status === 'cancelled') { deps.removeJob(job); return }
    if (job.status !== 'done' || !job.file) {
      const err = job.error || 'download failed'
      deps.removeJob(job)
      return fail(b, it, job.errorCode || 'download_failed', err)
    }
    if (it.source.platform === 'rss') return processAudioItem(b, it, job)
    const media = job.media || {}
    const isShort = media.height > media.width && (media.duration || it.source.duration || 0) > 0
      && (media.duration || it.source.duration) <= SHORTS_MAX_DURATION_SEC
    it.isShort = isShort
    const workDir = path.dirname(job.file)

    try {
      it.status = 'uploading'; it.progress = 50; save(b)
      // 2. The upload token first: over the free plan's daily limit it is refused,
      // and then nothing else (thumbnail) should have been uploaded yet.
      const tokenInfo = await mintUploadToken(user, isShort)

      // 3. Thumbnail (non-fatal, like in the studio).
      let thumbnailUrl = null
      try {
        const t = await thumbnailBytes(it.source, job.file, isShort, workDir, deps.coverFor)
        if (t) thumbnailUrl = await deps.uploadImage(t.buf, t.type)
      } catch (e) { console.warn(`[import-batch] @${user} ${it.source.sourceId} thumbnail skipped: ${e.message}`) }
      it.thumbnailUrl = thumbnailUrl

      // 4. Upload to the embed service; the encode starts right away.
      const embedUrl = await tusUpload({
        file: job.file, token: tokenInfo.token, user, isShort, duration: media.duration,
        onProgress: (f) => { it.progress = 50 + f * 45 },
      }) || tokenInfo.embed_url
      if (!embedUrl || !/[?&]v=[^/]+\/[^&]+/.test(embedUrl)) throw new Error('the embed service returned no video link')
      await commissionEncode(tokenInfo)
      deps.removeJob(job)
      if (it.status === 'cancelled') return

      // 5. Build the post and give it a slot.
      it.status = 'scheduling'; it.progress = 96; it.embedUrl = embedUrl; save(b)
      if (!(await deps.hasPostingGrant(user))) throw Object.assign(new Error('@threespeak no longer has posting authority on your account'), { code: 'no_grant' })
      const premium = await deps.isPremium(user).catch(() => false)
      if (deps.enrichSource) it.source = await deps.enrichSource(it.source).catch(() => it.source)
      const permlink = permlinkFor(isShort ? it.source.description : it.source.title)
      const post = buildPost({ user, source: it.source, media, embedUrl, thumbnailUrl, options: b.options, isShort, permlink, premium })
      const parent = isShort ? await snapsContainer() : { author: '', permlink: b.options.community }
      // Spaced against ALL of this user's scheduled imports, not just this batch,
      // and ⏳ on a free publish time (the free plan's daily publish limit).
      const freeSlot = await freePublishSlot(user, isShort ? 'short' : 'video', nextSlotOf(user))
      const slot = await scheduleOnFreeTime({
        owner: user,
        permlink,
        title: post.title,
        description: post.description,
        body: post.body,
        tags: post.tags,
        jsonMetadata: post.jsonMetadata,
        beneficiaries: post.beneficiaries,
        payoutOptions: b.options.payout,
        thumbnail: thumbnailUrl,
        parentAuthor: parent.author,
        parentPermlink: parent.permlink,
        embedPermlink: post.embedPermlink,
        // "Add to my blog": the checker reblogs it once posted. Not for Shorts,
        // which are replies (nothing to put on a blog).
        reblog: !isShort && b.options.reblog === true,
      }, freeSlot, deps.signScheduledPost)
      delete it.waitUntil; delete it.recheckAt
      it.status = 'scheduled'; it.progress = 100; it.permlink = permlink; it.scheduledOn = new Date(slot).toISOString()
      save(b)
      // The importer's "already on 3Speak" record (and its duplicate check).
      await deps.recordImport(user, it.source.sourceId, permlink).catch((e) => console.warn(`[import-batch] could not record ${it.source.sourceId}: ${e.message}`))
      console.log(`[import-batch] @${user} ${it.source.sourceId} → ${permlink} (${isShort ? 'short' : 'video'}) at ${it.scheduledOn}`)
    } catch (e) {
      deps.removeJob(job)
      // ⏳ The free plan's daily limit (the quota looked free, or the source was
      // guessed to be the other kind): not a failure, the item waits its turn.
      if (e.code === 'daily_upload_limit' && it.status !== 'cancelled') {
        holdItem(it, e.nextAt)
        save(b)
        console.log(`[import-batch] @${user} ${it.source.sourceId} (${isShort ? 'short' : 'video'}) refused by the daily limit, waits until ${it.waitUntil}`)
        return
      }
      return fail(b, it, e.code || 'upload_failed', e.message)
    }
  }

  // A podcast episode, after its download: cover, audio service, audio post, slot.
  async function processAudioItem(b, it, job) {
    const { user } = b
    const media = job.media || {}
    it.isShort = false
    try {
      it.status = 'uploading'; it.progress = 50; save(b)
      // Read from the file and converted to MP3 when needed by the download
      // itself (audio-format.cjs), so this only guards against a job without it.
      const format = job.audioFormat
      if (!AUDIO_FORMATS.has(format)) {
        throw Object.assign(new Error('The episode file was not checked as audio the audio service takes'), { code: 'format' })
      }
      // The show's cover (non-fatal, like the video thumbnail).
      let thumbnailUrl = null
      try {
        if (it.source.thumbUrl) {
          const t = await fetchBytes(it.source.thumbUrl)
          if (t.buf.length > 2000 && t.type.startsWith('image/')) thumbnailUrl = await deps.uploadImage(t.buf, t.type)
        }
      } catch (e) { console.warn(`[import-batch] @${user} ${it.source.sourceId} cover skipped: ${e.message}`) }
      it.thumbnailUrl = thumbnailUrl

      const duration = Math.round(media.duration || it.source.duration || 0)
      if (deps.enrichSource) it.source = await deps.enrichSource(it.source).catch(() => it.source)
      // The post's title and kind, known before the upload: the audio row carries them too.
      const draft = buildAudioPost({ user, source: it.source, playUrl: '', thumbnailUrl, options: b.options, premium: false, duration })
      const up = await uploadAudio({
        file: job.file, user, title: draft.title, duration, format, mime: job.mime, category: draft.type,
        // An episode from the creator's own feed: not one of their daily audio uploads
        uploadSource: 'rss_import',
        onProgress: (f) => { it.progress = 50 + f * 45 },
      })
      deps.removeJob(job)
      if (it.status === 'cancelled') return
      if (thumbnailUrl && !(await setAudioThumbnail(user, up.permlink, thumbnailUrl, deps.signVideoOwner))) {
        console.warn(`[import-batch] @${user} ${it.source.sourceId} cover not set on audio ${up.permlink}`)
      }

      it.status = 'scheduling'; it.progress = 96; it.audioPermlink = up.permlink; save(b)
      if (!(await deps.hasPostingGrant(user))) throw Object.assign(new Error('@threespeak no longer has posting authority on your account'), { code: 'no_grant' })
      const premium = await deps.isPremium(user).catch(() => false)
      const permlink = permlinkFor(draft.title)
      const post = buildAudioPost({ user, source: it.source, playUrl: up.playUrl, thumbnailUrl, options: b.options, premium, duration })
      // A snap replies to the newest @peak.snaps container (they rotate every
      // 8-13 h and older ones keep taking replies, so a slot hours away is fine).
      const parent = post.snap ? await snapsContainer() : { author: '', permlink: b.options.community }
      const slot = nextSlotOf(user)
      await scheduleOnChecker({
        owner: user,
        permlink,
        scheduledOn: new Date(slot).toISOString(),
        title: post.postTitle,
        description: post.description,
        body: post.body,
        tags: post.tags,
        jsonMetadata: post.jsonMetadata,
        beneficiaries: post.beneficiaries,
        payoutOptions: b.options.payout,
        thumbnail: thumbnailUrl,
        parentAuthor: parent.author,
        parentPermlink: parent.permlink,
        // "Add to my blog" is for posts; a snap is a reply.
        reblog: !post.snap && b.options.reblog === true,
      }, deps.signScheduledPost)
      it.status = 'scheduled'; it.progress = 100; it.permlink = permlink; it.scheduledOn = new Date(slot).toISOString()
      save(b)
      await deps.recordImport(user, it.source.sourceId, permlink).catch((e) => console.warn(`[import-batch] could not record ${it.source.sourceId}: ${e.message}`))
      console.log(`[import-batch] @${user} ${it.source.sourceId} → ${permlink} (${post.type}${post.snap ? ' snap' : ''}${b.auto ? ', automatic' : ''}, audio ${up.permlink}) at ${it.scheduledOn}`)
      deps.onAudioScheduled?.(b, it)
    } catch (e) {
      deps.removeJob(job)
      return fail(b, it, e.code || 'upload_failed', e.message)
    }
  }

  // The batch form's settings, checked like Hive will: { options } | { error }.
  async function parseOptions(user, raw) {
    const o = raw || {}
    const community = String(o.community || 'hive-181335')
    if (!COMMUNITY_RE.test(community)) return { error: 'Invalid community' }
    const payout = ['default', 'powerup', 'decline'].includes(o.payout) ? o.payout : 'default'
    const extras = []
    for (const b of Array.isArray(o.beneficiaries) ? o.beneficiaries.slice(0, HIVE_MAX_BENEFICIARIES) : []) {
      const account = String(b?.account || '').toLowerCase().replace(/^@/, '')
      const weight = Math.round(Number(b?.percent) * 100)
      if (!HIVE_NAME_RE.test(account) || account === user || !(weight >= 1 && weight <= 10000)) {
        return { error: `Invalid beneficiary: ${account || '(empty)'}` }
      }
      extras.push({ account, weight })
    }
    const premium = await deps.isPremium(user).catch(() => false)
    const all = beneficiariesFor(user, premium, extras)
    if (all.length > HIVE_MAX_BENEFICIARIES) return { error: `Hive allows at most ${HIVE_MAX_BENEFICIARIES} beneficiaries` }
    if (all.reduce((sum, b) => sum + b.weight, 0) > 10000) return { error: 'Beneficiaries add up to more than 100%' }
    const options = {
      community, payout, beneficiaries: extras, nsfw: o.nsfw === true, ads: o.ads !== false,
      rolls: o.rolls !== false, reusable: o.reusable !== false, reblog: o.reblog === true,
    }
    // Podcast episodes: the kind of audio, and the post's content from each episode
    // or from the creator's own fields (same checks as the automatic import).
    if (o.audio && typeof o.audio === 'object') {
      const parsed = require('./import-auto.cjs').parseSettings(o.audio, AUDIO_TYPES)
      if (parsed.error) return { error: parsed.error }
      options.audio = parsed.settings
    }
    return { options }
  }

  /**
   * A batch from the server itself (automatic imports): already resolved sources,
   * checked options. Queued behind everyone else's items like any batch.
   */
  function enqueue(user, sources, options, meta = {}) {
    const batch = {
      id: crypto.randomBytes(8).toString('hex'),
      user,
      createdAt: new Date().toISOString(),
      options,
      ...meta,
      items: sources.map((source) => ({ source, status: 'queued', progress: 0 })),
    }
    store.batches.push(batch)
    save(batch)
    console.log(`[import-batch] @${user} batch ${batch.id}: ${sources.length} item(s)${meta.auto ? ' (automatic import)' : ''}`)
    kick()
    return publicBatch(batch)
  }

  // ── Routes ─────────────────────────────────────────────────────────────────
  app.get('/api/yt-import/batch', ...mw, async (req, res) => {
    const user = await auth(req, res); if (!user) return
    if (!(await ready)) return res.status(503).json({ error: 'Batch import is unavailable right now' })
    try {
      const mine = batchesOf(user).slice(-5).reverse()
      const live = mine.some((b) => b.items.some((it) => it.status === 'scheduled')) ? await checkerStatuses(user, deps.sessionVouch) : {}
      res.json({ max: BATCH_MAX, spacingMin: Math.round(POST_SPACING_MS / 60000), granted: await deps.hasPostingGrant(user), audio: audioBatchReady(), batches: mine.map((b) => publicBatch(b, live)) })
    } catch (e) { res.status(500).json({ error: 'Something went wrong' }); console.warn('[import-batch] list:', e.message) }
  })

  app.post('/api/yt-import/batch', ...mw, async (req, res) => {
    const user = await auth(req, res); if (!user) return
    if (!(await ready)) return res.status(503).json({ error: 'Batch import is unavailable right now' })
    try {
      if (!EMBED_API_KEY || !CHECKER_API_KEY) return res.status(503).json({ error: 'Batch import is not set up on this server' })
      const items = Array.isArray(req.body?.items) ? req.body.items : []
      if (!items.length || items.length > BATCH_MAX) return res.status(400).json({ error: `Pick 1 to ${BATCH_MAX} videos` })
      if (batchesOf(user).some((b) => b.items.some((it) => ACTIVE.has(it.status)))) {
        return res.status(409).json({ error: 'Your previous batch is still being imported. Wait for it to finish first.', errorCode: 'busy' })
      }
      if (deps.startsToday(user) + items.length > deps.maxPerDay) {
        return res.status(429).json({ error: 'This batch would go over your daily import limit', errorCode: 'daily_limit' })
      }
      if (!(await deps.hasPostingGrant(user))) {
        return res.status(403).json({ error: 'Allow 3Speak to publish for you first', errorCode: 'no_grant' })
      }

      // One-time form.
      const parsed = await parseOptions(user, req.body?.options)
      if (parsed.error) return res.status(400).json({ error: parsed.error })
      const { options } = parsed

      // Every video is resolved and ownership-checked now, not later.
      const sources = []
      for (const item of items) {
        try {
          const src = await deps.resolveSource(user, item)
          if (sources.some((s) => s.sourceId === src.sourceId)) continue
          sources.push(src)
        } catch (e) {
          return res.status(e.status || 400).json({ error: e.message || 'A video could not be checked', errorCode: e.code || 'bad_item' })
        }
      }
      if (sources.some((s) => s.platform === 'rss') && !audioBatchReady()) {
        return res.status(503).json({ error: 'Podcast episodes cannot be batch imported on this server yet', errorCode: 'audio_unavailable' })
      }
      // Never post the same video twice from a batch. The page already greys these
      // out; this is the check that holds. A failed read does not block a batch.
      const known = await deps.knownImports(user).catch(() => null)
      const dup = known && sources.find((s) => known.imported[s.sourceId] || known.inBatch[s.sourceId])
      if (dup) {
        return res.status(409).json({
          error: `"${dup.title || dup.sourceId}" is already on 3Speak or waiting in a batch`,
          errorCode: 'already_imported',
          sourceId: dup.sourceId,
        })
      }

      const batch = {
        id: crypto.randomBytes(8).toString('hex'),
        user,
        createdAt: new Date().toISOString(),
        options,
        items: sources.map((source) => ({ source, status: 'queued', progress: 0 })),
      }
      store.batches.push(batch)
      // Only the working copy is trimmed; Mongo keeps every batch.
      const cutoff = Date.now() - 30 * 24 * 3600 * 1000
      const keep = store.batches.filter((b) => b.items.some((it) => ACTIVE.has(it.status) || it.status === 'scheduled') || Date.parse(b.createdAt) > cutoff)
      store.batches.splice(0, store.batches.length, ...keep)
      save(batch)
      console.log(`[import-batch] @${user} batch ${batch.id}: ${sources.length} videos (${payout}, ${community})`)
      kick()
      res.json(publicBatch(batch))
    } catch (e) {
      console.warn('[import-batch] create:', e.message)
      res.status(500).json({ error: 'Something went wrong' })
    }
  })

  // Stop what has not been published yet: queued/running items, and scheduled
  // posts that the checker has not broadcast.
  app.post('/api/yt-import/batch/:id/cancel', ...mw, async (req, res) => {
    const user = await auth(req, res); if (!user) return
    if (!(await ready)) return res.status(503).json({ error: 'Batch import is unavailable right now' })
    const b = batchesOf(user).find((x) => x.id === req.params.id)
    if (!b) return res.status(404).json({ error: 'Batch not found' })
    for (const it of b.items) {
      if (ACTIVE.has(it.status)) {
        if (it.jobId) { const j = deps.getJob(it.jobId); if (j) { j.status = 'cancelled'; deps.removeJob(j) } }
        it.status = 'cancelled'
      } else if (it.status === 'scheduled' && it.permlink) {
        if (await cancelOnChecker(user, it.permlink, deps.signScheduledPost).catch(() => false)) it.status = 'cancelled'
      }
    }
    save(b)
    res.json(publicBatch(b, await checkerStatuses(user, deps.sessionVouch)))
  })

  /**
   * How the newest batch item for this source ended up: { status, errorCode } or
   * null (none). The automatic import reads it to retry a failure that may pass.
   */
  function outcomeOf(user, sourceId) {
    for (let i = store.batches.length - 1; i >= 0; i -= 1) {
      const b = store.batches[i]
      if (b.user !== user) continue
      const it = b.items.find((x) => x.source.sourceId === sourceId)
      if (it) return { status: it.status, errorCode: it.errorCode || null }
    }
    return null
  }

  ready.then((ok) => { if (ok) kick() })
  return { ready, enqueue, parseOptions, outcomeOf }
}

/**
 * A user's videos that a batch still has to publish: source id → { status,
 * scheduledOn }. A scheduled item counts until a few minutes past its slot; after
 * that the post is (or failed to be) on Hive, which the caller reads itself.
 */
function batchSourcesFor(user) {
  const out = {}
  const now = Date.now()
  for (const b of store.batches) {
    if (b.user !== user) continue
    for (const it of b.items) {
      const pending = ACTIVE.has(it.status)
        || (it.status === 'scheduled' && Date.parse(it.scheduledOn) > now - 5 * 60 * 1000)
      if (pending) out[it.source.sourceId] = { status: it.status, scheduledOn: it.scheduledOn || null }
    }
  }
  return out
}

module.exports = { mountImportBatch, checkerStatuses, batchSourcesFor, embedQuota, quotaWaitUntil, publishQuota, publishWaitUntil, freePublishSlot, scheduleOnFreeTime, holdItem, isHeld, buildPost, buildAudioPost, renderTemplate, renderText, uploadAudio, setAudioThumbnail, audioBatchReady, AUDIO_TYPES, beneficiariesFor, tagsFor, permlinkFor, scheduleOnChecker, cancelOnChecker, mintUploadToken, tusUpload, commissionEncode, snapsContainer }
