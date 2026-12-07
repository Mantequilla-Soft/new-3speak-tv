// @vitest-environment jsdom
// The wallet's 3Speak Pro panel (components/Wallet/ProPlansPanel): the SDK's
// perk tabs, plus what is Pro on 3Speak only: the feed ranking boost (General),
// 1080p YouTube imports and no daily publish limit (Uploads) and live captions
// (Live streaming).
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

const m = vi.hoisted(() => ({ props: null, providerPro: [] }))
vi.mock('@snapie/hangouts-react', () => ({
  HangoutsProvider: ({ children, pro }) => { m.providerPro.push(pro); return children },
  ProPlans: (props) => { m.props = props; return null },
}))
vi.mock('@snapie/hangouts-react/src/styles/hangouts.css', () => ({}))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../../../src/context/HangoutContext', () => ({ useHangout: () => ({ sessionToken: null, retryLogin: vi.fn() }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ default: {}, broadcastWithAioha: vi.fn(), getOperationUser: () => null }))
const bot = vi.hoisted(() => ({ enabled: true }))
vi.mock('../../../src/lib/askBot', () => ({ useAskBotStatus: () => ({ data: { enabled: bot.enabled } }) }))
vi.mock('../../../src/utils/hangoutsEndpoints', () => ({ defaultEndpoint: () => ({ api: 'https://api.test', lk: 'wss://lk.test' }) }))

const { useAppStore } = await import('../../../src/lib/store')
const { default: ProPlansPanel } = await import('../../../src/components/Wallet/ProPlansPanel.jsx')
const { PRO_PERK_GROUPS } = await import('@snapie/hangouts-react/dist/lib/proBenefits.js')

describe('Pro panel perks', () => {
  it('adds the 3Speak-only perks after the SDK ones, and keeps every SDK perk', () => {
    useAppStore.setState({ user: 'badadib' })
    render(<ProPlansPanel />)
    const groups = m.props.benefitGroups
    expect(groups.map((g) => g.id)).toEqual(PRO_PERK_GROUPS.map((g) => g.id))
    const added = { general: 'Ranked higher', uploads: 'YouTube imports in 1080p', streaming: 'Live captions' }
    for (const [id, title] of Object.entries(added)) {
      const ours = groups.find((g) => g.id === id)
      const sdk = PRO_PERK_GROUPS.find((g) => g.id === id)
      expect(ours.perks.slice(0, sdk.perks.length)).toEqual(sdk.perks)
      expect(ours.perks[sdk.perks.length]).toMatchObject({ title })
    }
  })
  it('lists 50 Ask 3Speak questions a day under General, after the ranking boost', () => {
    useAppStore.setState({ user: 'badadib' })
    render(<ProPlansPanel />)
    const general = m.props.benefitGroups.find((g) => g.id === 'general')
    const sdk = PRO_PERK_GROUPS.find((g) => g.id === 'general')
    const bot = general.perks[sdk.perks.length + 1]
    expect(bot.title).toBe('50 questions a day to Ask 3Speak')
    expect(bot.body).toMatch(/up to 50 times a day\. Free accounts get 10\./)
    expect(`${bot.title} ${bot.body}`).not.toMatch(/[\u2014\u2013]/)
  })

  it('leaves the Ask 3Speak perk out while the bot is off', () => {
    bot.enabled = false
    render(<ProPlansPanel />)
    const titles = m.props.benefitGroups.flatMap((g) => g.perks.map((p) => p.title))
    expect(titles).not.toContain('50 questions a day to Ask 3Speak')
    bot.enabled = true
  })

  it('no longer promises higher upload limits (Pro has none)', () => {
    render(<ProPlansPanel />)
    const titles = m.props.benefitGroups.flatMap((g) => g.perks.map((p) => p.title))
    expect(titles).not.toContain('Higher upload limits')
  })

  it('lists no daily publish limit, long audio and the landscape editor under Uploads, after every SDK perk', () => {
    useAppStore.setState({ user: 'badadib' })
    render(<ProPlansPanel />)
    const uploads = m.props.benefitGroups.find((g) => g.id === 'uploads')
    const sdk = PRO_PERK_GROUPS.find((g) => g.id === 'uploads')
    expect(uploads.perks.slice(0, sdk.perks.length)).toEqual(sdk.perks)
    const extra = uploads.perks.slice(sdk.perks.length + 1)   // after YouTube imports in 1080p
    expect(extra.map((p) => p.title)).toEqual(['Publish as often as you like', 'Audio longer than 20 minutes', 'Landscape video editor'])
    expect(extra[2].body).toMatch(/Shorts and audio editors stay free/)
    expect(extra[0].body).toMatch(/Publish as many videos and Shorts as you like/)
    expect(extra[0].body).toMatch(/Free accounts publish 1 video and 3 Shorts a day and upload 2 audio a day/)
    expect(extra[1].body).toMatch(/20 minutes/)
    // No em dashes in the copy
    for (const p of extra) expect(`${p.title} ${p.body}`).not.toMatch(/[\u2014\u2013]/)
  })
})

describe('Pro config identity', () => {
  // The SDK re-fetches the plans (and shows their loading boxes again) whenever
  // pro.broadcastOps / pro.getUsername change identity. The panel re-renders on any
  // store change, so the object must survive re-renders for the same user.
  it('passes the same pro object across re-renders, and a new one only for a new user', async () => {
    const { act } = await import('@testing-library/react')
    useAppStore.setState({ user: 'badadib' })
    m.providerPro = []
    render(<ProPlansPanel />)
    act(() => { useAppStore.setState({ showNsfw: !useAppStore.getState().showNsfw }) })
    expect(m.providerPro.length).toBeGreaterThan(1)
    expect(new Set(m.providerPro).size).toBe(1)
    expect(m.providerPro[0].getUsername()).toBe('badadib')

    act(() => { useAppStore.setState({ user: 'someoneelse' }) })
    const last = m.providerPro[m.providerPro.length - 1]
    expect(last).not.toBe(m.providerPro[0])
    expect(last.getUsername()).toBe('someoneelse')
  })
})
