// Who may have 3Speak upload an image to images.hive.blog as @threespeak, and how
// often. The image host gives @threespeak a fixed number of requests a week for
// everyone together (image-quota.cjs), so one account or one address must not be
// able to use it up for all the others.
//
// IMAGE_UPLOAD_PROOF (read per request):
//   log (default)  a request without a signed-in account still goes through and is
//                  logged as [image-upload] (the site sends its session with it)
//   enforce        a request without a signed-in account is refused (401)
// Daily caps (UTC day), whatever the mode:
//   IMAGE_UPLOADS_PER_ACCOUNT_DAY  default 20, per signed-in account
//   IMAGE_UPLOADS_PER_IP_DAY       default 30, per address
// A refused request answers at once; the site then uses its other image hosts.

const DEFAULT_PER_ACCOUNT_DAY = 20
const DEFAULT_PER_IP_DAY = 30

function imageUploadProofMode(env = process.env) {
  return String(env.IMAGE_UPLOAD_PROOF || '').trim().toLowerCase() === 'enforce' ? 'enforce' : 'log'
}

function positiveInt(v, fallback) {
  const n = parseInt(v, 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function createImageUploadGuard({ env = process.env, now = () => Date.now() } = {}) {
  let day = ''
  const counts = new Map()
  const roll = () => {
    const today = new Date(now()).toISOString().slice(0, 10)
    if (today !== day) { day = today; counts.clear() }
  }
  return {
    /**
     * Counts one upload for this account and address, unless one of them has used
     * its share for today. { ok: true } or { ok: false, limit: 'account' | 'ip' }.
     */
    take({ account, ip }) {
      roll()
      const perAccount = positiveInt(env.IMAGE_UPLOADS_PER_ACCOUNT_DAY, DEFAULT_PER_ACCOUNT_DAY)
      const perIp = positiveInt(env.IMAGE_UPLOADS_PER_IP_DAY, DEFAULT_PER_IP_DAY)
      const aKey = account ? `a:${account}` : null
      const iKey = ip ? `i:${ip}` : null
      if (aKey && (counts.get(aKey) || 0) >= perAccount) return { ok: false, limit: 'account' }
      if (iKey && (counts.get(iKey) || 0) >= perIp) return { ok: false, limit: 'ip' }
      if (aKey) counts.set(aKey, (counts.get(aKey) || 0) + 1)
      if (iKey) counts.set(iKey, (counts.get(iKey) || 0) + 1)
      return { ok: true }
    },
  }
}

module.exports = { createImageUploadGuard, imageUploadProofMode, DEFAULT_PER_ACCOUNT_DAY, DEFAULT_PER_IP_DAY }
