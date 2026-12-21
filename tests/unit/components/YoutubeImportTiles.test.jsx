// @vitest-environment jsdom
// The import page's tiles (src/page/YoutubeImportPage.jsx): a click ticks a tile
// (red frame), one ticked item can go to the uploader, a tile already on 3Speak
// opens its post. The importer API is a stand-in.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/lib/youtubeImport', async (importOriginal) => ({
  ...(await importOriginal()),
  getImportStatus: vi.fn(async () => ({
    user: 'alice', channels: [], links: { rss: ['https://testfeed.okinoko.io/feed.xml'] }, sources: ['youtube', 'rss'],
    limits: { maxDurationS: 1800, podcastMaxDurationS: 14400, maxHeight: 480, baseHeight: 480, premiumHeight: 1080 },
    imported: { 'rss:CCCCCCCCCCCCCCCC': 'old-post' }, inBatch: {},
  })),
  getImportBatches: vi.fn(async () => ({ max: 5, spacingMin: 30, granted: true, audio: true, batches: [] })),
  getAutoImports: vi.fn(async () => ({ available: true, intervalMin: 15, maxPerDay: 5, configs: [] })),
  listPodcastEpisodes: vi.fn(async () => ({
    shows: [{ url: 'https://testfeed.okinoko.io/feed.xml', id: '0123456789abcdef01234567', title: 'Test feed', code: null }],
    feedId: '0123456789abcdef01234567', page: 0, hasMore: false, total: 3,
    videos: ['A', 'B', 'C'].map((c, i) => ({ id: `rss:${c.repeat(16)}`, token: `t${i}`, platform: 'rss', title: `Episode ${i + 1}`, channelTitle: 'Test feed', duration: 60, thumbnail: '', type: 'podcast' })),
  })),
  listChannelVideos: vi.fn(async () => ({ videos: [], nextPageToken: null, total: 0 })),
  startImportJob: vi.fn(async () => ({ id: 'job1', status: 'queued', progress: 0 })),
  getImportJob: vi.fn(async () => ({ id: 'job1', status: 'downloading', progress: 40 })),
}))

// ⏳ The free plan's counters (hooks/useUploadQuota.js); null = no limit known
const quota = vi.hoisted(() => ({ video: null, short: null, audio: null }))
vi.mock('../../../src/hooks/useUploadQuota', () => ({ default: () => ({ ready: true, exempt: false, ...quota }) }))
// ⏳ The daily publish limit (hooks/usePublishQuota.js), for "now"; null = nothing known
const publish = vi.hoisted(() => ({ video: null, short: null, asked: [] }))
vi.mock('../../../src/hooks/usePublishQuota', () => ({
  default: (opts) => {
    publish.asked.push(opts)
    const q = opts.enabled === false ? null : publish[opts.kind]
    return { ready: true, quota: q, blocked: !!q }
  },
}))

const { useAppStore } = await import('../../../src/lib/store')
const { startImportJob, getAutoImports, getImportStatus, listChannelVideos } = await import('../../../src/lib/youtubeImport')
const { default: YoutubeImportPage } = await import('../../../src/page/YoutubeImportPage.jsx')

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(quota, { video: null, short: null, audio: null })
  Object.assign(publish, { video: null, short: null, asked: [] })
  useAppStore.setState({ user: 'alice', authenticated: true })
})
afterEach(() => useAppStore.setState({ user: null, authenticated: false }))

const open = () => renderWithProviders(<YoutubeImportPage />, { route: '/import?platform=rss', path: '/import' })
const tile = (name) => screen.getByRole('button', { name: new RegExp(name) })

