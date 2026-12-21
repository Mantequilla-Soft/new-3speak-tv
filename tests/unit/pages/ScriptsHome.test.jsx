// @vitest-environment jsdom
// Scripts, the list (src/page/Scripts/ScriptsHome.jsx, /scripts): a signed-out
// visitor gets the guide and a log in; a signed-in account sees the guide on
// the first visit (Got it, How it works, Take the tour: the example plan), types an idea
// and presses Enter to keep it, drags a card to another stage (or picks the
// stage from the sheet on a phone), filters by words, tag and Dropped, and
// switches to the list. The checker is answered here (lib/scriptsApi mocked).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, screen, within, waitFor } from '@testing-library/react'
import { renderWithProviders, toastMessages } from '../components/_render.jsx'

vi.mock('sonner', async () => (await import('../components/_render.jsx')).sonnerModule())
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: ({ username }) => <span data-testid="avatar">{username}</span> }))
const api = vi.hoisted(() => ({ listScripts: null, createScript: null, patchScript: null }))
vi.mock('../../../src/lib/scriptsApi', () => ({
  listScripts: (...a) => api.listScripts(...a),
  createScript: (...a) => api.createScript(...a),
  patchScript: (...a) => api.patchScript(...a),
  scriptsAccount: (user, handle) => user || (handle ? `~${String(handle).toLowerCase()}` : null),
}))
const media = vi.hoisted(() => ({ phone: false }))
window.matchMedia = (q) => ({ matches: media.phone && q.includes('max-width'), media: q, addEventListener() {}, removeEventListener() {} })

const { useAppStore } = await import('../../../src/lib/store')
const { toast } = await import('sonner')
const { default: ScriptsHome } = await import('../../../src/page/Scripts/ScriptsHome.jsx')

const summary = (extra) => ({
  id: 'p1', owner: 'badadib', role: 'owner', title: 'Why bees dance', stage: 'idea', kind: 'video', color: '', score: 0,
  tags: [], updatedAt: '2026-12-19T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', words: 0, blocks: 0, shots: 0,
  shotsDone: 0, frames: 0, cover: '', openComments: 0, collaborators: [], ...extra,
})

const column = (name) => screen.getByRole('region', { name })
const dataTransfer = () => {
  const store = {}
  return { setData: (k, v) => { store[k] = v }, getData: (k) => store[k] || '', effectAllowed: '', dropEffect: '', types: [] }
}

let openLoginModal
beforeEach(() => {
  media.phone = false
  localStorage.clear()
  openLoginModal = vi.fn()
  useAppStore.setState({ user: 'badadib', authenticated: true, incubationHandle: null })
  api.listScripts = vi.fn(async () => ({
    mine: [
      summary(),
      summary({ id: 'p2', title: 'Honey at home', stage: 'script', tags: ['honey', 'bees'], words: 300, shots: 4, shotsDone: 1, openComments: 2 }),
      summary({ id: 'p3', title: 'Old idea', stage: 'dropped', tags: ['bees'] }),
    ],
    shared: [summary({ id: 'p9', owner: 'alice', role: 'comment', title: 'Alice plans a trip', stage: 'filming' })],
  }))
  api.createScript = vi.fn(async (user, body) => ({ ...summary({ id: 'new1', title: body.title }), idea: { tags: [], score: 0 } }))
  api.patchScript = vi.fn(async () => ({}))
})

const mount = () => renderWithProviders(<ScriptsHome openLoginModal={openLoginModal} />, { route: '/scripts' })

