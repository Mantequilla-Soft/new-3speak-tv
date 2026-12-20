// @vitest-environment jsdom
// The helper score in the wallet (components/Wallet/HelperScoreCard.jsx, owner
// 2026-12-20): the lift against its cap, the four kinds of help, how many
// creators were helped, a link to new videos, the same (i) popup as the account
// menu, a "no lift yet" line at zero, and nothing without a score.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import i18n from '../../../src/i18n'
import { renderWithProviders } from './_render.jsx'

const m = vi.hoisted(() => ({ helper: null, asked: [] }))
vi.mock('../../../src/lib/helperScore', () => ({
  useHelperScore: (u) => { m.asked.push(u); return u && m.helper ? m.helper : null },
}))

const { default: HelperScoreCard } = await import('../../../src/components/Wallet/HelperScoreCard.jsx')

const card = () => screen.getByRole('region', { name: 'Helper score' })

describe('helper score card', () => {
  beforeEach(async () => {
    m.helper = null
    m.asked = []
    await i18n.changeLanguage('en')
  })

  it('shows the lift, its cap, the kinds of help and the creators helped', () => {
    m.helper = { percent: 12, maxPercent: 33, days: 30, helped: 7, comments: 4, remixes: 1, boosts: 2, tags: 0 }
    renderWithProviders(<HelperScoreCard user="badadib" />)
    expect(m.asked).toContain('badadib')
    const c = card()
    expect(c).not.toHaveClass('is-none')
    expect(c).toHaveTextContent('+12%')
    expect(c).toHaveTextContent('of up to +33%')
    expect(within(c).getByRole('progressbar', { name: 'Helper score' })).toHaveAttribute('aria-valuenow', '36')
    const kinds = [...c.querySelectorAll('.helper-card__kinds > div')].map((d) => d.textContent)
    expect(kinds).toEqual(['Comments4', 'Remixes1', 'Boosts2', 'Tags0'])
    expect(c).toHaveTextContent('Creators you helped in the last 30 days: 7')
    expect(within(c).getByRole('link', { name: /Find videos to help/ })).toHaveAttribute('href', '/new')
  })

  it('at zero it says what counts instead of the count', () => {
    m.helper = { percent: 0, maxPercent: 33, days: 30, helped: 0, comments: 0, remixes: 0, boosts: 0, tags: 0 }
    renderWithProviders(<HelperScoreCard user="newbie" />)
    const c = card()
    expect(c).toHaveClass('is-none')
    expect(c).toHaveTextContent('+0%')
    expect(c).toHaveTextContent(/No lift yet\. Long comments on 3Speak, remixes, boosts and tags/)
    expect(c).not.toHaveTextContent('Creators you helped')
    expect(within(c).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('the (i) opens the same explainer as the account menu', async () => {
    m.helper = { percent: 18, maxPercent: 33, days: 30, helped: 12, comments: 7, remixes: 1, boosts: 3, tags: 2 }
    const { user } = renderWithProviders(<HelperScoreCard user="badadib" />)
    await user.click(screen.getByRole('button', { name: 'About Helper score' }))
    const dialog = screen.getByRole('dialog', { name: 'Helper' })
    expect(dialog).toHaveTextContent('Yours now: +18%')
    expect(dialog).toHaveTextContent('up to +33%')
    expect(dialog).toHaveTextContent('Creators you helped in the last 30 days: 12')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Helper' })).toBeNull()
  })

  it('renders nothing without a score', () => {
    const { container } = renderWithProviders(<HelperScoreCard user="badadib" />)
    expect(container.querySelector('.helper-card')).toBeNull()
  })
})
