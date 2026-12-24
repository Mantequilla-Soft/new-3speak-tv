// The owner's proof for a change to one of their own videos, on a service that
// takes the public app key: the checker (3speakchecks routes/videos.js: thumbnail,
// nsfw, listing, rotation, reinstate, openpod) and the upload service (embedvideos: the Hive
// post link, the thumbnail, a media replacement).
//
// The app key ships in the page, so it says nothing about WHO is asking. This
// proof does: @threespeak signs it here only for an account the request is
// verifiably signed in as (POST /api/video-owner/signature), over
//   video-owner|<action>|<owner>|<permlink>|<ms>
// and the service checks it against @threespeak's posting key and the video's
// real owner. Good for 10 minutes, so the page asks right before each change.
//
// 🚨 Keep videoOwnerMessage() in lockstep with the verifiers in the checker
// (utils/videoOwnerProof.js) and the upload service (src/ownerProof.ts).
const { PrivateKey, cryptoUtils } = require('@hiveio/dhive')

// 'upload': an upload in the owner's name (permlink 'new', the video has none yet).
const ACTIONS = new Set(['thumbnail', 'nsfw', 'listing', 'rotation', 'reinstate', 'openpod', 'hive', 'replaces', 'upload'])
const OWNER_RE = /^[a-z][a-z0-9.-]{2,15}$/
// Wider than the app's own permlinks ([a-z0-9-]) so an older video still works;
// never `|`, whitespace or anything else that could blur a field.
const PERMLINK_RE = /^[A-Za-z0-9._-]{1,255}$/
const VIDEO_OWNER_PROOF_MAX_AGE_MS = 10 * 60 * 1000

function videoOwnerMessage({ action, owner, permlink, timestamp }) {
  return ['video-owner', action, owner, permlink, String(timestamp)].join('|')
}

/** The clean fields of a request to sign, or { error }. Used exactly as given. */
function parseVideoOwnerRequest(body) {
  const b = body || {}
  const action = typeof b.action === 'string' ? b.action : ''
  const owner = typeof b.owner === 'string' ? b.owner : ''
  const permlink = typeof b.permlink === 'string' ? b.permlink : ''
  if (!ACTIONS.has(action)) return { error: 'invalid action' }
  if (!OWNER_RE.test(owner)) return { error: 'invalid owner' }
  if (!PERMLINK_RE.test(permlink)) return { error: 'invalid permlink' }
  return { action, owner, permlink }
}

/** { signature, timestamp } over the message for `fields`, signed with `wif`. */
function signVideoOwner(wif, fields, now = Date.now()) {
  const timestamp = now
  const message = videoOwnerMessage({ ...fields, timestamp })
  const signature = PrivateKey.fromString(wif).sign(cryptoUtils.sha256(Buffer.from(message, 'utf8'))).toString()
  return { signature, timestamp }
}

module.exports = {
  videoOwnerMessage, parseVideoOwnerRequest, signVideoOwner, VIDEO_OWNER_PROOF_MAX_AGE_MS, ACTIONS,
}