describe('Scripts list: signed out', () => {
  it('explains the tool with the guide and offers a log in', async () => {
    useAppStore.setState({ user: null, authenticated: false })
    const { user } = mount()
    expect(screen.getByRole('heading', { name: 'Scripts', level: 1 })).toBeInTheDocument()
    const guide = screen.getByRole('region', { name: 'Plan your video before you film it' })
    expect(within(guide).getByText('1. Write down the idea')).toBeInTheDocument()
    expect(within(guide).getByText('6. Film and upload')).toBeInTheDocument()
    expect(within(guide).getByText('Work together')).toBeInTheDocument()
    // Always there when signed out: nothing to close, no How it works, but the tour of the example plan.
    expect(within(guide).queryByRole('button', { name: 'Got it' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'How it works' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(openLoginModal).toHaveBeenCalledWith('login')
    expect(api.listScripts).not.toHaveBeenCalled()
    await user.click(within(guide).getByRole('button', { name: 'Take the tour' }))
    expect(screen.getByTestId('location').textContent).toBe('/scripts/example?tour=1')
  })
})

describe('Scripts list: the guide', () => {
  const guide = () => screen.queryByRole('region', { name: 'Plan your video before you film it' })

  it('opens on the first visit; Got it closes it for good, How it works brings it back', async () => {
    const { user, unmount } = mount()
    expect(await screen.findByText('Why bees dance')).toBeInTheDocument()
    expect(guide()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'How it works' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(guide()).not.toBeInTheDocument()
    expect(localStorage.getItem('3speak_scripts_guide_seen')).toBe('1')
    unmount()

    const again = mount()
    expect(await screen.findByText('Why bees dance')).toBeInTheDocument()
    expect(guide()).not.toBeInTheDocument()
    const how = screen.getByRole('button', { name: 'How it works' })
    expect(how).toHaveAttribute('aria-expanded', 'false')
    await again.user.click(how)
    expect(guide()).toBeInTheDocument()
    await again.user.click(how)
    expect(guide()).not.toBeInTheDocument()
  })

  it('Take the tour opens the example plan with the tour, and counts as having seen the guide', async () => {
    const { user } = mount()
    await user.click(await screen.findByRole('button', { name: 'Take the tour' }))
    expect(screen.getByTestId('location').textContent).toBe('/scripts/example?tour=1')
    expect(localStorage.getItem('3speak_scripts_guide_seen')).toBe('1')
  })

  it('Take the tour is there without a project too, and in the guide opened again with How it works', async () => {
    api.listScripts = vi.fn(async () => ({ mine: [], shared: [] }))
    const { user } = mount()
    expect(await screen.findByText('No ideas yet')).toBeInTheDocument()
    expect(within(guide()).getByRole('button', { name: 'Take the tour' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Got it' }))
    expect(guide()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'How it works' }))
    await user.click(within(guide()).getByRole('button', { name: 'Take the tour' }))
    expect(screen.getByTestId('location').textContent).toBe('/scripts/example?tour=1')
  })
})

describe('Scripts list: the board', () => {
  it('puts each project in its stage, hides Dropped, and lists the shared ones apart', async () => {
    mount()
    expect(await screen.findByText('Why bees dance')).toBeInTheDocument()
    expect(within(column('Script')).getByText('Honey at home')).toBeInTheDocument()
    expect(within(column('Script')).getByText('1/4')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Dropped' })).not.toBeInTheDocument()
    expect(screen.queryByText('Old idea')).not.toBeInTheDocument()
    const shared = screen.getByRole('region', { name: 'Shared with you' })
    expect(within(shared).getByText('Alice plans a trip')).toBeInTheDocument()
    expect(within(shared).getByText('@alice · Can comment')).toBeInTheDocument()
    expect(within(column('Idea')).getByRole('link', { name: /Why bees dance/ })).toHaveAttribute('href', '/scripts/p1')
  })

  it('a typed idea and Enter keeps it in Idea, with a toast to open it', async () => {
    const { user } = mount()
    await screen.findByText('Why bees dance')
    await user.type(screen.getByRole('textbox', { name: 'New idea' }), 'Bees and the weather{Enter}')
    expect(api.createScript).toHaveBeenCalledWith('badadib', { title: 'Bees and the weather', stage: 'idea', kind: 'video' })
    expect(await within(column('Idea')).findByText('Bees and the weather')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'New idea' })).toHaveValue('')
    expect(toastMessages(toast.success)).toContain('Idea saved')
  })

  it('a full account hears how many projects it has', async () => {
    api.createScript = vi.fn(async () => { throw Object.assign(new Error('limit'), { code: 'limit', limit: 500 }) })
    const { user } = mount()
    await screen.findByText('Why bees dance')
    await user.type(screen.getByRole('textbox', { name: 'New idea' }), 'One more{Enter}')
    await waitFor(() => expect(toastMessages(toast.error)).toContain('You have 500 projects. Delete a few before you add more.'))
  })

  it('dragging a card to another stage moves it and saves the stage', async () => {
    mount()
    const card = (await screen.findByText('Why bees dance')).closest('article')
    const dt = dataTransfer()
    fireEvent.dragStart(card, { dataTransfer: dt })
    fireEvent.dragOver(column('Research'), { dataTransfer: dt })
    expect(column('Research')).toHaveClass('is-over')
    fireEvent.drop(column('Research'), { dataTransfer: dt })
    expect(within(column('Research')).getByText('Why bees dance')).toBeInTheDocument()
    expect(within(column('Idea')).queryByText('Why bees dance')).not.toBeInTheDocument()
    expect(api.patchScript).toHaveBeenCalledWith('badadib', 'p1', { stage: 'research' })
  })

  it('a move the checker refuses goes back, with a toast', async () => {
    api.patchScript = vi.fn(async () => { throw new Error('offline') })
    const { user } = mount()
    await screen.findByText('Why bees dance')
    await user.click(within(column('Idea')).getByRole('button', { name: 'Move or open' }))
    const sheet = await screen.findByRole('dialog', { name: 'Move to' })
    await user.click(within(sheet).getByRole('button', { name: 'Ready to film' }))
    await waitFor(() => expect(toastMessages(toast.error)).toContain('It could not be moved. Try again.'))
    expect(within(column('Idea')).getByText('Why bees dance')).toBeInTheDocument()
  })
})

describe('Scripts list: filters and views', () => {
  it('words, a tag and Dropped narrow the board', async () => {
    const { user } = mount()
    await screen.findByText('Why bees dance')
    await user.type(screen.getByRole('textbox', { name: 'Search titles and tags' }), 'honey')
    expect(screen.queryByText('Why bees dance')).not.toBeInTheDocument()
    expect(screen.getByText('Honey at home')).toBeInTheDocument()
    await user.clear(screen.getByRole('textbox', { name: 'Search titles and tags' }))

    await user.click(within(screen.getByRole('group', { name: 'Filter by tag' })).getByRole('button', { name: '#bees' }))
    expect(screen.queryByText('Why bees dance')).not.toBeInTheDocument()
    expect(screen.getByText('Honey at home')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Dropped' }))
    expect(within(column('Dropped')).getByText('Old idea')).toBeInTheDocument()
  })

  it('the List view is a table and is remembered', async () => {
    const { user, unmount } = mount()
    await screen.findByText('Why bees dance')
    await user.click(screen.getByRole('tab', { name: /List/ }))
    const table = screen.getByRole('table', { name: 'List' })
    const row = within(table).getByRole('row', { name: /Honey at home/ })
    expect(within(row).getByText('Script')).toBeInTheDocument()
    expect(within(row).getByText('2:00')).toBeInTheDocument()
    expect(localStorage.getItem('3speak_scripts_view')).toBe('list')
    unmount()
    mount()
    expect(await screen.findByRole('table', { name: 'List' })).toBeInTheDocument()
  })

  it('a phone picks the stage from a scrolling track and moves cards from the sheet', async () => {
    media.phone = true
    const { user } = mount()
    expect(await screen.findByText('Why bees dance')).toBeInTheDocument()
    expect(screen.queryByText('Honey at home')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: /Script/ }))
    expect(screen.getByText('Honey at home')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Move or open' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Move to' })).getByRole('button', { name: 'Filming' }))
    expect(api.patchScript).toHaveBeenCalledWith('badadib', 'p2', { stage: 'filming' })
  })

  it('a session it cannot prove asks to confirm; a wallet signs in once and the list loads', async () => {
    let calls = 0
    api.listScripts = vi.fn(async (_u, opts) => {
      calls += 1
      if (!opts?.interactive) throw Object.assign(new Error('no'), { code: 'session' })
      return { mine: [summary({ id: 'p7', title: 'Back again' })], shared: [] }
    })
    const { user } = mount()
    expect(await screen.findByText('We could not confirm it is you. Confirm to open your projects.')).toBeInTheDocument()
    await act(async () => { await user.click(screen.getByRole('button', { name: 'Confirm it is you' })) })
    expect(await screen.findByText('Back again')).toBeInTheDocument()
    expect(api.listScripts).toHaveBeenLastCalledWith('badadib', { interactive: true })
    expect(calls).toBe(2)
    expect(openLoginModal).not.toHaveBeenCalled()
  })

  it('when even that fails (a Butter Auth login that ended), it opens the log in', async () => {
    api.listScripts = vi.fn(async () => { throw Object.assign(new Error('no'), { code: 'session' }) })
    const { user } = mount()
    const confirm = await screen.findByRole('button', { name: 'Confirm it is you' })
    await act(async () => { await user.click(confirm) })
    await waitFor(() => expect(openLoginModal).toHaveBeenCalledWith('login'))
  })

  it('a warm-up account plans as ~handle', async () => {
    useAppStore.setState({ user: null, authenticated: false, incubationHandle: 'NewBie' })
    mount()
    expect(await screen.findByText('Honey at home')).toBeInTheDocument()
    expect(api.listScripts).toHaveBeenCalledWith('~newbie', { interactive: false })
  })
})
