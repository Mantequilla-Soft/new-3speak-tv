// @vitest-environment jsdom
// The foot of an idea short (src/components/IdeaShort/IdeaShortOverlay.jsx): the
// strip with the source and "More ideas", and the idea's captions right above it.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'
import IdeaShortOverlay, { IdeaInterestChip } from '../../../src/components/IdeaShort/IdeaShortOverlay'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal()),
  useTranslation: () => ({ t: (k) => k, i18n: { language: 'en' } }),
}))

const idea = {
  _idea: true,
  title: 'Five whys',
  license: 'CC BY-SA 4.0',
  source: { title: 'Five whys', url: 'https://en.wikipedia.org/w/index.php?oldid=1' },
}

afterEach(cleanup)

describe('IdeaShortOverlay', () => {
  it('shows nothing for a regular short', () => {
    const { container } = render(<IdeaShortOverlay video={{ title: 'x' }} />)
    expect(container.innerHTML).toBe('')
  })

  it('puts the captions above the strip when the idea has some', () => {
    const { container, getByText } = render(
      <IdeaShortOverlay video={idea} captions={<div className="subtitle-overlay">Why does it keep breaking?</div>} />,
    )
    const foot = container.querySelector('.ideaShortFoot')
    expect(foot.children).toHaveLength(2)
    expect(foot.children[0].className).toBe('ideaShortFoot__captions')
    expect(foot.children[1].className).toBe('ideaShortOverlay')
    expect(getByText('Why does it keep breaking?')).toBeTruthy()
  })

  it('leaves no caption box without captions', () => {
    const { container } = render(<IdeaShortOverlay video={idea} />)
    expect(container.querySelector('.ideaShortFoot__captions')).toBeNull()
    expect(container.querySelector('.ideaShortOverlay__license').textContent).toBe('CC BY-SA 4.0')
  })

  it('offers More ideas only with a handler, and the tap stays in the strip', () => {
    const onMore = vi.fn()
    const outer = vi.fn()
    const { container, getByText } = render(
      <div onClick={outer}><IdeaShortOverlay video={idea} onMoreIdeas={onMore} /></div>,
    )
    fireEvent.click(getByText('shorts.ideas.moreIdeas'))
    expect(onMore).toHaveBeenCalledTimes(1)
    expect(outer).not.toHaveBeenCalled()
    cleanup()
    const again = render(<IdeaShortOverlay video={idea} />)
    expect(again.container.querySelector('.ideaShortOverlay__more')).toBeNull()
    expect(container).toBeTruthy()
  })
})

// Owner 2026-12-28: the interest an idea was made for, prominent on the player.
describe('IdeaInterestChip', () => {
  it('shows the first known interest with its emoji, by the site\'s own name for it', () => {
    const { container } = render(<IdeaInterestChip interests={['not-a-topic', 'photography', 'art']} />)
    expect(container.querySelector('.ideaInterestChip__label').textContent).toBe('tags.labels.photography')
    expect(container.querySelector('.ideaInterestChip__emoji').textContent).toBe('📷')
  })

  it('shows nothing without a known interest', () => {
    for (const interests of [undefined, [], ['not-a-topic']]) {
      const { container, unmount } = render(<IdeaInterestChip interests={interests} />)
      expect(container.innerHTML).toBe('')
      unmount()
    }
  })
})
