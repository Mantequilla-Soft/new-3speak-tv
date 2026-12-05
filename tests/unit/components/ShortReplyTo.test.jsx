// What a reaction Short answers, on the Shorts player (components/ShortReplyTo):
// a comment as a quote with its author and text that opens it, a Short or a
// video as a link pill only.
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: () => <span /> }))
const { default: ShortReplyTo } = await import('../../../src/components/ShortReplyTo/ShortReplyTo.jsx')

describe('ShortReplyTo', () => {
  it('a comment: the author and its text, opening the comment', () => {
    renderWithProviders(<ShortReplyTo replyTo={{ kind: 'comment', author: 'eddie', permlink: 'c1', href: '/post/eddie/c1', text: 'Great point about the shop!' }} />)
    const link = screen.getByTestId('short-reply-to')
    expect(link).toHaveAttribute('href', '/post/eddie/c1')
    expect(link).toHaveTextContent('@eddie')
    expect(link).toHaveTextContent('Great point about the shop!')
    expect(link).toHaveClass('shortReplyTo--comment')
  })

  it('a Short: a link pill with no text of its own', () => {
    renderWithProviders(<ShortReplyTo replyTo={{ kind: 'short', author: 'eddie', permlink: 're-v', href: '/shorts?v=eddie/zq37' }} />)
    const link = screen.getByTestId('short-reply-to')
    expect(link).toHaveAttribute('href', '/shorts?v=eddie/zq37')
    expect(link).toHaveClass('shortReplyTo--link')
    expect(link).toHaveTextContent(/Reacting to.*@eddie.*Short/)
  })

  it('a video names its title; nothing without a target', () => {
    const { container, rerender } = renderWithProviders(<ShortReplyTo replyTo={{ kind: 'video', author: 'carol', permlink: 'vid', href: '/@carol/vid', title: 'My trip' }} />)
    expect(screen.getByTestId('short-reply-to')).toHaveTextContent('My trip')
    rerender(<ShortReplyTo replyTo={null} />)
    expect(container.querySelector('[data-testid="short-reply-to"]')).toBeNull()
  })
})
