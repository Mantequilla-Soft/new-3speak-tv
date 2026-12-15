// @vitest-environment jsdom
// Reporting a video, comment or account (components/modal/ReportModal.jsx): the
// reasons fit what is reported, a reason is required, anyone (signed in or not)
// sends it with optional details to the checker's /reports, and the browser
// remembers what it already reported. A signed-in viewer's report carries the
// session vouch (pointsAuthHeaders), so the 3Speak team sees who sent it; the
// window says so before it is sent.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/config', async (importOriginal) => ({
  ...(await importOriginal()),
  CHECKER_URL: 'https://checker.example',
}))
// The session vouch for the signed-in account (utils/pointsApi.js).
const VOUCH = { 'X-Points-User': 'listener', 'X-Points-Signature': 'sig', 'X-Points-Timestamp': '1' }
vi.mock('../../../src/utils/pointsApi', async (importOriginal) => ({
  ...(await importOriginal()),
  pointsAuthHeaders: vi.fn(async (u) => (u === 'listener' ? VOUCH : null)),
}))

const { toast } = await import('sonner')
const { useAppStore } = await import('../../../src/lib/store')
const { default: ReportModal, isReported } = await import('../../../src/components/modal/ReportModal.jsx')
const { pointsAuthHeaders } = await import('../../../src/utils/pointsApi')
const { APP_VERSION } = await import('../../../src/version')
// What every report sends besides its target, reason and details.
const EXTRAS = { url: window.location.href, app_version: APP_VERSION }

let fetchMock
function mount(props = {}) {
  const onClose = vi.fn()
  const r = renderWithProviders(
    <ReportModal isOpen onClose={onClose} type="video" target={{ author: 'badadib', permlink: 'lake-day' }} {...props} />,
  )
  return { ...r, onClose }
}
// The reasons are radio tiles (design 07c/43b) in a group named "Reason".
const reasonGroup = () => screen.getByRole('radiogroup', { name: 'Reason' })
const reasonNames = () => within(reasonGroup()).getAllByRole('radio').map((o) => o.querySelector('b').textContent)
// 07c: step 1 picks the reason, "Next: add details" opens step 2 with the
// details box and the send button.
const pick = async (user, name) => {
  await user.click(within(reasonGroup()).getByRole('radio', { name }))
  await user.click(screen.getByRole('button', { name: 'Next: add details' }))
}
const submit = () => screen.getByRole('button', { name: 'Submit Report' })

beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  vi.stubGlobal('fetch', fetchMock)
  useAppStore.setState({ user: 'listener' })
})
afterEach(() => localStorage.clear())