describe('import tiles', () => {
  it('a click ticks a tile with a red frame, a second click unticks it', async () => {
    const { user } = open()
    await screen.findByText('Episode 1')
    await user.click(tile('Episode 1'))
    expect(tile('Episode 1')).toHaveAttribute('aria-pressed', 'true')
    expect(tile('Episode 1').closest('.yt-import__card')).toHaveClass('yt-import__card--picked')
    // No row opens: the page keeps its grid.
    expect(document.querySelector('.yt-import__card--selected')).toBeNull()
    expect(screen.getByRole('region', { name: '1 selected' })).toBeInTheDocument()
    await user.click(tile('Episode 1'))
    expect(tile('Episode 1')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('region', { name: /selected/ })).toBeNull()
  })

  it('one ticked: it can go to the uploader, with its progress in a card above the list', async () => {
    const { user } = open()
    await screen.findByText('Episode 1')
    await user.click(tile('Episode 2'))
    const bar = screen.getByRole('region', { name: '1 selected' })
    await user.click(within(bar).getByRole('button', { name: 'Edit and publish' }))
    expect(startImportJob).toHaveBeenCalledWith(expect.objectContaining({ token: 't1' }))
    expect(document.getElementById('yt-import-single')).toHaveTextContent('Episode 2')
  })

  it('two ticked: only the batch import', async () => {
    const { user } = open()
    await screen.findByText('Episode 1')
    await user.click(tile('Episode 1'))
    await user.click(tile('Episode 2'))
    const bar = screen.getByRole('region', { name: '2 selected' })
    expect(within(bar).queryByRole('button', { name: 'Edit and publish' })).toBeNull()
    expect(within(bar).getByRole('button', { name: /Publish in the background \(2\)/ })).toBeEnabled()
  })

  it('a tile already on 3Speak opens its post instead', async () => {
    const { user } = open()
    await screen.findByText('Episode 3')
    await user.click(tile('Episode 3'))
    expect(screen.getByTestId('location')).toHaveTextContent('/@alice/old-post')
  })

  it('with automatic import on: a new episode waits for it, one it failed can be imported by hand', async () => {
    const before = getAutoImports.getMockImplementation()
    getAutoImports.mockImplementation(async () => ({
      available: true, intervalMin: 15, maxPerDay: 5,
      configs: [{
        feedUrl: 'https://testfeed.okinoko.io/feed.xml', feedId: '0123456789abcdef01234567', enabled: true,
        enabledAt: new Date(Date.now() - 3600 * 1000).toISOString(), baseline: [], failed: ['rss:BBBBBBBBBBBBBBBB'],
        settings: {}, options: {}, status: {},
      }],
    }))
    try {
      const { user } = open()
      await screen.findByText('Episode 1')
      // Episode 1 is new: the next check takes it, so it cannot be ticked.
      await vi.waitFor(() => expect(tile('Episode 1')).toBeDisabled())
      expect(tile('Episode 2')).toBeEnabled()
      await user.click(tile('Episode 2'))
      expect(tile('Episode 2')).toHaveAttribute('aria-pressed', 'true')
    } finally {
      getAutoImports.mockImplementation(before)
    }
  })
})

describe('import tiles: the free plan\'s daily limit', () => {
  it('an episode is not even downloaded once today\'s free audio uploads are used up', async () => {
    quota.audio = { limit: 2, used: 2, remaining: 0, nextAt: null, maxSeconds: 900 }
    const { user } = open()
    await screen.findByText('Episode 1')
    expect(document.querySelector('.yt-import__quota')).toHaveTextContent("You have reached today's free audio limit.")
    await user.click(tile('Episode 2'))
    const bar = screen.getByRole('region', { name: '1 selected' })
    expect(bar).toHaveTextContent("only 0 fit in today's free uploads")
    await user.click(within(bar).getByRole('button', { name: 'Edit and publish' }))
    expect(startImportJob).not.toHaveBeenCalled()
  })

  it('with room left the episode imports as before, and the note says what is left', async () => {
    quota.audio = { limit: 2, used: 1, remaining: 1, nextAt: null, maxSeconds: 900 }
    const { user } = open()
    await screen.findByText('Episode 1')
    expect(document.querySelector('.yt-import__quota')).toHaveTextContent('1 left today.')
    await user.click(tile('Episode 2'))
    await user.click(within(screen.getByRole('region', { name: '1 selected' })).getByRole('button', { name: 'Edit and publish' }))
    expect(startImportJob).toHaveBeenCalled()
  })
})

