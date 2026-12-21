// @vitest-environment jsdom
// Scripts, one project (src/page/Scripts/ScriptProject.jsx, /scripts/:id, with
// components/Scripts/useScriptProject.js): the tabs follow ?tab=, the title
// saves itself 0.8 s after typing stops (PATCH with only what changed), a
// script block 1.2 s after (PUT with the rev it was loaded at), and when
// someone else saved the same part first (409 stale) nothing is lost: a banner
// offers their copy or ours. The checker is answered here (lib/scriptsApi mocked).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor, act } from '@testing-library/react'
import { renderWithProviders } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: ({ username }) => <span data-testid="avatar">{username}</span> }))
vi.mock('../../../src/utils/uploadThumbnail', () => ({ uploadStaticImage: vi.fn() }))
const api = vi.hoisted(() => ({}))
vi.mock('../../../src/lib/scriptsApi', () => {
  const names = ['getScript', 'putPart', 'patchScript', 'pingScript', 'listComments', 'deleteScript', 'removeCollaborator',
    'setCollaborator', 'addComment', 'resolveComment', 'deleteComment', 'listVersions', 'getVersion', 'saveVersion']
  const mod = Object.fromEntries(names.map((n) => [n, (...a) => api[n](...a)]))
  class ScriptsApiError extends Error {
    constructor(message, extra = {}) { super(message); Object.assign(this, extra) }
  }
  const scriptsAccount = (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null)
  return { ...mod, ScriptsApiError, scriptsAccount }
})
window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })

const { useAppStore } = await import('../../../src/lib/store')
const { default: ScriptProject } = await import('../../../src/page/Scripts/ScriptProject.jsx')

const AT = '2026-12-19T10:00:00Z'
const project = (extra = {}) => ({
  id: 'p1', owner: 'badadib', role: 'owner', title: 'Why bees dance', stage: 'script', kind: 'video', color: '', metaRev: 3,
  idea: { note: '', hook: 'Bees vote with their feet.', titles: [], tags: ['bees'], links: [], score: 4 },
  script: {
    format: 'single', wpm: 150, rev: 2, updatedAt: AT, updatedBy: 'badadib',
    blocks: [
      { id: 'b1', kind: 'hook', title: '', text: 'Bees can dance.', visual: '' },
      { id: 'b2', kind: 'section', title: 'The waggle', text: 'One two three.', visual: '' },
      { id: 'b3', kind: 'section', title: 'Why it matters', text: 'Four five.', visual: '' },
    ],
  },
  shots: { items: [], rev: 0 }, frames: { items: [], rev: 0 },
  collaborators: [{ user: 'alice', role: 'edit', addedAt: AT }], video: null, createdAt: AT, updatedAt: AT,
  ...extra,
})
const refusal = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra })

beforeEach(() => {
  useAppStore.setState({ user: 'badadib', authenticated: true })
  localStorage.clear()
  localStorage.setItem('3speak_scripts_tour_seen', '1') // the tour has its own tests below
  for (const k of Object.keys(api)) delete api[k]
  api.getScript = vi.fn(async () => project())
  api.pingScript = vi.fn(async () => ({ metaRev: 3, script: 2, shots: 0, frames: 0, comments: 0, openComments: 0, here: [] }))
  api.listComments = vi.fn(async () => [])
  api.putPart = vi.fn(async (user, id, part, body) => ({ rev: body.rev + 1, updatedAt: AT, updatedBy: 'badadib' }))
  api.patchScript = vi.fn(async (user, id, patch) => ({ ...project(), ...patch, metaRev: 4 }))
})

const mount = (route = '/scripts/p1') => renderWithProviders(<ScriptProject openLoginModal={vi.fn()} />, { route, path: '/scripts/:id' })
const where = () => screen.getByTestId('location').textContent

