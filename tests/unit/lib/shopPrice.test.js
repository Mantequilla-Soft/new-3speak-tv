// What a points shop item costs this buyer (src/lib/shopPrice.js, owner
// 2026-12-20): 3Speak Pro members pay the catalog's `proPrice` for badges and
// frames; everyone else, and anyone whose Pro status is still loading, pays
// the regular price.
import { describe, it, expect } from 'vitest'
import { shopPriceFor, groupPrice } from '../../../src/lib/shopPrice.js'

describe('shopPriceFor', () => {
  it('Pro pays the Pro price', () => {
    expect(shopPriceFor({ price: 500, proPrice: 400 }, true)).toEqual({ regular: 500, pro: 400, pay: 400, discounted: true })
  })

  it('a free buyer, or a status still loading, pays the regular price', () => {
    expect(shopPriceFor({ price: 500, proPrice: 400 }, false)).toEqual({ regular: 500, pro: 400, pay: 500, discounted: false })
    expect(shopPriceFor({ price: 500, proPrice: 400 }, undefined).pay).toBe(500)
    expect(shopPriceFor({ price: 500, proPrice: 400 }, 'yes').pay).toBe(500)
  })

  it('ignores a Pro price that is missing, not whole, or not below the price', () => {
    for (const proPrice of [undefined, null, '400', 399.5, -1, 500, 600]) {
      expect(shopPriceFor({ price: 500, proPrice }, true)).toEqual({ regular: 500, pro: null, pay: 500, discounted: false })
    }
  })

  it('a free item stays free; a missing entry costs 0', () => {
    expect(shopPriceFor({ price: 100, proPrice: 0 }, true).pay).toBe(0)
    expect(shopPriceFor(null, true)).toEqual({ regular: 0, pro: null, pay: 0, discounted: false })
  })
})

describe('groupPrice', () => {
  it('one price when the items share it, the Pro price only when they all share that too', () => {
    expect(groupPrice([{ price: 300, proPrice: 240 }, { price: 300, proPrice: 240 }])).toEqual({ regular: 300, pro: 240 })
    expect(groupPrice([{ price: 300, proPrice: 240 }, { price: 300 }])).toEqual({ regular: 300, pro: null })
  })

  it('null for mixed prices or no items', () => {
    expect(groupPrice([{ price: 300 }, { price: 400 }])).toBeNull()
    expect(groupPrice([])).toBeNull()
    expect(groupPrice(undefined)).toBeNull()
  })
})
