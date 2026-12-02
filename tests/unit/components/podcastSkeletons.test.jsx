// Loading placeholders of the podcast app and a 3Speak audio's own page
// (components/Podcasts/PodSkeletons.jsx): while a query loads, a skeleton in
// the loaded layout's classes (busy, named "Loading"); once its data is in, the
// content instead. Rendered to a string, so nothing is fetched: a query with no
// data is "loading", and the cache is filled by hand for the loaded case.
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

const state = {
  authenticated: true, user: 'alice', audioCurrent: null, audioIsPlaying: false, audioQueue: [], audioCurrentTime: 0,
  audioPlayQueued() {}, audioPlayAt() {}, audioAddToQueue() {}, audioRequestSeek() {}, audioRequestToggle() {}, audioPlay() {},
}
vi.mock('../../../src/lib/store', () => {
  const useAppStore = (sel) => sel(state)
  useAppStore.getState = () => state
  return { useAppStore }
})
vi.mock('../../../src/components/playVideo/BlogContent', () => ({ default: () => <div className="blog-stub" /> }))

const BUSY = 'aria-busy="true" aria-label="Loading'
const feed = { id: 'f1', title: 'Show One', url: 'https://feeds.example/one.xml', art: '', subscribers: 2, author: 'Ann' }
const eps = [
  { id: 'f1:1', feed_id: 'f1', title: 'First episode', audio_url: 'https://a/1.mp3', published_at: '2026-10-29T00:00:00Z', summary: 'About one' },
]

async function renderTab(path, fill = () => {}) {
  const { default: PodcastsTab } = await import('../../../src/components/Podcasts/PodcastsTab.jsx')
  const qc = new QueryClient()
  fill(qc)
  return renderToString(
    <QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><PodcastsTab /></MemoryRouter></QueryClientProvider>,
  )
}

describe('podcast skeletons', () => {
  it('Discover shows two rails of cover skeletons until the shows load', async () => {
    const loading = await renderTab('/audio?type=external&view=discover')
    expect(loading).toContain(BUSY)
    expect(loading.match(/pod-rail pod-rail--five/g)).toHaveLength(2)
    expect(loading.match(/class="pod-card-art"/g)).toHaveLength(10)

    const loaded = await renderTab('/audio?type=external&view=discover', (qc) => {
      qc.setQueryData(['podcasts', 'discover'], { top: [{ ...feed, subscribers: 9 }], recent: [] })
    })
    expect(loaded).not.toContain(BUSY)
    expect(loaded).toContain('Show One')
  })

  it('Trends shows cover and chart skeletons while trending and the charts load', async () => {
    const config = (qc) => qc.setQueryData(['podcasts', 'config'], { enabled: true, trending: true, charts: true })
    const loading = await renderTab('/audio?type=external&view=trends', config)
    expect(loading).toContain('pod-rail pod-rail--five pod-skel')
    expect(loading).toContain('pod-results pod-skel')
    expect(loading.match(/class="pod-result"/g)).toHaveLength(10)
    expect(loading).not.toMatch(/<p class="pod-empty">Loading/)
  })

  it('Mine shows the continue, your podcasts and latest skeletons only while they load', async () => {
    const loading = await renderTab('/audio?type=external&view=mine')
    expect(loading).toContain('pod-section pod-continue pod-skel')
    expect(loading).toMatch(/pod-section pod-skel".*pod-rail"/)
    expect(loading).toContain('pod-tile pod-skel-tile')
    // Not the "follow a show" empty state while the lists are still on their way.
    expect(loading).not.toContain('pod-mine-empty')

    const loaded = await renderTab('/audio?type=external&view=mine', (qc) => {
      qc.setQueryData(['podcasts', 'continue', 'alice'], [])
      qc.setQueryData(['podcasts', 'subs', 'alice'], [{ ...feed, added_at: '2026-10-01' }])
      qc.setQueryData(['podcasts', 'latest', 'alice'], { pages: [{ episodes: eps, feeds: { f1: feed } }], pageParams: [null] })
    })
    expect(loaded).not.toContain(BUSY)
    expect(loaded).toContain('Show One')
    expect(loaded).toContain('First episode')

    // Nothing followed, nothing half heard: the empty state, no skeletons.
    const empty = await renderTab('/audio?type=external&view=mine', (qc) => {
      qc.setQueryData(['podcasts', 'continue', 'alice'], [])
      qc.setQueryData(['podcasts', 'subs', 'alice'], [])
      qc.setQueryData(['podcasts', 'latest', 'alice'], { pages: [{ episodes: [], feeds: {} }], pageParams: [null] })
    })
    expect(empty).not.toContain(BUSY)
    expect(empty).toContain('pod-mine-empty')
  })

  it('a show page is a skeleton of the show head and rows until the feed loads', async () => {
    const loading = await renderTab('/audio?type=external&podcast=f1')
    expect(loading).toContain(`pod-show pod-show--app pod-skel" ${BUSY}`)
    expect(loading).toContain('pod-showhead-art')
    expect(loading.match(/class="pod-row"/g)).toHaveLength(5)

    const loaded = await renderTab('/audio?type=external&podcast=f1', (qc) => {
      qc.setQueryData(['podcasts', 'feed', 'f1', '', '', '', 'alice'], { feed, episodes: eps, total: 1 })
    })
    expect(loaded).not.toContain('pod-skel')
    expect(loaded).toContain('Show One')
  })

  it('an episode page is a skeleton card, then the episode with chapter and notes skeletons', async () => {
    const loading = await renderTab('/audio?type=external&episode=f1%3A1')
    expect(loading).toContain(`pod-show pod-episode pod-skel" ${BUSY}`)
    expect(loading).toContain('pod-epcard-art')

    const loaded = await renderTab('/audio?type=external&episode=f1%3A1', (qc) => {
      qc.setQueryData(['podcasts', 'episode', 'f1:1', 'alice'], { episode: { ...eps[0], chapters: true }, feed })
    })
    expect(loaded).toContain('First episode')
    // Chapters and the show notes are still on their way.
    expect(loaded).toContain(`pod-marks pod-skel" ${BUSY}`)
    expect(loaded).toContain(`pod-skel pod-skel-lines" ${BUSY}`)
    expect(loaded).not.toContain('Loading chapters')
  })
})

