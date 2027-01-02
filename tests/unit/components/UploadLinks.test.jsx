// @vitest-environment jsdom
// The Create menu (components/UploadLinks.jsx): four primary tiles (Upload,
// Audio, Go live, Import), then tabs of the same tiles: "Plan" (Scripts),
// "Edit" (the editors) and "Others" (challenge, snap, playlist). The Audio editor only
// exists with the editor feature on, goes through the same upload gate as
// every upload entry and then asks App.jsx to open the editor in audio mode
// (open-audio-editor, no file).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders, stubMatchMedia } from './_render.jsx'

const m = vi.hoisted(() => ({ editor: true, settings: {}, premium: { premium: false }, challenge: null, streams: false, canImport: false }))
// 🔒 The viewer's Pro status (the landscape video editor is Pro only)
vi.mock('../../../src/hooks/usePremiumStatus', () => ({ usePremiumStatus: () => m.premium }))
// The weekly Shorts challenge depends on the date: none unless a test sets one
vi.mock('../../../src/lib/shortsChallenge', async (importOriginal) => ({
  ...(await importOriginal()),
  useCurrentChallenge: () => m.challenge,
}))
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/utils/config', async (importOriginal) => {
  const real = await importOriginal()
  return {
    ...real,
    get FEATURE_EDITOR() { return m.editor },
    VIDEO_IMPORT_ENABLED: true,
    openpodsEnabledFor: () => m.streams,
    storiesEnabledFor: (u) => !!u,
  }
})
vi.mock('../../../src/hooks/useCanImportVideos', () => ({ default: (u) => !!u && m.canImport }))
vi.mock('../../../src/utils/creatorSettings', async (importOriginal) => ({
  creatorKey: (await importOriginal()).creatorKey,
  getCreatorSettings: vi.fn(async () => m.settings),
  isUploadBlocked: (s) => s?.canUpload === false,
}))

const { useSupportBlock } = await import('../../../src/lib/supportBlockStore')
const { useAppStore } = await import('../../../src/lib/store')
const { default: UploadLinks } = await import('../../../src/components/UploadLinks.jsx')

let events
const onOpen = (e) => events.push(e)

beforeEach(() => {
  stubMatchMedia(false)
  m.editor = true
  m.settings = {}
  m.premium = { premium: false }
  m.challenge = null
  m.streams = false
  m.canImport = false
  events = []
  useSupportBlock.setState({ block: null })
  useAppStore.setState({ user: null, incubationHandle: null })
  window.addEventListener('open-audio-editor', onOpen)
})
afterEach(() => {
  window.removeEventListener('open-audio-editor', onOpen)
  vi.unstubAllGlobals()
  localStorage.clear()
})

const entry = () => document.querySelector('[data-entry="audioEditor"]')
const keys = (sel = '.share-link') => [...document.querySelectorAll(sel)].map((a) => a.dataset.entry)
// The four on top; the tabs' entries are tiles too, one level further in.
const tiles = () => keys('.share-menu-layout > .share-menu-grid > .share-link')
const rows = (section) => keys(`[data-section="${section}"] .share-link`)
const byKey = (key) => document.querySelector(`[data-entry="${key}"]`)
async function renderAudio(props = {}) {
  return renderWithProviders(<UploadLinks linkClass="share-link" {...props} />)
}

describe('UploadLinks: four primary tiles, then small rows', () => {
  it('signed out: Upload and Audio as tiles, the editors under Edit, nothing under Others', () => {
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(tiles()).toEqual(['upload', 'musicAudio'])
    expect(rows('edit')).toEqual(['shortsEditor', 'videoEditor', 'audioEditor'])
    expect(document.querySelector('[data-section="others"]')).toBeNull()
    // One section only: a heading, no tabs.
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByText('Edit')).toHaveClass('share-menu-heading')
  })

  it('one Upload entry for a video, Short or Story, into the uploader', async () => {
    useAppStore.setState({ user: 'badadib' })
    const { user } = renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(byKey('upload')).toHaveTextContent('Upload')
    expect(byKey('upload')).toHaveTextContent('A video, Short or Story')
    expect(byKey('upload')).toHaveAttribute('href', '/embed-studio')
    await user.click(byKey('upload'))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/embed-studio'))
  })

  it('Go live and Import are tiles when they are open to the user; one Go live for streams and group chats', () => {
    useAppStore.setState({ user: 'badadib' })
    m.streams = true
    m.canImport = true
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(tiles()).toEqual(['upload', 'musicAudio', 'goLiveNow', 'import'])
    expect(byKey('goLiveNow')).toHaveAttribute('href', '/openpods?create=1&mode=standalone')
    expect(byKey('import')).toHaveAttribute('href', '/import')
    expect(byKey('import')).toHaveTextContent('Import content')
    // Group chat is the create form's Group choice now, not an entry of its own.
    expect(rows('others')).toEqual(['communitySnap', 'playlist'])
    expect(byKey('groupChat')).toBeNull()
  })

  it('no Import tile without a verified link to a platform the importer reads', () => {
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(byKey('import')).toBeNull()
  })

  it('this week\'s Shorts challenge sits under Others, its theme under its name, and links to /challenge', () => {
    m.challenge = { week: '2026-W48', tag: 'challenge2026w48', theme: 'workspace', texts: { en: { title: 'Your workspace', prompt: 'Show where you create.' } } }
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(rows('others')).toEqual(['challenge', 'communitySnap', 'playlist'])
    expect(byKey('challenge')).toHaveTextContent('Weekly challenge')
    expect(byKey('challenge').querySelector('.share-menu-sub')).toHaveTextContent('Your workspace')
    expect(byKey('challenge')).toHaveAttribute('href', '/challenge')
  })
})

