// @vitest-environment jsdom
// Share & earn amounts as text (src/components/ShareBounty/poolMoney.js): one
// amount with its currency, a pool's pots joined with " + ", and a sharer's
// totals in every currency; older checker answers read as HBD only.
import { describe, it, expect } from 'vitest'
import '../../../src/i18n'

const { t } = await import('../../../src/i18n')
const { moneyText, potsText, sharerTotalsText } = await import('../../../src/components/ShareBounty/poolMoney.js')

describe('pool money', () => {
  it('writes one amount with its currency; points are whole', () => {
    expect(moneyText(t, 2.5, 'HBD')).toBe('2.5 HBD')
    expect(moneyText(t, 31.25, 'HIVE')).toBe('31.25 HIVE')
    expect(moneyText(t, 1500.7, 'POINTS')).toBe('1,500 points')
    expect(moneyText(t, 1, 'POINTS')).toBe('1 point')
    expect(moneyText(t, 1500, 'POINTS', { compact: true })).toBe('1.5K points')
  })

  it('joins every pot of a pool, and falls back to the HBD fields', () => {
    const b = { funded: 2, pots: { HBD: { funded: 2, estRemaining: 0 }, HIVE: { funded: 50, estRemaining: 10 }, POINTS: { funded: 1000, estRemaining: 400 } } }
    expect(potsText(t, b)).toBe('2 HBD + 50 HIVE + 1,000 points')
    expect(potsText(t, b, 'estRemaining')).toBe('10 HIVE + 400 points')
    expect(potsText(t, { funded: 12.5 })).toBe('12.5 HBD')
    expect(potsText(t, { pots: { POINTS: { funded: 2000, myEstimate: 0 } } }, 'myEstimate')).toBe('0 points')
  })

  it('a sharer\'s totals in every currency, or HBD from an older checker', () => {
    expect(sharerTotalsText(t, { totals: { pending: 0.5, paid: 2 } })).toEqual({ pending: '0.5 HBD', paid: '2 HBD' })
    const by = { totals: { pending: 0.5, paid: 0 }, totalsBy: { HBD: { pending: 0.5, paid: 0 }, HIVE: { pending: 0, paid: 3 }, POINTS: { pending: 120, paid: 0 } } }
    expect(sharerTotalsText(t, by)).toEqual({ pending: '0.5 HBD + 120 points', paid: '3 HIVE' })
    expect(sharerTotalsText(t, { totals: { pending: 0, paid: 0 }, totalsBy: { HBD: { pending: 0, paid: 0 } } })).toEqual({ pending: '0 HBD', paid: '0 HBD' })
  })
})
