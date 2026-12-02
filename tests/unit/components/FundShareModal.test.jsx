// @vitest-environment jsdom
// "Share & earn" funding on a video (src/components/ShareBounty/FundShareModal.jsx),
// by its creator or by anyone else (owner, 2026-12-01):
// the rules from the checker, an HBD transfer to its account with the EXACT memo
// it gave, then a claim so the pool shows at once (or a "can take a few minutes"
// when the checker has not seen it yet), and a running pool's status with a
// top-up. Nothing is broadcast: the wallet and the checker are stand-ins.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/components/modal/usePostThumb', () => ({ default: () => ({ title: 'My video' }) }))

const aioha = await import('../../../src/hive-api/aioha')
const { default: axios } = await import('axios')
const { toast } = await import('sonner')
const { _resetShareBounties } = await import('../../../src/lib/shareBountyApi.js')
const { useAppStore } = await import('../../../src/lib/store')
const podcastProgress = await import('../../../src/lib/podcastProgress')
const { default: FundShareModal } = await import('../../../src/components/ShareBounty/FundShareModal.jsx')

const MEMO = 'share-bounty @badadib/my-video'
const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString()
const running = { id: 'b1', author: 'badadib', permlink: 'my-video', funded: 5, views: 120, sharers: 4, endsAt: inDays(3.04), status: 'active' }

let video
let claims
beforeEach(() => {
  _resetShareBounties()
  video = { success: true, enabled: true, account: 'threespeakfund', memo: MEMO, minHbd: 1, days: 7, feePct: 10, bounty: null }
  claims = []
  vi.spyOn(axios, 'get').mockImplementation(async (url) => {
    if (url.includes('/share-bounties/video/badadib/my-video')) return { data: video }
    return { data: { success: true, bounties: [] } }
  })
  vi.spyOn(axios, 'post').mockImplementation(async (url, body) => {
    claims.push({ url, body })
    return { data: claims.length >= 2 ? { success: true, found: true, bounty: { ...running, funded: 2, views: 0, sharers: 0 } } : { success: true, found: false, bounty: null } }
  })
  aioha.isLoggedIn.mockReturnValue(true)
  aioha.transferWithAioha.mockResolvedValue({ success: true })
  useAppStore.setState({ authenticated: true, user: 'badadib' })
})

const mount = (props = {}) => renderWithProviders(
  <FundShareModal open onClose={vi.fn()} author="badadib" permlink="my-video" claimDelays={[0, 0, 0]} {...props} />,
)

