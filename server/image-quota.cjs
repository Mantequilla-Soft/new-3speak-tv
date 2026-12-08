// images.hive.blog lets one account make a fixed number of upload requests per
// rolling week, and it counts EVERY request, refused ones too. Once
// @threespeak's quota is used up, asking again on every thumbnail keeps it used
// up for good. This gate remembers a quota refusal and keeps us away from the
// image host for a while (answering "quota exhausted" at once), so the window
// drains and uploads under @threespeak work again; one request per cool-down
// checks whether it has.

const DEFAULT_COOLDOWN_MS = 6 * 60 * 60 * 1000

function createImageQuotaGate({ cooldownMs = DEFAULT_COOLDOWN_MS, now = () => Date.now() } = {}) {
  let blockedUntil = 0
  return {
    /** Seconds until the image host is asked again; 0 = ask now. */
    retryAfterSec() {
      const left = blockedUntil - now()
      return left > 0 ? Math.ceil(left / 1000) : 0
    },
    /** The image host said the quota is used up. */
    trip() { blockedUntil = now() + cooldownMs },
    /** An upload went through: the quota is back. */
    reset() { blockedUntil = 0 },
  }
}

/** Is this image host answer a quota refusal? (imagehoster spells it "qouta_exceeded") */
function isQuotaRefusal(status, body) {
  return status === 429 || /qouta|quota/i.test(JSON.stringify(body || {}))
}

module.exports = { createImageQuotaGate, isQuotaRefusal, DEFAULT_COOLDOWN_MS }
