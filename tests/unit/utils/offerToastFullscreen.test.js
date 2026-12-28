// @vitest-environment jsdom
// Offers (utils/offerToast.js) don't pop up over a video in fullscreen: the
// offer goes into the bell at once, its toast waits until fullscreen ends,
// and stays away if the offer was opened or withdrawn meanwhile.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'

const shown = vi.fn(() => 'toast-id')
vi.mock('../../../src/utils/toast.js', () => ({ toastIn: () => shown }))

const { offerToast, withdrawOffer } = await import('../../../src/utils/offerToast.js')
const { useOffers } = await import('../../../src/lib/offers.js')

let fsEl = null
const fullscreen = (el) => {
  fsEl = el
  document.dispatchEvent(new Event('fullscreenchange'))
}
const offer = (id) => ({ id, title: 'We shipped an update', description: 'New things', icon: 'new_releases', label: 'View', onOpen: vi.fn() })

beforeAll(() => {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fsEl })
})
beforeEach(() => {
  shown.mockClear()
  useOffers.setState({ offers: [] })
})
afterEach(() => { fsEl = null })

describe('offers and a fullscreen video', () => {
  it('without fullscreen the toast shows at once', () => {
    offerToast('info', offer('a'))
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('in fullscreen it is in the bell, and its toast waits for the exit', () => {
    fsEl = document.createElement('div')
    const id = offerToast('info', offer('b'))
    expect(id).toBe('b')
    expect(shown).not.toHaveBeenCalled()
    expect(useOffers.getState().offers.map((o) => o.id)).toEqual(['b'])
    fullscreen(null)
    expect(shown).toHaveBeenCalledTimes(1)
    expect(shown.mock.calls[0][1]).toMatchObject({ id: 'b', className: 'ts-open' })
    // Once only.
    fullscreen(null)
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('withdrawn while in fullscreen: no toast afterwards', () => {
    fsEl = document.createElement('div')
    offerToast('info', offer('c'))
    withdrawOffer('c')
    fullscreen(null)
    expect(shown).not.toHaveBeenCalled()
  })

  it('a fullscreen page (not a video) does not hold it back', () => {
    fsEl = document.documentElement
    offerToast('info', offer('d'))
    expect(shown).toHaveBeenCalledTimes(1)
  })
})