describe('funding sharing', () => {
  it('explains the rules from the checker and starts at the minimum, 1 HBD', async () => {
    mount()
    expect(await screen.findByText('Runs for 7 days.')).toBeInTheDocument()
    expect(screen.getByText('3Speak keeps 10% only of what is paid out.')).toBeInTheDocument()
    expect(screen.getByText('HBD nobody earns goes back to the funders, by what each put in.')).toBeInTheDocument()
    expect(screen.getByText('Funders do not earn from sharing this video, and their names are shown with the pool.')).toBeInTheDocument()
    expect(screen.getByText('People who share your video earn HBD for real views. You get more reach.')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount in HBD')).toHaveValue(1)
    expect(screen.getByRole('button', { name: 'Fund with 1 HBD' })).toBeEnabled()
    expect(screen.getByText('You sign one HBD transfer to @threespeakfund in your wallet.')).toBeInTheDocument()
  })

  it('sends the HBD with the exact memo, claims it and shows the pool', async () => {
    const { user } = mount()
    const amount = await screen.findByLabelText('Amount in HBD')
    await user.clear(amount)
    await user.type(amount, '3.5')
    await user.click(screen.getByRole('button', { name: 'Fund with 3.5 HBD' }))
    expect(aioha.transferWithAioha).toHaveBeenCalledWith('threespeakfund', 3.5, 'HBD', MEMO)
    expect(await screen.findByText('Sharing is running')).toBeInTheDocument()
    expect(claims.map((c) => c.url)).toEqual(['https://checker.3speak.tv/share-bounties/claim', 'https://checker.3speak.tv/share-bounties/claim'])
    expect(claims[0].body).toEqual({ author: 'badadib', permlink: 'my-video' })
    expect(toastMessages(toast.success)).toContain('Sharing is funded. People can share your video now.')
  })

  it('when the checker has not seen the transfer yet, says it can take a few minutes', async () => {
    axios.post.mockResolvedValue({ data: { success: true, found: false, bounty: null } })
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Fund with 1 HBD' }))
    expect(await screen.findByText('Payment sent. It can take a few minutes to show up.')).toBeInTheDocument()
    expect(axios.post).toHaveBeenCalledTimes(3)
    expect(toastMessages(toast.info)).toContain('Payment sent. It can take a few minutes to show up.')
  })

  it('below the minimum it cannot be sent', async () => {
    const { user } = mount()
    const amount = await screen.findByLabelText('Amount in HBD')
    await user.clear(amount)
    await user.type(amount, '0.5')
    expect(screen.getByRole('alert')).toHaveTextContent('At least 1 HBD')
    expect(screen.getByRole('button', { name: 'Fund sharing' })).toBeDisabled()
    expect(aioha.transferWithAioha).not.toHaveBeenCalled()
  })

  it('a cancelled wallet prompt sends no claim and no error', async () => {
    aioha.transferWithAioha.mockRejectedValue(new Error('User cancelled'))
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Fund with 1 HBD' }))
    expect(axios.post).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('a running pool shows its status and tops up with the same memo', async () => {
    video.bounty = running
    const { user } = mount()
    expect(await screen.findByText('Sharing is running')).toBeInTheDocument()
    expect(screen.getByText('5 HBD')).toBeInTheDocument()
    expect(screen.getByText('120')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add 1 HBD' }))
    expect(aioha.transferWithAioha).toHaveBeenCalledWith('threespeakfund', 1, 'HBD', MEMO)
  })

  it('while the checker has Share & earn switched off nothing can be sent', async () => {
    video = { ...video, enabled: false }
    mount()
    expect(await screen.findByText('Could not load the sharing details.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fund with 1 HBD' })).toBeDisabled()
  })

  it('without the memo from the checker nothing can be sent', async () => {
    video = { success: false }
    mount()
    expect(await screen.findByText('Could not load the sharing details.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fund with 1 HBD' })).toBeDisabled()
  })

  it('someone else can fund the video: their own wording, the same memo', async () => {
    useAppStore.setState({ authenticated: true, user: 'fan' })
    video.acceptsOthers = true
    const { user } = mount()
    expect(await screen.findByText('People who share this video earn HBD for real views. @badadib gets more reach.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fund with 1 HBD' }))
    expect(aioha.transferWithAioha).toHaveBeenCalledWith('threespeakfund', 1, 'HBD', MEMO)
    expect(toastMessages(toast.success)).toContain('Sharing is funded. People can share this video now.')
  })

  it('a creator who refuses pools from others: nothing can be sent by anyone else', async () => {
    useAppStore.setState({ authenticated: true, user: 'fan' })
    video = { ...video, acceptsOthers: false, othersRefused: 'creator_declined' }
    mount()
    expect(await screen.findByText('This creator does not take Share & earn pools from others.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fund with 1 HBD' })).toBeDisabled()
  })

  it('the creator can still fund their own video when they refuse others', async () => {
    video = { ...video, acceptsOthers: false, othersRefused: 'creator_declined' }
    mount()
    expect(await screen.findByText('Runs for 7 days.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Fund with 1 HBD' })).toBeEnabled()
  })

  it('a running pool shows who funded it, biggest first', async () => {
    video.bounty = { ...running, funders: [{ name: 'carol', amount: 3 }, { name: 'mallory', amount: 1 }, { name: 'zed', amount: 0.5 }, { name: 'badadib', amount: 0.5 }] }
    mount()
    expect(await screen.findByText('Funded by @carol, @mallory +2')).toBeInTheDocument()
  })

  it('the creator ends a pool someone else funded, after a confirm', async () => {
    vi.spyOn(podcastProgress, 'sessionVouch').mockResolvedValue({ user: 'badadib', signature: 'sig', timestamp: 1 })
    video.bounty = { ...running, funders: [{ name: 'mallory', amount: 5 }] }
    const onClose = vi.fn()
    const { user } = mount({ onClose })
    await user.click(await screen.findByRole('button', { name: 'End this pool' }))
    expect(screen.getByText('End this pool now?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('End this pool now?')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'End this pool' }))
    const confirm = screen.getAllByRole('button', { name: 'End this pool' }).at(-1)
    await user.click(confirm)
    expect(claims.at(-1)).toEqual({ url: 'https://checker.3speak.tv/share-bounties/end', body: { permlink: 'my-video', user: 'badadib', signature: 'sig', timestamp: 1 } })
    expect(toastMessages(toast.success)).toContain('The pool is ending. Sharers get paid and the rest goes back to the funders.')
    expect(onClose).toHaveBeenCalled()
  })

  it('no End button on a pool only the creator funded, nor for anyone else', async () => {
    video.bounty = { ...running, funders: [{ name: 'badadib', amount: 5 }] }
    mount()
    expect(await screen.findByText('Sharing is running')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'End this pool' })).not.toBeInTheDocument()
  })

  it('a failed end says so and keeps the sheet open', async () => {
    vi.spyOn(podcastProgress, 'sessionVouch').mockResolvedValue(null)
    video.bounty = { ...running, funders: [{ name: 'mallory', amount: 5 }] }
    const onClose = vi.fn()
    const { user } = mount({ onClose })
    await user.click(await screen.findByRole('button', { name: 'End this pool' }))
    await user.click(screen.getAllByRole('button', { name: 'End this pool' }).at(-1))
    expect(toastMessages(toast.error)).toContain('Could not end the pool.')
    expect(onClose).not.toHaveBeenCalled()
  })
})
