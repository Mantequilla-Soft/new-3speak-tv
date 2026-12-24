// The creator's turn in every player (src/hooks/usePictureTurn.js, src/lib/videoRotation.js,
// src/utils/saveVideoRotation.js): read from the player API, shown at once after a save.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import React, { useRef } from 'react'
import { render, act, waitFor } from '@testing-library/react'

const m = vi.hoisted(() => ({ put: null, proof: null }))
vi.mock('axios', () => ({ default: { put: (...a) => m.put(...a) } }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test', CHECKER_API_KEY: 'app-key' }))
vi.mock('../../../src/utils/playerUrl', () => ({ getPlayerUrl: () => 'https://player.test' }))
vi.mock('../../../src/utils/videoOwnerProof', () => ({ withVideoOwnerProof: (...a) => m.proof(...a) }))

let usePictureTurn
let rotation
let save
const answers = {}

function Player({ permlink, off }) {
  const ref = useRef(null)
  const degrees = usePictureTurn({ elRef: ref, author: 'Badadib', permlink, off })
  return <div><video ref={ref} data-degrees={degrees} /></div>
}
const video = () => document.querySelector('video')

beforeEach(async () => {
  vi.resetModules()
  for (const k of Object.keys(answers)) delete answers[k]
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const hit = Object.entries(answers).find(([k]) => url.endsWith(k))
    return hit ? { ok: true, json: async () => hit[1] } : { ok: false, json: async () => ({}) }
  }))
  m.put = vi.fn(async () => ({ data: { success: true } }))
  m.proof = vi.fn(async (body) => ({ ...body, ownerProof: 'signed' }))
  usePictureTurn = (await import('../../../src/hooks/usePictureTurn.js')).default
  rotation = await import('../../../src/lib/videoRotation.js')
  save = (await import('../../../src/utils/saveVideoRotation.js')).saveVideoRotation
})

describe('usePictureTurn', () => {
  it('turns the video as the player API says', async () => {
    answers['/api/embed?v=Badadib/side'] = { rotation: 270 }
    render(<Player permlink="side" />)
    await waitFor(() => expect(video().dataset.turn).toBe('270'))
  })

  it('an old upload is found in the other collection', async () => {
    answers['/api/watch?v=Badadib/old'] = { rotation: 180 }
    render(<Player permlink="old" />)
    await waitFor(() => expect(video().dataset.turn).toBe('180'))
  })

  it('a notice clip, an API without the field and a failed answer stay upright', async () => {
    answers['/api/embed?v=Badadib/gone'] = { rotation: 90, isPlaceholder: true }
    answers['/api/embed?v=Badadib/plain'] = { videoUrl: 'x' }
    for (const p of ['gone', 'plain', 'missing']) expect(await rotation.fetchVideoRotation('Badadib', p)).toBe(0)
  })

  it('something else playing in the same element is not turned', async () => {
    answers['/api/embed?v=Badadib/side'] = { rotation: 90 }
    const view = render(<Player permlink="side" />)
    await waitFor(() => expect(video().dataset.turn).toBe('90'))
    view.rerender(<Player permlink="side" off />)
    expect(video().dataset.turn).toBeUndefined()
  })

  it('the next video in the same element starts with its own turn', async () => {
    answers['/api/embed?v=Badadib/side'] = { rotation: 90 }
    const view = render(<Player permlink="side" />)
    await waitFor(() => expect(video().dataset.turn).toBe('90'))
    view.rerender(<Player permlink="upright" />)
    expect(video().dataset.turn).toBeUndefined()
  })
})

describe('saveVideoRotation', () => {
  it('stores it with the owner proof and turns the players that are open', async () => {
    render(<Player permlink="asset1" />)
    await act(async () => { await save('Badadib', 'my-post', 90, { asset: 'asset1' }) })
    expect(m.proof).toHaveBeenCalledWith({ owner: 'Badadib', permlink: 'my-post', rotation: 90 }, 'rotation', 'Badadib', 'my-post', { establish: true })
    expect(m.put).toHaveBeenCalledWith('https://checker.test/video/rotation', expect.objectContaining({ rotation: 90, ownerProof: 'signed' }), { headers: { Authorization: 'Bearer app-key' } })
    expect(video().dataset.turn).toBe('90')
    expect(await rotation.fetchVideoRotation('badadib', 'my-post')).toBe(90)
    // The answer the browser kept is asked for anew.
    expect(fetch).toHaveBeenCalledWith('https://player.test/api/embed?v=Badadib/asset1', { cache: 'reload' })
  })

  it('a refused save changes nothing', async () => {
    m.put = vi.fn(async () => { throw new Error('403') })
    render(<Player permlink="asset1" />)
    await expect(save('Badadib', 'asset1', 90)).rejects.toThrow('403')
    expect(video().dataset.turn).toBeUndefined()
  })
})
