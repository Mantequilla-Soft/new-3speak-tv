// Longer Shorts for 3Speak Pro (src/utils/config.js, owner 2026-12-20): the
// free cap stays VITE_SHORTS_MAX_DURATION_SEC (2 minutes); Pro gets
// VITE_SHORTS_PRO_MAX_DURATION_SEC, never below the free cap, and only for
// `isPro === true`. Off by default (Pro = free cap) until the encoder takes
// longer Shorts; 180 switches the 3-minute perk on.
import { describe, it, expect, vi, afterEach } from 'vitest'

const load = async (env = {}) => {
  vi.resetModules()
  vi.stubEnv('VITE_SHORTS_MAX_DURATION_SEC', env.free ?? '')
  vi.stubEnv('VITE_SHORTS_PRO_MAX_DURATION_SEC', env.pro ?? '')
  return import('../../../src/utils/config.js')
}

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

describe('Shorts cap', () => {
  it('off by default: 2 minutes for everyone, the perk hidden', async () => {
    const c = await load()
    expect(c.SHORTS_MAX_DURATION_SEC).toBe(120)
    expect(c.SHORTS_PRO_MAX_DURATION_SEC).toBe(120)
    expect(c.SHORTS_PRO_LONGER).toBe(false)
    expect(c.shortsMaxDurationSec(true)).toBe(120)
  })

  it('switched on: 2 minutes free, 3 minutes for Pro', async () => {
    const c = await load({ pro: '180' })
    expect(c.SHORTS_PRO_MAX_DURATION_SEC).toBe(180)
    expect(c.SHORTS_PRO_LONGER).toBe(true)
    expect(c.shortsMaxDurationSec()).toBe(120)
    expect(c.shortsMaxDurationSec(false)).toBe(120)
    expect(c.shortsMaxDurationSec(true)).toBe(180)
  })

  it('a status still loading (or anything but true) gets the free cap', async () => {
    const c = await load({ pro: '180' })
    for (const v of [undefined, null, 'true', 1]) expect(c.shortsMaxDurationSec(v)).toBe(120)
  })

  it('reads the Pro cap from the env, never below the free cap', async () => {
    expect((await load({ pro: '150' })).shortsMaxDurationSec(true)).toBe(150)
    // 120 keeps Pro on the encoder's cap until the encoder takes longer Shorts.
    expect((await load({ pro: '120' })).shortsMaxDurationSec(true)).toBe(120)
    expect((await load({ free: '90', pro: '60' })).shortsMaxDurationSec(true)).toBe(90)
  })

  it('says the cap in words, the free one unless asked for Pro', async () => {
    const c = await load({ pro: '180' })
    expect(c.shortsMaxDurationLabel()).toBe('2 minutes')
    expect(c.shortsMaxDurationLabel(true)).toBe('3 minutes')
  })
})
