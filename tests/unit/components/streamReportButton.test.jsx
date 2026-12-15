// @vitest-environment jsdom
// Reporting a live stream (components/openpods/StreamReportButton.jsx): the
// report goes to the checker's /reports as kind 'stream'. A signed-in viewer's
// report carries the session vouch (pointsAuthHeaders), never a bare name, so
// the 3Speak team sees who sent it; the sheet says so. A visitor's is anonymous.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { renderWithProviders, toastMessages } from './_render.jsx'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/config', async (importOriginal) => ({
  ...(await importOriginal()),
  CHECKER_URL: 'https://checker.example',
}))
const VOUCH = { 'X-Points-User': 'viewer1', 'X-Points-Signature': 'sig', 'X-Points-Timestamp': '1' }
vi.mock('../../../src/utils/pointsApi', async (importOriginal) => ({
  ...(await importOriginal()),
  pointsAuthHeaders: vi.fn(async (u) => (u === 'viewer1' ? VOUCH : null)),
}))

const { toast } = await import('sonner')
const { default: axios } = await import('axios')
const { useAppStore } = await import('../../../src/lib/store')
const { pointsAuthHeaders } = await import('../../../src/utils/pointsApi')
const { default: StreamReportButton } = await import('../../../src/components/openpods/StreamReportButton.jsx')

const SENT_AS = 'The 3Speak team will see that this report came from @viewer1.'

async function report() {
  const r = renderWithProviders(<StreamReportButton host="hosty" roomName="room-1" variant="none" open onOpenChange={() => {}} />)
  await r.user.click(screen.getByRole('radio', { name: 'Spam or scam' }))
  return r
}
const send = (user) => user.click(screen.getByRole('button', { name: 'Submit report' }))

beforeEach(() => {
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { ok: true } })
  useAppStore.setState({ user: 'viewer1' })
})

describe('reporting a live stream', () => {
  it('sends the session vouch, not a name, and says the team will see it', async () => {
    const { user } = await report()
    expect(screen.getByText(SENT_AS)).toBeInTheDocument()
    await send(user)
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1))
    const [url, body, config] = axios.post.mock.calls[0]
    expect(url).toBe('https://checker.example/reports')
    expect(body).toMatchObject({ kind: 'stream', reason: 'spam', reported: 'hosty', roomName: 'room-1' })
    expect(body).not.toHaveProperty('reporter')
    expect(config).toEqual({ headers: VOUCH })
    await waitFor(() => expect(toastMessages(toast.success).length).toBe(1))
  })

  it('a visitor reports without a name, a proof or the note', async () => {
    act(() => useAppStore.setState({ user: null }))
    const { user } = await report()
    expect(screen.queryByText(SENT_AS)).not.toBeInTheDocument()
    await send(user)
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1))
    expect(axios.post.mock.calls[0][2]).toBeUndefined()
    expect(pointsAuthHeaders).not.toHaveBeenCalled()
  })

  it('still sends the report when the session cannot be proven', async () => {
    pointsAuthHeaders.mockResolvedValueOnce(null)
    const { user } = await report()
    await send(user)
    await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1))
    expect(axios.post.mock.calls[0][2]).toBeUndefined()
  })
})