describe('UploadLinks: Audio editor entry', () => {
  it('sits last under Edit, with what it does under its name', async () => {
    await renderAudio()
    expect(rows('edit').at(-1)).toBe('audioEditor')
    expect(entry()).toHaveTextContent('Audio Editor')
    expect(entry().querySelector('.share-menu-sub').textContent).toMatch(/Cut, clean up and level/)
  })

  it('keeps the Audio tile for the audio upload without the editor feature', async () => {
    m.editor = false
    await renderAudio()
    expect(tiles()).toEqual(['upload', 'musicAudio'])
  })

  it('is not there without the editor feature, nor is the Edit row', async () => {
    m.editor = false
    await renderAudio()
    expect(entry()).toBeNull()
    expect(byKey('shortsEditor')).toBeNull()
    expect(document.querySelector('[data-section="edit"]')).toBeNull()
  })

  it('opens the editor in audio mode without a file, and closes the menu', async () => {
    const onClick = vi.fn()
    const { user } = await renderAudio({ onClick })
    await user.click(entry())
    await waitFor(() => expect(events).toHaveLength(1))
    expect(events[0].detail).toBeNull()
    expect(onClick).toHaveBeenCalled()
  })

  it('shows the support notice instead for a creator who may not upload', async () => {
    m.settings = { canUpload: false }
    const { user } = await renderAudio()
    await user.click(entry())
    await waitFor(() => expect(useSupportBlock.getState().block).toEqual({ reason: 'upload' }))
    expect(events).toHaveLength(0)
  })

  it('quotes the admin\'s block note in that notice', async () => {
    m.settings = { canUpload: false, uploadBlockedReason: 'Only your own videos.' }
    const { user } = await renderAudio()
    await user.click(entry())
    await waitFor(() => expect(useSupportBlock.getState().block).toEqual({ reason: 'upload', note: 'Only your own videos.' }))
  })

  it('looks a warm-up user up as ~<handle>, a Hive account by its name', async () => {
    const { getCreatorSettings } = await import('../../../src/utils/creatorSettings')
    getCreatorSettings.mockClear()
    useAppStore.setState({ user: null, incubationHandle: 'Newbie' })
    const { user, unmount } = await renderAudio()
    await user.click(entry())
    await waitFor(() => expect(getCreatorSettings).toHaveBeenCalledWith('~newbie'))
    unmount()
    useAppStore.setState({ user: 'badadib', incubationHandle: null })
    const again = await renderAudio()
    await again.user.click(entry())
    await waitFor(() => expect(getCreatorSettings).toHaveBeenLastCalledWith('badadib'))
  })

  it('pauses whatever is playing on the page first', async () => {
    const audio = document.createElement('audio')
    Object.defineProperty(audio, 'paused', { configurable: true, get: () => false })
    audio.pause = vi.fn()
    document.body.appendChild(audio)
    const { user } = await renderAudio()
    await user.click(entry())
    expect(audio.pause).toHaveBeenCalled()
    audio.remove()
  })

  it('offers the video editor for a landscape video under Edit, after the Shorts Editor', async () => {
    const opened = []
    const onVideo = (e) => opened.push(e)
    window.addEventListener('open-video-editor', onVideo)
    try {
      const { user } = renderWithProviders(<UploadLinks linkClass="share-link" />)
      const order = rows('edit')
      expect(order.indexOf('videoEditor')).toBe(order.indexOf('shortsEditor') + 1)
      expect(byKey('videoEditor').querySelector('.share-menu-sub').textContent).toMatch(/Edit a landscape video up to 10 minutes/)
      await user.click(byKey('videoEditor'))
      await waitFor(() => expect(opened).toHaveLength(1))
    } finally {
      window.removeEventListener('open-video-editor', onVideo)
    }
  })
})

