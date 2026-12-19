// @vitest-environment jsdom
/**
 * "Show more" on the channel's Overview (components/Userprofilepage/ProfileOverview):
 * a section whose list was cut gets the button under it; each press shows another
 * `count` entries right there (a row becomes a grid), loading the next page of
 * videos or shorts when the loaded ones run out. A list shown in full has none.
 * The sections' own components are stand-ins that show what they were given.
 */
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const h = vi.hoisted(() => ({ sections: [], audio: [] }))

vi.mock('../../../src/lib/profileLayout', async (importOriginal) => ({
  ...(await importOriginal()),
  useProfileLayout: () => ({ data: { sections: h.sections }, isLoading: false }),
  useProfileAudioPlaylists: () => ({ data: [] }),
}))
vi.mock('../../../src/hooks/useLayoutMediaQuery', () => ({ default: () => false }))
vi.mock('../../../src/components/Cards/Card3', () => ({
  default: ({ videos }) => <ul data-testid="cards">{videos.map((v) => <li key={v.permlink}>{v.permlink}</li>)}</ul>,
}))
vi.mock('../../../src/components/Userprofilepage/UserAudioList', () => ({ default: ({ limit }) => <p>audio limit {limit}</p> }))
vi.mock('../../../src/hooks/useUserAudio', () => ({ useUserAudio: () => ({ data: h.audio }) }))
vi.mock('../../../src/components/Userprofilepage/CommunitySnaps', () => ({ default: ({ limit }) => <p>posts limit {limit}</p> }))
vi.mock('../../../src/components/Userprofilepage/ProfileStreams', () => ({ ProfileLiveNow: () => null }))
for (const p of [
  'Cards/PlaylistCard', 'Cards/CardSkeleton', 'Userprofilepage/ChannelTrailer', 'Userprofilepage/ProfileLinksPanel',
  'Userprofilepage/ProfileAudioPlaylists', 'Userprofilepage/ProfileLayoutTour', 'Premiere/UpcomingPremieres',
]) vi.doMock(`../../../src/components/${p}`, () => ({ default: () => null }))
vi.doMock('../../../src/components/Userprofilepage/ProfilePlaylistRails', () => ({ default: () => null, PlaylistRail: () => null }))

const { default: ProfileOverview } = await import('../../../src/components/Userprofilepage/ProfileOverview.jsx')

const vids = (n, prefix = 'v') => Array.from({ length: n }, (_, i) => ({ author: 'badadib', permlink: `${prefix}${i + 1}` }))
const sectionOf = (name) => screen.getByRole('heading', { name }).closest('section')
const cardsIn = (name) => within(sectionOf(name)).getAllByRole('listitem').map((li) => li.textContent)
const moreIn = (name) => within(sectionOf(name)).queryByRole('button', { name: /Show more/ })

const show = (props = {}) => renderWithProviders(
  <ProfileOverview username="badadib" onOpenTab={() => {}} {...props} />,
)

beforeEach(() => {
  h.sections = [
    { id: 'videos', type: 'videos', view: 'row', count: 2 },
    { id: 'shorts', type: 'shorts', view: 'row', count: 2 },
  ]
  h.audio = []
})

describe('a list cut short', () => {
  it('has Show more; each press shows another batch in place, as a grid', async () => {
    const { user } = show({ videos: vids(5) })
    expect(cardsIn('Videos')).toEqual(['v1', 'v2'])
    expect(sectionOf('Videos')).toHaveClass('pov-section--row')
    await user.click(moreIn('Videos'))
    expect(cardsIn('Videos')).toEqual(['v1', 'v2', 'v3', 'v4'])
    expect(sectionOf('Videos')).toHaveClass('pov-section--grid')
    await user.click(moreIn('Videos'))
    expect(cardsIn('Videos')).toEqual(['v1', 'v2', 'v3', 'v4', 'v5'])
    expect(moreIn('Videos')).toBeNull()
  })

  it('more on the server than loaded: Show more, and pressing it loads the next page', async () => {
    const onMoreVideos = vi.fn()
    const onMoreShorts = vi.fn()
    const { user } = show({ videos: vids(2), videosHasMore: true, onMoreVideos, shorts: vids(2, 's'), onMoreShorts })
    expect(onMoreVideos).not.toHaveBeenCalled()
    await user.click(moreIn('Videos'))
    expect(onMoreVideos).toHaveBeenCalled()
    expect(onMoreShorts).not.toHaveBeenCalled()
  })

  it('a list shown in full has none', () => {
    show({ videos: vids(2), shorts: vids(1, 's') })
    expect(moreIn('Videos')).toBeNull()
    expect(moreIn('Shorts')).toBeNull()
  })

  it('audio and community posts show more by raising their limit; posts stop at the checker\'s 50', async () => {
    h.sections = [
      { id: 'audio', type: 'audio', view: 'row', count: 2 },
      { id: 'community', type: 'community', view: 'row', count: 20 },
    ]
    h.audio = vids(3, 'a')
    const { user } = show({ snapCount: 70 })
    expect(screen.getByText('audio limit 2')).toBeInTheDocument()
    await user.click(moreIn('Audio'))
    expect(screen.getByText('audio limit 4')).toBeInTheDocument()
    expect(moreIn('Audio')).toBeNull()

    await user.click(moreIn('Community'))
    expect(screen.getByText('posts limit 40')).toBeInTheDocument()
    await user.click(moreIn('Community'))
    expect(screen.getByText('posts limit 50')).toBeInTheDocument()
    expect(moreIn('Community')).toBeNull()
  })

  it('another channel starts cut again', async () => {
    function TwoChannels() {
      const [name, setName] = useState('badadib')
      return (
        <>
          <button type="button" onClick={() => setName('someone')}>next channel</button>
          <ProfileOverview username={name} onOpenTab={() => {}} videos={vids(5)} />
        </>
      )
    }
    const { user } = renderWithProviders(<TwoChannels />)
    await user.click(moreIn('Videos'))
    expect(cardsIn('Videos')).toHaveLength(4)
    await user.click(screen.getByRole('button', { name: 'next channel' }))
    expect(cardsIn('Videos')).toHaveLength(2)
  })
})
