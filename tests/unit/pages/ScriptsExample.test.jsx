// @vitest-environment jsdom
// Scripts, the example plan (/scripts/example, src/lib/scriptsExample.js): the
// guide's "Take the tour" opens it, signed out too. It is a filled-in project
// that lives only in the page: no checker call loads, saves, pings, comments,
// shares or keeps versions of it, everything is read-only (even for @badadib,
// whose name it carries), a banner says what it is and "Start my own" goes to
// the idea box. The tour runs on it like on a real project. lib/scriptsApi is
// mocked so that any call fails the test.
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import { Routes, Route } from 'react-router-dom'
import { renderWithProviders } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: ({ username }) => <span data-testid="avatar">{username}</span> }))
vi.mock('../../../src/utils/uploadThumbnail', () => ({ uploadStaticImage: vi.fn() }))
const NAMES = ['getScript', 'putPart', 'patchScript', 'pingScript', 'listComments', 'deleteScript', 'removeCollaborator',
  'setCollaborator', 'addComment', 'resolveComment', 'deleteComment', 'listVersions', 'getVersion', 'saveVersion',
  'listScripts', 'createScript']
const api = vi.hoisted(() => ({}))
vi.mock('../../../src/lib/scriptsApi', () => {
  const names = ['getScript', 'putPart', 'patchScript', 'pingScript', 'listComments', 'deleteScript', 'removeCollaborator',
    'setCollaborator', 'addComment', 'resolveComment', 'deleteComment', 'listVersions', 'getVersion', 'saveVersion',
    'listScripts', 'createScript']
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
const { default: ScriptsHome } = await import('../../../src/page/Scripts/ScriptsHome.jsx')
const { exampleProject, exampleComments } = await import('../../../src/lib/scriptsExample.js')

const TITLE = 'Why my cat knocks everything off the desk'
const HOOK = 'My cat has knocked 47 things off this desk this year. Today I find out why.'
let fetchSpy

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('3speak_scripts_tour_seen', '1') // the tour has its own test below
  useAppStore.setState({ user: null, authenticated: false, incubationHandle: null })
  for (const n of NAMES) api[n] = vi.fn(async () => { throw new Error(`the example called ${n}`) })
  api.listScripts = vi.fn(async () => ({ mine: [], shared: [] }))
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}', { status: 200 }))
})
afterEach(() => { fetchSpy.mockRestore() })

const mount = (route = '/scripts/example') => renderWithProviders(
  <Routes>
    <Route path="/scripts" element={<ScriptsHome openLoginModal={vi.fn()} />} />
    <Route path="/scripts/:id" element={<ScriptProject openLoginModal={vi.fn()} />} />
  </Routes>,
  { route },
)
const where = () => screen.getByTestId('location').textContent
const noCheckerCalls = () => {
  for (const n of NAMES) expect(api[n], n).not.toHaveBeenCalled()
  expect(fetchSpy.mock.calls.filter(([url]) => String(url?.url || url).includes('/scripts'))).toEqual([])
}

describe('the example plan', () => {
  it('opens signed out, filled in and read-only, says what it is, and asks the checker nothing', async () => {
    mount()
    const title = await screen.findByRole('textbox', { name: 'Title' })
    expect(title).toHaveValue(TITLE)
    expect(title).toHaveAttribute('readonly')
    expect(screen.getByText('This is an example plan')).toBeInTheDocument()
    expect(screen.getByText(/Look around, play the storyboard, try the teleprompter/)).toBeInTheDocument()
    expect(screen.queryByText('Log in to plan your videos')).not.toBeInTheDocument()
    expect(screen.getByDisplayValue(HOOK)).toHaveAttribute('readonly')
    expect(screen.getByRole('combobox', { name: /Stage/ })).toBeDisabled()
    // Nothing to save and nowhere to upload from: no Saved, no Upload or Record.
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Upload this video/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Record with this script/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/You can read this project of/)).not.toBeInTheDocument()
    // Every tab has something in it.
    expect(screen.getByRole('tab', { name: /Script/ })).toHaveTextContent('8')
    expect(screen.getByRole('tab', { name: /Shots/ })).toHaveTextContent('10')
    expect(screen.getByRole('tab', { name: /Storyboard/ })).toHaveTextContent('6')
    expect(screen.getByRole('tab', { name: /Mood board/ })).toHaveTextContent('6')
    noCheckerCalls()
  })

  it('stays read-only for its owner: share, comments, More and the script tab change nothing', async () => {
    useAppStore.setState({ user: 'badadib', authenticated: true })
    const { user } = mount('/scripts/example?tab=script')
    expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Versions' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Comments/ }))
    expect(await screen.findByText('Love this hook. Maybe say the number first?')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Add a comment' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Share' }))
    const share = await screen.findByRole('dialog', { name: 'Share this project' })
    expect(within(share).getAllByText(/threespeak-pro/).length).toBeGreaterThan(0)
    expect(within(share).queryByRole('textbox', { name: 'Hive name' })).not.toBeInTheDocument()
    expect(within(share).queryByRole('button', { name: /Leave project/ })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('menuitem', { name: 'Script' })).toBeInTheDocument() // print
    expect(screen.queryByRole('menuitem', { name: 'Versions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Delete project' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Leave project' })).not.toBeInTheDocument()
    noCheckerCalls()
  })

  it('plays the storyboard and opens the teleprompter', async () => {
    const { user } = mount('/scripts/example?tab=storyboard')
    await user.click(await screen.findByRole('button', { name: 'Play' }))
    // Read-only: no Picture, Replace or Draw on its frames.
    expect(screen.queryByRole('button', { name: 'Draw' })).not.toBeInTheDocument()
    expect(await screen.findByRole('dialog', { name: 'Storyboard' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Storyboard' })).not.toBeInTheDocument())
    await user.click(screen.getAllByRole('button', { name: 'Teleprompter' })[0])
    expect(await screen.findByRole('dialog', { name: 'Teleprompter' })).toHaveTextContent(HOOK)
    noCheckerCalls()
  })

  it('runs the tour from ?tour=1, through every tab', async () => {
    const { user } = mount('/scripts/example?tour=1')
    expect(await screen.findByRole('dialog', { name: 'This is the plan for one video' })).toHaveTextContent('Step 1 of 8')
    await waitFor(() => expect(where()).toBe('/scripts/example'))
    for (let i = 0; i < 5; i += 1) await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('dialog', { name: 'Mood board: how it should look' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Mood board/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Desk lamp orange')).toBeInTheDocument()
    noCheckerCalls()
  })

  it('Start my own goes to the Scripts page with the idea box ready to type in', async () => {
    useAppStore.setState({ user: 'badadib', authenticated: true })
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Start my own' }))
    expect(where()).toBe('/scripts')
    const idea = await screen.findByRole('textbox', { name: 'New idea' })
    await waitFor(() => expect(idea).toHaveFocus())
  })
})

describe('the example plan in every language', () => {
  it('has all of its words in every locale', () => {
    const keys = new Set()
    const t = (k) => { keys.add(k); return k }
    exampleProject(t)
    exampleComments(t)
    expect(keys.size).toBeGreaterThan(50)
    const dir = path.resolve(__dirname, '../../../src/locales')
    for (const lang of fs.readdirSync(dir)) {
      const json = JSON.parse(fs.readFileSync(path.join(dir, lang, 'scripts.json'), 'utf8'))
      for (const k of keys) {
        const value = k.replace(/^scripts\./, '').split('.').reduce((o, p) => o?.[p], json)
        expect(typeof value === 'string' && value.trim().length > 0, `${lang}: ${k}`).toBe(true)
      }
    }
  })
})
