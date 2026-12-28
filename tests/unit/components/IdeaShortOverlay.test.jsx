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

  it('a tap lists all ideas, my interests when picked, and every idea topic; a pick says which', () => {
    const onPick = vi.fn()
    const { getByTitle, getByRole, getAllByRole, queryByRole } = render(
      <IdeaInterestChip interests={['photography']} mine onPick={onPick} active="photography" />,
    )
    expect(queryByRole('menu')).toBeNull()
    fireEvent.click(getByTitle('shorts.ideas.pickTopic'))
    const rows = getAllByRole('menuitem')
    expect(rows).toHaveLength(22)
    expect(rows[0].textContent).toContain('shorts.ideas.allTopics')
    expect(rows[1].textContent).toContain('shorts.feed.myInterests')
    // The shorts page leaves the wheel to the list (Short.jsx onWheel): no swipe.
    expect(getByRole('menu').hasAttribute('data-own-wheel')).toBe(true)
    const photo = rows.find((r) => r.textContent.includes('tags.labels.photography'))
    expect(photo.className).toContain('is-on')
    expect(rows.filter((r) => r.className.includes('is-on'))).toHaveLength(1)
    fireEvent.click(rows.find((r) => r.textContent.includes('tags.labels.gardening')))
    expect(onPick).toHaveBeenCalledWith('gardening')
    expect(queryByRole('menu')).toBeNull()
  })

  it('offers no My interests without picked interests, and marks nothing outside the Ideas tab', () => {
    const { getByTitle, getAllByRole } = render(<IdeaInterestChip interests={['music']} onPick={() => {}} />)
    fireEvent.click(getByTitle('shorts.ideas.pickTopic'))
    const rows = getAllByRole('menuitem')
    expect(rows).toHaveLength(21)
    expect(rows.some((r) => r.textContent.includes('shorts.feed.myInterests'))).toBe(false)
    expect(rows.some((r) => r.className.includes('is-on'))).toBe(false)
  })

  it('All ideas picks \'all\'; on phones the list is a bottom sheet', () => {
    const onPick = vi.fn()
    const { getByTitle, getByRole } = render(<IdeaInterestChip interests={['music']} onPick={onPick} active="all" sheet />)
    fireEvent.click(getByTitle('shorts.ideas.pickTopic'))
    const sheet = getByRole('dialog')
    const all = [...sheet.querySelectorAll('[role=menuitem]')][0]
    expect(all.className).toContain('is-on')
    fireEvent.click(all)
    expect(onPick).toHaveBeenCalledWith('all')
  })

  it('shows the picked topic or one of the viewer\'s interests when the idea has it', () => {
    const label = (prefer) => render(<IdeaInterestChip interests={['science', 'photography']} prefer={prefer} />)
      .container.querySelector('.ideaInterestChip__label').textContent
    expect(label(['photography'])).toBe('tags.labels.photography')
    expect(label(['music'])).toBe('tags.labels.science')
    expect(label(undefined)).toBe('tags.labels.science')
  })

  it('shows nothing without a known interest', () => {
    for (const interests of [undefined, [], ['not-a-topic']]) {
      const { container, unmount } = render(<IdeaInterestChip interests={interests} />)
      expect(container.innerHTML).toBe('')
      unmount()
    }
  })
})
