// @vitest-environment jsdom
// RawHtml (src/components/common/RawHtml.jsx): React 19 re-applies
// dangerouslySetInnerHTML whenever the { __html } object is new, so an inline
// object rewrote rendered bodies on every render and every embedded player
// reloaded (a video in a Shorts comment while the viewer typed). RawHtml keeps
// the same DOM while the HTML string is the same.
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import RawHtml from '../../../src/components/common/RawHtml'

const BODY = '<p>Festive</p><div class="video-container"><iframe src="https://play.3speak.tv/embed?v=a/b"></iframe></div>'

describe('RawHtml', () => {
  it('keeps the embedded player when the parent renders again with the same HTML', () => {
    const { container, rerender } = render(<RawHtml className="commentText" html={BODY} data-typed="h" />)
    const iframe = container.querySelector('iframe')
    rerender(<RawHtml className="commentText" html={BODY} data-typed="he" />)
    rerender(<RawHtml className="commentText" html={BODY} data-typed="hel" onClick={() => {}} />)
    expect(container.querySelector('iframe')).toBe(iframe)
  })

  it('shows new HTML when it changes', () => {
    const { container, rerender } = render(<RawHtml html="<p>one</p>" />)
    rerender(<RawHtml html="<p>two</p>" />)
    expect(container.textContent).toBe('two')
  })

  it('renders the element asked for, with its props and ref', () => {
    let el = null
    const { container } = render(<RawHtml as="section" className="x" ref={(n) => { el = n }} html={null} />)
    expect(container.firstChild.tagName).toBe('SECTION')
    expect(container.firstChild.className).toBe('x')
    expect(el).toBe(container.firstChild)
  })
})
