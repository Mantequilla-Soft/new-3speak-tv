const path = require('path')
// ipfs.3speak.tv publishes an unroutable AAAA (200::/7); Node 18's fetch would
// wait out a 10s connect timeout on it instead of trying IPv4. See og-server.cjs.
require('dns').setDefaultResultOrder('ipv4first')
require('dotenv').config({ path: path.join(__dirname, '.env') })
const express = require('express')
const cors = require('cors')
const cookieParser = require('cookie-parser')
const rateLimit = require('express-rate-limit')
const helmet = require('helmet')
const crypto = require('crypto')
const { Client, PrivateKey, PublicKey, Signature, cryptoUtils } = require('@hiveio/dhive')

// ButrAuth SDK is ESM-only — load via dynamic import at startup.
let butr = null
// Same for the incubation client, and it is NOT optional to do it this way:
// this file is CJS and runs under /usr/bin/node v18, which cannot require() an
// ES module at all (ERR_REQUIRE_ESM). A plain require would not fail on the
// first incubation request, it would refuse to start the whole API.
let inc = null
// The warm-up backend (the SDK's proxy with 3Speak's goals), built at startup.
let warmupHandler = null
async function initButrAuth() {
  const { ButrAuthClient } = await import('@mantequilla-soft/butrauth-client')
  butr = new ButrAuthClient({
    baseUrl: MANTEAUTH_URL,
    clientId: MANTEAUTH_CLIENT_ID,
    clientSecret: MANTEAUTH_CLIENT_SECRET
  })
  console.log('[INFO] ButrAuth SDK initialised')

  const { IncubationClient, WarmupGoals, createWarmupHandler } = await import('@mantequilla-soft/incubation-client')
  inc = new IncubationClient({
    baseUrl: INCUBATION_URL,
    // Only used for the app-asserted Hive actor: a wallet login holds no
    // ButrAuth token, so the app vouches for them with the same credentials it
    // already uses to broadcast on their behalf.
    clientId: MANTEAUTH_CLIENT_ID,
    clientSecret: MANTEAUTH_CLIENT_SECRET,
    timeoutMs: 15000
  })
  warmupHandler = require('./warmup.cjs').createWarmupBackend(
    { WarmupGoals, createWarmupHandler },
    { inc, butr, getSession: resolveButrSession, getHiveUser: resolveDelegatedSignUser }
  )
  console.log('[INFO] Incubation SDK initialised')
}

const app = express()
const PORT = process.env.SERVER_PORT || 4020

const POSTING_WIF = process.env.THREESPEAK_POSTING_WIF
const HIVE_ACCOUNT = process.env.THREESPEAK_HIVE_ACCOUNT || 'badadib'
// Share of ad revenue split between the creator and the community they posted in.
// MUST match AD_CREATOR_POOL_PCT on the checker: this endpoint signs the message the
// checker verifies, so a disagreement would produce signatures it rejects.
const AD_CREATOR_POOL_PCT = Number(process.env.AD_CREATOR_POOL_PCT) || 50
// Must equal AD_DEFAULT_COMMUNITY_PCT on the checker. Both sides build the signed
// message, so a disagreement here signs one split and stores another.
// 🚨 Zero on purpose: sharing ad income with a community is opt IN. This was 25,
// which quietly donated half of every creator's share for them. Changing it on one
// side only would sign one split and store another, so the checker and BOTH API
// servers move together or not at all.
const AD_DEFAULT_COMMUNITY_PCT = Number.isInteger(Number(process.env.AD_DEFAULT_COMMUNITY_PCT))
  ? Number(process.env.AD_DEFAULT_COMMUNITY_PCT)
  : 0
// Shared app key (same one the embed TUS upload uses) — authenticates wallet
// logins (Keychain/HiveAuth/PeakVault/Ledger) on the post-creation path, which
// can't present a token/cookie. Same trust level the upload pipeline already
// relies on; the path is narrowed to post ops only (see /api/broadcast).
const EMBED_API_KEY = process.env.EMBED_API_KEY || ''
const MANTEAUTH_CLIENT_ID = process.env.MANTEAUTH_CLIENT_ID || 'threespeak'
const MANTEAUTH_CLIENT_SECRET = process.env.MANTEAUTH_CLIENT_SECRET
const MANTEAUTH_URL = process.env.MANTEAUTH_URL || 'https://auth.okinoko.io'

// Secret for signing 3speak's own wallet session tokens + SIWH login challenges.
// Prefer a dedicated env var; otherwise derive a stable, domain-separated key
// from the ButrAuth client secret so this works with no new config. Empty (no
// secret at all) → wallet sessions are disabled and the app-key path stays.
const SESSION_SIGNING_SECRET = process.env.SESSION_SIGNING_SECRET
  || (MANTEAUTH_CLIENT_SECRET
    ? crypto.createHash('sha256').update('3speak-wallet-session|' + MANTEAUTH_CLIENT_SECRET).digest('hex')
    : '')

// Legacy app-key auth on /api/broadcast: the PUBLIC app key + a CLAIMED
// username, so anyone holding the key could act as any account that granted
// @threespeak. OFF unless ALLOW_APPKEY_AUTH=1 is set on purpose (a rollback
// switch for broadcasting only). It no longer turns itself on when the wallet
// session secret is missing: a lost secret now means "wallet logins sign in
// again", never "anyone can act as anyone". The delegated signers (OpenPods,
// Snapie chat, ad signatures) never take the app key, whatever this says.
const ALLOW_APPKEY_AUTH = process.env.ALLOW_APPKEY_AUTH === '1'
if (ALLOW_APPKEY_AUTH) {
  console.warn('[appkey-auth] ALLOW_APPKEY_AUTH=1: /api/broadcast accepts the public app key + a claimed username')
}

// Allowed origins for CORS — only the trusted 3speak frontends
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://3speak.tv,https://3speak.okinoko.io,http://localhost:5173')
  .split(',').map(s => s.trim()).filter(Boolean)

// Hive client
const client = new Client(['https://api.hive.blog', 'https://api.deathwing.me'], {
  timeout: 4000,
  failoverThreshold: 3
})

app.disable('x-powered-by')
app.set('trust proxy', 1)

app.use(helmet({
  contentSecurityPolicy: false, // Set on the frontend, not the API
}))

app.use(cors({
  origin: (origin, cb) => {
    // Allow no-origin (server-to-server, curl) AND whitelisted origins
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true)
    // Refused here, before any route runs (a 403 from the error handler).
    cb(Object.assign(new Error('CORS: origin not allowed'), { status: 403 }))
  },
  credentials: true
}))

// Community translation editor (/translate in the app). Mounted BEFORE the global
// JSON parser because its saves may be up to 256kb and that parser stops at 100kb;
// it parses its own bodies and cookies. Identity comes from resolveProvenViewer
// (ButrAuth / SIWH wallet session / verified HiveSigner token), NEVER the legacy
// app-key path. See server/i18n-editor.cjs for the full security model.
app.use('/api/i18n', require('./i18n-editor.cjs').createI18nRouter({
  resolveUser: (req, res) => resolveProvenViewer(req, res),
  allowedOrigins: ALLOWED_ORIGINS
}))

app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

// === Rate limits ===
const baseLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' }
})
const exchangeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' }
})
// Incubation writes are cheap (a Mongo insert, no chain broadcast) so this sits
// above the broadcast budget, but it is still a write path on someone else's
// service and should not be a free firehose.
const incubationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' }
})
const broadcastLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' }
})

// Verify a ButrAuth access token locally via the SDK. Returns claims on
// success or null on any failure (bad signature, expired, wrong client, etc).
async function verifyManteAuthToken(token) {
  if (!butr) return null
  try {
    const claims = await butr.verifyAccessToken(token)

    // The PUBLISHED SDK (0.2.0) predates incubation and does not copy these two
    // claims into what it returns, so every caller saw `incubation: undefined`
    // and concluded the session belonged to a Hive account — which turned every
    // incubating write into "this account is on Hive, publish to the chain".
    //
    // Read them off the SAME token, and only AFTER verifyAccessToken has
    // resolved: that call is what proves the signature, expiry, issuer and
    // audience. Decoding beforehand would be trusting unverified input;
    // decoding after it means the payload is exactly what butrauth signed.
    //
    // Delete this once the published SDK carries the fields.
    if (claims && claims.incubation === undefined) {
      try {
        const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
        claims.incubation = !!payload.incubation
        claims.handle = payload.handle || null
      } catch {
        claims.incubation = false
        claims.handle = null
      }
    }
    return claims
  } catch {
    return null
  }
}

// === Session cookies (3speak's own session, not ManteAuth's) ===
const SESSION_COOKIE_NAME = 'threespeak_session'
const PKCE_COOKIE_NAME = 'manteauth_pkce'
const SESSION_TTL_MS = 60 * 60 * 1000 // 1 hour, matches access token

function setSessionCookie(res, accessToken, username) {
  res.cookie(SESSION_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/'
  })
  // Non-httpOnly username cookie so the frontend can read who is logged in (no token leak)
  res.cookie('threespeak_user', username, {
    httpOnly: false,
    secure: true,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/'
  })
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' })
  res.clearCookie('threespeak_user', { path: '/' })
  // Also clear any stale PKCE cookie so a fresh /start is required
  res.clearCookie(PKCE_COOKIE_NAME, { path: '/' })
}

// === ButrAuth refresh token (RFC 6749 §6) ===
// The access token above lives ONE HOUR. Without this the session simply ended
// there and every proxied op 401'd, because /api/broadcast could no longer tell
// who the user was. The refresh token is long-lived, httpOnly, and ROTATED on
// every use — so it is replaced on each refresh and a replay of the old value
// revokes the whole chain server-side.
const REFRESH_COOKIE_NAME = 'threespeak_refresh'
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

function setRefreshCookie(res, refreshToken) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: REFRESH_TTL_MS, path: '/'
  })
}
function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' })
}

