// The feedback popup (components/ReviewModal): the star rating is required, and
// the popup says so instead of leaving Send greyed out without a reason.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const post = vi.hoisted(() => vi.fn())
vi.mock('axios', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, default: { ...real.default, post } }
})
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ success: vi.fn(), error: vi.fn() }) }))

const { default: ReviewModal } = await import('../../../src/components/ReviewModal/ReviewModal.jsx')

const send = () => screen.getByRole('button', { name: /Send feedback/ })

describe('Feedback popup: rating', () => {
  beforeEach(() => { post.mockReset().mockResolvedValue({ data: { ok: true } }) })

  it('asks for a rating, and Send points at the stars when it is missing', async () => {
    const { user } = renderWithProviders(<ReviewModal area="upload" onClose={() => {}} />)
    const hint = screen.getByText('Please pick a star rating')
    expect(hint.closest('.review-rating')).not.toHaveClass('is-missing')

    await user.click(send())
    expect(post).not.toHaveBeenCalled()
    expect(hint.closest('.review-rating')).toHaveClass('is-missing')
    expect(screen.getByRole('button', { name: '1 star' })).toHaveFocus()
  })

  it('a picked rating replaces the hint and can be sent', async () => {
    const { user } = renderWithProviders(<ReviewModal area="upload" onClose={() => {}} />)
    await user.click(send())
    await user.click(screen.getByRole('button', { name: '4 stars' }))
    expect(screen.queryByText('Please pick a star rating')).not.toBeInTheDocument()
    expect(document.querySelector('.is-missing')).toBeNull()
    await user.click(send())
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post.mock.calls[0][1]).toMatchObject({ area: 'upload', stars: 4 })
  })
})
