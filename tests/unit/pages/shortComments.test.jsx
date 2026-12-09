// @vitest-environment jsdom
// Comments in the Shorts player (page/Short.jsx): the thread goes through
// markAndDropMuted (tested in utils/hiddenCreators.test.js), and a comment row for a
// muted, hidden or low-score author renders nothing. And when the rail's More sheet offers Remix.
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('../../../src/hive-api/aioha', async () => (await import('../components/_render.jsx')).aiohaModule())
vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())

const { CommentItem, showRemixButton } = await import('../../../src/page/Short.jsx')

describe('a Shorts comment row', () => {
  it('renders nothing for a muted bot (no placeholder), nor for hidden or low-score authors', () => {
    for (const flag of ['isMuted', 'isHidden', 'isLowReputation']) {
      const { container, unmount } = render(
        <CommentItem comment={{ author: { username: 'ai-agent-hunter' }, permlink: 'bot1', body: 'beep', [flag]: true, children: [] }} depth={0} />,
      )
      expect(container).toBeEmptyDOMElement()
      unmount()
    }
  })
})

describe('Remix in the More sheet of the Shorts rail', () => {
  const base = { editor: true, signedIn: true, ownShort: false, reusable: true }
  it('shows on somebody else\'s reusable Short', () => {
    expect(showRemixButton(base)).toBe(true)
  })
  it('never on your own Short (that is Edit -> Shorts editor)', () => {
    expect(showRemixButton({ ...base, ownShort: true })).toBe(false)
  })
  it('not when signed out, the editor is off, or the creator does not allow reuse', () => {
    expect(showRemixButton({ ...base, signedIn: false })).toBe(false)
    expect(showRemixButton({ ...base, editor: false })).toBe(false)
    expect(showRemixButton({ ...base, reusable: undefined })).toBe(false)
    expect(showRemixButton({ ...base, reusable: false })).toBe(false)
  })
})