describe('one project: loading and tabs', () => {
  it('opens on Idea, says who is here, and the tabs follow ?tab=', async () => {
    const { user } = mount()
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Why bees dance')
    expect(screen.getByRole('tab', { name: /Idea/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByDisplayValue('Bees vote with their feet.')).toBeInTheDocument()
    await waitFor(() => expect(api.pingScript).toHaveBeenCalledWith('badadib', 'p1', 'idea'))

    await user.click(screen.getByRole('tab', { name: /Script/ }))
    expect(where()).toBe('/scripts/p1?tab=script')
    expect(screen.getByRole('textbox', { name: 'Hook' })).toHaveValue('Bees can dance.')
    const chapters = screen.getByRole('region', { name: 'Chapters' })
    expect(within(chapters).getByText('The waggle')).toBeInTheDocument()
    expect(within(chapters).getByText('Why it matters')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Shots/ }))
    expect(screen.getByText('No shots yet')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Storyboard/ }))
    expect(screen.getByText('No storyboard yet')).toBeInTheDocument()
  })

  it('the Mood board tab comes after Storyboard when the checker has the part; ?tab=mood without it shows the idea', async () => {
    api.getScript = vi.fn(async () => project({ mood: { items: [], rev: 0 } }))
    const first = mount('/scripts/p1?tab=mood')
    expect(await screen.findByText('No mood board yet')).toBeInTheDocument()
    const names = screen.getAllByRole('tab').map((x) => x.textContent)
    expect(names.findIndex((n) => /Mood board/.test(n))).toBe(names.findIndex((n) => /Storyboard/.test(n)) + 1)
    await waitFor(() => expect(api.pingScript).toHaveBeenCalledWith('badadib', 'p1', 'mood'))
    first.unmount()

    api.getScript = vi.fn(async () => project())
    mount('/scripts/p1?tab=mood')
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Mood board/ })).toBe(null)
    expect(screen.getByRole('tab', { name: /Idea/ })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(api.pingScript).toHaveBeenLastCalledWith('badadib', 'p1', 'idea'))
  })

  it('a session it cannot prove asks to confirm, then the project opens', async () => {
    api.getScript = vi.fn(async (_u, _id, opts) => {
      if (!opts?.interactive) throw refusal('session')
      return project()
    })
    const { user } = mount()
    expect(await screen.findByText('We could not confirm it is you. Confirm to open your projects.')).toBeInTheDocument()
    await act(async () => { await user.click(screen.getByRole('button', { name: 'Confirm it is you' })) })
    expect(api.getScript).toHaveBeenLastCalledWith('badadib', 'p1', { interactive: true })
    expect(await screen.findByRole('tab', { name: /Script/ })).toBeInTheDocument()
  })

  it('a project not shared with this account is simply not there', async () => {
    api.getScript = vi.fn(async () => { throw refusal('not_found') })
    mount()
    expect(await screen.findByText('This project is not here')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Scripts' })).toHaveAttribute('href', '/scripts')
  })

  it('someone who may only read sees why, and the fields do not change', async () => {
    api.getScript = vi.fn(async () => project({ owner: 'alice', role: 'view', collaborators: [{ user: 'badadib', role: 'view', addedAt: AT }] }))
    mount('/scripts/p1?tab=script')
    expect(await screen.findByText('You can read this project of @alice, but not change it.')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveAttribute('readonly')
    expect(screen.getByRole('textbox', { name: 'Hook' })).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Add a section' })).not.toBeInTheDocument()
  })
})

