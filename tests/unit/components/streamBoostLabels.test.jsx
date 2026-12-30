// @vitest-environment jsdom
// The viewer boost pieces get the site's text: the Send a Boost dialog through
// StreamBoostButton, and the phone view's own goal bar (StreamBoostGoalBar),
// which like <StreamVideo>'s shows only while the stream is live.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../../src/i18n'

const m = vi.hoisted(() => ({ live: true, dialogProps: null, goalProps: null, isGuest: false, auth: true, user: 'fan', balances: null }))
vi.mock('@snapie/hangouts-react', () => ({
  useStreamContext: () => ({ roomName: 'badadib-live', boostConfig: { enabled: true, minBoostUsd: 1 }, isGuest: m.isGuest, hostIdentity: 'badadib' }),
  useStreamLive: () => m.live,
  SendBoostDialog: (props) => { m.dialogProps = props; return <div role="dialog" className="hh-boost-dialog">{props.labels.dialogTitle}<input className="hh-boost-dialog__amount" defaultValue="5" /><select className="hh-boost-dialog__asset" defaultValue="HBD"><option>HBD</option></select></div> },
  StreamBoostGoal: (props) => { m.goalProps = props; return <div data-testid="goal" className={props.className} /> },
}))
vi.mock('../../../src/lib/store', () => ({
  useAppStore: (sel) => sel({ authenticated: m.auth, user: m.user }),
}))
vi.mock('../../../src/hive-api/aioha', () => ({ withHiveAuthWaiting: (fn) => fn() }))
vi.mock('../../../src/hive-api/api', () => ({ fetchBalances: async () => m.balances }))

const { default: StreamBoostButton } = await import('../../../src/components/openpods/StreamBoostButton.jsx')
const { default: StreamBoostGoalBar } = await import('../../../src/components/openpods/StreamBoostGoalBar.jsx')

describe('boost labels on the stream pages', () => {
  beforeEach(async () => { m.live = true; m.dialogProps = null; m.goalProps = null; await i18n.changeLanguage('en') })

  it('opens the Send a Boost dialog with the translated labels', async () => {
    render(<StreamBoostButton />)
    await userEvent.click(screen.getByRole('button', { name: /boost/i }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Send a Boost')
    expect(m.dialogProps.labels.minimumHint).toBe('Minimum ${min} USD to appear on screen')
    expect(m.dialogProps.labels.goalProgress).toBe('{progress} / {target} HBD')
  })

  it('puts the goal bar where the page asks, in the site language', () => {
    render(<StreamBoostGoalBar className="ws-shorts__goal" />)
    expect(screen.getByTestId('goal')).toHaveClass('ws-shorts__goal')
    expect(m.goalProps.variant).toBe('overlay')
    expect(m.goalProps.labels.goalReached).toBe('Goal reached!')
  })

  it('shows no goal bar while the stream is not live', () => {
    m.live = false
    render(<StreamBoostGoalBar />)
    expect(screen.queryByTestId('goal')).not.toBeInTheDocument()
  })
})

describe('the boost button', () => {
  beforeEach(async () => { Object.assign(m, { isGuest: false, auth: true, user: 'fan', balances: { hbd: 2, hive: 9 }, dialogProps: null }); await i18n.changeLanguage('en') })
  const boost = () => screen.queryByRole('button', { name: /boost/i })

  it('shows the balance, and refuses more than it before the wallet is asked', async () => {
    render(<StreamBoostButton />)
    await userEvent.click(boost())
    await waitFor(() => expect(m.dialogProps.labels.rateHbd).toContain('Your balance: 2.000 HBD'))
    const op = vi.fn(async () => 'signed')
    await expect(m.dialogProps.signWrapper(op)).rejects.toThrow(/2\.000 HBD/)
    expect(op).not.toHaveBeenCalled()
    m.balances = { hbd: 5, hive: 0 } // topped up meanwhile
    await expect(m.dialogProps.signWrapper(op)).resolves.toBe('signed')
  })

  it('does not block a boost when the balance cannot be read', async () => {
    m.balances = undefined
    render(<StreamBoostButton />)
    await userEvent.click(boost())
    await expect(m.dialogProps.signWrapper(async () => 'signed')).resolves.toBe('signed')
  })

  it('opens from a tap on the goal bar', async () => {
    render(<><StreamBoostButton /><div className="hh-boost-goal--overlay">New mic</div></>)
    await userEvent.click(screen.getByText('New mic'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('signs a guest in to the room first, then opens', async () => {
    m.isGuest = true
    const onSignIn = vi.fn(async () => 'token')
    const first = render(<StreamBoostButton onSignIn={onSignIn} />)
    await userEvent.click(boost())
    expect(onSignIn).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()
    m.isGuest = false
    render(<StreamBoostButton onSignIn={onSignIn} />)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('is hidden when signed out, and for the host', async () => {
    m.auth = false; m.user = null
    const out = render(<StreamBoostButton />)
    expect(boost()).toBeNull()
    out.unmount()
    m.auth = true; m.user = 'badadib'
    render(<StreamBoostButton />)
    expect(boost()).toBeNull()
  })
})
