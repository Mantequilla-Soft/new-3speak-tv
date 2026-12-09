// @vitest-environment jsdom
// The advertiser page (src/page/Advertise.jsx), simplified: two tabs (Create ad, My
// products) with the explainer folded under "How ads work"; a product form that asks
// for the name and little else (contact from the signed-in account, category "Other",
// no budget, the pitch and brief only when 3Speak makes the ad); and one booking
// flow, so "Book a spot" and "Book again" in My products open the wizard on that
// product. The checker is answered here, nothing goes on the network.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within, fireEvent } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

const api = vi.hoisted(() => ({
  fetchInventory: vi.fn(),
  fetchPricing: vi.fn(),
  fetchMyApplications: vi.fn(),
  fetchApplication: vi.fn(),
  submitApplication: vi.fn(),
  fetchCreatives: vi.fn(),
  fetchCampaigns: vi.fn(),
  fetchSlots: vi.fn(),
  fetchForecast: vi.fn(),
}))

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule())
vi.mock('../../../src/hive-api/api', async (orig) => ({ ...(await orig()), fetchBalances: vi.fn(async () => null) }))
vi.mock('../../../src/utils/config', async (orig) => ({
  ...(await orig()),
  adsEnabledFor: () => true,
  tickerEnabledFor: () => false,
  adsBetaUserFor: () => false,
  adWizardEnabledFor: () => false,
}))
vi.mock('../../../src/lib/advertiseData', async (orig) => ({ ...(await orig()), ...api }))

const { useAppStore } = await import('../../../src/lib/store')
const { default: Advertise } = await import('../../../src/page/Advertise.jsx')

const PRICING = {
  minDays: 1,
  maxDays: 90,
  dayCurveK: 0,
  maxCreativeSeconds: 30,
  minSpotSeconds: 1,
  slotPercents: [0, 25, 50],
  pricePerSecondDayHbd: 0.05,
  productionTiers: [],
  formats: [{
    key: 'video_roll', label: 'Video spot', ratePerSecondDayHbd: 0.05, maxSeconds: 30,
    positioned: true, surface: 'watch', creativeKind: 'video', creativeKinds: ['video'],
  }],
}
const PRODUCT = { reference: 'ref9', projectName: 'Meno Swap', hiveAccount: 'alice', status: 'approved' }
const FLIGHT = {
  id: 'c1', name: 'Spring flight', status: 'complete', format: 'video_roll', creativeKinds: ['video'],
  days: 14, slotPercent: 50, spotSeconds: 12, minVideoSeconds: 120, maxVideoSeconds: null,
  priceHbd: 8.4, paidHbd: 8.4,
  creative: { kind: 'video', status: 'ready', durationSeconds: 12, permlink: 'spot1' },
}

beforeEach(() => {
  localStorage.clear()
  for (const fn of Object.values(api)) fn.mockReset()
  api.fetchInventory.mockResolvedValue(null)
  api.fetchPricing.mockResolvedValue(PRICING)
  api.fetchMyApplications.mockResolvedValue([])
  api.fetchCreatives.mockResolvedValue({ creatives: [] })
  api.fetchCampaigns.mockResolvedValue({ campaigns: [], balanceHbd: 0 })
  api.fetchSlots.mockResolvedValue({ slots: null })
  api.fetchForecast.mockResolvedValue({})
  api.submitApplication.mockResolvedValue({ success: true, reference: 'new1', status: 'pending' })
  useAppStore.setState({ user: 'alice', authenticated: true })
})

const renderPage = () => renderWithProviders(<Advertise openLoginModal={vi.fn()} />, { route: '/advertise' })

describe('the page frame', () => {
  it('has Create ad and My products, and the explainer folded under How ads work', async () => {
    renderPage()
    const tabs = screen.getAllByRole('tab').map((b) => b.textContent)
    expect(tabs[0]).toBe('Create ad')
    expect(tabs[1]).toMatch(/^My products/)
    expect(tabs).toHaveLength(2)
    expect(screen.getByRole('tab', { name: 'Create ad' })).toHaveAttribute('aria-selected', 'true')

    const how = screen.getByText('How ads work').closest('details')
    expect(how).not.toHaveAttribute('open')
    expect(screen.queryByText('Your product', { selector: '.mkt-steps strong' })).toBeNull()
    how.open = true
    fireEvent(how, new Event('toggle'))
    expect(await screen.findByText('Your product', { selector: '.mkt-steps strong' })).toBeInTheDocument()
  })
})