describe('one project: saving by itself', () => {
  it('the title goes out once, 0.8 s after the typing stops, with only the title', async () => {
    const { user } = mount()
    const title = await screen.findByRole('textbox', { name: 'Title' })
    await user.clear(title)
    await user.type(title, 'Bees vote')
    expect(screen.getByRole('status')).toHaveTextContent('Saving')
    expect(api.patchScript).not.toHaveBeenCalled()
    await waitFor(() => expect(api.patchScript).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(api.patchScript).toHaveBeenCalledWith('badadib', 'p1', { title: 'Bees vote' })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
  })

  it('a script block goes out 1.2 s after typing, whole, with the rev it was loaded at', async () => {
    const { user } = mount('/scripts/p1?tab=script')
    const hook = await screen.findByRole('textbox', { name: 'Hook' })
    await user.type(hook, ' Really.')
    await waitFor(() => expect(api.putPart).toHaveBeenCalledTimes(1), { timeout: 3000 })
    const [who, id, part, body] = api.putPart.mock.calls[0]
    expect([who, id, part]).toEqual(['badadib', 'p1', 'script'])
    expect(body).toMatchObject({ rev: 2, format: 'single', wpm: 150 })
    expect(body.blocks.map((b) => b.text)).toEqual(['Bees can dance. Really.', 'One two three.', 'Four five.'])
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))

    // The next save carries the rev the checker answered.
    await user.type(hook, '!')
    await waitFor(() => expect(api.putPart).toHaveBeenCalledTimes(2), { timeout: 3000 })
    expect(api.putPart.mock.calls[1][3].rev).toBe(3)
  })

  it('a save the checker refuses for good says so', async () => {
    api.putPart = vi.fn(async () => { throw refusal('limit', { limit: 400 }) })
    const { user } = mount('/scripts/p1?tab=script')
    await user.type(await screen.findByRole('textbox', { name: 'Hook' }), ' More.')
    expect(await screen.findByText('This is more than a project can hold.', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Not saved')
  })
})

describe('one project: someone else saved first (409 stale)', () => {
  const theirs = { format: 'single', wpm: 150, rev: 7, updatedAt: AT, updatedBy: 'alice',
    blocks: [{ id: 'b1', kind: 'hook', title: '', text: 'Their hook.', visual: '' }] }

  it('names who, keeps our text, and Load theirs puts their copy in', async () => {
    api.putPart = vi.fn(async () => { throw refusal('stale', { current: theirs }) })
    const { user } = mount('/scripts/p1?tab=script')
    const hook = await screen.findByRole('textbox', { name: 'Hook' })
    await user.type(hook, ' Mine.')
    const banner = (await screen.findByText('@alice changed the script while you were typing', {}, { timeout: 3000 })).closest('.v2-banner, [role="alert"], div')
    expect(screen.getByRole('textbox', { name: 'Hook' })).toHaveValue('Bees can dance. Mine.')
    expect(screen.getByRole('status')).toHaveTextContent('Changed by someone else')
    await user.click(within(banner.parentElement).getByRole('button', { name: 'Load theirs' }))
    expect(screen.getByRole('textbox', { name: 'Hook' })).toHaveValue('Their hook.')
    expect(screen.queryByText(/changed the script while you were typing/)).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(api.putPart).toHaveBeenCalledTimes(1)
  })

  it('Keep mine saves ours over theirs, at their rev', async () => {
    let first = true
    api.putPart = vi.fn(async (user, id, part, body) => {
      if (first) { first = false; throw refusal('stale', { current: theirs }) }
      return { rev: body.rev + 1, updatedAt: AT, updatedBy: 'badadib' }
    })
    const { user } = mount('/scripts/p1?tab=script')
    await user.type(await screen.findByRole('textbox', { name: 'Hook' }), ' Mine.')
    await screen.findByText('@alice changed the script while you were typing', {}, { timeout: 3000 })
    await user.click(screen.getByRole('button', { name: 'Keep mine' }))
    await waitFor(() => expect(api.putPart).toHaveBeenCalledTimes(2))
    const body = api.putPart.mock.calls[1][3]
    expect(body.rev).toBe(7)
    expect(body.blocks[0].text).toBe('Bees can dance. Mine.')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
  })
})

describe('one project: actions', () => {
  it('Upload this video leaves the title, the hook and chapters and the tags for the upload flow', async () => {
    sessionStorage.clear()
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Upload this video' }))
    expect(where()).toBe('/embed-studio')
    const handoff = JSON.parse(sessionStorage.getItem('3speak_scripts_upload'))
    expect(handoff).toMatchObject({ title: 'Why bees dance', tags: ['bees'], projectId: 'p1' })
    expect(handoff.description.startsWith('Bees vote with their feet.')).toBe(true)
  })
})

describe('one project: the tour', () => {
  const tour = () => screen.queryByRole('dialog', { name: 'This is the plan for one video' })

  it('opens by itself the first time a project is opened, and only then', async () => {
    localStorage.removeItem('3speak_scripts_tour_seen')
    const { unmount } = mount()
    expect(await screen.findByRole('dialog', { name: 'This is the plan for one video' })).toHaveTextContent('Step 1 of 7') // no mood board part
    expect(localStorage.getItem('3speak_scripts_tour_seen')).toBe('1')
    unmount()
    mount()
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument()
    expect(tour()).not.toBeInTheDocument()
  })

  it('?tour=1 opens it (the guide sent us here) and leaves the address clean', async () => {
    mount('/scripts/p1?tour=1')
    expect(await screen.findByRole('dialog', { name: 'This is the plan for one video' })).toBeInTheDocument()
    await waitFor(() => expect(where()).toBe('/scripts/p1'))
  })

  it('the ? button opens it any time; its steps open the tabs', async () => {
    api.getScript = vi.fn(async () => project({ mood: { items: [], rev: 0 } }))
    const { user } = mount()
    expect(await screen.findByRole('textbox', { name: 'Title' })).toBeInTheDocument()
    expect(tour()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show me around' }))
    expect(tour()).toHaveTextContent('Step 1 of 8')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Script: what you say' })).toBeInTheDocument()
    await waitFor(() => expect(where()).toBe('/scripts/p1?tab=script'))
    expect(screen.getByRole('tab', { name: /Script/ })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('button', { name: 'Skip' }))
    expect(screen.queryByRole('dialog', { name: 'Script: what you say' })).not.toBeInTheDocument()
  })

  it('under the tabs one line says what the open tab is for', async () => {
    const { user } = mount()
    expect(await screen.findByText('What the video is about and why people should watch it.')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Shots/ }))
    expect(screen.getByText('Every camera shot you need. Tick them off while you film.')).toBeInTheDocument()
  })
})
