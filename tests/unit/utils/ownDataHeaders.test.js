// ownDataHeaders (src/utils/ownDataHeaders.js): the session vouch for reading
// one's own data on the checker, only for the account signed in here.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ user: null, auth: vi.fn() }))
vi.mock('../../../src/lib/store', () => ({ useAppStore: { getState: () => ({ user: h.user }) } }))
vi.mock('../../../src/utils/pointsApi', () => ({ pointsAuthHeaders: h.auth }))

import { ownDataHeaders } from '../../../src/utils/ownDataHeaders'

const VOUCH = { 'X-Points-User': 'alice', 'X-Points-Signature': 'sig', 'X-Points-Timestamp': '1' }

beforeEach(() => {
  h.user = 'alice'
  h.auth.mockReset()
  h.auth.mockResolvedValue(VOUCH)
})

describe('ownDataHeaders', () => {
  it('gives the signed-in account its session vouch, without asking the wallet', async () => {
    expect(await ownDataHeaders('alice')).toEqual(VOUCH)
    expect(h.auth).toHaveBeenCalledWith('alice')
  })

  it('matches the account in any case and with a leading @', async () => {
    expect(await ownDataHeaders('@Alice')).toEqual(VOUCH)
    expect(h.auth).toHaveBeenCalledWith('alice')
  })

  it('is empty for someone else\'s data, signed out, or with no account, and asks nobody', async () => {
    expect(await ownDataHeaders('bob')).toEqual({})
    expect(await ownDataHeaders('')).toEqual({})
    h.user = null
    expect(await ownDataHeaders('alice')).toEqual({})
    expect(h.auth).not.toHaveBeenCalled()
  })

  it('is empty when no vouch can be had', async () => {
    h.auth.mockResolvedValueOnce(null)
    expect(await ownDataHeaders('alice')).toEqual({})
    h.auth.mockRejectedValueOnce(new Error('down'))
    expect(await ownDataHeaders('alice')).toEqual({})
  })
})