describe('import page: the daily publish limit is a warning, never a block', () => {
  const fmt = (ms) => new Date(ms).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })

  it('videos: publishing one now is taken, so it says it can still be imported and scheduled', async () => {
    const publishedAt = Date.now() - 3600 * 1000
    const nextFreeAt = publishedAt + 24 * 3600 * 1000
    publish.video = { exempt: false, kind: 'video', limit: 1, allowed: false, conflicts: [{ permlink: 'p', title: 'Last one', at: publishedAt, scheduled: false }], nextFreeAt }
    renderWithProviders(<YoutubeImportPage />, { route: '/import?mode=videos', path: '/import' })
    const note = await screen.findByText(/You can still upload it and schedule it\./)
    expect(note).toHaveTextContent(`"Last one" was published at ${fmt(publishedAt)}.`)
    expect(note).toHaveTextContent(`Earliest free time: ${fmt(nextFreeAt)}.`)
    // Only the kind this page imports is asked about.
    expect(publish.asked.some((o) => o.kind === 'video' && o.enabled)).toBe(true)
    expect(publish.asked.some((o) => o.kind === 'short' && o.enabled)).toBe(false)
  })

  it('podcast episodes are not limited: no publish warning', async () => {
    publish.video = { exempt: false, kind: 'video', limit: 1, allowed: false, conflicts: [], nextFreeAt: Date.now() + 3600 * 1000 }
    open()
    await screen.findByText('Episode 1')
    expect(document.querySelector('.publish-limit-note')).toBeNull()
  })
})

describe('import tiles: YouTube age-restricted videos', () => {
  const CHANNEL = 'UCaaaaaaaaaaaaaaaaaaaaaa'
  const yt = (id, title, ageRestricted) => ({ id, title, channelId: CHANNEL, duration: 120, thumbnail: '', type: 'videos', privacy: 'public', ageRestricted })
  const AGE_TEXT = "This video is age-restricted on YouTube, so it can't be imported automatically. Download it from YouTube Studio and upload the file instead."
  let restore
  beforeEach(() => {
    const status = getImportStatus.getMockImplementation()
    const list = listChannelVideos.getMockImplementation()
    restore = () => { getImportStatus.mockImplementation(status); listChannelVideos.mockImplementation(list) }
    getImportStatus.mockImplementation(async () => ({
      user: 'alice', channels: [CHANNEL], links: { youtube: [CHANNEL] }, sources: ['youtube'],
      limits: { maxDurationS: 1800, maxHeight: 480, baseHeight: 480, premiumHeight: 1080 }, imported: {}, inBatch: {},
    }))
    listChannelVideos.mockImplementation(async () => ({
      videos: [yt('AgeRestrict', 'Grown-up talk', true), yt('PlainVideo1', 'Plain talk', false)], nextPageToken: null, total: 2,
    }))
  })
  afterEach(() => restore())
  const openYoutube = () => renderWithProviders(<YoutubeImportPage />, { route: '/import', path: '/import' })

  it('the page says up front that only public videos without an age restriction can be imported', async () => {
    openYoutube()
    await screen.findByText('Plain talk')
    expect(document.querySelector('.yt-import__limits')).toHaveTextContent('We can only import public videos that are not age-restricted.')
  })

  it('an age-restricted video says so on its tile and cannot be ticked; the others can', async () => {
    const { user } = openYoutube()
    await screen.findByText('Grown-up talk')
    expect(tile('Grown-up talk')).toBeDisabled()
    expect(tile('Grown-up talk')).toHaveTextContent('Age-restricted')
    expect(tile('Grown-up talk')).toHaveAttribute('title', AGE_TEXT)
    expect(tile('Grown-up talk').closest('.yt-import__card')).toHaveClass('yt-import__card--too-long')
    await user.click(tile('Plain talk'))
    expect(tile('Plain talk')).toHaveAttribute('aria-pressed', 'true')
  })

  it("one the server refuses for its age check gets the creator's-language reason, not the server's text", async () => {
    startImportJob.mockRejectedValueOnce(Object.assign(new Error('server words'), { code: 'age_restricted' }))
    const { user } = openYoutube()
    await screen.findByText('Plain talk')
    await user.click(tile('Plain talk'))
    await user.click(within(screen.getByRole('region', { name: '1 selected' })).getByRole('button', { name: 'Edit and publish' }))
    expect((await screen.findAllByText(AGE_TEXT)).length).toBeGreaterThan(0)
    expect(screen.queryByText('server words')).toBeNull()
    // The YouTube Studio steps, also for a video from the channel list (it carries no platform field).
    const steps = document.querySelector('.yt-import__steps')
    expect(steps).not.toHaveTextContent('undefined')
    expect(within(steps).getByRole('link', { name: 'YouTube Studio' })).toHaveAttribute('href', 'https://studio.youtube.com/video/PlainVideo1/edit')
  })

  it('the podcast tab does not carry the YouTube line', async () => {
    restore()
    open()
    await screen.findByText('Episode 1')
    expect(document.querySelector('.yt-import__limits')).not.toHaveTextContent('age-restricted')
  })
})
