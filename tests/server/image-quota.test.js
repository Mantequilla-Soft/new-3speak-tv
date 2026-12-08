// The images.hive.blog quota gate (server/image-quota.cjs): the image host
// counts refused requests too, so after a quota refusal we stay away for a
// while instead of asking on every thumbnail and keeping the quota used up.
import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createImageQuotaGate, isQuotaRefusal, DEFAULT_COOLDOWN_MS } = require('../../server/image-quota.cjs')

describe('image quota gate', () => {
  it('lets uploads through until the image host refuses for quota', () => {
    const gate = createImageQuotaGate({ now: () => 1000 })
    expect(gate.retryAfterSec()).toBe(0)
  })

  it('keeps away from the image host for the cool-down after a refusal, then asks again', () => {
    let t = 0
    const gate = createImageQuotaGate({ cooldownMs: 60_000, now: () => t })
    gate.trip()
    expect(gate.retryAfterSec()).toBe(60)
    t = 59_001
    expect(gate.retryAfterSec()).toBe(1)
    t = 60_000
    expect(gate.retryAfterSec()).toBe(0)
  })

  it('a successful upload clears it', () => {
    const gate = createImageQuotaGate({ now: () => 0 })
    gate.trip()
    gate.reset()
    expect(gate.retryAfterSec()).toBe(0)
  })

  it('waits six hours by default', () => {
    expect(DEFAULT_COOLDOWN_MS).toBe(6 * 60 * 60 * 1000)
  })

  it('knows the image host quota answer (429, or its misspelled "qouta_exceeded")', () => {
    expect(isQuotaRefusal(429, {})).toBe(true)
    expect(isQuotaRefusal(400, { error: { name: 'qouta_exceeded' } })).toBe(true)
    expect(isQuotaRefusal(400, { error: { name: 'invalid_signature' } })).toBe(false)
    expect(isQuotaRefusal(500, null)).toBe(false)
  })
})