describe('the product form', () => {
  it('asks for no budget and sends the signed-in account as contact, "Other" as category, no pitch', async () => {
    const { user } = renderPage()
    expect(screen.queryByLabelText(/Budget/)).toBeNull()
    expect(screen.getByLabelText('How we reach you')).toHaveValue('@alice')
    // The pitch is optional for somebody bringing their own ad.
    expect(screen.getByLabelText(/What do you want to run\?/)).not.toBeRequired()

    await user.type(screen.getByLabelText('Product name'), 'Meno Swap')
    await user.click(screen.getByRole('button', { name: 'Register this product' }))

    await waitFor(() => expect(api.submitApplication).toHaveBeenCalledTimes(1))
    const payload = api.submitApplication.mock.calls[0][0]
    expect(payload).toMatchObject({
      hiveAccount: 'alice', projectName: 'Meno Swap', contact: '@alice', category: 'other', creativeConcept: '', markets: [],
    })
    expect(payload).not.toHaveProperty('budgetHbd')
    expect(payload).not.toHaveProperty('production')
  })

  it('keeps the contact editable, and an emptied one falls back to the account', async () => {
    const { user } = renderPage()
    const contact = screen.getByLabelText('How we reach you')
    await user.clear(contact)
    await user.type(contact, 'tg:menoswap')
    await user.type(screen.getByLabelText('Product name'), 'Meno Swap')
    await user.click(screen.getByRole('radio', { name: 'Gaming' }))
    await user.click(screen.getByRole('button', { name: 'Register this product' }))
    await waitFor(() => expect(api.submitApplication).toHaveBeenCalledTimes(1))
    expect(api.submitApplication.mock.calls[0][0]).toMatchObject({ contact: 'tg:menoswap', category: 'gaming' })
  })

  it('needs the pitch and the brief, 20 characters each, only when 3Speak makes the ad', async () => {
    const { user } = renderPage()
    await user.type(screen.getByLabelText('Product name'), 'Meno Swap')
    const register = screen.getByRole('button', { name: 'Register this product' })
    expect(register).toBeEnabled()

    await user.click(screen.getByRole('checkbox', { name: /make the video for you/i }))
    expect(register).toBeDisabled()
    expect(screen.getByLabelText(/What do you want to run\?/)).toBeRequired()

    await user.type(screen.getByLabelText(/What do you want to run\?/), 'A swap app for Hive tokens.')
    expect(register).toBeDisabled()   // the brief is still blank
    await user.type(screen.getByLabelText('What should the spot say?'), 'Swapping two tokens in one second.')
    expect(register).toBeEnabled()

    await user.click(register)
    await waitFor(() => expect(api.submitApplication).toHaveBeenCalledTimes(1))
    expect(api.submitApplication.mock.calls[0][0]).toMatchObject({
      creativeConcept: 'A swap app for Hive tokens.',
      production: { requested: true, brief: 'Swapping two tokens in one second.' },
    })
  })
})

describe('one booking flow', () => {
  beforeEach(() => {
    api.fetchMyApplications.mockResolvedValue([PRODUCT])
    api.fetchCampaigns.mockResolvedValue({ campaigns: [FLIGHT], balanceHbd: 0 })
  })

  async function openProduct(user) {
    await user.click(screen.getByRole('tab', { name: /My products/ }))
    await user.click(await screen.findByRole('button', { name: /Meno Swap/ }))
  }

  it('has no booking form inside My products, only Active spots and Booking history', async () => {
    const { user } = renderPage()
    await openProduct(user)
    const panel = document.getElementById('mkt-panel-mine')
    expect(within(panel).getAllByRole('tab').map((b) => b.textContent)).toEqual(['Active spots', 'Booking history'])
    expect(within(panel).queryByLabelText('Days')).toBeNull()
    expect(within(panel).queryByText('What are you running?')).toBeNull()
  })

  it('"Book a spot" opens the wizard on that product at Your ad', async () => {
    const { user } = renderPage()
    await openProduct(user)
    await user.click(screen.getByRole('button', { name: 'Book a spot' }))

    expect(screen.getByRole('tab', { name: 'Create ad' })).toHaveAttribute('aria-selected', 'true')
    const wizard = document.getElementById('mkt-panel-wizard')
    expect(within(wizard).getByRole('heading', { name: 'Your ad' })).toBeInTheDocument()
    expect(wizard.querySelector('.mkt-wiz-cancel')).toHaveTextContent('Working on Meno Swap')
    // An existing, reviewed product is not an enrollment to cancel and delete.
    expect(within(wizard).queryByRole('button', { name: 'Cancel and delete' })).toBeNull()
    await waitFor(() => expect(api.fetchCreatives).toHaveBeenCalledWith('ref9'))
  })

  it('"Book again" opens the wizard at the booking, filled in from that flight', async () => {
    const { user } = renderPage()
    await openProduct(user)
    await user.click(screen.getByRole('tab', { name: 'Booking history' }))
    await user.click(await screen.findByRole('button', { name: /Book again/ }))

    expect(screen.getByRole('tab', { name: 'Create ad' })).toHaveAttribute('aria-selected', 'true')
    const wizard = document.getElementById('mkt-panel-wizard')
    expect(within(wizard).getByRole('heading', { name: 'Book a slot' })).toBeInTheDocument()
    expect(within(wizard).getByText(/Booking "Spring flight" again/)).toBeInTheDocument()
    expect(within(wizard).getByLabelText('Days')).toHaveValue(14)
    expect(within(wizard).getByLabelText('Ad length')).toHaveValue(12)
    expect(wizard.querySelector('[data-slot="50"]')).toHaveAttribute('aria-checked', 'true')
    // The length range it ran on is a choice they made, so Advanced opens to show it.
    expect(within(wizard).getByText('Advanced targeting').closest('details')).toHaveAttribute('open')
    expect(within(wizard).getByLabelText('Shortest video')).toHaveValue(120)
    // Its ad is offered for reattaching.
    expect(within(wizard).getByRole('checkbox', { name: /Attach your ad to this booking/ })).toBeChecked()

    // Back to the ad keeps the rebooking in view.
    await user.click(within(wizard).getByRole('button', { name: 'Back to your ad' }))
    expect(within(wizard).getByText(/Change your ad, its label or your ticker here/)).toBeInTheDocument()
  })
})