// Call ButrAuth's token endpoint directly. The published SDK (0.2.0) has no
// refresh grant and its exchangeCode drops `refresh_token`, so both flows go
// through here; swap to client.refreshAccessToken() once a newer SDK ships.
async function butrTokenRequest(body) {
  const r = await fetch(`${MANTEAUTH_URL}/api/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, client_id: MANTEAUTH_CLIENT_ID, client_secret: MANTEAUTH_CLIENT_SECRET })
  })
  const data = await r.json().catch(() => ({}))
  return { ok: r.ok, status: r.status, data }
}

/**
 * Resolve the ButrAuth user for a request, transparently refreshing an expired
 * access token. Returns the Hive username, or null when there is no usable
 * session. On a successful refresh the rotated tokens are written back as
 * cookies, so the caller's response carries the renewed session.
 */
async function resolveButrUser(req, res) {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME]
  if (cookieToken) {
    const tokenData = await verifyManteAuthToken(cookieToken)
    if (tokenData?.hiveUsername) return tokenData.hiveUsername
  }
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME]
  if (!refreshToken) {
    if (cookieToken) clearSessionCookie(res) // expired with nothing to renew from
    return null
  }
  try {
    // Through refreshOnce (below), never a direct refresh: a page fires several
    // requests at once, and two of them spending the same rotated token makes
    // ButrAuth revoke the whole session family.
    const { ok, status, data } = await refreshOnce(refreshToken)
    if (!ok || !data.access_token) {
      console.warn('[incubation] refresh refused:', data?.error || 'no access_token in response')
      // Refused (expired, revoked, or a detected replay) — drop both cookies so
      // the user is cleanly logged out instead of retrying a dead token forever.
      // Only on an actual refusal: a 5xx or timeout says nothing about the token.
      if (status === 400 || status === 401) {
        clearRefreshCookie(res)
        clearSessionCookie(res)
      }
      return null
    }
    setSessionCookie(res, data.access_token, data.username)
    if (data.refresh_token) setRefreshCookie(res, data.refresh_token)
    return data.username
  } catch (err) {
    console.warn('[butrauth] refresh failed:', err.message)
    return null // transient (ButrAuth down): keep the cookies, retry next request
  }
}

function setPkceCookie(res, verifier) {
  // httpOnly cookie carrying the PKCE verifier across the auth redirect.
  // 2 hours — the verifier is set at the START of the flow, so it must outlive
  // a full signup: reading key warnings, saving keys to a password manager,
  // captcha, the on-chain account creation wait, then the redirect back. The
  // verifier is single-use (cleared on exchange) and httpOnly, so a long TTL is
  // low-risk; the authorization code it pairs with still expires in ~60s.
  res.cookie(PKCE_COOKIE_NAME, verifier, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 2 * 60 * 60 * 1000,
    path: '/'
  })
}

function clearPkceCookie(res) {
  res.clearCookie(PKCE_COOKIE_NAME, { path: '/' })
}

// === Onboarding from the ingest service (Nostr uploads, partner sites) ===
// A Nostr client's first upload, or a forum's, is held by the ingest service
// until the uploader has a Hive account linked. Its onboarding link lands on
// /onboard?t=<token>; the page starts the usual Butter Auth flow and passes the
// token to /api/manteauth/start, which keeps it in this httpOnly cookie. After
// the code exchange, /api/manteauth/exchange hands token + Butter Auth result
// to the ingest service (POST /link/complete), which links the identity and
// releases the held upload. The token itself is signed and single use there.
const INGEST_URL = (process.env.INGEST_URL || '').replace(/\/+$/, '')
const INGEST_LINK_SECRET = process.env.INGEST_LINK_SECRET || ''
const ONBOARD_COOKIE_NAME = 'threespeak_onboard'
const ONBOARD_TOKEN_RE = /^[A-Za-z0-9_-]{16,1800}\.[A-Za-z0-9_-]{16,128}$/

function setOnboardCookie(res, token) {
  res.cookie(ONBOARD_COOKIE_NAME, token, {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: 2 * 60 * 60 * 1000, path: '/api/manteauth'
  })
}
function clearOnboardCookie(res) {
  res.clearCookie(ONBOARD_COOKIE_NAME, { path: '/api/manteauth' })
}

// "Connect your Nostr key" (/onboard without a token, where blossom.3speak.tv
// sends a browser): no upload id to carry, the Nostr sign-in itself proves the
// key. This cookie only says "link the Nostr key of this login"; the exchange
// takes the key from Butter Auth's answer, never from the browser.
const CONNECT_COOKIE_NAME = 'threespeak_nostr_connect'
function setConnectCookie(res) {
  res.cookie(CONNECT_COOKIE_NAME, '1', {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: 2 * 60 * 60 * 1000, path: '/api/manteauth'
  })
}
function clearConnectCookie(res) {
  res.clearCookie(CONNECT_COOKIE_NAME, { path: '/api/manteauth' })
}

/**
 * Link the onboarding identity to the account Butter Auth just returned: the one
 * a signed token names, or (no token) the Nostr key this login proved.
 */
async function completeOnboarding({ token = null, nostrPubkey = null }, tokens) {
  if (!INGEST_URL || !INGEST_LINK_SECRET) return { ok: false, code: 'not_configured' }
  try {
    const r = await fetch(`${INGEST_URL}/link/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${INGEST_LINK_SECRET}` },
      body: JSON.stringify({
        ...(token ? { onboard_token: token } : { identity: { provider: 'nostr', subject: nostrPubkey } }),
        butrauth: {
          username: tokens.username || null,
          nostr_pubkey: tokens.nostrPubkey || null,
          incubation: !!tokens.incubation
        }
      }),
      signal: AbortSignal.timeout(10000)
    })
    const j = await r.json().catch(() => ({}))
    if (r.ok) return { ok: true, hive_account: j.hive_account || null, released: Array.isArray(j.released) ? j.released.length : 0 }
    return { ok: false, status: r.status, code: j.code || j.error || 'link_failed' }
  } catch (err) {
    console.warn('[onboard] link/complete failed:', err.message)
    return { ok: false, code: 'unreachable' }
  }
}

// === Wallet ("Sign in with Hive") sessions =================================
// Wallet logins (Keychain/HiveAuth/PeakVault/Ledger) can't present a ButrAuth
// cookie or a HiveSigner token, so historically /api/broadcast trusted the
// PUBLIC app key + a claimed username (anyone could impersonate any opted-in
// user). Instead, the user signs a server-issued nonce with their POSTING key
// once; we verify it against their on-chain posting authority and mint an
// httpOnly session cookie. All subsequent proxied broadcasts trust that cookie.
// Colons delimit our tokens/challenges — a Hive username never contains one.
// Overridable because preview and prod both set this cookie on `.3speak.tv` but
// sign it with DIFFERENT secrets. Under one shared name each login overwrote the
// other's cookie, so a user of both sites was asked to sign in again after every
// switch. Preview sets WSESSION_COOKIE_NAME=threespeak_wsession_preview; prod
// keeps the default. The gate verifying this cookie must be given the same name.
const WSESSION_COOKIE_NAME = process.env.WSESSION_COOKIE_NAME || 'threespeak_wsession'
const WSESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days ("remember me"); stateless token, so no per-session revocation — rotate SESSION_SIGNING_SECRET to invalidate all at once
const SIWH_CHALLENGE_TTL_MS = 5 * 60 * 1000     // 5 minutes to sign
const HIVE_USER_RE = /^[a-z][a-z0-9.-]{2,15}$/

// Session token = "v1:<user>:<expMs>:<hmac>"; HMAC over "<user>:<expMs>".
function mintWalletSession(username) {
  const exp = Date.now() + WSESSION_TTL_MS
  const body = `${username}:${exp}`
  const mac = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(body).digest('hex')
  return `v1:${body}:${mac}`
}
// { username, exp } of a valid session token, else null.
function readWalletSession(token) {
  if (!token || !SESSION_SIGNING_SECRET) return null
  const parts = String(token).split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') return null
  const [, username, expStr, mac] = parts
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || Date.now() > exp) return null
  const expected = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(`${username}:${expStr}`).digest('hex')
  const a = Buffer.from(mac); const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  return { username, exp }
}
function verifyWalletSession(token) {
  const s = readWalletSession(token)
  return s ? s.username : null
}
// The session renews itself while it is used (owner 2026-12-13): a valid one
// minted more than a day ago gets a fresh 30 days. The wallet login on the page
// never expires, so a session that did would ask the wallet to sign again every
// 30 days. One that is not used for 30 days still runs out; logout ends it at once.
const WSESSION_RENEW_AFTER_MS = 24 * 60 * 60 * 1000
function renewWalletSession(req, res) {
  const s = readWalletSession(req.cookies?.[WSESSION_COOKIE_NAME])
  if (!s || !res || res.headersSent) return s ? s.username : null
  if (s.exp - Date.now() < WSESSION_TTL_MS - WSESSION_RENEW_AFTER_MS) {
    setWalletSessionCookie(res, mintWalletSession(s.username))
  }
  return s.username
}
// `domain` makes the session readable across 3speak.tv subdomains. Without it
// the cookie is host-only, so a session minted on preview.3speak.tv is never
// sent to gate.3speak.tv — and the gate identifies the viewer from this cookie,
// so gated playback would show the paywall to everyone, Pro subscribers
// included. SameSite=lax is already satisfied: the subdomains are same-site.
//
// Existing host-only cookies keep working, so nobody is logged out; new logins
// get a domain cookie. A browser holding both sends both, and verifyWalletSession
// checks an HMAC, so either one satisfies it.
const WSESSION_COOKIE_DOMAIN = process.env.WSESSION_COOKIE_DOMAIN || '.3speak.tv'
function setWalletSessionCookie(res, token) {
  res.cookie(WSESSION_COOKIE_NAME, token, {
    httpOnly: true, secure: true, sameSite: 'lax', maxAge: WSESSION_TTL_MS, path: '/',
    ...(WSESSION_COOKIE_DOMAIN ? { domain: WSESSION_COOKIE_DOMAIN } : {})
  })
}
function clearWalletSessionCookie(res) {
  // Cleared with AND without the domain: a browser may still hold a host-only
  // cookie from before this change, and clearing only the domain form would
  // leave the old one behind and keep the user silently logged in.
  if (WSESSION_COOKIE_DOMAIN) {
    res.clearCookie(WSESSION_COOKIE_NAME, { path: '/', domain: WSESSION_COOKIE_DOMAIN })
  }
  res.clearCookie(WSESSION_COOKIE_NAME, { path: '/' })
}

// Challenge = "3speak-login:<user>:<expMs>:<rand>:<hmac>". Self-authenticating
// (the HMAC binds it to us; the exp bounds replay) so no server-side store is
// needed. The shape is obviously not a serialized Hive tx, so a captured
// signature can never be replayed on-chain.
//
// <user> may be SIWH_ANY_USER ('*', never a Hive name): the login popup asks for
// one before anybody has typed a name and has the wallet sign it as its login
// message, so the login signature itself opens the session (no second prompt).
// It signs in whichever account's key signed it, once, like any other challenge.
const SIWH_ANY_USER = '*'
function issueSiwhChallenge(username) {
  const exp = Date.now() + SIWH_CHALLENGE_TTL_MS
  const rand = crypto.randomBytes(12).toString('hex')
  const body = `${username}:${exp}:${rand}`
  const mac = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update('siwh:' + body).digest('hex')
  return `3speak-login:${body}:${mac}`
}
// Validate a challenge's shape, freshness and HMAC. Returns { rand, exp } on
// success (so the caller can mark the nonce consumed) or null on any failure.
function parseSiwhChallenge(challenge, username) {
  const parts = String(challenge || '').split(':')
  if (parts.length !== 5 || parts[0] !== '3speak-login') return null
  const [, user, expStr, rand, mac] = parts
  if (user !== username && user !== SIWH_ANY_USER) return null
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || Date.now() > exp) return null
  const expected = crypto.createHmac('sha256', SESSION_SIGNING_SECRET).update(`siwh:${user}:${expStr}:${rand}`).digest('hex')
  const a = Buffer.from(mac); const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  return { rand, exp }
}

// Single-use nonce tracking — defeats replay of a captured (challenge, signature)
// pair within the challenge's validity window. Keyed by the random nonce; entries
// self-expire at the challenge's own expiry. Check-and-set is atomic under Node's
// single-threaded event loop (no await between has() and set()).
const consumedSiwhNonces = new Map() // rand -> expiryMs
function consumeSiwhNonce(rand, expMs) {
  const now = Date.now()
  for (const [k, exp] of consumedSiwhNonces) if (exp <= now) consumedSiwhNonces.delete(k)
  if (consumedSiwhNonces.has(rand)) return false
  consumedSiwhNonces.set(rand, expMs)
  return true
}

// Recover the signer's public key from the signature over sha256(challenge),
// which all wallet providers sign, and require it to be a key in the account's
// POSTING, ACTIVE or OWNER authority (weight >= that role's threshold). Active
// and owner count too because they prove the account at least as strongly, and
// a Ledger login usually holds the owner key (aioha keeps the first role found,
// owner before active before posting). Forging a valid signature therefore
// requires actually controlling one of the account's keys.
const SIWH_ROLES = ['posting', 'active', 'owner']
async function verifySiwhSignature(username, challenge, signature) {
  let recovered
  try {
    recovered = Signature.fromString(signature).recover(cryptoUtils.sha256(challenge)).toString()
  } catch {
    return false
  }
  const [account] = await client.database.getAccounts([username])
  if (!account) return false
  return SIWH_ROLES.some((role) => {
    const auth = account[role]
    if (!auth) return false
    const threshold = auth.weight_threshold
    return (auth.key_auths || []).some(([k, w]) => k === recovered && w >= threshold)
  })
}

// === Custom_json operation whitelist ===
// account_update2 is allowed ONLY to set posting_json_metadata (profile-level
// metadata, e.g. a user's 3Speak interests) — broadcastAsThreespeak enforces
// that it carries no owner/active/posting/memo_key or json_metadata, so posting
// authority is sufficient and it can never touch keys or active-auth metadata.
// Does `user` hold posting authority over `account`, per the chain?
//
// Cached briefly: a broadcast should not cost an extra account read every time,
// but authority that has been REVOKED must stop working quickly, so the window
// is seconds rather than minutes.
const POSTING_AUTHORITY_TTL_MS = 30 * 1000
const postingAuthorityCache = new Map()

async function hasPostingAuthorityOver(user, account) {
  const key = `${user}/${account}`
  const hit = postingAuthorityCache.get(key)
  if (hit && Date.now() - hit.at < POSTING_AUTHORITY_TTL_MS) return hit.ok
  let ok = false
  try {
    const [acct] = await client.database.getAccounts([account])
    ok = !!acct && (acct.posting?.account_auths || []).some(([who]) => who === user)
  } catch (err) {
    // Fail CLOSED: an unreadable account is not permission.
    console.error('[authority] check failed:', err.message)
    ok = false
  }
  postingAuthorityCache.set(key, { ok, at: Date.now() })
  return ok
}

const ALLOWED_OPS = ['vote', 'comment', 'delete_comment', 'comment_options', 'custom_json', 'claim_reward_balance', 'account_update2']

const ALLOWED_CUSTOM_JSON_IDS = new Set([
  // Hive standard
  'follow',
  'notify',
  // 3Speak playlist operations
  '3speak_playlist_create',
  '3speak_playlist_add',
  '3speak_playlist_remove',
  '3speak_playlist_reorder',
  '3speak_playlist_update',
  '3speak_playlist_delete',
  // Crowd-sourced viewer tag, broadcast in the same tx as a vote (see the app's
  // voteWithAioha). Low-stakes topic label; posting-auth only.
  '3speak-viewer-tag',
  // Community subscribe/unsubscribe. The `community` id ALSO carries admin/mod
  // actions (setRole, mutePost, flagPost, updateProps, …) which must never be
  // proxied under @threespeak's delegated posting key — so the validation below
  // restricts this id to a plain subscribe/unsubscribe (the user's own action).
  'community',
  // A vote on a poll (Hive Open Polls protocol, as PeakD and Ecency use it):
  // { poll: '<author>/<permlink>', action: 'vote', choices: [n] }. Limited to
  // exactly that shape by isPollVote below.
  'polls',
])

// The one `polls` payload we proxy: the user's own vote. Choice numbers count
// from 1; an empty list or [0] takes the vote back.
function isPollVote(json) {
  let v
  try { v = JSON.parse(json) } catch { return false }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const keys = Object.keys(v)
  if (keys.some((k) => !['poll', 'action', 'choices'].includes(k))) return false
  if (v.action !== 'vote') return false
  if (typeof v.poll !== 'string' || !/^[a-z0-9.-]{3,16}\/[a-z0-9-]{1,255}$/.test(v.poll)) return false
  return Array.isArray(v.choices) && v.choices.length <= 20 && v.choices.every((c) => Number.isInteger(c) && c >= 0 && c <= 100)
}

// custom_json ids whose payload we further restrict to specific actions. The
// json is a stringified ["<action>", {...}] tuple; only these first-element
// actions are allowed for the given id.
const CUSTOM_JSON_ACTION_WHITELIST = {
  community: new Set(['subscribe', 'unsubscribe']),
}

const OP_USER_FIELD = {
  vote: 'voter',
  comment: 'author',
  delete_comment: 'author',
  comment_options: 'author',
  claim_reward_balance: 'account',
  account_update2: 'account',
}

// =====================================================================
// POST /api/manteauth/start — generate PKCE verifier server-side, set
// httpOnly cookie, return the auth URL with the matching code_challenge
// =====================================================================
app.post('/api/manteauth/start', baseLimiter, (req, res) => {
  try {
    const { redirect_uri, state, signup, graduate, changeHandle, invite, onboard, nostr, connect } = req.body
    if (!redirect_uri || typeof redirect_uri !== 'string') {
      return res.status(400).json({ error: 'Invalid request' })
    }
    if (!butr) return res.status(503).json({ error: 'ButrAuth not ready' })

    res.set('Cache-Control', 'no-store')

    // The code from a 3speak.tv/invite/<code> link the visitor arrived through
    // (see /api/referral/invite below and src/utils/referral.js). butrauth binds
    // it after sign-in and, while the referrer's link has room, sends a new
    // user straight to account creation instead of the warm-up. It came from
    // the visitor's own URL and butrauth validates it, so only its shape is
    // checked here.
    const inviteCode = typeof invite === 'string' && INVITE_CODE_RE.test(invite.toLowerCase()) ? invite.toLowerCase() : null

    let { url, codeVerifier } = butr.createAuthRequest({
      redirectUri: redirect_uri,
      scope: 'posting',
      state: state || '',
      invite: inviteCode
    })
    // An SDK older than 0.5 ignores `invite` silently. Append it rather than
    // lose the invite, so a stale node_modules degrades to the same URL.
    if (inviteCode && !url.includes('invite=')) {
      url += (url.includes('?') ? '&' : '?') + `invite=${inviteCode}`
    }
    setPkceCookie(res, codeVerifier)

    // signup:true   → butrauth jumps straight to account creation.
    // graduate:true → the caller is an INCUBATING user turning the handle they
    //                 already have into a real Hive account. A plain signup
    //                 hint is wrong for them: butrauth reads "already has a
    //                 name, nothing to decide" and completes the authorization,
    //                 which lands them back here having done nothing.
    // changeHandle:true → an incubating user whose chosen name has since been
    //                 registered on Hive by somebody else. They are sent to
    //                 butrauth to pick a new one. Checked FIRST: such a user is
    //                 also mid-warm-up, so a 'graduate' or 'signup' hint would
    //                 march them into creating an account under the very name
    //                 that is no longer available.
    const hint = changeHandle ? 'handle' : (graduate ? 'graduate' : (signup ? 'signup' : null))
    let finalUrl = hint ? url + (url.includes('?') ? '&' : '?') + `screen_hint=${hint}` : url
    // Onboarding from the ingest service: keep its token for the exchange, and
    // put the Nostr button first when the identity to link is a Nostr key.
    if (typeof onboard === 'string' && ONBOARD_TOKEN_RE.test(onboard)) {
      setOnboardCookie(res, onboard)
      clearConnectCookie(res)
      if (nostr === true) finalUrl += (finalUrl.includes('?') ? '&' : '?') + 'login_hint=nostr'
    } else if (connect === 'nostr') {
      // "Connect your Nostr key" (/onboard without a token): link whatever Nostr
      // key this login proves, Nostr button first. A stale token from an earlier
      // tab must not take over this login.
      setConnectCookie(res)
      clearOnboardCookie(res)
      finalUrl += (finalUrl.includes('?') ? '&' : '?') + 'login_hint=nostr'
    }

    res.json({ url: finalUrl })
  } catch (err) {
    console.error('Start error:', err.message)
    res.status(500).json({ error: 'Internal error' })
  }
})

// =====================================================================
// Invite links (butrauth's referral fast-track), through the butrauth SDK.
//
// An account 3Speak activated as a referrer (on butrauth's Referrals tab) hands
// out https://3speak.tv/invite/<code>. The landing page reads the invite from
// here, keeps the code, and /api/manteauth/start passes it to butrauth. The
// referrer's own screen (/invite-links) lists their links with this month's
// usage. Everything goes through the SDK so other integrators get the same
// calls: getInvite, getReferralLinks, getReferralPeople.
// =====================================================================
const INVITE_CODE_RE = /^[a-z0-9]{10}$/

// Who is signed in, from a VERIFIED credential only: a butrauth session, or a
// wallet session the user proved with their posting key. Deliberately NOT the
// legacy app-key path in resolveDelegatedSignUser, which trusts a claimed
// username: butrauth answers getReferralLinks for whatever account we name, so
// naming an unverified one would show somebody else's invite codes.
async function resolveVerifiedHiveUser(req, res) {
  const butrUser = await resolveButrUser(req, res)
  if (butrUser) return butrUser.toLowerCase()
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wu = ws && verifyWalletSession(ws)
  return wu ? String(wu).toLowerCase() : null
}

function referralSdkReady(res) {
  if (!butr) { res.status(503).json({ error: 'ButrAuth not ready' }); return false }
  if (typeof butr.getReferralLinks !== 'function') {
    console.error('[referral] @mantequilla-soft/butrauth-client is older than 0.5.0; invite links need it')
    res.status(503).json({ error: 'Invite links are not available right now' })
    return false
  }
  return true
}

// GET /api/referral/invite/:code: what the invite landing page shows.
app.get('/api/referral/invite/:code', baseLimiter, async (req, res) => {
  const code = String(req.params.code || '').toLowerCase()
  res.set('Cache-Control', 'no-store')
  if (!INVITE_CODE_RE.test(code)) return res.json({ valid: false })
  if (!referralSdkReady(res)) return
  try {
    const inv = await butr.getInvite(code)
    if (!inv.valid) return res.json({ valid: false })
    // Another app's invite is not an invite to 3Speak. butrauth would refuse
    // to bind it through our /authorize anyway; say so before sign-up.
    if (inv.app?.clientId !== MANTEAUTH_CLIENT_ID) return res.json({ valid: false, reason: 'other_app' })
    res.json({ valid: true, referrer: inv.referrer, fastTrack: inv.fastTrack })
  } catch (err) {
    console.warn('[referral] invite lookup failed:', err.message)
    res.status(502).json({ error: 'Could not check this invite right now' })
  }
})

// GET /api/referral/links: the signed-in user's invite links for 3Speak.
app.get('/api/referral/links', baseLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  if (!referralSdkReady(res)) return
  const account = await resolveVerifiedHiveUser(req, res)
  if (!account) return res.status(401).json({ error: 'Not signed in' })
  try {
    res.json({ account, links: await butr.getReferralLinks(account) })
  } catch (err) {
    console.warn('[referral] links lookup failed:', err.message)
    res.status(502).json({ error: 'Could not load your invite links right now' })
  }
})

// GET /api/referral/links/:id/people: who came in through one of them.
app.get('/api/referral/links/:id/people', baseLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  if (!/^[0-9a-f]{24}$/.test(String(req.params.id || ''))) return res.status(400).json({ error: 'Invalid request' })
  if (!referralSdkReady(res)) return
  const account = await resolveVerifiedHiveUser(req, res)
  if (!account) return res.status(401).json({ error: 'Not signed in' })
  try {
    res.json({ people: await butr.getReferralPeople(account, req.params.id) })
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: 'Not found' })
    console.warn('[referral] people lookup failed:', err.message)
    res.status(502).json({ error: 'Could not load this list right now' })
  }
})

// =====================================================================
// POST /api/manteauth/exchange — exchange auth code for an access token,
// set it as an httpOnly cookie, never expose it to the frontend.
// =====================================================================
// GET /api/onboard/info?t= — what an ingest onboarding link is about (which
// upload, which partner, whether a Nostr key must sign in), for /onboard. Read
// only: the token is not spent here.
app.get('/api/onboard/info', baseLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const t = typeof req.query.t === 'string' ? req.query.t : ''
  if (!ONBOARD_TOKEN_RE.test(t)) return res.status(400).json({ error: 'Invalid link', code: 'onboard_invalid' })
  if (!INGEST_URL) return res.status(503).json({ error: 'Not available', code: 'onboard_unavailable' })
  try {
    const r = await fetch(`${INGEST_URL}/onboard/info?t=${encodeURIComponent(t)}`, { signal: AbortSignal.timeout(8000) })
    const j = await r.json().catch(() => ({}))
    return res.status(r.status).json(j)
  } catch {
    return res.status(503).json({ error: 'Not available', code: 'onboard_unavailable' })
  }
})

// GET /api/onboard/requirements: what a Nostr key needs for a FREE Hive account
// through 3Speak, so /onboard can say it BEFORE the sign-in. Butter Auth's own
// numbers (its public signup-methods answer for this app), never a copy kept
// here. Asked server to server because Butter Auth only answers browsers on
// its own origins. Cached: the bar is an operator setting that rarely changes.
const ONBOARD_REQ_TTL_MS = 10 * 60 * 1000
let onboardReqCache = { at: 0, body: null }
app.get('/api/onboard/requirements', baseLimiter, async (req, res) => {
  if (onboardReqCache.body && Date.now() - onboardReqCache.at < ONBOARD_REQ_TTL_MS) {
    res.set('Cache-Control', 'public, max-age=300')
    return res.json(onboardReqCache.body)
  }
  try {
    const r = await fetch(`${MANTEAUTH_URL}/api/account/signup-methods?client_id=${encodeURIComponent(MANTEAUTH_CLIENT_ID)}`, {
      signal: AbortSignal.timeout(5000)
    })
    const j = r.ok ? await r.json().catch(() => null) : null
    if (!j || !Array.isArray(j.methods)) throw new Error(`status ${r.status}`)
    const q = j.requirements?.nostr || null
    const num = (v) => (Number.isInteger(v) && v >= 0 ? v : null)
    const body = {
      // false: no free Hive accounts for Nostr keys on 3Speak right now.
      freeAccount: j.methods.includes('nostr'),
      nostr: q ? { minTrustedFollowers: num(q.minTrustedFollowers), minAgeDays: num(q.minAgeDays) } : null
    }
    onboardReqCache = { at: Date.now(), body }
    res.set('Cache-Control', 'public, max-age=300')
    return res.json(body)
  } catch (err) {
    // The page then lists the requirements without numbers.
    console.warn('[onboard] requirements lookup failed:', err.message)
    res.set('Cache-Control', 'no-store')
    return res.json({ freeAccount: null, nostr: null })
  }
})

app.post('/api/manteauth/exchange', exchangeLimiter, async (req, res) => {
  try {
    const { code, redirect_uri } = req.body
    const code_verifier = req.cookies?.[PKCE_COOKIE_NAME]
    const existingSession = req.cookies?.[SESSION_COOKIE_NAME]

    // Idempotency: if this request arrives without a PKCE verifier but the user
    // already has a valid session cookie, assume it's a double-invoke (e.g. React
    // StrictMode) and return the current session instead of erroring.
    if (!code_verifier && existingSession) {
      const decoded = await verifyManteAuthToken(existingSession)
      if (decoded?.hiveUsername) {
        return res.json({ username: decoded.hiveUsername, incubation: false, handle: null })
      }
      // An INCUBATING session has no hiveUsername by design, so the check above
      // would treat a perfectly good double-invoke as a failure and bounce the
      // user back to login.
      if (decoded?.incubation && decoded?.handle) {
        return res.json({ username: null, incubation: true, handle: decoded.handle })
      }
    }

    if (!code || !redirect_uri || !code_verifier) {
      return res.status(400).json({ error: 'Invalid request' })
    }
    if (!butr) return res.status(503).json({ error: 'ButrAuth not ready' })

    let tokens
    let refreshToken = null
    try {
      // Direct call so the response's refresh_token survives (the SDK drops it).
      // Any transport failure falls back to the SDK, which is the proven path.
      const { ok, data } = await butrTokenRequest({
        code,
        redirect_uri,
        code_verifier,
        grant_type: 'authorization_code'
      })
      if (!ok || !data.access_token) {
        clearPkceCookie(res)
        return res.status(401).json({ error: data.error || 'Token exchange failed' })
      }
      tokens = {
        accessToken: data.access_token,
        username: data.username || null,
        incubation: !!data.incubation,
        handle: data.handle || null,
        // Set by Butter Auth for a Nostr sign-in: the key that proved itself.
        nostrPubkey: typeof data.nostr_pubkey === 'string' ? data.nostr_pubkey : null
      }
      refreshToken = data.refresh_token || null
    } catch {
      try {
        tokens = await butr.exchangeCode({
          code,
          redirectUri: redirect_uri,
          codeVerifier: code_verifier
        })
      } catch (err) {
        clearPkceCookie(res)
        return res.status(401).json({ error: err.message || 'Token exchange failed' })
      }
    }
    clearPkceCookie(res)

    // An incubating user has no Hive account, so there is no username to put in
    // the public cookie. Empty rather than the handle: anything that reads this
    // cookie is asking "which Hive account is this?", and the handle is not one.
    setSessionCookie(res, tokens.accessToken, tokens.username || '')
    // The access token lasts an hour; the refresh token renews it for 30 days
    // (see resolveButrUser). Without it the session died at the hour mark and
    // every proxied op 401'd.
    if (refreshToken) setRefreshCookie(res, refreshToken)
    // Belt and braces: also mint our own signed session, the same stateless
    // 30-day token wallet logins use (auth path 2 in /api/broadcast). It keeps
    // the user working even if a refresh is ever refused.
    //
    // NOT minted for an incubating user, and this is load-bearing rather than
    // incidental: a wallet session is a signed assertion that this browser may
    // act as a named Hive account, and /api/broadcast trusts it as auth path 2.
    // Minting one for a user whose account does not exist would hand the
    // broadcast path a username of '' or, worse, a handle that is not an
    // account. The falsy guard already covered this; it is now deliberate.
    const buser = String(tokens.username || '').toLowerCase()
    if (buser && !tokens.incubation && SESSION_SIGNING_SECRET) {
      setWalletSessionCookie(res, mintWalletSession(buser))
    }
    // Finish an ingest onboarding started on /onboard (see completeOnboarding).
    let onboarding = null
    const onboardToken = req.cookies?.[ONBOARD_COOKIE_NAME]
    if (onboardToken && ONBOARD_TOKEN_RE.test(onboardToken)) {
      onboarding = await completeOnboarding({ token: onboardToken }, tokens)
      // Keep the token when the user simply has no Hive account yet (a warm-up
      // login): they can create one and come back with the same link.
      if (onboarding.ok || onboarding.code !== 'no_hive_account') clearOnboardCookie(res)
    } else if (req.cookies?.[CONNECT_COOKIE_NAME]) {
      // Connect mode: only a Nostr login has a key to link. Somebody who picked
      // Google instead is told so on /onboard and can try again.
      onboarding = /^[0-9a-f]{64}$/.test(tokens.nostrPubkey || '')
        ? await completeOnboarding({ nostrPubkey: tokens.nostrPubkey }, tokens)
        : { ok: false, code: 'not_nostr' }
      if (onboarding.ok || onboarding.code !== 'no_hive_account') clearConnectCookie(res)
    }
    res.json({
      username: tokens.username || null,
      incubation: !!tokens.incubation,
      // The public pseudonym to DISPLAY. Never a Hive account, and never fed to
      // an operation builder.
      handle: tokens.handle || null,
      ...(onboarding ? { onboarding } : {})
    })
  } catch (err) {
    console.error('Exchange error:', err.message)
    clearPkceCookie(res)
    res.status(500).json({ error: 'Exchange failed' })
  }
})

// GET /api/manteauth/me — return the current ManteAuth session info (username only)
app.get('/api/manteauth/me', baseLimiter, async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME]
  if (!token) return res.status(401).json({ error: 'Unauthorized' })
  const decoded = await verifyManteAuthToken(token)
  // Valid session, no Hive account: an incubating user. Treating the missing
  // username as "unauthorized" would clear their cookie and log them out on
  // every page reload.
  if (decoded?.incubation && decoded?.handle) {
    return res.json({ username: null, incubation: true, handle: decoded.handle })
  }
  if (!decoded?.hiveUsername) {
    clearSessionCookie(res)
    return res.status(401).json({ error: 'Unauthorized' })
  }
  res.json({ username: decoded.hiveUsername, incubation: false, handle: null })
})

// =====================================================================
// Incubation proxy — writes for users with NO Hive account.
//
// The ButrAuth access token lives in an httpOnly cookie, so the browser cannot
// send it to the incubation service itself. Same shape as /api/broadcast: the
// server holds the credential and forwards on the user's behalf.
// =====================================================================
// Butter Auth's hosted incubation service. Called over loopback: it runs on this
// box, and a local caller is exempt from its per-app rate limit.
const INCUBATION_URL = (process.env.INCUBATION_URL || 'http://127.0.0.1:3042').replace(/\/+$/, '')

// === Single-flight refresh ===
//
// ButrAuth ROTATES refresh tokens and treats a second use of one as theft: it
// deletes the whole token family and answers 401. That is the right policy, and
// it made a stampede here fatal. A page fires several requests at once; when the
// one-hour access token has expired, EACH of them independently tried to refresh
// with the same cookie value, so the first rotated and the rest looked exactly
// like a replay. The family was revoked, both cookies were cleared, and the user
// was silently signed out mid-action — the "no session cookie at all" seen in
// the logs, and the failed short upload.
//
// It hit INCUBATING users hardest because they are the only ones with no
// fallback: a wallet login, and a butrauth login that owns a Hive account, both
// also carry the 30-day signed session, and an incubating user deliberately
// does not.
//
// So one refresh runs per token value and every concurrent caller shares its
// answer. The answer is then kept for a GRACE window rather than dropped when it
// settles: a request that was already in flight still carries the old cookie and
// would otherwise arrive moments later and spend the spent token itself, which
// is the same replay by a slower route.
const REFRESH_GRACE_MS = 60 * 1000
const refreshFlight = new Map()

function refreshOnce(refreshToken) {
  const now = Date.now()
  for (const [k, e] of refreshFlight) if (e.keepUntil && e.keepUntil <= now) refreshFlight.delete(k)

  const hit = refreshFlight.get(refreshToken)
  if (hit) return hit.promise

  const entry = { keepUntil: 0 }
  entry.promise = butrTokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken })
    .then(
      (r) => { entry.keepUntil = Date.now() + REFRESH_GRACE_MS; return r },
      // Not cached: a transport failure is worth retrying, unlike a rotation.
      (err) => { refreshFlight.delete(refreshToken); throw err }
    )
  refreshFlight.set(refreshToken, entry)
  return entry.promise
}

// The live access token plus its claims, refreshing if the access token died.
//
// Sibling of resolveButrUser, which returns only a username and so cannot serve
// an INCUBATING session at all — that session's username is null by design, and
// the token itself is what the incubation service needs.
async function resolveButrSession(req, res) {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME]
  if (cookieToken) {
    const claims = await verifyManteAuthToken(cookieToken)
    if (claims) return { token: cookieToken, claims }
  }
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME]
  if (!refreshToken) {
    // WHY it failed, never the token itself. A 401 from here is indistinguishable
    // from a dozen other causes at the client, and "Not signed in" told the user
    // something that was not necessarily true.
    console.warn('[incubation] no session:',
      cookieToken ? 'access token invalid/expired and NO refresh cookie' : 'no session cookie at all')
    if (cookieToken) clearSessionCookie(res)
    return null
  }
  try {
    const { ok, status, data } = await refreshOnce(refreshToken)
    if (!ok || !data.access_token) {
      // Clear ONLY when butrauth actually refused the grant. A 5xx or a timeout
      // says nothing about whether the token is still good, and throwing the
      // cookies away on one means a brief outage signs every user out for real
      // rather than for the length of the outage.
      if (status === 400 || status === 401) {
        clearRefreshCookie(res)
        clearSessionCookie(res)
      } else {
        console.warn('[incubation] refresh unavailable, session kept:', status)
      }
      return null
    }
    setSessionCookie(res, data.access_token, data.username || '')
    if (data.refresh_token) setRefreshCookie(res, data.refresh_token)
    const claims = await verifyManteAuthToken(data.access_token)
    return claims ? { token: data.access_token, claims } : null
  } catch (err) {
    console.warn('[incubation] refresh failed:', err.message)
    return null
  }
}

/* Is the signed-in user an admin of 3Speak's ButrAuth app?
 *
 * Asked of ButrAuth (GET /api/auth/app-role), which answers from its database: a
 * platform admin, or the owner of this app. Never decided here and never taken from
 * anything the browser sends. Cached for a minute per user so a page view does not
 * become a ButrAuth call per panel; a revoked admin is refused within that minute.
 *
 * FAILS CLOSED: any error, timeout or unknown answer (including a ButrAuth that does
 * not have the endpoint yet) means "not an admin". */
const APP_ROLE_TTL_MS = 60 * 1000
const appRoleCache = new Map()
async function isAppAdmin(session) {
  const userId = session?.claims?.userId
  if (!userId || !session.token) return false
  const hit = appRoleCache.get(userId)
  if (hit && hit.exp > Date.now()) return hit.canManage
  let canManage = false
  try {
    const r = await fetch(`${MANTEAUTH_URL}/api/auth/app-role?client_id=${encodeURIComponent(process.env.MANTEAUTH_CLIENT_ID || '')}`, {
      headers: { Authorization: `Bearer ${session.token}`, 'X-Client-Secret': process.env.MANTEAUTH_CLIENT_SECRET || '' },
      signal: AbortSignal.timeout(5000)
    })
    if (r.ok) canManage = (await r.json()).canManage === true
  } catch { canManage = false }
  appRoleCache.set(userId, { canManage, exp: Date.now() + APP_ROLE_TTL_MS })
  if (appRoleCache.size > 5000) appRoleCache.clear()
  return canManage
}

/* /api/warmup/admin/advertiser/:handle -- an advertiser's PRIVATE details, for
 * 3Speak's admins only (isAppAdmin). Everyone else gets a plain 404, so the route
 * does not even confirm to them that there is anything here. Never logged. */
app.get('/api/warmup/admin/advertiser/:handle', incubationLimiter, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store')
    const handle = String(req.params.handle || '').toLowerCase()
    if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(handle)) return res.status(404).json({ error: 'Not found' })
    const session = await resolveButrSession(req, res)
    if (!(await isAppAdmin(session))) return res.status(404).json({ error: 'Not found' })
    const c = await require('./warmup.cjs').readContactByHandle(handle)
    res.json({
      handle,
      contact: c.found ? {
        email: c.email || null,
        address: c.address || null,
        addressComplete: !!c.addressComplete,
        firstSavedAt: c.createdAt || null,
        updatedAt: c.updatedAt || null,
        butrauthUserId: c.userId || null
      } : null
    })
  } catch (err) {
    console.error('[warmup-admin] advertiser lookup failed:', err.message)
    res.status(502).json({ error: 'Could not load the advertiser details' })
  }
})

/* /api/warmup/contact -- an advertiser's PRIVATE business contact (email, address).
 *
 * 🚨 Never on chain and never shown: stored only in the checker's private
 * incubation_contacts (warmup.cjs), keyed by the signed-in user's own id, so nobody
 * can read or write anyone else's. Not part of the incubation profile, which is
 * public and becomes the Hive profile at graduation. Never logged. */
app.get('/api/warmup/contact', incubationLimiter, async (req, res) => {
  try {
    const session = await resolveButrSession(req, res)
    const userId = session?.claims?.userId
    if (!userId) return res.status(401).json({ error: 'Not signed in' })
    const c = await require('./warmup.cjs').readContact(userId)
    res.set('Cache-Control', 'no-store')
    res.json({ email: c.email, address: c.address, addressComplete: c.addressComplete })
  } catch (err) {
    console.error('[warmup-contact] read failed:', err.message)
    res.status(502).json({ error: 'Could not load your contact details' })
  }
})
app.put('/api/warmup/contact', incubationLimiter, async (req, res) => {
  try {
    const session = await resolveButrSession(req, res)
    const userId = session?.claims?.userId
    if (!userId) return res.status(401).json({ error: 'Not signed in' })
    const b = req.body || {}
    const { status, data } = await require('./warmup.cjs').saveContact(userId, {
      handle: session.claims.handle || null,
      email: b.email,
      address: b.address
    })
    res.set('Cache-Control', 'no-store')
    res.status(status === 200 ? 200 : (status === 400 ? 400 : 502)).json(data)
  } catch (err) {
    console.error('[warmup-contact] save failed:', err.message)
    res.status(502).json({ error: 'Could not save your contact details' })
  }
})

/* /api/warmup/social -- the optional warm-up task "link your YouTube, TikTok or
 * Instagram". A warm-up user has no Hive account, so the checker keeps these links
 * under their ButrAuth user id (warmup.cjs → checker /incubation/internal/social)
 * and moves them to the Hive account at graduation. Independent of video import
 * and of the profile link switches (VITE_SOCIAL_LINK_*): works on prod too.
 * Identity ONLY from the proven session, never from the request. */
async function warmupSocialUser(req, res) {
  const session = await resolveButrSession(req, res)
  const claims = session?.claims
  if (!claims?.userId) { res.status(401).json({ error: 'Not signed in' }); return null }
  if (!claims.incubation) {
    res.status(409).json({ error: 'Your account is on Hive: link channels from your profile', reason: 'has_hive_account' })
    return null
  }
  return claims.userId
}
app.get('/api/warmup/social', incubationLimiter, async (req, res) => {
  try {
    const userId = await warmupSocialUser(req, res); if (!userId) return
    res.set('Cache-Control', 'no-store')
    res.json(await require('./warmup.cjs').readSocial(userId))
  } catch (err) {
    console.error('[warmup-social] read failed:', err.message)
    res.status(502).json({ error: 'Could not load your linked channels' })
  }
})
for (const action of ['verify', 'unlink']) {
  app.post(`/api/warmup/social/${action}`, incubationLimiter, async (req, res) => {
    try {
      const userId = await warmupSocialUser(req, res); if (!userId) return
      const b = req.body || {}
      if (typeof b.platform !== 'string' || typeof b.platform_username !== 'string' || !b.platform_username.trim()) {
        return res.status(400).json({ error: 'platform and platform_username are required' })
      }
      const { status, data } = await require('./warmup.cjs').socialAction(action, userId, {
        platform: b.platform.slice(0, 20), platform_username: b.platform_username.trim().slice(0, 200)
      })
      res.set('Cache-Control', 'no-store')
      res.status([200, 400, 404, 409].includes(status) ? status : 502).json(data)
    } catch (err) {
      console.error(`[warmup-social] ${action} failed:`, err.message)
      res.status(502).json({ error: 'Platform lookup failed.' })
    }
  })
}

// Picking a warm-up track that is not open for signup (warmup.cjs trackOpen).
// Ahead of the SDK handler, which would accept any track it has goals for.
app.put('/api/incubation/social/track', (req, res, next) => {
  if (require('./warmup.cjs').trackOpen(req.body?.track)) return next()
  res.status(403).json({ error: 'track_closed' })
})

// POST /api/incubation/playlists/:op -- playlists for a warm-up account. A handle
// cannot sign Hive custom_json, so its playlist ops go to the playlist service's
// warm-up write route instead (3speak-playlists, POST /api/warmup/playlists/:op,
// server token), which applies them exactly like the chain ops. The owner is
// ALWAYS the session's own handle, never something the page sends.
const WARMUP_PLAYLIST_OPS = new Set(['create', 'add', 'remove', 'reorder', 'update', 'delete'])
app.post('/api/incubation/playlists/:op', incubationLimiter, async (req, res) => {
  const op = String(req.params.op || '')
  if (!WARMUP_PLAYLIST_OPS.has(op)) return res.status(404).json({ error: 'Unknown playlist op' })
  if (!PLAYLISTS_API_TOKEN) return res.status(503).json({ error: 'Playlists are not configured' })
  try {
    const session = await resolveButrSession(req, res)
    const handle = session?.claims?.incubation && session.claims.handle
      ? String(session.claims.handle).toLowerCase() : null
    if (!handle) return res.status(401).json({ error: 'Not a warm-up account' })
    // The playlist service cannot tell a handle from a Hive name of the same
    // spelling. A handle that is also a live Hive account must never write as it.
    const [acct] = await client.database.getAccounts([handle])
    if (acct) return res.status(409).json({ error: 'handle_is_hive_account' })
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
    const r = await fetch(`${PLAYLISTS_UPSTREAM}/warmup/playlists/${op}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${PLAYLISTS_API_TOKEN}` },
      body: JSON.stringify({ ...body, owner: handle }),
      signal: AbortSignal.timeout(10000)
    })
    const data = await r.json().catch(() => ({}))
    res.status(r.status).json(data)
  } catch (err) {
    console.error('[warmup-playlists]', op, 'failed:', err.message)
    res.status(502).json({ error: 'Playlist service unavailable' })
  }
})

// /api/incubation/* -- the warm-up backend. The SDK's createWarmupHandler:
// an allowlist of routes, each forwarded to one SDK call with the user's own
// token (or, for a wallet login, vouched for with 3Speak's client credentials),
// plus GET /progress (3Speak's goals), GET /graduation-status and POST
// /backfill/claim-assets. 3Speak's part is warmup.cjs.
app.use('/api/incubation', incubationLimiter, (req, res) => {
  if (!warmupHandler) return res.status(503).json({ error: 'Incubation client not ready' })
  return warmupHandler(req, res, () => res.status(404).json({ error: 'Unknown incubation route' }))
})

// POST /api/manteauth/logout — clear the session cookie
app.post('/api/manteauth/logout', baseLimiter, (req, res) => {
  console.log('[logout] clearing cookies for:', Object.keys(req.cookies || {}))
  clearSessionCookie(res)
  // A ButrAuth login also carries the refresh token and our own signed session —
  // clear both, or logging out would leave the user able to act.
  clearRefreshCookie(res)
  clearWalletSessionCookie(res)
  res.json({ success: true })
})

// =====================================================================
// POST /api/broadcast — broadcast posting-level operations
// Auth via the httpOnly session cookie (no Bearer token, no localStorage)
// =====================================================================
// Verify a HiveSigner access token by asking hivesigner.com who it belongs to.
// Returns { name } when HiveSigner confirms it, { rejected: true } when HiveSigner
// says no (revoked, expired, wrong app), or { unavailable: true } when HiveSigner
// could not be asked (timeout, network, 5xx). The client throws its stored token
// away on a rejection, so an outage must not look like one.
async function verifyHiveSignerTokenDetailed(token) {
  if (!token) return { rejected: true }
  if (!hiveSignerAppAllowed(token)) return { rejected: true }
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 4000)
  try {
    const resp = await fetch('https://hivesigner.com/api/me', {
      method: 'POST',
      headers: { Authorization: token, 'Content-Type': 'application/json' },
      signal: ctrl.signal,
    })
    if (resp.status >= 500) return { unavailable: true }
    const data = await resp.json().catch(() => null)
    if (!resp.ok) {
      // The reason only, never the token: tells a revoked token from a wrong app.
      console.warn(`[hivesigner] token refused: HTTP ${resp.status} ${String(data?.error_description || data?.error || '').slice(0, 120)}`)
      return { rejected: true }
    }
    return data && data.name ? { name: data.name } : { rejected: true }
  } catch {
    return { unavailable: true }
  } finally {
    clearTimeout(t)
  }
}

// The app a HiveSigner token was issued for. HiveSigner tokens are base64url
// JSON: { signed_message: { type, app }, authors, timestamp, signatures }.
// hivesigner.com/api/me confirms the signature and the account, but answers
// for a token of ANY app, so the app is checked here.
function hiveSignerTokenApp(token) {
  try {
    const json = JSON.parse(Buffer.from(String(token), 'base64url').toString('utf8'))
    const app = json?.signed_message?.app
    return typeof app === 'string' ? app : null
  } catch {
    return null
  }
}

// Which HiveSigner apps count as 3Speak (comma list), and whether a token of
// another app is refused ('enforce') or only logged ('log', the default until
// the logs show which apps real sessions carry).
const HIVESIGNER_APPS = new Set(
  String(process.env.HIVESIGNER_APPS || process.env.VITE_HIVESIGNER_APP || '')
    .split(',').map((a) => a.trim().toLowerCase()).filter(Boolean)
)
const HIVESIGNER_APP_CHECK = String(process.env.HIVESIGNER_APP_CHECK || 'log').trim().toLowerCase()
const hsAppLogged = new Set()

// true when the token may be used here. Logs each foreign app once.
function hiveSignerAppAllowed(token) {
  const app = hiveSignerTokenApp(token)
  const ours = !!app && HIVESIGNER_APPS.has(app.toLowerCase())
  if (ours) return true
  const label = app ? app.slice(0, 64) : '(none)'
  if (!hsAppLogged.has(label)) {
    hsAppLogged.add(label)
    console.warn(`[hivesigner] token issued for app ${JSON.stringify(label)}, not ours (${HIVESIGNER_APP_CHECK})`)
  }
  return HIVESIGNER_APP_CHECK !== 'enforce' || HIVESIGNER_APPS.size === 0
}

// The Hive username a HiveSigner token belongs to, or null on any failure.
async function verifyHiveSignerToken(token) {
  return (await verifyHiveSignerTokenDetailed(token)).name || null
}

// Shared broadcast flow — given a username resolved from EITHER the ButrAuth
// session cookie OR a verified HiveSigner token, validate the ops and broadcast
// them signed with @threespeak's posting key (accepted because the user granted
// @threespeak posting authority). Sends the HTTP response.
async function broadcastAsThreespeak(hiveUsername, operations, res) {
  if (!operations || !operations.length) {
    return res.status(400).json({ error: 'No operations provided' })
  }
  if (operations.length > 20) {
    return res.status(400).json({ error: 'Too many operations' })
  }
  if (!POSTING_WIF) {
    return res.status(500).json({ error: 'Server is not configured' })
  }

  // Verify user granted posting authority to our service account
  const [account] = await client.database.getAccounts([hiveUsername])
  if (!account) return res.status(403).json({ error: 'Authorization required' })
  const grant = account.posting.account_auths.find(([acc]) => acc === HIVE_ACCOUNT)
  if (!grant || grant[1] < account.posting.weight_threshold) {
    return res.status(403).json({ error: 'Authorization required' })
  }

  // Validate every operation
  for (const [opType, opData] of operations) {
    if (!ALLOWED_OPS.includes(opType)) {
      return res.status(400).json({ error: 'Operation not allowed' })
    }
    if (opType === 'custom_json') {
      const auths = opData.required_posting_auths || []
      if (!auths.length) {
        return res.status(403).json({ error: 'Operation not allowed' })
      }
      // Acting for ANOTHER account is allowed only where that account has
      // granted THIS user posting authority — a badge they created being the
      // case this exists for. Awarding a badge is the badge account following
      // someone, so the op is authorised by the badge, never by them.
      //
      // 🚨 The check is what keeps this from being an escalation. @threespeak
      // holds a posting grant over every user who signed up here, so without
      // verifying the requester's OWN authority over the named account, one
      // user could have the proxy act as any other. Chain-verified, and it
      // grants nothing they could not already do by signing themselves.
      // It runs for every other account even when the requester is listed too:
      // co-signing as [me, victim] must not slip past it.
      for (const acct of auths.filter((a) => a !== hiveUsername)) {
        if (!await hasPostingAuthorityOver(hiveUsername, acct)) {
          return res.status(403).json({ error: 'You do not hold posting authority over @' + acct })
        }
      }
      if (!ALLOWED_CUSTOM_JSON_IDS.has(opData.id)) {
        return res.status(403).json({ error: 'custom_json id not allowed for this app' })
      }
      if (opData.id === 'polls' && !isPollVote(opData.json)) {
        return res.status(403).json({ error: 'custom_json action not allowed for this app' })
      }
      // For ids with a restricted action set (e.g. `community`), the payload's
      // first element must be an allowed action — so we never proxy the id's
      // more powerful admin/mod variants under @threespeak's posting key.
      const actionSet = CUSTOM_JSON_ACTION_WHITELIST[opData.id]
      if (actionSet) {
        let action = null
        try {
          const parsed = JSON.parse(opData.json)
          action = Array.isArray(parsed) ? parsed[0] : null
        } catch {
          return res.status(400).json({ error: 'Invalid custom_json payload' })
        }
        if (!actionSet.has(action)) {
          return res.status(403).json({ error: 'custom_json action not allowed for this app' })
        }
      }
    } else if (opType === 'account_update2') {
      // Posting authority may ONLY change posting_json_metadata. Reject any
      // field that would require active/owner auth so this can never become a
      // key-rotation or active-metadata oracle for @threespeak.
      if (opData.account !== hiveUsername) {
        return res.status(403).json({ error: 'Operation not allowed' })
      }
      if (opData.owner != null || opData.active != null || opData.posting != null || opData.memo_key != null) {
        return res.status(403).json({ error: 'account_update2 auth fields not allowed' })
      }
      if (opData.json_metadata != null && opData.json_metadata !== '') {
        return res.status(403).json({ error: 'account_update2 json_metadata not allowed (posting auth only)' })
      }
    } else {
      const field = OP_USER_FIELD[opType]
      if (field && opData[field] !== hiveUsername) {
        return res.status(403).json({ error: 'Operation not allowed' })
      }
    }
  }

  const key = PrivateKey.fromString(POSTING_WIF)
  const result = await client.broadcast.sendOperations(operations, key)
  return res.json({ success: true, result })
}

// === Wallet SIWH auth endpoints ===========================================
const walletAuthLimiter = rateLimit({
  windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests' }
})

// POST /api/auth/wallet/challenge — { username } → { challenge } to be signed.
// { any: true } → a challenge for whichever account signs it (the login popup's
// message, see SIWH_ANY_USER).
app.post('/api/auth/wallet/challenge', walletAuthLimiter, (req, res) => {
  try {
    if (!SESSION_SIGNING_SECRET) return res.status(503).json({ error: 'Sessions not configured' })
    if (req.body?.any === true) {
      res.set('Cache-Control', 'no-store')
      return res.json({ challenge: issueSiwhChallenge(SIWH_ANY_USER) })
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
    if (!HIVE_USER_RE.test(username)) return res.status(400).json({ error: 'Invalid username' })
    res.set('Cache-Control', 'no-store')
    return res.json({ challenge: issueSiwhChallenge(username) })
  } catch (err) {
    console.error('Wallet challenge error:', err.message)
    res.status(500).json({ error: 'Internal error' })
  }
})

// POST /api/auth/wallet/login — { username, challenge, signature }. Verifies the
// signature against the account's posting, active or owner authority and mints a session cookie.
app.post('/api/auth/wallet/login', walletAuthLimiter, async (req, res) => {
  try {
    if (!SESSION_SIGNING_SECRET) return res.status(503).json({ error: 'Sessions not configured' })
    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
    const challenge = typeof req.body?.challenge === 'string' ? req.body.challenge : ''
    const signature = typeof req.body?.signature === 'string' ? req.body.signature.trim() : ''
    if (!HIVE_USER_RE.test(username) || !challenge || !signature) {
      return res.status(400).json({ error: 'Invalid request' })
    }
    const parsed = parseSiwhChallenge(challenge, username)
    if (!parsed) {
      return res.status(400).json({ error: 'Invalid or expired challenge' })
    }
    if (!(await verifySiwhSignature(username, challenge, signature))) {
      return res.status(401).json({ error: 'Signature verification failed' })
    }
    // Burn the nonce only after the signature checks out, so a valid pair can
    // never be replayed to mint a second session.
    if (!consumeSiwhNonce(parsed.rand, parsed.exp)) {
      return res.status(400).json({ error: 'Challenge already used' })
    }
    setWalletSessionCookie(res, mintWalletSession(username))
    // Non-httpOnly hint cookie so the SPA can tell it has a session (no secret leaked).
    res.cookie('threespeak_user', username, {
      httpOnly: false, secure: true, sameSite: 'lax', maxAge: WSESSION_TTL_MS, path: '/'
    })
    res.set('Cache-Control', 'no-store')
    return res.json({ success: true, username })
  } catch (err) {
    console.error('Wallet login error:', err.message)
    res.status(500).json({ error: 'Login failed' })
  }
})

// POST /api/auth/hivesigner/session — trade a HiveSigner access token for the
// same session cookie the wallet flow mints.
//
// HiveSigner logins have no posting-key signature to give, so they cannot do the
// SIWH challenge/response. They were therefore the one login type with no
// session cookie at all — and since the gate identifies gated-video viewers from
// that cookie, a HiveSigner user looked anonymous forever and hit the paywall on
// videos they were entitled to, 3Speak Pro subscribers included.
//
// The token is proof enough on its own: hivesigner.com tells us whose it is, and
// the user had to authenticate there to hold it. Rate-limited with the other
// wallet auth routes, since it takes an unauthenticated token and calls out.
app.post('/api/auth/hivesigner/session', walletAuthLimiter, async (req, res) => {
  if (!SESSION_SIGNING_SECRET) {
    return res.status(503).json({ error: 'Sessions are not configured on this server' })
  }
  // Accepted from the Authorization header or the body: the frontend already
  // sends this token as a Bearer for broadcasts, so the header form keeps the
  // two call sites identical.
  const header = req.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : (req.body && req.body.token)
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'HiveSigner token required' })
  }

  const hs = await verifyHiveSignerTokenDetailed(token)
  if (hs.unavailable) {
    return res.status(503).json({ error: 'HiveSigner could not be reached. Please try again in a moment.' })
  }
  const username = hs.name
  if (!username || !HIVE_USER_RE.test(username)) {
    return res.status(401).json({ error: 'HiveSigner token is invalid or expired' })
  }

  setWalletSessionCookie(res, mintWalletSession(username))
  res.json({ success: true, username })
})

// GET /api/auth/wallet/status — who, if anyone, the session cookie says we are.
//
// The cookie is httpOnly, so the client cannot read it and cannot tell that it
// belongs to a different account than the one now signed in. Switching accounts
// in the UI does not clear it, and the gate trusts it over anything the page
// claims — so a creator who switched to another account kept watching their own
// supporters-only videos as themselves. This lets the client notice and rotate.
app.get('/api/auth/wallet/status', (req, res) => {
  res.set('Cache-Control', 'no-store')
  res.json({ user: renewWalletSession(req, res) || null })
})

// POST /api/auth/wallet/logout — clear the wallet session cookie.
app.post('/api/auth/wallet/logout', (req, res) => {
  clearWalletSessionCookie(res)
  res.clearCookie('threespeak_user', { path: '/' })
  res.json({ success: true })
})

// ── 🔐 Gated content: guest list ──────────────────────────────────────────────
// Lets a creator add or remove the named accounts that can watch one of their
// supporters-only videos without 3Speak Pro.
//
// This lives HERE rather than in embedvideos on purpose. embedvideos only has
// app-level API keys, and the embed key ships inside the browser bundle, so a
// route there would let anyone edit anyone else's guest list. This service knows
// WHICH USER is calling, which is exactly what the check needs.
const GATE_URL = process.env.GATE_URL || ''
const GATE_INTERNAL_API_KEY = process.env.GATE_INTERNAL_API_KEY || ''
const EMBED_API_BASE = process.env.EMBED_API_BASE || 'https://embed2.3speak.tv'

/**
 * Shared gate for both guest-list routes: who is calling, and do they own this
 * video. Returns { user, video } or null after having already answered.
 *
 * Identity resolution mirrors /api/broadcast minus the legacy app-key path:
 * that path trusts a CLAIMED username, which is fine for posting ops the user
 * signs anyway, and not fine for deciding who may watch a paid video.
 */
async function resolveGatedVideoOwner(req, res) {
  if (!GATE_URL || !GATE_INTERNAL_API_KEY) {
    res.status(503).json({ error: 'Gate is not configured on this instance' })
    return null
  }

  let hiveUsername = await resolveButrUser(req, res)
  if (!hiveUsername) {
    const ws = req.cookies?.[WSESSION_COOKIE_NAME]
    const wu = ws && verifyWalletSession(ws)
    if (wu) hiveUsername = wu
  }
  if (!hiveUsername) {
    const authHeader = req.headers.authorization || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (bearer) hiveUsername = await verifyHiveSignerToken(bearer)
  }
  if (!hiveUsername) {
    res.status(401).json({ error: 'Sign in to manage your guest list' })
    return null
  }

  const permlink = String(req.params.permlink || '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(permlink)) {
    res.status(400).json({ error: 'invalid permlink' })
    return null
  }

  // Ownership is checked against the embed record, which is the source of truth
  // for who uploaded the asset. Never trust a client-supplied owner.
  let video
  try {
    const r = await fetch(`${EMBED_API_BASE.replace(/\/+$/, '')}/video/${encodeURIComponent(permlink)}`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) { res.status(404).json({ error: 'video not found' }); return null }
    video = await r.json()
  } catch {
    res.status(502).json({ error: 'could not verify video ownership' })
    return null
  }

  if (String(video?.owner || '').toLowerCase() !== hiveUsername.toLowerCase()) {
    console.warn(`[gated] @${hiveUsername} tried to touch the guest list of ${permlink} owned by @${video?.owner}`)
    res.status(403).json({ error: 'You can only manage guest lists on your own videos' })
    return null
  }
  if (video?.gated !== true) {
    res.status(400).json({ error: 'That video is not members-only' })
    return null
  }

  return { user: hiveUsername, video, permlink }
}

// Read the current guest list, so the editor can show who is already invited.
app.get('/api/gated/:permlink/allowlist', baseLimiter, async (req, res) => {
  try {
    const ctx = await resolveGatedVideoOwner(req, res)
    if (!ctx) return undefined

    const r = await fetch(
      `${GATE_URL.replace(/\/+$/, '')}/internal/videos/${encodeURIComponent(ctx.video.gate_video_id || ctx.permlink)}`,
      { headers: { 'X-API-Key': GATE_INTERNAL_API_KEY }, signal: AbortSignal.timeout(8000) }
    )
    // A gated video that finished encoding is registered with the gate; one that
    // has not got there yet simply has no list to show.
    if (r.status === 404) return res.json({ allowlist: [], publicAt: null, registered: false })
    if (!r.ok) return res.status(502).json({ error: 'Could not read the guest list' })

    const body = await r.json()
    return res.json({
      allowlist: body.allowlist ?? [],
      // Early access (members first, everyone from then on), for the same card.
      publicAt: body.publicAt ? new Date(body.publicAt).toISOString() : null,
      registered: true,
    })
  } catch (err) {
    console.error('GET /api/gated/:permlink/allowlist error:', err.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

app.patch('/api/gated/:permlink/allowlist', baseLimiter, async (req, res) => {
  try {
    const ctx = await resolveGatedVideoOwner(req, res)
    if (!ctx) return undefined
    const { user: hiveUsername, video, permlink } = ctx

    const list = req.body?.allowlist
    if (!Array.isArray(list) || list.length > 500) {
      return res.status(422).json({ error: 'allowlist must be an array of at most 500 usernames' })
    }
    const names = [...new Set(list.map((u) => String(u).trim().toLowerCase().replace(/^@/, '')))]
    const bad = names.find((n) => !HIVE_USER_RE.test(n))
    if (bad !== undefined) {
      return res.status(422).json({ error: `"${bad}" is not a valid Hive account name` })
    }

    const gateRes = await fetch(
      `${GATE_URL.replace(/\/+$/, '')}/internal/videos/${encodeURIComponent(video.gate_video_id || permlink)}/allowlist`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': GATE_INTERNAL_API_KEY },
        body: JSON.stringify({ allowlist: names }),
        signal: AbortSignal.timeout(8000),
      }
    )
    if (!gateRes.ok) {
      const text = await gateRes.text().catch(() => '')
      console.error(`[gated] gate rejected allowlist update for ${permlink}: ${gateRes.status} ${text}`)
      return res.status(502).json({ error: 'Could not update the guest list' })
    }

    const body = await gateRes.json()
    console.log(`[gated] @${hiveUsername} set ${names.length} guest(s) on ${permlink}`)
    return res.json({ success: true, allowlist: body.allowlist ?? names })
  } catch (err) {
    console.error('PATCH /api/gated/:permlink/allowlist error:', err.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// Early access: members first, everyone from publicAt on. null makes the video
// members-only for good again; a past date opens it now. Same owner check as the
// guest list. The upload-time date travels through embedvideos (`public_at`),
// so this only changes it later, and a video the gate has no row for yet (still
// encoding) answers 409.
app.patch('/api/gated/:permlink/public-at', baseLimiter, async (req, res) => {
  try {
    const ctx = await resolveGatedVideoOwner(req, res)
    if (!ctx) return undefined
    const raw = req.body?.publicAt
    let publicAt = null
    if (raw !== null) {
      if (typeof raw !== 'string' && typeof raw !== 'number') {
        return res.status(422).json({ error: 'publicAt must be a date or null' })
      }
      const d = new Date(raw)
      if (Number.isNaN(d.getTime())) return res.status(422).json({ error: 'publicAt is not a valid date' })
      if (d.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) {
        return res.status(422).json({ error: 'publicAt may be at most a year ahead' })
      }
      publicAt = d.toISOString()
    }
    const gateRes = await fetch(
      `${GATE_URL.replace(/\/+$/, '')}/internal/videos/${encodeURIComponent(ctx.video.gate_video_id || ctx.permlink)}/public-at`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': GATE_INTERNAL_API_KEY },
        body: JSON.stringify({ publicAt }),
        signal: AbortSignal.timeout(8000),
      }
    )
    if (gateRes.status === 404) {
      return res.status(409).json({ error: 'The video is still processing. Try again once it is ready.' })
    }
    if (!gateRes.ok) {
      const text = await gateRes.text().catch(() => '')
      console.error(`[gated] gate rejected public-at update for ${ctx.permlink}: ${gateRes.status} ${text}`)
      return res.status(502).json({ error: 'Could not update the early access date' })
    }
    const body = await gateRes.json().catch(() => ({}))
    console.log(`[gated] @${ctx.user} set early access on ${ctx.permlink} to ${publicAt || 'off'}`)
    return res.json({ success: true, publicAt: body.publicAt ?? publicAt })
  } catch (err) {
    console.error('PATCH /api/gated/:permlink/public-at error:', err.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
})

// The account a batch acts for: its first operation's signer. Used only to pick
// between identities the request has ALREADY proven (see /api/broadcast).
function actingAccount(operations) {
  const [opType, opData] = (Array.isArray(operations) && operations[0]) || []
  if (!opData || typeof opData !== 'object') return null
  if (opType === 'custom_json') return (opData.required_posting_auths || [])[0] || null
  const field = OP_USER_FIELD[opType]
  return field ? opData[field] || null : null
}

app.post('/api/broadcast', broadcastLimiter, async (req, res) => {
  try {
    let hiveUsername = null

    // Every identity this request proves, each verified on its own:
    // 1) ButrAuth httpOnly session cookie — auto-refreshed when the (1 hour)
    //    access token has expired, so the session lasts as long as the refresh
    //    token rather than dying mid-use.
    // 2) SIWH wallet session cookie (Keychain/HiveAuth/PeakVault/Ledger): the
    //    user proved posting-key control at login, so the username is bound to a
    //    server-signed cookie — no public-key impersonation possible.
    // 3) HiveSigner access token via Authorization: Bearer (HiveSigner users
    //    can't sign client-side; verify the token and post on their behalf).
    //
    // A browser can carry more than one: a Butter Auth login with another
    // account in another tab leaves its cookie next to this tab's wallet session.
    // Taking the Butter Auth one first then made every action of the wallet
    // account fail ("You do not hold posting authority over @<them>"). So use the
    // proven identity the operations act for, else the first in the order above.
    // Choosing among identities the requester already proved grants nothing new;
    // the per-operation checks in broadcastAsThreespeak still apply.
    const proven = []
    const butrUser = await resolveButrUser(req, res)
    if (butrUser) proven.push(butrUser)
    const ws = req.cookies?.[WSESSION_COOKIE_NAME]
    const walletUser = ws && verifyWalletSession(ws)
    if (walletUser) proven.push(walletUser)
    const authHeader = req.headers.authorization || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    let hivesignerUnavailable = false
    if (bearer) {
      const hs = await verifyHiveSignerTokenDetailed(bearer)
      if (hs.name) proven.push(hs.name)
      hivesignerUnavailable = !!hs.unavailable
    }
    if (proven.length) {
      const wanted = actingAccount(req.body?.operations)
      hiveUsername = proven.find((u) => u === wanted) || proven[0]
    }

    // 4) LEGACY app-key path (wallet logins that haven't established a session).
    //    Trusts the PUBLIC app key + a CLAIMED username, so anyone with the key
    //    (it ships in the frontend bundle) could act as any opted-in user —
    //    posting-level only. Disabled by ALLOW_APPKEY_AUTH=0, which makes the
    //    SIWH session cookie (path 2) mandatory for wallet logins.
    if (!hiveUsername && ALLOW_APPKEY_AUTH) {
      const apiKey = req.headers['x-api-key'] || ''
      if (EMBED_API_KEY && apiKey === EMBED_API_KEY) {
        const claimed = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
        const ops = Array.isArray(req.body?.operations) ? req.body.operations : []
        const postingOpsOnly = ops.length > 0 && ops.every(
          ([t]) => t === 'comment' || t === 'comment_options' || t === 'custom_json' || t === 'vote' || t === 'account_update2'
        )
        // Never a Magi contract call (3Speak Points burns and transfers): with
        // a claimed name that would spend someone else's points.
        const contractCall = ops.some(([t, o]) => t === 'custom_json' && /^vsc\./.test(String(o?.id || '')))
        if (claimed && (!postingOpsOnly || contractCall)) {
          return res.status(403).json({ error: 'Operation not allowed for app-key auth' })
        }
        if (claimed) {
          console.warn(`[appkey-auth] /api/broadcast acting as @${claimed} via legacy public-app-key path (no SIWH session)`)
          hiveUsername = claimed
        }
      }
    }

    if (!hiveUsername && hivesignerUnavailable) {
      return res.status(503).json({ error: 'HiveSigner could not be reached. Please try again in a moment.' })
    }
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })

    return await broadcastAsThreespeak(hiveUsername, req.body.operations, res)
  } catch (err) {
    console.error('Broadcast error:', err.message)
    res.status(500).json({ error: hiveRejection(err) || 'Broadcast failed' })
  }
})

// Hive's own rejection of a transaction (RC too low, parent post not found,
// duplicate permlink, ...) is the one error a user can act on, so it goes back
// to the client as the node wrote it, trimmed. Anything else (our config, the
// network) stays the generic message: it describes our server, not their post.
function hiveRejection(err) {
  if (!err || err.name !== 'RPCError') return null
  const msg = String(err.message || '').replace(/\s+/g, ' ').trim()
  return msg ? msg.slice(0, 300) : null
}

// ---------------------------------------------------------------------------
// Delegated challenge signing for OpenPods (Hangouts) and Snapie chat.
//
// These endpoints sign a login *challenge* with @threespeak's posting key on the
// user's behalf, so EVERY login type — including HiveSigner / ManteAuth that
// can't sign client-side — authenticates without a wallet popup. The downstream
// service (Hangouts /auth/verify, Snapie chat /auth/verify) accepts the
// signature because the user granted @threespeak posting authority. This mirrors
// how /api/broadcast already acts for users on 3speak.
//
// SECURITY — these are signing oracles for @threespeak's posting key, so:
//   • username comes ONLY from a server-side credential: the ManteAuth cookie,
//     the wallet session cookie (Keychain/HiveAuth/PeakVault/Ledger logins prove
//     posting-key control once at sign-in), or a verified HiveSigner token.
//     Never the public app key + a claimed name.
//   • each endpoint validates the challenge shape so the signed bytes can never
//     be a serialized Hive transaction (no on-chain replay as @threespeak).
//   • the user must currently grant @threespeak posting authority.
// ---------------------------------------------------------------------------

// Resolve the acting Hive user from cookie → wallet session → HiveSigner token.
async function resolveDelegatedSignUser(req, res) {
  // Same auto-refresh as /api/broadcast — otherwise the OpenPods / chat handover
  // silently broke an hour after login while broadcasting still worked.
  const butrUser = await resolveButrUser(req, res)
  if (butrUser) return butrUser.toLowerCase()

  // SIWH wallet session cookie — the same credential /api/broadcast checks before
  // it will post a video for someone. The user proved posting-key control at login
  // and the username is bound to a server-signed cookie, so a wallet login that has
  // signed in is identified here rather than falling through to the claimed-name
  // path below. This check was missing, which is why the comment underneath used to
  // claim parity with /api/broadcast that did not exist: broadcast tries this first
  // and gates the app key behind a flag, and this helper did neither.
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wu = ws && verifyWalletSession(ws)
  if (wu) return String(wu).toLowerCase()

  const authHeader = req.headers.authorization || ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (bearer) {
    const u = await verifyHiveSignerToken(bearer)
    if (u) return u.toLowerCase()
  }

  // No app-key path here: these sign with @threespeak's posting key, and the
  // public app key plus a claimed name would let anyone sign in to Hangouts (and
  // spend points there) as any account that granted @threespeak. Wallet logins
  // use the wallet session cookie above; without one the page signs with the
  // wallet itself.
  return null
}

// Every account this request is VERIFIABLY signed in as, in the same order and
// under the same rules as resolveDelegatedSignUser. A browser can hold more than
// one login at once (a ButrAuth cookie next to an older wallet session or a
// HiveSigner token), so "the first one found" is not always the account the
// page is acting for. The OpenPods signer names its account in the challenge,
// and checks it against all of these instead.
async function resolveDelegatedSignUsers(req, res) {
  const out = []
  const add = (u) => { const v = String(u || '').toLowerCase(); if (v && !out.includes(v)) out.push(v) }
  add(await resolveButrUser(req, res))
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wu = ws && verifyWalletSession(ws)
  if (wu) add(wu)
  const authHeader = req.headers.authorization || ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (bearer) add(await verifyHiveSignerToken(bearer))
  return out
}

// The account a delegated signer should sign for. The page names it
// (`body.username`, the account it is acting as), and it is used ONLY if this
// request is verifiably signed in as it (resolveDelegatedSignUsers): a browser
// holding a ButrAuth cookie for one account and a wallet session for another
// would otherwise always get the ButrAuth one, and the wallet user was asked to
// log in again on every click. With no name given, the first verified account.
// Returns null when the named account has no verified session in this request;
// callers answer 401 with reason 'not_signed_in_as' so the page knows a wallet
// login (and only that) can fix it. `body.username` only picks among accounts
// this request has proven; it never identifies anyone on its own.
async function resolveRequestedSignUser(req, res) {
  const requested = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
  const signedInAs = await resolveDelegatedSignUsers(req, res)
  if (!requested) return signedInAs[0] || null
  return signedInAs.includes(requested) ? requested : null
}

// True when `hiveUsername` granted @threespeak posting authority at/above threshold.
async function hasThreespeakPostingGrant(hiveUsername) {
  const [account] = await client.database.getAccounts([hiveUsername])
  if (!account) return false
  const grant = account.posting.account_auths.find(([acc]) => acc === HIVE_ACCOUNT)
  return !!grant && grant[1] >= account.posting.weight_threshold
}

const signChallengeLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false })

// POST /api/openpods/sign-challenge — challenge shape: `hivehangouts:<user>:<ts>:<hex>`
app.post('/api/openpods/sign-challenge', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const signedInAs = await resolveDelegatedSignUsers(req, res)
    if (!signedInAs.length) return res.status(401).json({ error: 'Unauthorized' })

    // The challenge names the account it is for; that account has to be one this
    // request is signed in as (see resolveDelegatedSignUsers).
    const challenge = typeof req.body?.challenge === 'string' ? req.body.challenge : ''
    const m = /^hivehangouts:([a-z0-9.-]{3,16}):\d+:[0-9a-f]+$/.exec(challenge)
    if (!m) return res.status(400).json({ error: 'Invalid challenge' })
    const hiveUsername = m[1]
    if (!signedInAs.includes(hiveUsername)) {
      console.warn(`[openpods sign] challenge for @${hiveUsername}, request signed in as ${signedInAs.map((u) => '@' + u).join(', ')}`)
      return res.status(403).json({ error: 'Signed in as a different account' })
    }
    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({ error: 'Authorization required' })
    }

    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(challenge)).toString()
    return res.json({ success: true, signature, username: hiveUsername })
  } catch (err) {
    console.error('OpenPods sign-challenge error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// ---------------------------------------------------------------------------
// POST /api/openpods/announce — server-to-server, called by the hangouts server
// when a stream started from OBS (a stream template) goes live. Nobody is in a
// browser to announce it, so this posts the SAME Hive announcement the browser's
// postFullPost would have (see server/openpodPost.cjs, kept in sync with
// src/utils/openpodAnnounce.js), signed by @threespeak under the host's posting
// grant. Permlink = room name, author = host.
//
// Auth: `X-Announce-Secret` must equal OPENPODS_ANNOUNCE_SECRET (shared with the
// hangouts server); with the variable unset everything is refused. On top of
// that, only direct loopback callers are accepted: the TCP peer must be local AND
// the request must carry no proxy headers, because nginx's /api location also
// reaches us from 127.0.0.1 but always adds X-Forwarded-For / X-Real-IP. Set
// OPENPODS_ANNOUNCE_ALLOW_REMOTE=1 if the hangouts server ever moves off this box.
//
// Body: { host, room, title, description, thumbnail, tags, language, community,
//         communityTitle, declineRewards, rewardPowerup, beneficiaries, portrait,
//         orientation?, premium, dryRun? }
// `premium:false` locks @threespeakfund 10% in, server-side, whatever was sent.
// Replies { ok: true, permlink } | { ok: true, dryRun: true, permlink, operations }
//       | { ok: false, reason: 'invalid'|'no_posting_authority'|'broadcast_failed'|… }
//
// The browser flow does nothing else after announcing: the checker
// `PUT /video/openpod` stamp belongs to the VOD publish (utils/streamVod.js),
// which the hangouts server already performs itself.
// ---------------------------------------------------------------------------
const { normaliseAnnounceInput, buildStreamAnnounceOps } = require('./openpodPost.cjs')
const OPENPODS_ANNOUNCE_SECRET = process.env.OPENPODS_ANNOUNCE_SECRET || ''
const OPENPODS_ANNOUNCE_ALLOW_REMOTE = process.env.OPENPODS_ANNOUNCE_ALLOW_REMOTE === '1'
const announceLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false })

function isDirectLoopbackCall(req) {
  const peer = String(req.socket?.remoteAddress || '')
  const loopback = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1'
  return loopback && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip']
}

function announceSecretMatches(given) {
  if (!OPENPODS_ANNOUNCE_SECRET || typeof given !== 'string' || !given) return false
  // Hash both sides so the compare is constant-time regardless of length.
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(OPENPODS_ANNOUNCE_SECRET).digest()
  return crypto.timingSafeEqual(a, b)
}

// A post at author/permlink already exists? (a retried announce must not edit
// the post or re-send comment_options, which Hive refuses once voted on).
async function hivePostExists(author, permlink) {
  // database_api (not condenser get_content, which hivemind answers with an
  // error for a post that does not exist).
  const r = await client.call('database_api', 'find_comments', { comments: [[author, permlink]] })
  return Array.isArray(r?.comments) && r.comments.length > 0
}

app.post('/api/openpods/announce', announceLimiter, async (req, res) => {
  if (!OPENPODS_ANNOUNCE_SECRET) return res.status(503).json({ ok: false, reason: 'not_configured' })
  if (!OPENPODS_ANNOUNCE_ALLOW_REMOTE && !isDirectLoopbackCall(req)) {
    return res.status(403).json({ ok: false, reason: 'forbidden' })
  }
  if (!announceSecretMatches(req.headers['x-announce-secret'])) {
    return res.status(401).json({ ok: false, reason: 'unauthorized' })
  }

  const parsed = normaliseAnnounceInput(req.body)
  if (!parsed.ok) return res.status(400).json({ ok: false, reason: 'invalid', field: parsed.error })
  const built = buildStreamAnnounceOps(parsed.input)
  if (!built.ok) return res.status(400).json({ ok: false, reason: 'invalid', field: built.error })
  const { host } = parsed.input
  const dryRun = req.body?.dryRun === true

  try {
    if (!(await hasThreespeakPostingGrant(host))) {
      return res.json({ ok: false, reason: 'no_posting_authority' })
    }
    if (await hivePostExists(host, built.permlink)) {
      return res.json({ ok: true, permlink: built.permlink, alreadyPosted: true, ...(dryRun ? { dryRun: true } : {}) })
    }
  } catch (err) {
    console.error('[openpods/announce] chain lookup failed:', err.message)
    return res.json({ ok: false, reason: 'chain_unavailable' })
  }

  if (dryRun) {
    return res.json({ ok: true, dryRun: true, permlink: built.permlink, operations: built.operations })
  }
  if (!POSTING_WIF) return res.status(500).json({ ok: false, reason: 'not_configured' })

  // broadcastAsThreespeak writes an HTTP response; capture it instead so the
  // caller gets this endpoint's { ok, reason } shape. It re-checks the grant and
  // validates every op (author must be the host).
  const out = { code: 200, body: null }
  const shim = {
    status(c) { out.code = c; return shim },
    json(b) { out.body = b; return shim },
  }
  try {
    await broadcastAsThreespeak(host, built.operations, shim)
  } catch (err) {
    console.error(`[openpods/announce] broadcast for @${host}/${built.permlink} failed:`, err.message)
    return res.json({ ok: false, reason: 'broadcast_failed' })
  }
  if (out.code === 200 && out.body?.success) {
    console.log(`[openpods/announce] announced @${host}/${built.permlink}`)
    return res.json({ ok: true, permlink: built.permlink })
  }
  if (out.code === 403 && out.body?.error === 'Authorization required') {
    return res.json({ ok: false, reason: 'no_posting_authority' })
  }
  console.error(`[openpods/announce] broadcast for @${host}/${built.permlink} refused:`, out.code, out.body?.error)
  return res.json({ ok: false, reason: 'broadcast_failed' })
})

// POST /api/snapie-chat/session — chat sign-in through @threespeak.
//
// The server runs the whole Snapie sign-in for the session's own account: it
// asks Snapie for a challenge for THAT name, signs it with @threespeak's posting
// key (accepted because the user granted @threespeak posting authority) and
// hands the browser only the resulting chat session. The browser never gets a
// signature, so it cannot use one for a challenge issued to anybody else.
// Snapie challenges are bare UUIDv4s; anything else is refused.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SNAPIE_CHAT_URL = (process.env.SNAPIE_CHAT_URL || 'https://snapie.io').replace(/\/+$/, '')
app.post('/api/snapie-chat/session', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveDelegatedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })
    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({ error: 'Authorization required' })
    }

    const snapie = async (path, body) => {
      const r = await fetch(`${SNAPIE_CHAT_URL}/api/chat/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      })
      const data = await r.json().catch(() => ({}))
      return { ok: r.ok, status: r.status, data }
    }

    const ch = await snapie('challenge', { username: hiveUsername })
    const challenge = typeof ch.data?.challenge === 'string' ? ch.data.challenge.trim() : ''
    if (!ch.ok || !UUID_RE.test(challenge)) {
      console.error(`[snapie-chat] challenge for @${hiveUsername} refused: HTTP ${ch.status}`)
      return res.status(502).json({ error: 'Chat sign-in failed' })
    }
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(challenge)).toString()
    const vr = await snapie('verify', { username: hiveUsername, challenge, signature })
    if (!vr.ok || typeof vr.data?.token !== 'string' || !vr.data.token) {
      console.error(`[snapie-chat] verify for @${hiveUsername} refused: HTTP ${vr.status}`)
      return res.status(502).json({ error: 'Chat sign-in failed' })
    }
    return res.json({ token: vr.data.token, username: hiveUsername })
  } catch (err) {
    console.error('Snapie-chat session error:', err.message)
    res.status(502).json({ error: 'Chat sign-in failed' })
  }
})