describe('UploadLinks: the landscape Video Editor is Pro only', () => {
  const tile = (title) => byKey(title === 'Video Editor' ? 'videoEditor' : 'shortsEditor')
  async function renderVideo() {
    return renderWithProviders(<UploadLinks linkClass="share-link" />)
  }

  it('a free account sees it with a Pro badge; the Shorts Editor has none', async () => {
    useAppStore.setState({ user: 'badadib' })
    await renderVideo()
    expect(tile('Video Editor').querySelector('.pro-lock-badge')).toHaveTextContent('Pro')
    expect(tile('Shorts Editor').querySelector('.pro-lock-badge')).toBeNull()
  })

  it('a tap still asks for it (open-video-editor): the launcher answers a free account with the upsell', async () => {
    useAppStore.setState({ user: 'badadib' })
    const asked = vi.fn()
    window.addEventListener('open-video-editor', asked)
    const { user } = await renderVideo()
    await user.click(tile('Video Editor'))
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    window.removeEventListener('open-video-editor', asked)
  })

  it('Pro sees no badge, and nor does anyone while the Pro status loads', async () => {
    useAppStore.setState({ user: 'badadib' })
    m.premium = { premium: true }
    const { unmount } = await renderVideo()
    expect(tile('Video Editor').querySelector('.pro-lock-badge')).toBeNull()
    unmount()
    m.premium = null
    await renderVideo()
    expect(tile('Video Editor').querySelector('.pro-lock-badge')).toBeNull()
  })

  it('a warm-up account (no Hive account) is not Pro: badge', async () => {
    useAppStore.setState({ user: null, incubationHandle: 'newbie' })
    await renderVideo()
    expect(tile('Video Editor').querySelector('.pro-lock-badge')).not.toBeNull()
  })

  it('the Audio Editor stays free', async () => {
    useAppStore.setState({ user: 'badadib' })
    await renderAudio()
    expect(entry().querySelector('.pro-lock-badge')).toBeNull()
  })
})

describe('UploadLinks: "Plan / Edit" and "Others" are tabs', () => {
  const panel = (key) => document.querySelector(`[data-section="${key}"]`)

  it('signed in: two tabs of tiles under the four on top, Scripts first under Plan / Edit, Others hidden but still holding its height', () => {
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((b) => b.textContent)).toEqual(['Plan / Edit', 'Others'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(panel('edit')).not.toHaveClass('is-off')
    expect(panel('edit')).not.toHaveAttribute('inert')
    expect(panel('others')).toHaveClass('is-off')
    expect(panel('others')).toHaveAttribute('inert')
    // Plan, then edit: Scripts and the content plan before the Shorts Editor.
    expect(rows('edit')).toEqual(['scripts', 'plan', 'shortsEditor', 'videoEditor', 'audioEditor'])
    // Every tab's tiles stay in the page (the panels share one grid cell).
    expect(rows('others')).toEqual(['communitySnap', 'playlist'])
    // Tiles like the four on top: icon well, name and what it does.
    const snap = byKey('communitySnap')
    expect(snap).toHaveClass('share-menu-tile')
    expect(snap.querySelector('.share-menu-icon.is-muted')).not.toBeNull()
    expect(snap.querySelector('.share-menu-sub').textContent).not.toBe('')
    expect(byKey('audioEditor').querySelector('.share-menu-icon.is-cyan')).not.toBeNull()
  })

  it('a tab click switches the tiles, keeps the flyout open and is remembered for next time', async () => {
    useAppStore.setState({ user: 'badadib' })
    const onStep = vi.fn()
    const closeFlyout = vi.fn()
    const { user, unmount } = renderWithProviders(<div onClick={closeFlyout}><UploadLinks linkClass="share-link" onStep={onStep} /></div>)
    await user.click(screen.getByRole('tab', { name: 'Others' }))
    expect(screen.getByRole('tab', { name: 'Others' })).toHaveAttribute('aria-selected', 'true')
    expect(panel('others')).not.toHaveClass('is-off')
    expect(panel('edit')).toHaveClass('is-off')
    expect(onStep).toHaveBeenCalled()
    expect(closeFlyout).not.toHaveBeenCalled()
    unmount()
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(screen.getByRole('tab', { name: 'Others' })).toHaveAttribute('aria-selected', 'true')
  })

  it('a remembered tab that is gone (the old Plan tab) falls back to the first', () => {
    localStorage.setItem('create-menu-tab', 'plan')
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(screen.getByRole('tab', { name: 'Plan / Edit' })).toHaveAttribute('aria-selected', 'true')
  })

  it('the tab is named for what it holds: Plan without the editor feature', () => {
    m.editor = false
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(screen.getAllByRole('tab').map((b) => b.textContent)).toEqual(['Plan', 'Others'])
    expect(rows('edit')).toEqual(['scripts', 'plan'])
  })
})

describe('UploadLinks: the heading over the four tiles (desktop flyout)', () => {
  const heading = () => document.querySelector('.share-menu-top-heading')

  it('reads "Upload / Streaming" with Go live among the tiles, above them', () => {
    m.streams = true
    useAppStore.setState({ user: 'badadib' })
    renderWithProviders(<UploadLinks linkClass="share-link" heading />)
    expect(heading()).toHaveTextContent(/^Upload \/ Streaming$/)
    expect(heading().nextElementSibling).toHaveClass('share-menu-grid')
    expect(tiles()).toContain('goLiveNow')
  })

  it('reads "Upload" without Go live', () => {
    renderWithProviders(<UploadLinks linkClass="share-link" heading />)
    expect(heading()).toHaveTextContent(/^Upload$/)
  })

  it('is not there unless asked for (the narrow-screen sheet has its "Create" title)', () => {
    m.streams = true
    renderWithProviders(<UploadLinks linkClass="share-link" />)
    expect(heading()).toBeNull()
  })
})
