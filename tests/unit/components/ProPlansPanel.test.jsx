// @vitest-environment jsdom
// The wallet's 3Speak Pro panel (components/Wallet/ProPlansPanel): the SDK's
// plans, and under them our Free vs Pro table (owner 2026-12-20) in place of the
// SDK's perk tabs. The rows themselves: ProCompareTable.test.jsx.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import '../../../src/i18n'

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
// The gift card asks the checker; its own states: ProGiftCard.test.jsx.
vi.mock('../../../src/components/Wallet/ProGiftCard', () => ({ default: ({ user }) => <div data-testid="gift-card">{user}</div> }))
const narr = vi.hoisted(() => ({ on: false }))
vi.mock('../../../src/utils/config', async (orig) => ({ ...(await orig()), narrationEnabledFor: (u) => narr.on && !!u }))

const { useAppStore } = await import('../../../src/lib/store')
const { default: ProPlansPanel } = await import('../../../src/components/Wallet/ProPlansPanel.jsx')

describe('Pro panel perks', () => {
  it('gives the SDK no perk list of its own: the Free vs Pro table shows them', () => {
    useAppStore.setState({ user: 'badadib' })
    render(<ProPlansPanel />)
    expect(m.props.benefits).toEqual([])
    expect(m.props.benefitGroups).toBeUndefined()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Free vs Pro' })).toBeInTheDocument()
  })

  it('lists the Speaky AI row only while the bot is on', () => {
    bot.enabled = true
    const { unmount } = render(<ProPlansPanel />)
    expect(screen.getByRole('rowheader', { name: 'Speaky AI questions a day' })).toBeInTheDocument()
    unmount()
    bot.enabled = false
    render(<ProPlansPanel />)
    expect(screen.queryByRole('rowheader', { name: 'Speaky AI questions a day' })).toBeNull()
    bot.enabled = true
  })

  it('puts the gift card under the plans, for the signed-in user', () => {
    useAppStore.setState({ user: 'badadib' })
    render(<ProPlansPanel />)
    expect(screen.getByTestId('gift-card')).toHaveTextContent('badadib')
    expect(screen.getByTestId('gift-card').closest('.wallet-v2__pro-col')).not.toBeNull()
  })

  it('lists the Blog to podcast rows only where /narrate is open', async () => {
    const { fireEvent } = await import('@testing-library/react')
    useAppStore.setState({ user: 'badadib' })
    narr.on = false
    const { unmount } = render(<ProPlansPanel />)
    fireEvent.click(screen.getByRole('tab', { name: /^Uploads/ }))
    expect(screen.queryByRole('rowheader', { name: 'Post narration a day' })).toBeNull()
    unmount()
    narr.on = true
    render(<ProPlansPanel />)
    fireEvent.click(screen.getByRole('tab', { name: /^Uploads/ }))
    expect(screen.getByRole('rowheader', { name: 'Post narration a day' })).toBeInTheDocument()
    narr.on = false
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
