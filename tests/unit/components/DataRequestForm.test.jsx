// @vitest-environment jsdom
// Settings > Your data: a request carries the session vouch, so the checker can
// tell a request from the account itself from one somebody filed in its name.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, waitFor } from '@testing-library/react'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
const proof = vi.hoisted(() => ({ headers: vi.fn() }))
vi.mock('../../../src/utils/pointsApi', () => ({ pointsAuthHeaders: (...a) => proof.headers(...a) }))

const { renderWithProviders } = await import('./_render.jsx')
const { useAppStore } = await import('../../../src/lib/store')
const { default: DataRequestForm } = await import('../../../src/components/SettingsModal/DataRequestForm')

let fetchMock
beforeEach(() => {
  fetchMock = vi.fn(async (url, init) => ({
    ok: true,
    status: 200,
    json: async () => (init?.method === 'POST' ? { success: true, ref: 'R-1', dueBy: '2027-01-11' } : { scope: [] }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  proof.headers.mockReset()
  act(() => useAppStore.setState({ user: 'alice', authenticated: true }))
})

async function submit(container) {
  fireEvent.change(container.querySelector('#drf-contact'), { target: { value: 'me@example.com' } })
  fireEvent.submit(container.querySelector('#drf-contact').closest('form'))
  await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true))
  return fetchMock.mock.calls.find(([, i]) => i?.method === 'POST')
}

describe('DataRequestForm', () => {
  it("sends the session vouch for the signed-in account, letting a wallet sign in", async () => {
    proof.headers.mockResolvedValue({ 'X-Points-User': 'alice', 'X-Points-Signature': 'SIG', 'X-Points-Timestamp': '1' })
    const { container } = renderWithProviders(<DataRequestForm />)
    const [url, init] = await submit(container)
    expect(url).toMatch(/\/gdpr-request$/)
    expect(proof.headers).toHaveBeenCalledWith('alice', { signIn: true })
    expect(init.headers).toMatchObject({ 'Content-Type': 'application/json', 'X-Points-User': 'alice', 'X-Points-Signature': 'SIG' })
    expect(JSON.parse(init.body)).toMatchObject({ username: 'alice', type: 'export', contact: 'me@example.com' })
  })

  it('still sends the request when no vouch can be had (the checker keeps it as unproven)', async () => {
    proof.headers.mockResolvedValue(null)
    const { container } = renderWithProviders(<DataRequestForm />)
    const [, init] = await submit(container)
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
  })
})