describe('the report window', () => {
  it('renders nothing while closed', () => {
    mount({ isOpen: false })
    expect(screen.queryByRole('heading', { name: /Report/ })).not.toBeInTheDocument()
  })

  it('names what is reported and offers the video reasons', () => {
    mount()
    expect(screen.getByRole('heading', { name: 'Report Video' })).toBeInTheDocument()
    expect(screen.getByText('@badadib / lake-day')).toBeInTheDocument()
    expect(reasonNames()).toEqual(['Spam or misleading', 'Harassment or bullying', 'Hate speech', 'Violent or graphic content', 'Sexual content', 'Copyright infringement', 'Scam or fraud', 'Other'])
  })

  it.each([
    ['comment', 'Report Comment', ['Spam', 'Harassment or bullying', 'Hate speech', 'Impersonation', 'Other']],
    ['user', 'Report User', ['Spam account', 'Harassment or bullying', 'Hate speech', 'Impersonation', 'Scam or fraud', 'Other']],
  ])('a %s gets its own title and reasons', (type, title, reasons) => {
    mount({ type })
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(reasonNames()).toEqual(reasons)
  })

  it('cannot go on to the details without a reason', () => {
    mount()
    expect(screen.getByRole('button', { name: 'Next: add details' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Submit Report' })).not.toBeInTheDocument()
  })

  it('sends the report with its details, remembers it, confirms and closes', async () => {
    const { user, onClose } = mount()
    await pick(user, 'Copyright infringement')
    await user.type(screen.getByPlaceholderText('Provide more context...'), '  My song, used without asking  ')
    await user.click(submit())
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://checker.example/reports')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', ...VOUCH })
    expect(JSON.parse(init.body)).toEqual({ kind: 'post', object_id: 'badadib/lake-day', reason: 'copyright', comment: 'My song, used without asking', ...EXTRAS })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toastMessages(toast.success)).toContain('Report submitted. Thank you.')
    expect(isReported('post', 'badadib/lake-day')).toBe(true)
  })

  it('reports an account by its name alone, without empty details', async () => {
    const { user } = mount({ type: 'user', target: { author: 'badadib' } })
    expect(screen.getByText('@badadib')).toBeInTheDocument()
    await pick(user, 'Impersonation')
    await user.click(submit())
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ kind: 'user', object_id: 'badadib', reason: 'impersonation', ...EXTRAS })
    await waitFor(() => expect(isReported('user', 'badadib')).toBe(true))
  })

  // No sign-in needed: a visitor reports a video or an account just the same.
  it.each([
    ['a video', {}, 'Spam or misleading', { kind: 'post', object_id: 'badadib/lake-day', reason: 'spam' }],
    ['an account', { type: 'user', target: { author: 'badadib' } }, 'Impersonation', { kind: 'user', object_id: 'badadib', reason: 'impersonation' }],
  ])('a visitor who is not signed in reports %s, with no name and no proof', async (_what, props, reason, body) => {
    act(() => useAppStore.setState({ user: null }))
    const { user, onClose } = mount(props)
    await pick(user, reason)
    expect(screen.queryByText(/will see that this report came from/)).not.toBeInTheDocument()
    await user.click(submit())
    const init = fetchMock.mock.calls[0][1]
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(init.body)).toEqual({ ...body, ...EXTRAS })
    expect(pointsAuthHeaders).not.toHaveBeenCalled()
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(toastMessages(toast.error)).toEqual([])
    expect(toastMessages(toast.success)).toContain('Report submitted. Thank you.')
  })

  it('tells a signed-in viewer that the team will see their name', async () => {
    const { user } = mount()
    await pick(user, 'Spam or misleading')
    expect(screen.getByText('The 3Speak team will see that this report came from @listener.')).toBeInTheDocument()
  })

  it('still sends the report, without proof, when the session cannot be proven', async () => {
    pointsAuthHeaders.mockResolvedValueOnce(null)
    const { user, onClose } = mount()
    await pick(user, 'Spam or misleading')
    await user.click(submit())
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('stays open and says so when the report is refused', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: 'Too many reports' }) })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { user, onClose } = mount()
    await pick(user, 'Spam or misleading')
    await user.click(submit())
    await waitFor(() => expect(toastMessages(toast.error)).toEqual(['Failed to submit report']))
    expect(onClose).not.toHaveBeenCalled()
    expect(isReported('post', 'badadib/lake-day')).toBe(false)
    expect(submit()).toBeEnabled()
  })

  it('says "Submitting..." while the report is on its way', async () => {
    let finish
    fetchMock.mockReturnValueOnce(new Promise((r) => { finish = r }))
    const { user } = mount()
    await pick(user, 'Spam or misleading')
    await user.click(submit())
    expect(screen.getByRole('button', { name: 'Submitting...' })).toBeDisabled()
    await act(async () => finish({ ok: true, json: async () => ({}) }))
  })

  it('closing forgets the half-filled form', async () => {
    const { user, onClose } = mount()
    await user.click(within(reasonGroup()).getByRole('radio', { name: 'Spam or misleading' }))
    expect(within(reasonGroup()).getByRole('radio', { name: 'Spam or misleading' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(within(reasonGroup()).getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toEqual([])
  })

  it('closes from a click on the backdrop, not from one inside', async () => {
    const { user, onClose } = mount()
    await user.click(screen.getByRole('heading', { name: 'Report Video' }))
    expect(onClose).not.toHaveBeenCalled()
    await user.click(document.querySelector('.report-modal-overlay'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  // BUG: "Reason" and "Additional details" are bare <label>s with no htmlFor
  // (ReportModal.jsx:156 and :168), so the select and the text box have no
  // accessible name; and the window is a plain <div> overlay with no
  // role="dialog" and no Escape key (:145-146).
  it('BUG: the fields are labelled and the window is a dialog Escape closes', async () => {
    const { user, onClose } = mount()
    expect(reasonGroup()).toBeInTheDocument()
    await pick(user, 'Other')
    expect(screen.getByRole('textbox', { name: 'Additional details (optional)' })).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Report Video' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})

describe('isReported', () => {
  it('reads what this browser reported before', () => {
    localStorage.setItem('reported_comment_badadib/c1', '1')
    expect(isReported('comment', 'badadib/c1')).toBe(true)
    expect(isReported('comment', 'badadib/c2')).toBe(false)
  })
})