describe('a 3Speak audio page skeleton', () => {
  async function renderItem(item) {
    const { default: AudioItemView } = await import('../../../src/components/AudioItem/AudioItemView.jsx')
    const qc = new QueryClient()
    if (item) qc.setQueryData(['audio-item', 'bob', 'abc'], item)
    return renderToString(
      <QueryClientProvider client={qc}><MemoryRouter><AudioItemView owner="bob" id="abc" onBack={() => {}} /></MemoryRouter></QueryClientProvider>,
    )
  }

  it('shows the head skeleton (cover, lines, chips, actions) until the audio loads', async () => {
    const loading = await renderItem(null)
    expect(loading).toContain(`audio-item pod-skel" ${BUSY}`)
    expect(loading).toContain('pod-show-cover')
    expect(loading).toContain('pod-skel-chip')

    const loaded = await renderItem({ _id: 'x', owner: 'bob', permlink: 'abc', title: 'Bob talks', status: 'published', duration: 60 })
    expect(loaded).not.toContain('pod-skel')
    expect(loaded).toContain('Bob talks')
  })
})

describe('a playlist with outside shows', () => {
  async function renderList(props) {
    const { default: PlaylistMergedList } = await import('../../../src/components/Podcasts/PlaylistMergedList.jsx')
    return renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <PlaylistMergedList entries={[]} contextItems={[]} trackItem={(v) => v} playlistId="p1" allVideos={[]} emptyText="Nothing here" {...props} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('shows episode tile skeletons while loading, then the list', async () => {
    const loading = await renderList({ loading: true })
    expect(loading).toContain(`pod-tile-grid pod-skel" ${BUSY}`)
    expect(loading.match(/pod-tile pod-skel-tile/g)).toHaveLength(4)

    const loaded = await renderList({ loading: false, entries: [{ kind: 'episode', ep: eps[0], feed }] })
    expect(loaded).not.toContain('pod-skel')
    expect(loaded).toContain('First episode')
  })
})
