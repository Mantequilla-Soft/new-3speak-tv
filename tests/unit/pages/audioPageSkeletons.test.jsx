// Loading placeholders on the audio pages: Discover's "Albums & playlists" and
// creators row (page/Audio.jsx), and an audio's Hive post page with its notes
// (page/AudioPost.jsx). While a request is open the section is a skeleton in
// the loaded layout's classes (busy, named "Loading"); its answer replaces it.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }))
window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })

// Requests a test holds open, by name, until it answers them.
const held = vi.hoisted(() => ({}))
const hold = (name) => new Promise((resolve) => { held[name] = resolve })
vi.mock('axios', () => {
  const answers = {
    grouped: { groups: { popular: [{ _id: 'a1', owner: 'alice', permlink: 'p1', title: 'Popular song', audio_cid: 'Qm1', duration: 100 }] } },
  }
  const get = async (url) => {
    const u = String(url)
    if (/\/audio\/grouped/.test(u)) return { data: answers.grouped }
    if (/\/audio\/playlists/.test(u)) return hold('playlists')
    if (/\/audio\/creators/.test(u)) return hold('creators')
    return { data: {} }
  }
  const post = async (url, body) => {
    if (body?.method === 'bridge.get_post') return hold('post')
    if (body?.method === 'condenser_api.get_content_replies') return hold('replies')
    return { data: {} }
  }
  const intercept = { request: { use() {} }, response: { use() {} } }
  return { default: { get, post, create: () => ({ get, post, interceptors: intercept }), interceptors: intercept } }
})
// The heavy parts under the player card, tested on their own.
vi.mock('../../../src/components/playVideo/BlogContent', () => ({ default: () => <div className="blog-stub" /> }))
vi.mock('../../../src/components/playVideo/CommentSection', () => ({ default: () => <div className="comments-stub" /> }))
vi.mock('../../../src/components/boosts/BoostWall', () => ({ default: () => <div className="boosts-stub" /> }))
vi.mock('../../../src/components/MadeFromThis/MadeFromThis', () => ({ default: () => null }))

let Audio
let AudioPost

beforeAll(async () => {
  ;({ default: Audio } = await import('../../../src/page/Audio.jsx'))
  ;({ default: AudioPost } = await import('../../../src/page/AudioPost.jsx'))
})

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  for (const k of Object.keys(held)) delete held[k]
})

const flush = () => act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0)) })

function mount(ui, path) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  act(() => {
    root.render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></QueryClientProvider>)
  })
  return { host, root }
}

describe('the audio page while Discover loads', () => {
  it('shows playlist and creator skeletons until their answers are in', async () => {
    const { host, root } = mount(<Audio />, '/audio?view=discover')
    await flush()
    expect(host.textContent).toContain('Popular song')
    const playlists = host.querySelector('.audio-skel .audio-playlist-grid')
    expect(playlists).not.toBeNull()
    expect(playlists.closest('[aria-busy="true"]').getAttribute('aria-label')).toMatch(/^Loading/)
    expect(playlists.querySelectorAll('.audio-playlist-tile')).toHaveLength(4)
    // Popular keeps its column beside the albums that are on their way.
    expect(host.querySelector('.audio-split').classList.contains('is-single')).toBe(false)
    expect(host.querySelectorAll('.audio-skel .audio-creators-row .audio-author-badge')).toHaveLength(6)

    await act(async () => {
      held.playlists({ data: { by_artist: [{ id: 'pl1', owner: 'alice', name: 'First album', tracks: [] }], by_listeners: [] } })
      held.creators({ data: { creators: [{ owner: 'carol', tracks: 3 }] } })
    })
    await flush()
    expect(host.querySelector('.audio-skel')).toBeNull()
    expect(host.textContent).toContain('First album')
    expect(host.textContent).toContain('@carol')
    act(() => root.unmount())
  })
})

describe('an audio post page', () => {
  const post = { author: 'alice', permlink: 'p1', title: 'My audio post', body: 'Hello', created: '2026-11-01T00:00:00', json_metadata: '{}', active_votes: [], children: 0 }

  it('is a skeleton of the strip, the player card and the side card until the post loads', async () => {
    const { host, root } = mount(<Routes><Route path="/audio/:author/:permlink" element={<AudioPost />} /></Routes>, '/audio/alice/p1')
    await flush()
    const page = host.querySelector('.audio-post-page.audio-post-skel')
    expect(page).not.toBeNull()
    expect(page.getAttribute('aria-busy')).toBe('true')
    expect(page.querySelector('.audio-post-strip')).not.toBeNull()
    expect(page.querySelector('.audio-post-hero .audio-post-cover')).not.toBeNull()
    expect(page.querySelector('.audio-post-by .audio-post-by__avatar')).not.toBeNull()
    expect(page.querySelectorAll('.audio-post-side .audio-post-note')).toHaveLength(3)
    expect(host.querySelector('.bar-loader, [role="progressbar"]')).toBeNull()

    await act(async () => { held.post({ data: { result: post } }) })
    await flush()
    expect(host.querySelector('.audio-post-page.audio-post-skel')).toBeNull()
    expect(host.querySelector('.audio-post-title').textContent).toContain('My audio post')

    // The notes tab while the comments load: rows of skeletons, then the empty note.
    const notesTab = [...host.querySelectorAll('.audio-post-side__tabs [role="tab"]')].find((b) => /Notes/.test(b.textContent))
    await act(async () => { notesTab.click() })
    expect(host.querySelectorAll('.audio-post-side .audio-post-skel .audio-post-note')).toHaveLength(3)
    await act(async () => { held.replies({ data: { result: [] } }) })
    await flush()
    expect(host.querySelector('.audio-post-side .audio-post-skel')).toBeNull()
    expect(host.querySelector('.audio-post-side__note')).not.toBeNull()
    act(() => root.unmount())
  })
})
