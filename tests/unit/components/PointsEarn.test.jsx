// @vitest-environment jsdom
// The points tile's Earn tab (components/Wallet/PointsTile.jsx + pointsEarn.js):
// a tab per group of tiles, with the amounts from the live server's
// GET /points/awards/config; a way to earn the server does not name is left
// out, and without the route the tab lists only what the points info says.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, fireEvent } from '@testing-library/react'
import i18n from 'i18next'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/utils/hangoutsEndpoints', () => ({ defaultEndpoint: () => ({ api: 'https://live.test' }) }))
const { default: PointsTile } = await import('../../../src/components/Wallet/PointsTile.jsx')
const { buildEarnGroups, awardConfig, questTitle } = await import('../../../src/components/Wallet/pointsEarn.js')

const info = {
  account: 'badadib', balance: 4250, expiresAt: '2027-02-16T00:00:00.000Z', start: 1000, ttlDays: 90,
  earn: { watchPerMin: 10, watchPerDay: 1200, chatPerWord: 1, streamPerMin: 100, streamPerDay: 6000, raid: 500, battle: 500, boostMax: 2000 },
}

const config = {
  login: 1, rank: 100, remix: 100, remixPerDay: 3,
  kinds: {
    streak: { amounts: { 7: 20, 30: 100 } },
    week5: { amount: 25 },
    anniv: 100,
    quest: { amount: 300 },
    pwa: { amount: 50 },
    first5: { amount: 10 },
    vodtime: { perUnit: 2, maxPerDay: 120 },
    finish: { amount: 5, perDay: 10 },
    listen: { perMinute: 2, maxPerDay: 120 },
    first: { amount: 500 },
    community: { amount: 10, maxEver: 5 },
    tip: { amount: 100, perHbd: 100, max: 2000 },
    reach: { amount: 100, minViewers: 20 },
    followers: { amounts: { 10: 100, 100: 500, 1000: 2000 } },
    referral: { amount: 1000 },
    invited: { amount: 250 },
    collab: { amount: 100 },
    party: { amount: 200 },
  },
}

let configResponse
beforeEach(() => {
  configResponse = { ok: true, json: async () => config }
  vi.stubGlobal('fetch', vi.fn(async (url) => (url.endsWith('/points/awards/config') ? configResponse : { ok: false, json: async () => ({}) })))
})
afterEach(() => vi.unstubAllGlobals())

const rate = (label) => screen.getByText(label).closest('li').querySelector('.points-shop__rate').textContent
/** Open the points tile on Earn (own wallet: past the Spend tab). */
const openEarn = (own = true) => {
  renderWithProviders(<PointsTile info={info} own={own} />)
  fireEvent.click(screen.getByRole('button', { name: /What you can do with your points|How to earn/ }))
  if (own) fireEvent.click(screen.getByRole('tab', { name: /^Earn/ }))
}
const group = (name) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }))