// The old route signed a challenge the browser brought, without knowing whose
// sign-in it was for. Retired: open pages built before the change get a clear
// refusal and fall back to a wallet signature.
app.post('/api/snapie-chat/sign-challenge', (req, res) => {
  res.status(410).json({ error: 'Retired: use /api/snapie-chat/session' })
})

// POST /api/snapie-chat/butrauth-session — chat sign-in for ButrAuth logins.
//
// Warm-up users have no Hive account, so there is nothing to sign a chat
// challenge with, and the route above cannot serve them. Snapie instead accepts
// the user's ButrAuth access token (POST /api/chat/auth/butrauth) and answers
// with a chat session: `~<butrauth userId>` for a warm-up user, their Hive name
// otherwise. The token sits in an httpOnly cookie, so the server forwards it;
// the browser only ever receives the chat session.
//
// Hive-account ButrAuth users go through here first too: their first sign-in
// under the new Hive name is what moves their warm-up conversations onto it.
//
// 404 `not_enabled` while Snapie has not switched ButrAuth sign-in on.
app.post('/api/snapie-chat/butrauth-session', signChallengeLimiter, async (req, res) => {
  try {
    const session = await resolveButrSession(req, res)
    if (!session) return res.status(401).json({ error: 'Unauthorized' })

    const r = await fetch(`${SNAPIE_CHAT_URL}/api/chat/auth/butrauth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: session.token }),
      signal: AbortSignal.timeout(10000),
    })
    // A Snapie without the route answers its HTML page with a 200, not a 404.
    const isJson = (r.headers.get('content-type') || '').includes('application/json')
    if (r.status === 404 || !isJson) return res.status(404).json({ error: 'not_enabled' })
    const data = await r.json().catch(() => ({}))
    if (!r.ok || typeof data.token !== 'string' || typeof data.username !== 'string') {
      // 409 = a warm-up token that outlived its graduation; the next refresh
      // carries the Hive name. Everything else is Snapie refusing or failing.
      return res.status(r.status === 409 ? 409 : 502).json({ error: data.error || 'Chat sign-in failed' })
    }
    return res.json({
      token: data.token,
      username: data.username,
      displayName: data.displayName || null,
      warmup: !!data.warmup,
    })
  } catch (err) {
    console.error('Snapie-chat butrauth-session error:', err.message)
    res.status(502).json({ error: 'Chat sign-in failed' })
  }
})

// POST /api/ads/opt-out-signature — sign a creator's ad preference on their behalf.
//
// HiveSigner and Butter Auth sessions hold no signing key in the browser, so those
// creators could never sign the checker's ad-preference message client-side. Without
// this endpoint the people least able to sign would be the only ones unable to turn
// ads off on their own videos — which is exactly backwards for a consent control.
//
// The client sends ONLY a boolean. The message is built here, from the username the
// session resolves to, in the canonical form the checker expects. That is the whole
// safety argument: unlike a generic signing oracle this can never be steered into
// signing arbitrary bytes (a transaction digest, say), because the caller supplies
// none of them. Compare the snapie-chat endpoint, which has to validate a UUID shape
// for the same reason.
app.post('/api/ads/opt-out-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveDelegatedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })

    // Must be a real boolean: `undefined` would quietly become "off" and turn ads
    // off for someone who never asked.
    if (typeof req.body?.adsEnabled !== 'boolean') {
      return res.status(400).json({ error: 'adsEnabled must be true or false' })
    }
    const adsEnabled = req.body.adsEnabled
    // Banners and tickers but no video rolls. Optional (older clients never send
    // it) and only signed with ads on, as the 'no-rolls' mode.
    const rollsRaw = req.body.rollsEnabled
    if (rollsRaw !== undefined && typeof rollsRaw !== 'boolean') {
      return res.status(400).json({ error: 'rollsEnabled must be true or false' })
    }
    // "Ads on your audio": optional too, and signed as a '+audio' / '+no-audio'
    // suffix on the mode, only with ads on.
    const audioRaw = req.body.audioEnabled
    if (audioRaw !== undefined && typeof audioRaw !== 'boolean') {
      return res.status(400).json({ error: 'audioEnabled must be true or false' })
    }
    const baseMode = !adsEnabled ? 'off' : (rollsRaw === false ? 'no-rolls' : 'on')
    const mode = adsEnabled && audioRaw !== undefined ? `${baseMode}${audioRaw ? '+audio' : '+no-audio'}` : baseMode

    // The community's cut of the creator pool. Signed along with everything else so
    // a signature cannot be lifted from one split and reused on another — this is
    // the field that decides where money goes. Absent means 0.
    const shareRaw = req.body.communitySharePct
    const communitySharePct = shareRaw === undefined || shareRaw === null
      ? AD_DEFAULT_COMMUNITY_PCT
      : Number(shareRaw)
    if (!Number.isInteger(communitySharePct) || communitySharePct < 0 || communitySharePct > AD_CREATOR_POOL_PCT) {
      return res.status(400).json({ error: `communitySharePct must be a whole number between 0 and ${AD_CREATOR_POOL_PCT}` })
    }

    // We sign as @threespeak, so the grant has to actually exist — otherwise the
    // checker would reject the signature anyway and the user would see a cryptic
    // failure instead of a reason.
    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Turning ads off from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to set it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with prefsMessage() in 3speakchecks/routes/advertise.js.
    const message = ['3speak-ads', 'creator-prefs', hiveUsername, mode,
      String(communitySharePct), String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()

    return res.json({ success: true, signature, timestamp, username: hiveUsername, communitySharePct })
  } catch (err) {
    console.error('Ads opt-out signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/captions/edit-signature — sign a caption edit for the video's author.
//
// The checker (routes/subtitleEdit.js) only stores corrected captions with a
// signature from the author's posting authority. HiveSigner and Butter Auth
// sessions hold no key in the browser, so this signs as @threespeak under the
// grant the author gave it — the same delegated shape as the ad preferences.
//
// The author in the message is the SESSION user, never a value from the body, so
// this can only ever sign "I am editing captions on my own video". The client
// supplies the permlink, the language and the SHA-256 of the SRT; all three are
// shape-checked, so the signed bytes are always the fixed caption-edit message.
//
// 🔒 Stricter than the other signers: the legacy public-app-key path (claimed
// username) is NOT accepted here. It would let anyone holding the public key
// rewrite the captions of every account that granted @threespeak. Wallet logins
// get a SIWH session cookie instead (or sign in their wallet).
app.post('/api/captions/edit-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    delete req.headers['x-api-key'] // see 🔒 above
    const hiveUsername = await resolveDelegatedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })

    const permlink = typeof req.body?.permlink === 'string' ? req.body.permlink : ''
    const lang = typeof req.body?.lang === 'string' ? req.body.lang.toLowerCase() : ''
    const srtSha256 = typeof req.body?.srtSha256 === 'string' ? req.body.srtSha256.toLowerCase() : ''
    if (!/^[a-z0-9-]{1,255}$/.test(permlink) || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(lang) || !/^[0-9a-f]{64}$/.test(srtSha256)) {
      return res.status(400).json({ error: 'Invalid request' })
    }

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Saving captions from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with editMessage() in 3speakchecks/routes/subtitleEdit.js.
    const message = ['3speak-captions', 'edit', hiveUsername, permlink, lang, srtSha256, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername })
  } catch (err) {
    console.error('Caption edit signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/comments/pin-signature — sign a comment pin/unpin for the video's author.
//
// Same delegated shape and the same 🔒 as the caption edit above: the author in
// the message is the SESSION user, never a value from the body, so this can only
// ever sign "I am pinning a comment on my own video", and the public-app-key path
// is not accepted. The checker (routes/commentPins.js) verifies it.
app.post('/api/comments/pin-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    delete req.headers['x-api-key'] // see 🔒 on /api/captions/edit-signature
    const hiveUsername = await resolveRequestedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized', reason: 'not_signed_in_as' })

    const permlink = typeof req.body?.permlink === 'string' ? req.body.permlink : ''
    const comment = typeof req.body?.comment === 'string' ? req.body.comment : ''
    const action = req.body?.pinned === true ? 'pin' : req.body?.pinned === false ? 'unpin' : ''
    if (!/^[a-z0-9-]{1,255}$/.test(permlink) || !/^[a-z0-9-]{1,255}$/.test(comment) || !action) {
      return res.status(400).json({ error: 'Invalid request' })
    }

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Pinning from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with pinMessage() in 3speakchecks/routes/commentPins.js.
    const message = ['3speak-comments', action, hiveUsername, permlink, comment, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername })
  } catch (err) {
    console.error('Comment pin signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/stories/keep-signature — sign "keep my live story as a short".
//
// Same delegated shape and the same 🔒 as the comment pin above: the author in the
// message is the SESSION user, never a value from the body, so this can only ever
// sign "I am keeping my own story". The checker (routes/stories.js, POST
// /stories/keep) verifies it and only touches a live story of that user.
app.post('/api/stories/keep-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    delete req.headers['x-api-key'] // see 🔒 on /api/captions/edit-signature
    const hiveUsername = await resolveRequestedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized', reason: 'not_signed_in_as' })

    const permlink = typeof req.body?.permlink === 'string' ? req.body.permlink : ''
    if (!/^[a-z0-9-]{1,255}$/.test(permlink)) {
      return res.status(400).json({ error: 'Invalid request' })
    }

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Keeping a story from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with keepMessage() in 3speakchecks/routes/stories.js.
    const message = ['3speak-stories', 'keep', hiveUsername, permlink, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername })
  } catch (err) {
    console.error('Story keep signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/supports/hide-signature — sign a creator hiding (or unhiding) a tip
// they received, so it no longer shows on their profile.
//
// Same delegated shape and the same 🔒 as the comment pin above: the author in the
// message is the SESSION user, never a value from the body, so this can only ever
// sign "I am hiding a tip sent to me", and the public-app-key path is not
// accepted. The checker (routes/supports.js, POST /supports/hide) verifies it and
// only touches a tip whose author is that user.
app.post('/api/supports/hide-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    delete req.headers['x-api-key'] // see 🔒 on /api/captions/edit-signature
    const hiveUsername = await resolveRequestedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized', reason: 'not_signed_in_as' })

    const trxId = typeof req.body?.trx_id === 'string' ? req.body.trx_id.toLowerCase() : ''
    const action = req.body?.hidden === true ? 'hide' : req.body?.hidden === false ? 'unhide' : ''
    if (!/^[a-f0-9]{40}$/.test(trxId) || !action) {
      return res.status(400).json({ error: 'Invalid request' })
    }

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Hiding a tip from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with hideMessage() in 3speakchecks/routes/supports.js.
    const message = ['3speak-supports', action, hiveUsername, trxId, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername })
  } catch (err) {
    console.error('Support hide signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/memberships/sign — sign a creator's channel membership settings, or
// one of their paid playlists, or the one-time price of one of their posts, for
// the checker's signed PUTs (3speakchecks routes/memberships.js).
// Body { kind: 'settings'|'playlist'|'post', body: {...} }.
//
// Same delegated shape and the same 🔒 as the comment pin above: the channel in
// the message is the SESSION user, never a value from the body, so this can only
// ever sign "these are MY membership settings". The hash covers the canonical
// JSON of exactly the object the browser then PUTs, so a signature cannot be
// reused for different settings.
// Keep in lockstep with canonicalJson()/signedMessage() in 3speakchecks/utils/memberships.js.
function membershipCanonicalJson(v) {
  if (Array.isArray(v)) return `[${v.map(membershipCanonicalJson).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${membershipCanonicalJson(v[k])}`).join(',')}}`
  }
  return JSON.stringify(v === undefined ? null : v)
}

app.post('/api/memberships/sign', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    delete req.headers['x-api-key'] // see 🔒 on /api/captions/edit-signature
    const hiveUsername = await resolveRequestedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized', reason: 'not_signed_in_as' })

    const kind = ['settings', 'playlist', 'post'].includes(req.body?.kind) ? req.body.kind : ''
    const body = req.body?.body
    if (!kind || !body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Invalid request' })
    const json = membershipCanonicalJson(body)
    if (json.length > 16000) return res.status(400).json({ error: 'Invalid request' })

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Saving memberships from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const hash = cryptoUtils.sha256(Buffer.from(json, 'utf8')).toString('hex')
    const timestamp = Date.now()
    const message = ['3speak-memberships', kind, hiveUsername, hash, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername, hash })
  } catch (err) {
    console.error('Memberships signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/ads/viewer-signature — sign a VIEWER's reward opt-in on their behalf.
//
// Same delegated-signing shape as the creator preference above, and needed for the
// same reason: HiveSigner and Butter Auth sessions hold no key in the browser, so
// without this the viewers least able to sign would be the only ones unable to
// consent to being paid.
//
// ⚠️ The thing being signed here is CONSENT to store a username against viewing.
// It is deliberately not derivable from anything the client sends except the
// logged-in identity this server already established: the body carries a boolean
// and nothing else, so this endpoint cannot be steered into signing a claim about
// somebody else.
// POST /api/verify/sign — sign a social-link check/unlink for the checker's /verify.
//
// HiveSigner and Butter Auth sessions hold no key in the browser, so they could
// never link a YouTube channel ("message signing is unsupported in HiveSigner").
// Same delegated shape as the ads signatures: we sign as @threespeak under the
// posting authority the user granted, and the checker accepts @threespeak as a
// delegate in requireHiveSignature.
//
// 🚨 Identity comes ONLY from a credential we can prove (resolveProvenViewer), never
// the app-key-plus-claimed-name path: that path would let anyone link a channel to
// anyone. The message is built here, in lockstep with buildMessage() in
// 3speakchecks/utils/hiveAuth.js, from that proven name.
app.post('/api/verify/sign', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveProvenViewer(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })

    const action = String(req.body?.action || '')
    const platform = String(req.body?.platform || '')
    const platformUsername = String(req.body?.platform_username || '').trim()
    if (!['check', 'unlink'].includes(action)) return res.status(400).json({ error: 'invalid action' })
    if (!/^[a-z0-9_-]{1,32}$/.test(platform)) return res.status(400).json({ error: 'invalid platform' })
    if (!platformUsername || platformUsername.length > 200 || platformUsername.includes('|')) {
      return res.status(400).json({ error: 'invalid platform_username' })
    }

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Linking an account from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to sign it directly instead.`,
      })
    }

    const timestamp = Date.now()
    const message = ['3speak-social-verifier', action, hiveUsername.toLowerCase(), platform, platformUsername, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ signature, timestamp, hive_username: hiveUsername.toLowerCase() })
  } catch (err) {
    console.error('Verify sign error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

app.post('/api/ads/viewer-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveDelegatedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })

    // A real boolean. `undefined` becoming "on" would opt somebody into being
    // identified because their client sent a malformed body.
    if (typeof req.body?.rewardsEnabled !== 'boolean') {
      return res.status(400).json({ error: 'rewardsEnabled must be true or false' })
    }
    const rewardsEnabled = req.body.rewardsEnabled

    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Setting this from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to set it directly instead.`,
      })
    }

    const timestamp = Date.now()
    // Keep in lockstep with viewerPrefsMessage() in 3speakchecks/routes/advertise.js.
    const message = ['3speak-ads', 'viewer-prefs', hiveUsername, rewardsEnabled ? 'on' : 'off',
      String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()

    return res.json({ success: true, signature, timestamp, username: hiveUsername, rewardsEnabled })
  } catch (err) {
    console.error('Ads viewer signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/ads/listener-signature: sign a listener's consent to LISTENER rewards
// on their behalf. The same delegated shape as the viewer consent above, with its
// own message, so agreeing to one is never a signature for the other.
app.post('/api/ads/listener-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveDelegatedSignUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Unauthorized' })
    if (typeof req.body?.listenEnabled !== 'boolean') {
      return res.status(400).json({ error: 'listenEnabled must be true or false' })
    }
    const listenEnabled = req.body.listenEnabled
    if (!(await hasThreespeakPostingGrant(hiveUsername))) {
      return res.status(403).json({
        error: `Setting this from here needs @${HIVE_ACCOUNT} posting authority on your account. Log in with Keychain, HiveAuth, PeakVault or Ledger to set it directly instead.`,
      })
    }
    const timestamp = Date.now()
    // Keep in lockstep with listenerPrefsMessage() in 3speakchecks/routes/advertise.js.
    const message = ['3speak-ads', 'listener-prefs', hiveUsername, listenEnabled ? 'on' : 'off',
      String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
    return res.json({ success: true, signature, timestamp, username: hiveUsername, listenEnabled })
  } catch (err) {
    console.error('Ads listener signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/ads/identity-signature — prove who is logged in, so /advertise can list
// their own applications without them keeping a reference code around.
//
// The checker will not answer "which applications does @x have" on a name alone:
// behind a reference sit contact details, a stated budget, the applicant's brief and
// our private note to them. So it wants a signature, and this endpoint produces one
// for the logins that cannot sign in the browser.
//
// It deliberately does NOT use resolveDelegatedSignUser(). That helper's last branch
// accepts the public app key plus a CLAIMED username, which is fine for a broadcast
// the user is watching happen and useless as proof here — it would let anyone read
// anyone's application by typing a name. Only a real server-side session counts:
// a Butter Auth cookie, a wallet-login session (proved with the posting key at
// login), or a HiveSigner token we verify with HiveSigner itself.
//
// It signs a VOUCH ('mine-vouch'), not the user's own 'mine' message: "we verified a
// session for @x". The checker accepts that from @threespeak's own key without a
// posting grant, because it only lists what @x already owns. So every login type sees
// its products on arrival with no wallet prompt. (Owner's call, 2026-10-03.)
app.post('/api/ads/identity-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })

    let hiveUsername = await resolveVerifiedHiveUser(req, res)
    if (!hiveUsername) {
      const authHeader = req.headers.authorization || ''
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
      if (bearer) hiveUsername = await verifyHiveSignerToken(bearer)
    }
    // This message is shown to the user as-is on /advertise, so it says what to do
    // rather than just refusing. A bare "Unauthorized" is the right status and the
    // wrong sentence.
    if (!hiveUsername) {
      return res.status(401).json({
        error: 'Your login has expired. Log out and log in again to see your products.',
      })
    }
    hiveUsername = hiveUsername.toLowerCase()

    const timestamp = Date.now()
    // Keep in lockstep with mineVouchMessage() in 3speakchecks/routes/advertise.js.
    const message = ['3speak-ads', 'mine-vouch', hiveUsername, String(timestamp)].join('|')
    const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()

    return res.json({ success: true, signature, timestamp, username: hiveUsername, vouched: true })
  } catch (err) {
    console.error('Ads identity signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// Announcement vouches: "we verified a session for @x", signed by @threespeak's own
// posting key, so the checker can (a) hand @x the announcements addressed to them and
// (b) file @x's replies under a PROVEN name. See 3speakchecks/routes/announcements.js.
//
// Same evidence rules as /api/ads/identity-signature above: a Butter Auth cookie, a
// wallet-login session or a HiveSigner token, never the app key plus a claimed name.
// Each vouch has its own action word, and the reply one is bound to the announcement
// number, so neither is any use for anything else. Keep both messages in lockstep
// with readVouchMessage() / replyVouchMessage() in the checker.
async function resolveAnnouncementUser(req, res) {
  let hiveUsername = await resolveVerifiedHiveUser(req, res)
  if (!hiveUsername) {
    const authHeader = req.headers.authorization || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (bearer) hiveUsername = await verifyHiveSignerToken(bearer)
  }
  if (hiveUsername) return hiveUsername.toLowerCase()
  // A warm-up user has no Hive name yet: vouch for their handle as `~handle`.
  // Hive names cannot contain `~`, so this can never prove a Hive account, and a
  // message addressed to one is never readable by a handle of the same spelling.
  const session = await resolveButrSession(req, res)
  const handle = session?.claims?.incubation && session.claims.handle
  return handle ? `~${String(handle).toLowerCase()}` : null
}

function signVouch(parts) {
  const timestamp = Date.now()
  const message = [...parts, String(timestamp)].join('|')
  const signature = PrivateKey.fromString(POSTING_WIF).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
  return { signature, timestamp }
}

// POST /api/announcements/read-signature: lets the popup ask for the announcements
// addressed to this account. Called once per app load by logged-in users.
app.post('/api/announcements/read-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const hiveUsername = await resolveAnnouncementUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Not signed in' })
    return res.json({ success: true, username: hiveUsername, ...signVouch(['3speak-announce', 'read-vouch', hiveUsername]) })
  } catch (err) {
    console.error('Announcement read signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/podcasts/signature { action, payload }: vouches that this session is the
// listener changing their own outside-podcast list (follow, unfollow, notify on/off).
// Same evidence and the same `~handle` rule as the announcement vouches above; the
// checker (routes/podcasts.js) accepts a vouch there because the list is 3Speak's
// own off-chain data, never a Hive operation or money. Keep podcastMessage() in
// lockstep with the checker and src/lib/podcasts.js.
const PODCAST_VOUCH_PAYLOAD = {
  subscribe: /^[0-9a-f]{64}$/,          // sha256 of the URLs, one per line
  resolve: /^[0-9a-f]{64}$/,            // sha256 of one feed URL a playlist owner adds (no follow)
  unsubscribe: /^[0-9a-f]{24}$/,        // feed id
  notify: /^[0-9a-f]{24}:(?:on|off)$/,  // feed id + switch
  progress: /^session$/,                // listening progress, reused for up to a day
  // Who is listening, for listener rewards (3speakchecks routes/audioListen.js
  // proveListener), reused for up to a day. Only names the signed-in account.
  listen: /^session$/,
  // Saving push-notification choices (3speakchecks routes/push.js proofFor,
  // `3speak-podcasts|push-vouch|<user>|session|<ms>`), reused for up to a day.
  push: /^session$/,
  // Reading a private podcast feed: the vouch the site puts in URLs (src/lib/
  // feedVouch.js, 3speakchecks routes/podcasts.js readerOf), its own action word
  // so a URL in a log proves nothing for points or progress.
  feed: /^session$/,
  // Spending or sending points (3speakchecks utils/pointsAuth.js
  // requirePointsSpender): asked for right before each spend and good there for
  // 15 minutes, so the day-long session vouch never has to move points.
  spend: /^session$/,
}
app.post('/api/podcasts/signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const action = typeof req.body?.action === 'string' ? req.body.action : ''
    const payload = typeof req.body?.payload === 'string' ? req.body.payload : ''
    const shape = PODCAST_VOUCH_PAYLOAD[action]
    if (!shape || !shape.test(payload)) return res.status(400).json({ error: 'Invalid request' })
    // The page may name the account it acts for (`username`): then only a VERIFIED
    // session of exactly that account counts, so a second login in the same
    // browser is never vouched for in its place. With no name, as before: the
    // first verified session, or a warm-up user's `~handle`.
    const requested = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : ''
    const hiveUsername = requested
      ? ((await resolveVerifiedHiveUsers(req, res)).includes(requested) ? requested : null)
      : await resolveAnnouncementUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Not signed in', reason: 'not_signed_in_as' })
    return res.json({ success: true, username: hiveUsername, ...signVouch(['3speak-podcasts', `${action}-vouch`, hiveUsername, payload]) })
  } catch (err) {
    console.error('Podcast signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// Every account this request PROVES it is signed in as: a Butter Auth cookie, a
// wallet-login session (posting key proved at login), a HiveSigner token verified
// with hivesigner.com. Never the app key plus a claimed name. A browser can hold
// more than one of these at once (a Butter Auth login in one tab next to a
// Keychain session in another), so callers pick the account they act for from
// this list instead of taking whichever comes first.
async function resolveVerifiedHiveUsers(req, res) {
  const out = []
  const add = (u) => { const v = String(u || '').toLowerCase(); if (v && HIVE_USER_RE.test(v) && !out.includes(v)) out.push(v) }
  add(await resolveButrUser(req, res))
  add(renewWalletSession(req, res))
  const authHeader = req.headers.authorization || ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (bearer) add(await verifyHiveSignerToken(bearer))
  return out
}

// POST /api/scheduled-posts/signature { action, owner, permlink, scheduledOn? }:
// the owner's proof for a write to the checker's scheduled posts (create, update,
// cancel; 3speakchecks routes/scheduledPosts.js). The checker's cron publishes a
// queued post AS its owner, so it wants the write signed under the owner's posting
// authority. A HiveSigner or Butter Auth session holds no key in the browser, so
// @threespeak signs it here under the grant the owner gave it (which the cron needs
// anyway), once the owner's session is proved.
//
// 🔒 Identity only from resolveVerifiedHiveUsers, never resolveDelegatedSignUser:
// that helper's app-key branch takes a CLAIMED name and would reopen exactly the
// hole this signature closes. The owner named in the body must be one of the
// accounts this request is verifiably signed in as (two logins in one browser: the
// post's owner, not whichever session comes first). The message is built here from
// the validated fields (server/scheduled-post-proof.cjs); it always starts with
// `scheduled-post|`, so it can never be a Hive transaction or another app's message.
const { parseScheduledPostRequest, signScheduledPost } = require('./scheduled-post-proof.cjs')
app.post('/api/scheduled-posts/signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const fields = parseScheduledPostRequest(req.body)
    if (fields.error) return res.status(400).json({ error: fields.error })

    const signedInAs = await resolveVerifiedHiveUsers(req, res)
    if (!signedInAs.includes(fields.owner)) {
      if (signedInAs.length) {
        console.warn(`[scheduled-posts sign] ${fields.action} for @${fields.owner}, request signed in as ${signedInAs.map((u) => '@' + u).join(', ')}`)
      }
      return res.status(401).json({ error: 'Not signed in as this account', reason: 'not_signed_in_as' })
    }

    let granted
    try {
      granted = await hasThreespeakPostingGrant(fields.owner)
    } catch (err) {
      console.warn('[scheduled-posts sign] posting-grant check failed:', err.message)
      return res.status(502).json({ error: 'Could not check posting authority' })
    }
    if (!granted) {
      return res.status(403).json({
        error: `Scheduling needs @${HIVE_ACCOUNT} posting authority on your account.`,
        reason: 'no_grant',
      })
    }

    res.set('Cache-Control', 'no-store')
    return res.json({ success: true, username: fields.owner, ...signScheduledPost(POSTING_WIF, fields) })
  } catch (err) {
    console.error('Scheduled post signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/video-owner/signature { action, owner, permlink }: the owner's proof
// for a change to one of their own videos on the checker or the upload service,
// which both take the public app key and so cannot tell who is asking
// (server/video-owner-proof.cjs). Identity only from resolveVerifiedHiveUsers,
// for the same reason as the scheduled-post proof above. Nothing is published
// under the posting grant here, so none is required.
const { parseVideoOwnerRequest, signVideoOwner } = require('./video-owner-proof.cjs')
app.post('/api/video-owner/signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const fields = parseVideoOwnerRequest(req.body)
    if (fields.error) return res.status(400).json({ error: fields.error })
    const signedInAs = await resolveVerifiedHiveUsers(req, res)
    if (!signedInAs.includes(fields.owner)) {
      return res.status(401).json({ error: 'Not signed in as this account', reason: 'not_signed_in_as' })
    }
    res.set('Cache-Control', 'no-store')
    return res.json({ success: true, username: fields.owner, ...signVideoOwner(POSTING_WIF, fields) })
  } catch (err) {
    console.error('Video owner signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// POST /api/announcements/reply-signature: proves who wrote a reply. Without it the
// checker still takes the reply, it just stores the name as a claim.
app.post('/api/announcements/reply-signature', signChallengeLimiter, async (req, res) => {
  try {
    if (!POSTING_WIF) return res.status(500).json({ error: 'Server is not configured' })
    const number = Number(req.body?.number)
    if (!Number.isInteger(number) || number < 1) return res.status(400).json({ error: 'Invalid announcement' })
    const hiveUsername = await resolveAnnouncementUser(req, res)
    if (!hiveUsername) return res.status(401).json({ error: 'Not signed in' })
    return res.json({ success: true, username: hiveUsername, ...signVouch(['3speak-announce', 'reply-vouch', hiveUsername, String(number)]) })
  } catch (err) {
    console.error('Announcement reply signature error:', err.message)
    res.status(500).json({ error: 'Signing failed' })
  }
})

// Image upload — sign the standard images.hive.blog "ImageSigningChallenge" with
// @threespeak's posting key and upload on the user's behalf. Lets every login
// (incl. HiveSigner, which can't sign client-side) attach covers/thumbnails with
// no wallet signature. Gated by the shared app key (same trust as the embed
// upload); the image is hosted under @threespeak and needs no user authority.
/* ─── watch tokens ────────────────────────────────────────────────────────────
 *
 * A short-lived, signed assertion of WHO IS WATCHING, for the player service.
 *
 * The player records watch time against a Hive account, and that ledger pays real
 * money, so the name has to be proved rather than claimed. Partner apps prove it with
 * a key we issue them. 3speak.tv cannot hold a key in the browser, so its own frontend
 * asks here instead and the server signs for the session it can already see.
 *
 * 🚨 STRICTER THAN resolveDelegatedSignUser ON PURPOSE. That helper's last branch
 * accepts the PUBLIC app key plus a CLAIMED username, which is fine for a broadcast
 * the user is watching happen and worthless as proof here: it would let anyone mint a
 * token naming anyone, which is exactly the hole this exists to close. Only the three
 * branches that are real evidence count.
 */
const WATCH_TOKEN_SECRET = process.env.WATCH_TOKEN_SECRET || ''
const WATCH_TOKEN_APP = process.env.WATCH_TOKEN_APP || '3speak'
/* Checked only when the session opens, so this need not cover the watch itself. Kept
 * short because the token travels to the browser, and the player service refuses
 * anything claiming more than its own ceiling anyway. */
const WATCH_TOKEN_TTL_S = 600

const watchTokenLimiter = rateLimit({
  windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false,
})

/** Identity we can actually stand behind. Never the claimed-name path. */
async function resolveProvenViewer(req, res) {
  const butrUser = await resolveButrUser(req, res)
  if (butrUser) return String(butrUser).toLowerCase()

  // The user proved posting-key control at login and the name is bound to a
  // server-signed cookie, so a wallet login that signed in counts here.
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wu = ws && verifyWalletSession(ws)
  if (wu) return String(wu).toLowerCase()

  const authHeader = req.headers.authorization || ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (bearer) {
    const u = await verifyHiveSignerToken(bearer)
    if (u) return String(u).toLowerCase()
  }
  return null
}

const b64urlWatch = (b) => Buffer.from(b).toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/**
 * POST /api/watch/token  { owner, permlink } -> { token, viewer }
 *
 * Must stay byte-compatible with verifyViewerToken() in the player service's
 * watchTracking.js: base64url JSON {v,a,p,e} then HMAC-SHA256 of that string.
 *
 * ⚠️ Answers 401 when the login cannot be proved from here, and that is not an error
 * worth showing anybody: the watch simply goes unattributed, exactly as it does for a
 * signed-out viewer. The caller is expected to carry on without a token.
 */
app.post('/api/watch/token', watchTokenLimiter, async (req, res) => {
  try {
    if (!WATCH_TOKEN_SECRET) return res.status(503).json({ error: 'Not configured' })
    const viewer = await resolveProvenViewer(req, res)
    if (!viewer) return res.status(401).json({ error: 'Unauthorized' })

    const owner = String(req.body?.owner || '').trim().toLowerCase()
    const permlink = String(req.body?.permlink || '').trim().toLowerCase()
    if (!/^[a-z0-9._-]{3,32}$/.test(owner) || !/^[a-z0-9._-]{1,64}$/.test(permlink)) {
      return res.status(400).json({ error: 'Invalid owner/permlink' })
    }

    // Bound to ONE video, so a token lifted from the browser is worth the watch it
    // was already for rather than a farm across the catalogue.
    const payload = b64urlWatch(JSON.stringify({
      v: viewer,
      a: WATCH_TOKEN_APP,
      p: `${owner}/${permlink}`,
      e: Math.floor(Date.now() / 1000) + WATCH_TOKEN_TTL_S,
    }))
    const sig = b64urlWatch(crypto.createHmac('sha256', WATCH_TOKEN_SECRET).update(payload).digest())
    return res.json({ token: `${payload}.${sig}`, viewer })
  } catch (err) {
    console.error('Watch token error:', err.message)
    res.status(500).json({ error: 'Token failed' })
  }
})

// Upload an image to images.hive.blog as @threespeak. Returns the URL; throws
// { status, message, upstreamStatus } on failure. Shared by /api/upload-image and
// the batch importer (server-built posts need their thumbnail hosted too).
const { createImageQuotaGate, isQuotaRefusal } = require('./image-quota.cjs')
const imageQuota = createImageQuotaGate()
const QUOTA_MESSAGE = "3Speak's image upload quota is exhausted for now — this is on our side, not your file. Try again later."
function quotaError() {
  return Object.assign(new Error(QUOTA_MESSAGE), { status: 503, retryAfter: imageQuota.retryAfterSec() })
}

async function uploadImageAsThreespeak(img, contentType = 'image/png') {
  if (!POSTING_WIF) throw Object.assign(new Error('Server is not configured'), { status: 500 })
  if (!Buffer.isBuffer(img) || img.length === 0) throw Object.assign(new Error('No image data'), { status: 400 })
  // Quota used up a moment ago: do not ask again yet, every refused request
  // counts against it too (image-quota.cjs). The caller falls back.
  if (imageQuota.retryAfterSec() > 0) throw quotaError()

  // Standard hive.blog image auth: sign sha256("ImageSigningChallenge" + bytes).
  const hash = cryptoUtils.sha256(Buffer.concat([Buffer.from('ImageSigningChallenge'), img]))
  const signature = PrivateKey.fromString(POSTING_WIF).sign(hash).toString()

  const form = new FormData()
  form.append('file', new Blob([img], { type: contentType }), 'image')

  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 20000)
  let hostResp
  try {
    hostResp = await fetch(`https://images.hive.blog/${HIVE_ACCOUNT}/${signature}`, {
      method: 'POST', body: form, signal: ctrl.signal,
    })
  } finally { clearTimeout(t) }

  const data = await hostResp.json().catch(() => ({}))
  if (!hostResp.ok || !data.url) {
    console.error('Image host rejected:', hostResp.status, JSON.stringify(data).slice(0, 200))
    // Tell the caller WHICH failure this is. A 429 from images.hive.blog is the
    // shared @threespeak upload quota running out — it is not the user's file, not
    // retryable in the next second, and not something a generic "upload failed"
    // helps anyone diagnose. It has bitten thumbnails too.
    if (isQuotaRefusal(hostResp.status, data)) {
      imageQuota.trip()
      throw Object.assign(quotaError(), { upstreamStatus: hostResp.status })
    }
    throw Object.assign(new Error('Image host rejected the upload'), { status: 502, upstreamStatus: hostResp.status })
  }
  imageQuota.reset()
  return data.url
}

const imageUploadLimiter = rateLimit({ windowMs: 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false })
const { createImageUploadGuard, imageUploadProofMode } = require('./image-upload-guard.cjs')
const imageUploadGuard = createImageUploadGuard()
app.post('/api/upload-image', imageUploadLimiter, express.raw({ type: () => true, limit: '15mb' }), async (req, res) => {
  try {
    const apiKey = req.headers['x-api-key'] || ''
    if (!EMBED_API_KEY || apiKey !== EMBED_API_KEY) return res.status(401).json({ error: 'Unauthorized' })
    // Who is asking: a session this request proves (image-upload-guard.cjs). The page
    // names the account it acts for in X-Hive-User when a browser holds several.
    const verified = await resolveVerifiedHiveUsers(req, res)
    const named = String(req.headers['x-hive-user'] || '').trim().toLowerCase().replace(/^@/, '')
    const account = named && verified.includes(named) ? named : (verified[0] || null)
    if (!account) {
      if (imageUploadProofMode() === 'enforce') {
        return res.status(401).json({ error: 'Please log in to upload images.', code: 'login_required' })
      }
      console.log('[image-upload] POST /api/upload-image without a signed-in account (logged)')
    }
    // Only a request that would reach the image host counts against today's share.
    if (imageQuota.retryAfterSec() === 0) {
      const take = imageUploadGuard.take({ account, ip: req.ip })
      if (!take.ok) {
        return res.status(429).json({ error: 'Too many image uploads today. Please try again tomorrow.', code: 'daily_limit' })
      }
    }
    const url = await uploadImageAsThreespeak(req.body, req.headers['content-type'] || 'image/png')
    return res.json({ success: true, url })
  } catch (e) {
    if (e.status && e.status !== 500) {
      if (e.retryAfter) res.set('Retry-After', String(e.retryAfter))
      return res.status(e.status).json({ error: e.message, ...(e.upstreamStatus ? { upstreamStatus: e.upstreamStatus } : {}), ...(e.retryAfter ? { retryAfter: e.retryAfter } : {}) })
    }
    console.error('Image upload error:', e.message)
    return res.status(500).json({ error: e.status === 500 ? e.message : 'Image upload failed' })
  }
})

app.get('/api/health', (req, res) => res.json({ ok: true }))

// 🎞️ One video frame decoded with ffmpeg, for browsers that can't read frames
// themselves (the thumbnail editor's Pick frame). See thumbnail-frame.cjs.
require('./thumbnail-frame.cjs').mountThumbnailFrame(app, { apiKey: EMBED_API_KEY })

// 🗺️ Sitemaps of every watchable video, short and channel. See sitemaps.cjs.
require('./sitemaps.cjs').mountSitemaps(app, {
  uri: process.env.MONGODB_URI || '',
  dbName: process.env.DATABASE_NAME,
})

// 🖼️ Share images for communities, profiles, badges, tags, invites, live
// rooms, playlists and audio. See og-cards.cjs.
require('./og-cards.cjs').mountOgCards(app, {
  checkerUrl: (process.env.CHECKER_URL || 'https://checker.3speak.tv').replace(/\/+$/, ''),
  // The same check as /api/referral/invite/:code: a live invite to 3Speak.
  resolveInvite: async (code) => {
    if (!butr || typeof butr.getInvite !== 'function') throw new Error('ButrAuth not ready')
    const inv = await butr.getInvite(code)
    if (!inv.valid || inv.app?.clientId !== MANTEAUTH_CLIENT_ID) return null
    return String(inv.referrer || '').toLowerCase() || null
  },
})

// ⚡ Lightning tips through the creator's v4v.app address. See lightning-tip.cjs.
require('./lightning-tip.cjs').mountLightningTip(app, { client, limiter: baseLimiter })

// 🧩 Section order + settings of a channel's Overview tab. See profile-layout.cjs.
require('./profile-layout.cjs').mountProfileLayout(app, {
  uri: process.env.MONGODB_URI || '',
  dbName: process.env.DATABASE_NAME,
  limiter: baseLimiter,
  // As /api/editor-token: the page names the account it is signed in as, and
  // only a VERIFIED session of exactly that account counts.
  resolveOwner: async (req, res, claimed) => {
    const want = String(claimed || '').toLowerCase()
    const butrUser = await resolveButrUser(req, res)
    const ws = req.cookies?.[WSESSION_COOKIE_NAME]
    const wallet = ws && verifyWalletSession(ws)
    const authHeader = req.headers.authorization || ''
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    const hs = bearer ? await verifyHiveSignerToken(bearer) : null
    const verified = [butrUser, wallet, hs].filter(Boolean).map(u => String(u).toLowerCase())
    const user = want ? verified.find(u => u === want) : verified[0]
    return user && HIVE_USER_RE.test(user) ? user : null
  },
})

// ▶️ YouTube import (verified channel owners only). See youtube-import.cjs.
// The whole importer is OFF unless VIDEO_IMPORT_ENABLED=true (owner's call
// 2026-10-06); each source has its own IMPORT_SOURCE_<NAME> switch inside.
if (process.env.VIDEO_IMPORT_ENABLED === 'true') {
  require('./youtube-import.cjs').mountYoutubeImport(app, {
    resolveUser: resolveProvenViewer,
    limiter: baseLimiter,
    // For the batch importer, which builds and schedules the posts itself.
    uploadImage: uploadImageAsThreespeak,
    hasPostingGrant: hasThreespeakPostingGrant,
    // The owner's proof for the batch's scheduled-post writes, signed as
    // @threespeak under the owner's grant: the owner started the batch from a
    // verified session (resolveProvenViewer), and the batch checks the grant
    // before every post. Null when no key is configured: the write goes unsigned.
    signScheduledPost: (fields) => (POSTING_WIF ? signScheduledPost(POSTING_WIF, fields) : null),
    signVideoOwner: (fields) => (POSTING_WIF ? signVideoOwner(POSTING_WIF, fields) : null),
    // Reading the owner's scheduled posts back from the checker (their own list,
    // utils/privateReads.js there): the same vouch a signed-in page is handed.
    sessionVouch: (user) => (POSTING_WIF ? signVouch(['3speak-podcasts', 'progress-vouch', user, 'session']) : null),
  })
} else {
  console.log('[yt-import] video import is OFF (VIDEO_IMPORT_ENABLED is not true)')
}

// 🤖 Automations (closed beta, Pro): a creator's own workflows. See automations.cjs.
// OFF unless AUTOMATIONS_ENABLED=true. Every post a task makes goes out as the
// creator, signed by @threespeak under their posting grant, and only as a reply
// (a snap, a comment), an upvote, a reblog, or a scheduled post (Short, audio, video):
// `broadcastAutomation` refuses anything else.
{
  const batch = require('./import-batch.cjs')
  const isOwnReblog = (json, user) => {
    try {
      const [action, body] = JSON.parse(json)
      return action === 'reblog' && body?.account === user && !!body.author && !!body.permlink
    } catch { return false }
  }
  async function broadcastAutomation(user, ops) {
    if (!POSTING_WIF) throw new Error('Server is not configured')
    const ok = Array.isArray(ops) && ops.length > 0 && ops.length <= 2
      && ops.every(([type, op]) => (type === 'comment' && op.author === user && op.parent_author)
        || (type === 'vote' && op.voter === user && op.weight > 0 && op.weight <= 10000)
        || (type === 'custom_json' && op.id === 'follow' && op.required_auths?.length === 0
          && op.required_posting_auths?.length === 1 && op.required_posting_auths[0] === user && isOwnReblog(op.json, user)))
    if (!ok) throw new Error('Operation not allowed')
    if (!(await hasThreespeakPostingGrant(user))) throw Object.assign(new Error('3Speak may no longer publish for you'), { code: 'no_grant' })
    return client.broadcast.sendOperations(ops, PrivateKey.fromString(POSTING_WIF))
  }
  require('./automations.cjs').mountAutomations(app, {
    resolveUser: resolveProvenViewer,
    limiter: baseLimiter,
    isPro: (user) => isPro(user),
    hasPostingGrant: hasThreespeakPostingGrant,
    hiveCall: (method, params) => {
      const [api, name] = method.split('.')
      return client.call(api, name, params)
    },
    broadcast: broadcastAutomation,
    indexSnap: (author, permlink) => fetch(`${CHECKER_URL}/snaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ author, permlink }),
      signal: AbortSignal.timeout(10000),
    }),
    uploadImage: uploadImageAsThreespeak,
    snapsContainer: batch.snapsContainer,
    mintUploadToken: batch.mintUploadToken,
    tusUpload: batch.tusUpload,
    commissionEncode: batch.commissionEncode,
    buildPost: batch.buildPost,
    buildAudioPost: batch.buildAudioPost,
    uploadAudio: batch.uploadAudio,
    setAudioThumbnail: batch.setAudioThumbnail,
    scheduleOnChecker: batch.scheduleOnChecker,
    signScheduledPost: (fields) => (POSTING_WIF ? signScheduledPost(POSTING_WIF, fields) : null),
    signVideoOwner: (fields) => (POSTING_WIF ? signVideoOwner(POSTING_WIF, fields) : null),
  })
}

// === Blog to podcast (server/narration.cjs) ===
// A creator's own written post read out by a Piper voice; the app publishes
// the MP3 with the audio uploader. Off unless NARRATION_ENABLED=true.
require('./narration.cjs').mountNarration(app, {
  resolveUser: resolveProvenViewer,
  limiter: baseLimiter,
  isPro: (user) => isPro(user),
  hiveCall: (method, params) => {
    const [api, name] = method.split('.')
    return client.call(api, name, params)
  },
})

// === Audio version of a video (server/audio-version.cjs) ===
// A creator's own video as an MP3, which the app publishes with the audio
// uploader ("Publish as audio" on the watch page). Off with AUDIO_VERSION_ENABLED=false.
require('./audio-version.cjs').mountAudioVersion(app, {
  resolveUser: resolveProvenViewer,
  limiter: baseLimiter,
})

// === Teleprompter STT token minting ===
// Hands the browser a short-lived SIGNED token for the self-hosted STT WebSocket,
// so the browser never holds STT_SIGNING_SECRET. Token = "<exp>.<hexHMAC(exp)>";
// the STT server verifies the HMAC and expiry (see the STT dual-token auth plan).
// STT_SIGNING_SECRET must match the value on the STT box. Gated by the shared app
// key (same trust model as /api/broadcast) when EMBED_API_KEY is set.
// TODO: tighten to a real per-user session before opening publicly.
const STT_SIGNING_SECRET = process.env.STT_SIGNING_SECRET || ''
const STT_TOKEN_TTL = parseInt(process.env.STT_TOKEN_TTL || '300', 10) // seconds

// The account of ?user= when a session here proves it (without ?user=, whichever
// one is proven), else null.
async function verifiedAccount(req, res) {
  const want = String(req.query.user || '').toLowerCase()
  const butr = await resolveButrUser(req, res)
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wallet = ws && verifyWalletSession(ws)
  const verified = [butr, wallet].filter(Boolean).map(u => String(u).toLowerCase())
  const user = want ? verified.find(u => u === want) : verified[0]
  return user && HIVE_USER_RE.test(user) ? user : null
}

// The account a speech token is for: a session here (?user= picks among them),
// or for a HiveSigner login without one, its token (Authorization: Bearer).
async function sttTokenAccount(req, res) {
  const want = String(req.query.user || '').toLowerCase()
  const proven = (await verifiedAccount(req, res)) || (await resolveProvenViewer(req, res))
  return proven && (!want || proven === want) ? proven : null
}

// Every speech token wants a proven login. STT_TOKEN_LOGIN: 'log' (the default
// until the logs show who would be refused) still hands out the plain token
// without one, and an account over its limit, and logs "[stt-token] ..."; 'enforce'
// refuses them (401 'sign-in-needed' / 429). ?for= names the tool for the log.
const STT_TOKEN_LOGIN = String(process.env.STT_TOKEN_LOGIN || 'log').trim().toLowerCase()
const STT_TOKEN_FOR = new Set(['transcript', 'teleprompter', 'captions', 'editor'])
const sttTokenFor = (req) => (STT_TOKEN_FOR.has(req.query.for) ? req.query.for : 'unknown')
const sttTokenLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  // A client keeps its token while it lasts (STT_TOKEN_TTL), so busy use is ~12
  max: Number(process.env.STT_TOKENS_PER_HOUR) || 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.sttUser,
  handler: (req, res, next, options) => {
    console.warn(`[stt-token] @${req.sttUser} over ${options.limit} tokens an hour (${sttTokenFor(req)}, ${STT_TOKEN_LOGIN})`)
    if (STT_TOKEN_LOGIN !== 'enforce') return next()
    res.status(options.statusCode).json({ error: 'Too many requests' })
  },
})

// ?scope=live&user=<account>: a token for the stream captions socket (/live,
// Whisper), only for a VERIFIED session of that account and only when it is
// Pro (live captions are a Pro feature, owner 2026-11-17). Signed over
// "<exp>.live" so it opens /live and nothing else, and /stt tokens do not open
// /live. 401 'sign-in-needed' / 403 'pro-only' otherwise.
//
// ?scope=dictate&user=<account>: a plain token for dictation, only for a VERIFIED
// session of that account and DICTATION_TOKENS_PER_HOUR of them (one lasts
// STT_TOKEN_TTL, so talking non-stop takes 12). 401 'sign-in-needed' / 429.
//
// No scope (?for=transcript|teleprompter|captions|editor, &user=<account>): the
// plain token, under STT_TOKEN_LOGIN above.
const dictationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: Number(process.env.DICTATION_TOKENS_PER_HOUR) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.dictationUser,
  message: { error: 'Too many requests' },
})

app.get('/api/stt-token', baseLimiter, async (req, res) => {
  if (!STT_SIGNING_SECRET) return res.status(503).json({ error: 'STT tokens not configured' })
  if (EMBED_API_KEY && req.get('X-API-Key') !== EMBED_API_KEY) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  const exp = Math.floor(Date.now() / 1000) + STT_TOKEN_TTL
  if (req.query.scope === 'live') {
    const user = await verifiedAccount(req, res)
    if (!user) return res.status(401).json({ error: 'sign-in-needed' })
    if (!(await isPro(user))) return res.status(403).json({ error: 'pro-only' })
    const signed = `${exp}.live`
    const sig = crypto.createHmac('sha256', STT_SIGNING_SECRET).update(signed).digest('hex')
    return res.json({ token: `${signed}.${sig}`, exp })
  }
  const sig = crypto.createHmac('sha256', STT_SIGNING_SECRET).update(String(exp)).digest('hex')
  const plain = () => res.json({ token: `${exp}.${sig}`, exp })
  const user = await sttTokenAccount(req, res)
  if (req.query.scope === 'dictate') {
    if (!user) return res.status(401).json({ error: 'sign-in-needed' })
    req.dictationUser = user
    return dictationLimiter(req, res, plain)
  }
  if (!user) {
    // Whether a name was claimed tells a wallet login without a session here
    // (fixable on the site) from nobody signed in at all
    const claimed = HIVE_USER_RE.test(String(req.query.user || '').toLowerCase()) ? 'a signed-in account' : 'nobody signed in'
    console.warn(`[stt-token] no proven login (${sttTokenFor(req)}, ${claimed}, ${STT_TOKEN_LOGIN})`)
    if (STT_TOKEN_LOGIN === 'enforce') return res.status(401).json({ error: 'sign-in-needed' })
    return plain()
  }
  req.sttUser = user
  return sttTokenLimiter(req, res, plain)
})

// === Editor drafts token ===
// The shorts editor (another origin, in an iframe) keeps a signed-in user's
// project on ITS backend. It cannot see our session cookies, so we tell it who
// the user is: a short-lived token signed with EDITOR_TOKEN_SECRET, which only
// we and the editor backend hold. Identity comes from a VERIFIED credential
// only (butrauth session, or the wallet / HiveSigner session the user proved),
// never from a claimed username, so nobody can open someone else's drafts.
// Pro (from the checker) decides the limits: 3 projects for 30 days instead
// of 1 for 7 days. 401 'sign-in-needed' -> the site runs
// establishWalletSession() (one signature for wallet logins) and asks again.
const EDITOR_TOKEN_SECRET = process.env.EDITOR_TOKEN_SECRET || ''
const EDITOR_TOKEN_TTL_MS = 6 * 60 * 60 * 1000
const CHECKER_URL = (process.env.CHECKER_URL || 'https://checker.3speak.tv').replace(/\/+$/, '')
const premiumCache = new Map() // user -> { pro, at }

// The points server (the checker unless POINTS_API_URL names another, as on
// preview): the badge an account wears, for its link page. Cached a minute.
const POINTS_API_URL = (process.env.POINTS_API_URL || CHECKER_URL).replace(/\/+$/, '')
const wornBadgeCache = new Map() // user -> { badge, at }
async function wornBadge(user) {
  const hit = wornBadgeCache.get(user)
  if (hit && Date.now() - hit.at < 60 * 1000) return hit.badge
  try {
    const r = await fetch(`${POINTS_API_URL}/users/${encodeURIComponent(user)}/cosmetics`, { signal: AbortSignal.timeout(2000) })
    const badge = r.ok ? ((await r.json())?.equipped?.badge || '') : ''
    wornBadgeCache.set(user, { badge, at: Date.now() })
    return badge
  } catch {
    return hit ? hit.badge : ''
  }
}

async function isPro(user) {
  const hit = premiumCache.get(user)
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.pro
  try {
    const r = await fetch(`${CHECKER_URL}/premium/${encodeURIComponent(user)}`, { signal: AbortSignal.timeout(3000) })
    const pro = r.ok ? !!(await r.json()).premium : false
    premiumCache.set(user, { pro, at: Date.now() })
    return pro
  } catch {
    return hit ? hit.pro : false
  }
}

app.post('/api/editor-token', baseLimiter, async (req, res) => {
  if (!EDITOR_TOKEN_SECRET) return res.status(503).json({ error: 'Drafts not configured' })
  // A browser can hold verified sessions of two accounts (a parked wallet
  // session after switching to butrauth, or the other way round). The page
  // says which account it is logged in as; only a VERIFIED session of exactly
  // that account counts, so the claim picks among proven identities and can
  // never add one.
  const want = String(req.body?.user || '').toLowerCase()
  const butr = await resolveButrUser(req, res)
  const ws = req.cookies?.[WSESSION_COOKIE_NAME]
  const wallet = ws && verifyWalletSession(ws)
  const verified = [butr, wallet].filter(Boolean).map(u => String(u).toLowerCase())
  const user = want ? verified.find(u => u === want) : verified[0]
  if (!user || !HIVE_USER_RE.test(user)) return res.status(401).json({ error: 'sign-in-needed' })
  const pro = await isPro(user)
  const exp = Date.now() + EDITOR_TOKEN_TTL_MS
  const body = Buffer.from(JSON.stringify({ u: user, pro, exp })).toString('base64url')
  const sig = crypto.createHmac('sha256', EDITOR_TOKEN_SECRET).update(body).digest('hex')
  res.json({
    token: `v1.${body}.${sig}`,
    user,
    pro,
    exp,
    maxProjects: pro ? 3 : 1,
    ttlHours: pro ? 30 * 24 : 7 * 24
  })
})

// Which languages the STT server actually has models for. Proxied server-side so
// the browser doesn't need CORS on the STT box; cached for a minute.
//   models:      the live (Vosk) models on disk, for the teleprompters (an older
//                server only lists the ones loaded so far)
//   transcribe:  { engine: 'whisper', langs } when whole-file transcripts run on
//                Whisper (/transcribe), else null
//   live:        { engine: 'whisper', langs } when stream captions run on
//                Whisper (/live), else null
const STT_HTTP_URL = (process.env.STT_HTTP_URL || '').replace(/\/+$/, '')
let sttLangCache = { at: 0, models: [], transcribe: null, live: null }

const sttLangBody = () => ({ models: sttLangCache.models, transcribe: sttLangCache.transcribe, live: sttLangCache.live })
const whisperOffer = (o) => (o && o.engine === 'whisper' && Array.isArray(o.langs)
  ? { engine: 'whisper', langs: o.langs.filter((l) => typeof l === 'string') }
  : null)

app.get('/api/stt-langs', baseLimiter, async (req, res) => {
  if (!STT_HTTP_URL) return res.json({ models: [], transcribe: null, live: null })
  const now = Date.now()
  if (now - sttLangCache.at < 60000 && sttLangCache.models.length) return res.json(sttLangBody())
  try {
    const r = await fetch(`${STT_HTTP_URL}/healthz`, { signal: AbortSignal.timeout(4000) })
    if (!r.ok) return res.json(sttLangBody())
    const j = await r.json()
    const list = Array.isArray(j.models_available) ? j.models_available : j.models_loaded
    const models = Array.isArray(list) ? list.filter((m) => typeof m === 'string') : []
    sttLangCache = { at: now, models, transcribe: whisperOffer(j.transcribe), live: whisperOffer(j.live) }
    return res.json(sttLangBody())
  } catch {
    return res.json(sttLangBody())
  }
})

// === Playlists read proxy ===
// The playlists API (playlists.3speak.tv) requires a secret token once its read
// gate is enabled. We hold that token HERE on the server — never in the browser
// bundle — and attach it to forwarded reads, so a playlist can only be read
// THROUGH us; a raw GET straight to the playlists URL is rejected. This is NOT
// per-user auth: we don't check who is asking, so it stops direct-URL access and
// token-lifting, but not a crafted request through this proxy (accepted tradeoff).
const PLAYLISTS_UPSTREAM = (process.env.PLAYLISTS_UPSTREAM_URL || 'https://playlists.3speak.tv/api').replace(/\/+$/, '')
const PLAYLISTS_API_TOKEN = process.env.PLAYLISTS_API_TOKEN || ''

// Regex route (not '/api/pl/*') — Express 5's router rejects a bare wildcard.
app.get(/^\/api\/pl\/(.*)$/, baseLimiter, async (req, res) => {
  try {
    const subPath = req.params[0] || '' // path after /api/pl/, no query string
    // Whitelist the playlist read paths only — no arbitrary reach into upstream.
    // The check runs on the path fetch will really request: URL parsing resolves
    // "..", "%2e%2e" and backslashes, so "playlists/../../admin" must not pass.
    const base = new URL(PLAYLISTS_UPSTREAM)
    const target = new URL(`${PLAYLISTS_UPSTREAM}/${subPath}`)
    const basePath = base.pathname.replace(/\/+$/, '') + '/'
    const rel = target.pathname.startsWith(basePath) ? target.pathname.slice(basePath.length) : null
    if (target.origin !== base.origin || rel === null ||
        !/^(playlists(\/|$)|video\/[^/]+\/[^/]+\/playlists(\/|$))/.test(rel)) {
      return res.status(404).json({ error: 'not found' })
    }
    const qIdx = req.originalUrl.indexOf('?')
    const qs = qIdx >= 0 ? req.originalUrl.slice(qIdx) : ''
    const headers = { Accept: 'application/json' }
    if (PLAYLISTS_API_TOKEN) headers.Authorization = `Bearer ${PLAYLISTS_API_TOKEN}`
    // Forward the real client IP so the upstream's per-IP rate limiter still
    // buckets per user (otherwise every read looks like it's from this server).
    const fwd = req.headers['x-forwarded-for'] || req.ip
    if (fwd) headers['X-Forwarded-For'] = fwd
    const upstream = await fetch(`${base.origin}${basePath}${rel}${qs}`, { method: 'GET', headers })
    const body = await upstream.text()
    const ct = upstream.headers.get('content-type')
    if (ct) res.set('Content-Type', ct)
    res.status(upstream.status).send(body)
  } catch (e) {
    console.error('playlists proxy error:', e.message)
    res.status(502).json({ error: 'playlists upstream unreachable' })
  }
})

// ===================================================================
// Spotlight — creator link pages ("linktree"). Storage is ON-CHAIN (the user's
// posting_json_metadata.3speak.spotlight) — reads come from Hive, writes go through
// the normal broadcast proxy as an account_update2 (posting auth). So the only
// endpoint here is the standalone public renderer.
// ===================================================================
const spotlight = require('./spotlight')

// Cache the fetched account (name + spotlight metadata) briefly so repeated views
// of a popular page don't hit Hive each time. Short TTL so edits appear quickly.
const spotlightAccountCache = new Map()
async function spotlightAccount(username) {
  const hit = spotlightAccountCache.get(username)
  if (hit && Date.now() - hit.at < 10 * 1000) return hit.acc   // short TTL so edits appear fast
  let acc = null
  try { [acc] = await client.database.getAccounts([username]) } catch { acc = null }
  spotlightAccountCache.set(username, { acc, at: Date.now() })
  return acc
}

// POST /api/spotlight/render — render an ARBITRARY (unsaved) layout to the same HTML
// the public page uses. Backs the editor's iframe preview so it's pixel-identical to
// the final page (and instant — no Hive round-trip, no cache). Renders provided data
// only; not a storage endpoint.
app.post('/api/spotlight/render', baseLimiter, async (req, res) => {
  try {
    const { username, displayName, layout } = req.body || {}
    const u = String(username || 'preview').replace(/^@/, '').toLowerCase()
    const page = spotlight.sanitizeLayout(layout || {})
    await resolveDynamicSections(page, u)
    const badge = /^[a-z][a-z0-9.-]{2,15}$/.test(u) ? await wornBadge(u) : ''
    const html = spotlight.renderSpotlightHtml(u, page, { displayName: String(displayName || ''), badge })
    res.set('Content-Type', 'text/html; charset=utf-8')
    res.set('Cache-Control', 'no-store')
    return res.send(html)
  } catch (err) {
    console.error('Spotlight preview render error:', err.message)
    res.status(500).send('preview error')
  }
})

// ── link unfurl (rich embed cards) ──────────────────────────────────────────
// POST /api/spotlight/unfurl { url } → { url, title, description, image, siteName }
// Resolves a pasted link's preview metadata (like Discord/Slack unfurls) ONCE at edit
// time; the result is stored in the layout so the public page needs no live fetch.
// Native fast-path for Hive front-ends via bridge.get_post; everything else is an
// SSRF-guarded Open-Graph/Twitter-card fetch.
const dnsp = require('dns').promises
const net = require('net')

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number)
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true
    if (p[0] === 169 && p[1] === 254) return true                 // link-local / metadata
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
    if (p[0] === 192 && p[1] === 168) return true
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true    // CGNAT
    if (p[0] >= 224) return true                                  // multicast / reserved
    return false
  }
  if (net.isIPv6(ip)) {
    const s = ip.toLowerCase()
    if (s === '::1' || s === '::') return true
    if (s.startsWith('::ffff:')) return isPrivateIp(s.slice(7))   // v4-mapped
    return s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80')
  }
  return true                                                     // unknown → block
}
async function assertPublicHost(hostname) {
  if (net.isIP(hostname)) { if (isPrivateIp(hostname)) throw new Error('blocked host'); return }
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(hostname)) throw new Error('blocked host')
  const addrs = await dnsp.lookup(hostname, { all: true }).catch(() => [])
  if (!addrs.length) throw new Error('dns')
  for (const a of addrs) if (isPrivateIp(a.address)) throw new Error('blocked host')
}

// Fetch HTML with manual redirect following (each hop re-validated), a 6s timeout,
// and a ~512KB read cap. Returns { html, finalUrl }.
async function fetchHtml(rawUrl, maxHops = 3) {
  let url = rawUrl
  for (let hop = 0; hop <= maxHops; hop += 1) {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('proto')
    if (u.port && !['80', '443', ''].includes(u.port)) throw new Error('port')
    await assertPublicHost(u.hostname)
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 6000)
    let res
    try {
      res = await fetch(u.toString(), {
        method: 'GET', redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 3SpeakBot/1.0; +https://3speak.tv)', Accept: 'text/html,application/xhtml+xml' },
      })
    } finally { clearTimeout(timer) }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location'), u).toString()
      continue
    }
    if (!/text\/html|application\/xhtml/i.test(res.headers.get('content-type') || '')) return { html: '', finalUrl: u.toString() }
    const reader = res.body.getReader()
    const dec = new TextDecoder('utf-8')
    let html = ''; const CAP = 512 * 1024
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      html += dec.decode(value, { stream: true })
      if (html.length >= CAP) { try { await reader.cancel() } catch { /* ignore */ } break }
    }
    return { html, finalUrl: u.toString() }
  }
  throw new Error('too many redirects')
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)) } catch { return '' } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)) } catch { return '' } })
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
}
function parseOg(html, baseUrl) {
  const meta = {}
  const tagRe = /<meta\b[^>]*>/gi
  let m
  while ((m = tagRe.exec(html))) {
    const tag = m[0]
    const key = (tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1]
    const val = (tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1]
    if (!key || val == null) continue
    const k = key.toLowerCase()
    if (!(k in meta)) meta[k] = decodeEntities(val)
  }
  const titleTag = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || ''
  const title = meta['og:title'] || meta['twitter:title'] || decodeEntities(titleTag)
  const description = meta['og:description'] || meta['twitter:description'] || meta.description || ''
  let image = meta['og:image'] || meta['og:image:url'] || meta['og:image:secure_url'] || meta['twitter:image'] || meta['twitter:image:src'] || ''
  if (image) { try { image = new URL(image, baseUrl).toString() } catch { image = '' } }
  const siteName = meta['og:site_name'] || ''
  return {
    title: title.trim().slice(0, 160),
    description: description.trim().slice(0, 300),
    image: /^https?:\/\//i.test(image) ? image : '',
    siteName: siteName.trim().slice(0, 80),
  }
}

// Known Hive front-ends → parse @author/permlink so we can build a card straight from
// chain data (fast + reliable, no scraping).
const HIVE_SITE_NAMES = { '3speak.tv': '3Speak', 'peakd.com': 'PeakD', 'hive.blog': 'Hive', 'ecency.com': 'Ecency', 'inleo.io': 'InLeo', 'leofinance.io': 'InLeo' }
function parseHivePermalink(u) {
  const host = u.hostname.replace(/^www\./, '').toLowerCase()
  if (!(host in HIVE_SITE_NAMES)) return null
  if (host === '3speak.tv') {
    const v = u.searchParams.get('v')
    if (v && v.includes('/')) { const [a, p] = v.split('/'); if (a && p) return { author: a.toLowerCase(), permlink: p.toLowerCase(), site: HIVE_SITE_NAMES[host] } }
  }
  const m = u.pathname.match(/@([a-z0-9.\-]{3,16})\/([a-z0-9.\-]{1,255})/i)
  if (!m) return null
  return { author: m[1].toLowerCase(), permlink: m[2].toLowerCase(), site: HIVE_SITE_NAMES[host] }
}
async function hiveCard(author, permlink, originalUrl, site) {
  const post = await client.call('bridge', 'get_post', { author, permlink })
  if (!post || !post.author) return null
  let jm = post.json_metadata
  if (typeof jm === 'string') { try { jm = JSON.parse(jm) } catch { jm = {} } }
  let image = (jm && Array.isArray(jm.image) && jm.image[0]) || (jm && typeof jm.image === 'string' ? jm.image : '') || `https://images.hive.blog/u/${author}/avatar`
  if (!/^https?:\/\//i.test(image)) image = `https://images.hive.blog/u/${author}/avatar`
  return {
    url: originalUrl,
    title: (post.title || `@${author}`).slice(0, 160),
    description: hiveExcerpt(post.body).slice(0, 240),
    image,
    siteName: site || 'Hive',
  }
}

// Markdown/HTML post body → a plain-text excerpt for card descriptions.
function hiveExcerpt(raw) {
  return String(raw || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ').replace(/https?:\/\/\S+/g, '').replace(/[#>*_`~|]+/g, ' ')
    .replace(/\s+/g, ' ').trim()
}

// The author's most recent TOP-LEVEL, non-reblog, non-crosspost Hive posts → cards.
// Cached 60s per (account,count). Backs the embed block's "My latest Hive posts" source.
const recentPostsCache = new Map()
async function recentHivePosts(account, count) {
  if (!/^[a-z][a-z0-9.-]{2,15}$/.test(account)) return []
  const n = Math.max(1, Math.min(6, count || 3))
  const key = `${account}:${n}`
  const hit = recentPostsCache.get(key)
  if (hit && Date.now() - hit.at < 60 * 1000) return hit.items
  // sort:'posts' = the account's own root posts (excludes reblogs & replies).
  // NOTE: bridge caps limit at 20.
  let posts = []
  try { posts = await client.call('bridge', 'get_account_posts', { sort: 'posts', account, limit: 20 }) } catch { posts = [] }
  const items = []
  for (const p of (posts || [])) {
    if (!p || p.author !== account) continue                       // reblog → author differs
    if (p.reblogged_by && p.reblogged_by.length) continue
    if (typeof p.depth === 'number' && p.depth > 0) continue        // top-level only
    let jm = p.json_metadata
    if (typeof jm === 'string') { try { jm = JSON.parse(jm) } catch { jm = {} } }
    jm = jm || {}
    if (jm.original_author || jm.original_permlink) continue         // crosspost
    const tags = Array.isArray(jm.tags) ? jm.tags.map(String) : []
    if (tags.includes('cross-post') || tags.includes('crosspost')) continue
    let image = (Array.isArray(jm.image) && jm.image[0]) || (typeof jm.image === 'string' ? jm.image : '')
    if (!/^https?:\/\//i.test(image)) image = `https://images.hive.blog/u/${account}/avatar`
    const isVideo = /3speak/i.test(String(jm.app || '')) || !!jm.video
    items.push({
      url: isVideo ? `https://3speak.tv/@${p.author}/${p.permlink}` : `https://peakd.com/@${p.author}/${p.permlink}`,
      title: (p.title || 'Untitled').slice(0, 160),
      description: hiveExcerpt(p.body).slice(0, 170),
      image,
      siteName: isVideo ? '3Speak' : 'Hive',
    })
    if (items.length >= n) break
  }
  recentPostsCache.set(key, { at: Date.now(), items })
  return items
}

// Fill live data into dynamic sections (currently the hive-recent embed) before render.
async function resolveDynamicSections(page, ownerUsername) {
  if (!page || !Array.isArray(page.sections)) return page
  const jobs = []
  for (const s of page.sections) {
    if (s && s.type === 'embed' && s.source === 'hive-recent') {
      jobs.push(recentHivePosts(s.account || ownerUsername, s.count || 3)
        .then((items) => { s._items = items }).catch(() => { s._items = [] }))
    }
  }
  if (jobs.length) await Promise.all(jobs)
  return page
}

app.post('/api/spotlight/unfurl', baseLimiter, async (req, res) => {
  try {
    const raw = String((req.body && req.body.url) || '').trim()
    if (!raw || raw.length > 2000) return res.status(400).json({ error: 'bad url' })
    let u
    try { u = new URL(raw) } catch { return res.status(400).json({ error: 'bad url' }) }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return res.status(400).json({ error: 'bad url' })
    const host = u.hostname.replace(/^www\./, '')

    const hp = parseHivePermalink(u)
    if (hp) {
      try { const card = await hiveCard(hp.author, hp.permlink, raw, hp.site); if (card) return res.json(card) } catch { /* fall through */ }
    }
    try {
      const { html, finalUrl } = await fetchHtml(raw)
      const og = parseOg(html, finalUrl)
      return res.json({ url: raw, title: og.title, description: og.description, image: og.image, siteName: og.siteName || host })
    } catch {
      // Failure still yields a usable card (domain title), so the block isn't lost.
      return res.json({ url: raw, title: '', description: '', image: '', siteName: host })
    }
  } catch (err) {
    console.error('Spotlight unfurl error:', err.message)
    return res.status(500).json({ error: 'unfurl failed' })
  }
})

// GET /spotlight-page/:username — the PUBLIC page as a standalone, chrome-free HTML
// document (served by nginx for /@user/links). No SPA, no app bundle → near-instant.
app.get('/spotlight-page/:username', baseLimiter, async (req, res) => {
  const username = String(req.params.username || '').replace(/^@/, '').toLowerCase()
  try {
    const account = await spotlightAccount(username)
    const page = spotlight.readSpotlightFromAccount(account)   // parses + sanitizes
    await resolveDynamicSections(page, username)
    let displayName = ''
    try {
      const meta = account && account.posting_json_metadata ? JSON.parse(account.posting_json_metadata) : {}
      displayName = (meta && meta.profile && meta.profile.name) || ''
    } catch { /* no name */ }
    // The channel's share card on the host that was asked (3speak.tv or preview).
    const host = /^(preview\.)?3speak\.tv$/.test(req.get('host') || '') ? req.get('host') : '3speak.tv'
    const shareImage = require('./og-cards.cjs').cardUrl(`https://${host}`, 'user', username)
    const badge = await wornBadge(username)
    const html = spotlight.renderSpotlightHtml(username, page, { displayName, shareImage, badge })
    res.set('Content-Type', 'text/html; charset=utf-8')
    // Short cache so an edit shows up quickly (on-chain propagation is the real floor).
    res.set('Cache-Control', 'public, max-age=15')
    return res.send(html)
  } catch (err) {
    console.error('Spotlight render error:', err.message)
    res.set('Content-Type', 'text/html; charset=utf-8')
    return res.status(500).send('<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px">Could not load this page.</body>')
  }
})

// Generic error handler
app.use((err, req, res, next) => {
  // Client errors keep their status (bad JSON 400, body too large 413, foreign
  // origin 403) with a fixed message, so nothing internal leaks either way.
  const status = err.status || err.statusCode
  if (status >= 400 && status < 500) {
    const messages = { 400: 'Bad request', 403: 'Forbidden', 413: 'Request too large' }
    return res.status(status).json({ error: messages[status] || 'Bad request' })
  }
  console.error('Unhandled error:', err.message)
  res.status(500).json({ error: 'Internal error' })
})

// Block startup until the SDK is initialised (also primes the public-key cache)
;(async () => {
  try {
    await initButrAuth()
    await butr.getPublicKey()
  } catch (err) {
    console.error('[FATAL]', err.message)
    process.exit(1)
  }


  app.listen(PORT, () => {
    console.log(`3Speak backend service running on :${PORT}`)
  })
})()
