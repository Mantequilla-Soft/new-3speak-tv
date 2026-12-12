// src/utils/videoOwnerProof.js: asks our API for the owner's proof, quietly.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const aioha = vi.hoisted(() => ({
  provider: 'keychain',
  mante: false,
  establish: vi.fn(async () => true),
}))
vi.mock('../../../src/hive-api/aioha', () => ({
  establishWalletSession: aioha.establish,
  getCurrentProvider: () => aioha.provider,
  isManteAuthLogin: () => aioha.mante,
  Providers: { Keychain: 'keychain', HiveAuth: 'hiveauth', PeakVault: 'peakvault', Ledger: 'ledger', HiveSigner: 'hivesigner' },
}))

import { videoOwnerProof, withVideoOwnerProof, uploadProofMetadata, UPLOAD_PERMLINK } from '../../../src/utils/videoOwnerProof'

let fetchMock
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

const store = new Map()

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    clear: () => store.clear(),
  })
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  aioha.provider = 'keychain'
  aioha.mante = false
  aioha.establish.mockClear()
  localStorage.clear()
})

describe('videoOwnerProof', () => {
  it('asks our API for this action, owner and permlink, with the session cookie', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { success: true, username: 'alice', signature: 'SIG', timestamp: 123 }))
    expect(await videoOwnerProof('listing', 'Alice', 'v1')).toEqual({ signature: 'SIG', timestamp: 123 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/video-owner\/signature$/)
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(JSON.parse(init.body)).toEqual({ action: 'listing', owner: 'alice', permlink: 'v1' })
  })

  it('sends the HiveSigner token for a HiveSigner login', async () => {
    aioha.provider = 'hivesigner'
    localStorage.setItem('hivesignerToken', 'tok')
    fetchMock.mockResolvedValueOnce(reply(200, { username: 'alice', signature: 'S', timestamp: 1 }))
    await videoOwnerProof('hive', 'alice', 'v1')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('is null, quietly, when not signed in as the owner: no wallet prompt by default', async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { reason: 'not_signed_in_as' }))
    expect(await videoOwnerProof('nsfw', 'alice', 'v1')).toBeNull()
    expect(aioha.establish).not.toHaveBeenCalled()
  })

  it('with establish, a wallet login signs in once and asks again', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(401, { reason: 'not_signed_in_as' }))
      .mockResolvedValueOnce(reply(200, { username: 'alice', signature: 'S2', timestamp: 2 }))
    expect(await videoOwnerProof('replaces', 'alice', 'old', { establish: true })).toEqual({ signature: 'S2', timestamp: 2 })
    expect(aioha.establish).toHaveBeenCalledWith('alice')
  })

  it('never returns a proof for somebody else', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { username: 'bob', signature: 'S', timestamp: 1 }))
    expect(await videoOwnerProof('hive', 'alice', 'v1')).toBeNull()
  })

  it('is null when the API cannot be reached, or without an owner or permlink', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'))
    expect(await videoOwnerProof('hive', 'alice', 'v1')).toBeNull()
    expect(await videoOwnerProof('hive', '', 'v1')).toBeNull()
    expect(await videoOwnerProof('hive', 'alice', '')).toBeNull()
  })
})

describe('withVideoOwnerProof', () => {
  it('adds ownerProof when there is one, and leaves the body alone when not', async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { username: 'alice', signature: 'S', timestamp: 1 }))
    expect(await withVideoOwnerProof({ listed: false }, 'listing', 'alice', 'v1')).toEqual({ listed: false, ownerProof: { signature: 'S', timestamp: 1 } })
    fetchMock.mockResolvedValueOnce(reply(401, {}))
    expect(await withVideoOwnerProof({ listed: true }, 'listing', 'alice', 'v1')).toEqual({ listed: true })
  })
})

describe('uploadProofMetadata', () => {
  it("asks for the 'upload' proof (permlink 'new') and gives it as tus metadata", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { username: 'alice', signature: 'SIG', timestamp: 123 }))
    expect(await uploadProofMetadata('Alice')).toEqual({ owner_proof: 'SIG:123' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'upload', owner: 'alice', permlink: UPLOAD_PERMLINK })
    expect(UPLOAD_PERMLINK).toBe('new')
  })

  it('nothing to add when there is no proof', async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { error: 'Not signed in' }))
    expect(await uploadProofMetadata('alice')).toEqual({})
  })
})