describe('earn explainer', () => {
  it('lists the ways to earn by group with the amounts from the config', async () => {
    openEarn()
    expect(await screen.findByText('A sign-in streak')).toBeTruthy()
    // Habits first.
    expect(rate('A sign-in streak')).toBe('20 at day 7, 100 at day 30')
    expect(rate('Signing in on 5 days of a week')).toBe('25 a week')
    expect(rate('Your Hive anniversary')).toBe('100 a year')
    expect(rate('Installing the app')).toBe('50, once')
    expect(rate('Signing in, once a day')).toBe('1 a day')
    expect(screen.getByText('A weekly quest')).toBeTruthy()
    group('Watching and listening')
    expect(rate('Watching videos')).toBe('2 a minute, up to 120 a day')
    expect(rate('Listening to audio')).toBe('2 a minute, up to 120 a day')
    expect(rate('Watching a video to the end')).toBe('5 each, up to 10 a day')
    // Watching and listening say they need the viewer rewards opt-in.
    expect(screen.getByText(/only with “Earn while you watch” on in Settings, and listening also needs “Count my listening too”/)).toBeTruthy()
    group('Creating')
    expect(rate('A remix or reaction of someone else\'s video')).toBe('100 each, up to 3 a day')
    group('Engaging')
    expect(rate('Joining a community')).toBe('10 each, up to 5')
    expect(rate('Tipping a creator')).toBe('100 plus 100 per HBD, up to 2,000')
    group('Recognition')
    expect(rate('A video watched by 20 people in its first week')).toBe('100 each')
    group('Growing')
    expect(rate('Reaching 10, 100 and 1,000 followers')).toBe('100 / 500 / 2,000')
    expect(rate('A friend you invited posting a video')).toBe('1,000')
    group('Live')
    // Watching and streaming live stop paying at a daily cap.
    expect(rate('Watching a stream')).toBe('10 a minute, up to 1,200 a day')
    expect(rate('Streaming')).toMatch(/^100 a minute, up to 6,000 a day$/)
    expect(screen.getByText('A collab stream of 10 minutes or more')).toBeTruthy()
    // Not in the config: not listed.
    expect(screen.queryByText('Getting raided')).toBeNull()
  })

  it('someone else\'s wallet opens straight to Earn, no Spend tab', async () => {
    openEarn(false)
    expect(await screen.findByText('A sign-in streak')).toBeTruthy()
    expect(screen.queryByRole('tab', { name: /^Spend/ })).toBeNull()
  })

  it('without the config route the tab lists what the points info says, no error', async () => {
    configResponse = { ok: false, status: 404, json: async () => ({}) }
    openEarn()
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.getByText('Watching a stream')).toBeTruthy()
    expect(screen.queryByText('A sign-in streak')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('reads an award named as a number, an object, under kinds or awards', () => {
    expect(awardConfig({ pwa: 50 }, 'pwa')).toEqual({ amount: 50 })
    expect(awardConfig({ awards: { tag: { points: 1, perDay: 20 } } }, 'tag')).toEqual({ amount: 1, perDay: 20 })
    expect(awardConfig({ kinds: { listen: { perMin: 2 } } }, 'listen')).toEqual({ perUnit: 2 })
    expect(awardConfig(null, 'pwa')).toBeNull()
    expect(awardConfig({ kinds: { pwa: 'x' } }, 'pwa')).toBeNull()
  })

  it('empty groups are left out', () => {
    const groups = buildEarnGroups(i18n.t.bind(i18n), {}, { kinds: { tag: { amount: 1, perDay: 20 } } })
    expect(groups.map((g) => g.id)).toEqual(['engaging'])
    expect(groups[0].rows[0]).toMatchObject({ key: 'tag', label: 'Tagging a video', rate: '1 each, up to 20 a day' })
  })

  it('the weekly Shorts challenge win sits next to the entry award; memberships once the server says so', () => {
    const t = i18n.t.bind(i18n)
    const rows = (cfg) => buildEarnGroups(t, {}, cfg).find((g) => g.id === 'creating')?.rows || []
    const cfg = { kinds: { challenge: 200, challengewin: 100 } }
    expect(rows(cfg).map((r) => [r.key, r.rate])).toEqual([['challenge', '200 each'], ['challengewin', '100 a week']])
    expect(rows(cfg)[1].label).toBe('Winning the weekly Shorts challenge: the approved entry with the most unique watch time')
    expect(rows(cfg).some((r) => r.key === 'members')).toBe(false)
    const withMembers = rows({ ...cfg, memberships: true })
    expect(withMembers.find((r) => r.key === 'members')).toMatchObject({ rate: 'The price you set' })
  })

  it('publishing pays per video and per Short, first in Creating', () => {
    const t = i18n.t.bind(i18n)
    const rows = buildEarnGroups(t, {}, { kinds: { upload: { amounts: { video: 50, short: 25 }, perDay: 10 }, first: 500 } })
      .find((g) => g.id === 'creating').rows
    expect(rows[0]).toMatchObject({ key: 'upload', label: 'Publishing a video or Short', rate: '50 a video, 25 a Short' })
    expect(rows[1].key).toBe('first')
  })

  it('quest titles: the named key, the id, else generic', () => {
    const t = i18n.t.bind(i18n)
    expect(questTitle(t, i18n, { id: 'x', titleKey: 'wallet.points.quests.tag5' })).toBe('Tag 5 videos')
    expect(questTitle(t, i18n, { id: 'listen30', titleKey: 'wallet.points.quests.nope' })).toBe('Listen for 30 minutes')
    expect(questTitle(t, i18n, { id: 'zzz', titleKey: 'wallet.points.title' })).toBe('Weekly quest')
    expect(questTitle(t, i18n, { id: 'zzz', titleKey: 'wallet.points.quests.zzz' })).toBe('Weekly quest')
  })
})
