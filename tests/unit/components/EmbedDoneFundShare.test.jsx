// @vitest-environment jsdom
// Share & earn from the upload studio's finished screen
// (components/embed-studio/EmbedPreview.jsx): "Share & earn" next to Promote opens
// the same sheet as the watch page's More menu, for the video just published. It
// is only there when the video is on Hive now and the creator can sign the HBD
// transfer: not for a Short or Story, a scheduled post (no permlink yet), an
// off-chain (incubation) account, a login without a Hive wallet, or while Share &
// earn is switched off.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ ctx: {}, open: true, wallet: true, fund: [] }))
vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => ({
  ...(await (await import('./_render.jsx')).aiohaModule()),
  isLoggedIn: () => m.wallet,
}))
vi.mock('../../../src/lib/shareBountyApi', () => ({ useShareEarnOpen: () => m.open }))
vi.mock('../../../src/components/ShareBounty/FundShareModal', () => ({
  default: (props) => { if (props.open) m.fund.push(props); return props.open ? <div role="dialog">fund sheet</div> : null },
}))
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => ({ premium: false }) }))
vi.mock('../../../src/lib/advertiseData', () => ({ fetchCreatorAdPrefs: async () => null }))
vi.mock('../../../src/lib/shortsChallenge', async (importOriginal) => ({ ...(await importOriginal()), useCurrentChallenge: () => null }))
vi.mock('../../../src/lib/uploadGate', () => ({ fetchUploadGateAd: async () => null, confirmUploadGatePost: () => {}, gateSessionId: () => null }))
vi.mock('../../../src/hive-api/api', async (importOriginal) => ({ ...(await importOriginal()), getFollowers: async () => null }))
vi.mock('../../../src/components/embed-studio/EmbedPreviewPlayer', () => ({ default: () => null }))
vi.mock('../../../src/components/TeaserShortCard/TeaserShortCard', () => ({ default: () => null }))
vi.mock('../../../src/utils/scheduledPosts', () => ({ SCHEDULED_CHECKER_BASE: 'https://checker.test' }))
vi.mock('../../../src/context/EmbedUploadContext', () => {
  const noop = () => {}
  return {
    useEmbedUpload: () => new Proxy(m.ctx, {
      get: (t, k) => {
        if (k in t) return t[k]
        if (typeof k === 'string' && /^(set|Set)/.test(k)) return noop
        if (['list', 'tagsPreview', 'pollOptions', 'communitiesData', 'BeneficiaryList', 'gatedAllowlist', 'statusMessages', 'chapters', 'timelineLinks', 'remixChain', 'musicCredits', 'beneficiaries'].includes(k)) return []
        if (k === 'startEarlyUpload' || k === 'navigate') return noop
        return undefined
      },
    }),
  }
})

const { useAppStore } = await import('../../../src/lib/store')
const { default: EmbedPreview } = await import('../../../src/components/embed-studio/EmbedPreview.jsx')

const fundButton = () => screen.queryByRole('button', { name: /^Share & earn$/ })

beforeEach(() => {
  stubMatchMedia(false)
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })))
  m.open = true
  m.wallet = true
  m.fund = []
  m.ctx = {
    completed: true, uploading: false, fromStories: false, isStory: false, user: 'badadib',
    title: 'My trip', description: 'hi', tagsInputValue: '', selectedThumbnail: 'x', step: 5,
    publishedPermlink: 'my-trip', isScheduled: false, scheduleDateTime: '', saveAsDraft: false,
  }
  useAppStore.setState({ authenticated: true, user: 'badadib', incubationHandle: null })
})

describe('Fund sharing on the upload finished screen', () => {
  it('opens the funding sheet for the video just published', async () => {
    const { user } = renderWithProviders(<EmbedPreview />)
    await user.click(fundButton())
    expect(await screen.findByRole('dialog')).toHaveTextContent('fund sheet')
    expect(m.fund.at(-1)).toMatchObject({ author: 'badadib', permlink: 'my-trip', title: 'My trip' })
  })

  it('is not offered while Share & earn is switched off', () => {
    m.open = false
    renderWithProviders(<EmbedPreview />)
    expect(fundButton()).toBeNull()
  })

  it('is not offered for a Short or a Story', () => {
    m.ctx.fromStories = true
    renderWithProviders(<EmbedPreview />)
    expect(fundButton()).toBeNull()
  })

  it('is not offered for a scheduled post, which has no permlink yet', () => {
    m.ctx.publishedPermlink = ''
    m.ctx.isScheduled = true
    renderWithProviders(<EmbedPreview />)
    expect(fundButton()).toBeNull()
  })

  it('needs a Hive wallet login and an on-chain account', () => {
    m.wallet = false
    const { unmount } = renderWithProviders(<EmbedPreview />)
    expect(fundButton()).toBeNull()
    unmount()
    m.wallet = true
    useAppStore.setState({ incubationHandle: 'warmup-123' })
    renderWithProviders(<EmbedPreview />)
    expect(fundButton()).toBeNull()
  })
})
