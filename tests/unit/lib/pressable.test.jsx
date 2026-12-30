// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { pressable, pressKeys } from '../../../src/lib/pressable'

describe('pressable', () => {
  it('is a button for the mouse, Enter and Space', async () => {
    const press = vi.fn()
    const user = userEvent.setup()
    render(<div {...pressable(press)}>Share</div>)
    await user.click(screen.getByRole('button', { name: 'Share' }))
    screen.getByRole('button', { name: 'Share' }).focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(press).toHaveBeenCalledTimes(3)
  })
  it('leaves keys pressed in something inside it alone', async () => {
    const press = vi.fn()
    const user = userEvent.setup()
    render(<div {...pressKeys(press)}><input aria-label="inside" /></div>)
    await user.type(screen.getByLabelText('inside'), 'a{Enter}')
    expect(press).not.toHaveBeenCalled()
  })
})
