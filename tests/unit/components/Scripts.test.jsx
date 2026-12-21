// @vitest-environment jsdom
// The Scripts pieces on their own (src/components/Scripts): the teleprompter
// (start after 3-2-1, speed, size, mirror, kept on this device, Esc), the share
// sheet (only the owner adds people and changes roles; anyone else can leave),
// the storyboard upload (to images.3speak.tv, never the images.hive.blog quota)
// and the shot list's CSV download.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '../../../src/i18n'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
vi.mock('../../../src/components/HiveAvatar/HiveAvatar', () => ({ default: ({ username }) => <span data-testid="avatar">{username}</span> }))
const api = vi.hoisted(() => ({ setCollaborator: null, removeCollaborator: null }))
vi.mock('../../../src/lib/scriptsApi', () => ({
  setCollaborator: (...a) => api.setCollaborator(...a),
  removeCollaborator: (...a) => api.removeCollaborator(...a),
}))

const { default: Teleprompter } = await import('../../../src/components/Scripts/Teleprompter.jsx')
const { default: ShareSheet } = await import('../../../src/components/Scripts/ShareSheet.jsx')
const { default: StoryboardTab, uploadFramePicture } = await import('../../../src/components/Scripts/StoryboardTab.jsx')
const { default: ShotsTab } = await import('../../../src/components/Scripts/ShotsTab.jsx')

const AT = '2026-12-19T10:00:00Z'

describe('the teleprompter', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.useRealTimers())

  it('shows the words in paragraphs, counts 3-2-1, then rolls; space pauses', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<Teleprompter text={'Bees can dance.\n\nThe waggle tells the way.'} onClose={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'Teleprompter' })
    expect(within(dialog).getByText('Bees can dance.')).toBeInTheDocument()
    expect(within(dialog).getByText('The waggle tells the way.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Start' }))
    expect(dialog.querySelector('.scripts-prompter__count')).toHaveTextContent('3')
    expect(within(dialog).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    for (const left of ['2', '1']) {
      await act(async () => { vi.advanceTimersByTime(800) })
      expect(dialog.querySelector('.scripts-prompter__count')).toHaveTextContent(left)
    }
    await act(async () => { vi.advanceTimersByTime(800) })
    expect(dialog.querySelector('.scripts-prompter__count')).toBe(null)
    expect(within(dialog).getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: ' ' })
    expect(within(dialog).getByRole('button', { name: 'Start' })).toBeInTheDocument()
  })

  it('speed, size and mirror change from the bar and the keys, and are kept on this device', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Teleprompter text="Hello" onClose={vi.fn()} />)
    const speed = screen.getByLabelText('Speed')
    const size = screen.getByLabelText('Text size')
    expect(speed).toHaveTextContent('3')
    expect(size).toHaveTextContent('48')
    await user.click(screen.getByRole('button', { name: 'Faster' }))
    fireEvent.keyDown(window, { key: 'ArrowUp' })
    expect(speed).toHaveTextContent('5')
    await user.click(screen.getByRole('button', { name: 'Bigger text' }))
    fireEvent.keyDown(window, { key: '-' })
    fireEvent.keyDown(window, { key: '-' })
    expect(size).toHaveTextContent('40')
    const mirror = screen.getByRole('button', { name: 'Mirror' })
    await user.click(mirror)
    expect(mirror).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('.scripts-prompter__view')).toHaveClass('is-mirror')
    expect(document.querySelector('.scripts-prompter__view')).toHaveStyle({ fontSize: '40px' })
    expect(JSON.parse(localStorage.getItem('3speak_scripts_prompter'))).toEqual({ speed: 5, size: 40, mirror: true })
    unmount()
    render(<Teleprompter text="Hello" onClose={vi.fn()} />)
    expect(screen.getByLabelText('Speed')).toHaveTextContent('5')
    expect(screen.getByRole('button', { name: 'Mirror' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Esc and the close button close it; Record only when offered', async () => {
    const onClose = vi.fn()
    const onRecord = vi.fn()
    const user = userEvent.setup()
    render(<Teleprompter text="Hello" onClose={onClose} onRecord={onRecord} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: 'Record with this script' }))
    expect(onRecord).toHaveBeenCalled()
  })
})

describe('the share sheet', () => {
  const project = (extra = {}) => ({
    id: 'p1', owner: 'badadib', title: 'Why bees dance',
    collaborators: [{ user: 'alice', role: 'edit', addedAt: AT }, { user: 'carol', role: 'view', addedAt: AT }],
    ...extra,
  })
  let onChange; let onClose; let onLeft
  beforeEach(() => {
    onChange = vi.fn(); onClose = vi.fn(); onLeft = vi.fn()
    api.setCollaborator = vi.fn(async (me, id, user, role) => ({ collaborators: [...project().collaborators, { user, role, addedAt: AT }] }))
    api.removeCollaborator = vi.fn(async () => ({ collaborators: [] }))
  })
  const mount = (me, p = project()) => {
    const user = userEvent.setup()
    render(<ShareSheet project={p} me={me} onClose={onClose} onChange={onChange} onLeft={onLeft} />)
    return { user, sheet: screen.getByRole('dialog', { name: 'Share this project' }) }
  }

  it('the owner adds someone by Hive name with a role', async () => {
    const { user, sheet } = mount('badadib')
    expect(within(sheet).getByText('Only the people on this list can see the project. Add someone by their Hive name and choose what they can do.')).toBeInTheDocument()
    await user.type(within(sheet).getByRole('textbox', { name: 'Hive name' }), '@Dave')
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'What they can do' }), 'comment')
    await user.click(within(sheet).getByRole('button', { name: 'Add' }))
    expect(api.setCollaborator).toHaveBeenCalledWith('badadib', 'p1', 'dave', 'comment')
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ user: 'dave', role: 'comment' })])))
    expect(within(sheet).getByRole('textbox', { name: 'Hive name' })).toHaveValue('')
  })

  it('the owner changes a role and removes someone; the roles are explained', async () => {
    const { user, sheet } = mount('badadib')
    expect(within(sheet).getByText('Owner')).toBeInTheDocument()
    await user.selectOptions(within(sheet).getByRole('combobox', { name: 'What @carol can do' }), 'edit')
    expect(api.setCollaborator).toHaveBeenCalledWith('badadib', 'p1', 'carol', 'edit')
    await user.click(within(sheet).getByRole('button', { name: 'Remove @alice' }))
    expect(api.removeCollaborator).toHaveBeenCalledWith('badadib', 'p1', 'alice')
    expect(within(sheet).getByText('reads everything and leaves comments.')).toBeInTheDocument()
  })

  it('names that are no Hive name, the owner, and a full project are refused with a reason', async () => {
    const { user, sheet } = mount('badadib')
    const name = within(sheet).getByRole('textbox', { name: 'Hive name' })
    await user.type(name, 'x{Enter}')
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Type a Hive account name.')
    await user.clear(name)
    await user.type(name, 'badadib{Enter}')
    expect(within(sheet).getByRole('alert')).toHaveTextContent('That is the owner.')
    api.setCollaborator = vi.fn(async () => { throw Object.assign(new Error('full'), { code: 'limit', limit: 10 }) })
    await user.clear(name)
    await user.type(name, 'dave{Enter}')
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('A project can be shared with 10 people at most.')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a collaborator sees the roles but cannot change them, and can leave', async () => {
    const { user, sheet } = mount('alice')
    expect(within(sheet).queryByRole('textbox', { name: 'Hive name' })).not.toBeInTheDocument()
    expect(within(sheet).queryByText(/Only the people on this list/)).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument()
    expect(within(within(sheet).getByText('@carol').closest('li')).getByText('Can view')).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Leave project' }))
    expect(api.removeCollaborator).toHaveBeenCalledWith('alice', 'p1', 'alice')
    await waitFor(() => expect(onLeft).toHaveBeenCalled())
    expect(onClose).toHaveBeenCalled()
  })
})

describe('storyboard pictures go to images.3speak.tv', () => {
  let fetchMock
  beforeEach(() => {
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://images.3speak.tv/abc.png' }) }))
    vi.stubGlobal('fetch', fetchMock)
  })

  it('uploads to the static image server, never the Hive image service', async () => {
    const file = new File(['png'], 'frame.png', { type: 'image/png' })
    expect(await uploadFramePicture(file)).toBe('https://images.3speak.tv/abc.png')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toMatch(/\/upload$/)
    expect(url).not.toMatch(/hive|upload-image/)
    expect(init.method).toBe('POST')
    expect(init.body.get('image')).toBe(file)
  })

  it('a picture picked for a frame is uploaded and set on that frame', async () => {
    let frames = [{ id: 'f1', shotId: '', blockId: '', image: '', caption: 'Bee on a flower', dialogue: '', duration: 3 }]
    const editPart = vi.fn((part, fn) => { frames = fn({ items: frames }).items })
    const project = { id: 'p1', kind: 'video', script: { blocks: [] }, shots: { items: [] }, frames: { items: frames } }
    const { container } = render(
      <StoryboardTab project={project} canEdit canComment editPart={editPart} openByTarget={{}} onComment={vi.fn()} focus={null}
        stats={{ storyboardSeconds: 3 }} onPlay={vi.fn()} onPrint={vi.fn()} />,
    )
    const input = container.querySelector('input[type="file"]')
    fireEvent.change(input, { target: { files: [new File(['png'], 'bee.png', { type: 'image/png' })] } })
    await waitFor(() => expect(editPart).toHaveBeenCalledWith('frames', expect.any(Function)))
    expect(frames[0].image).toBe('https://images.3speak.tv/abc.png')
    expect(fetchMock.mock.calls[0][0]).not.toMatch(/hive/)
  })

  it('a file that is no picture is not sent', async () => {
    const editPart = vi.fn()
    const project = { id: 'p1', kind: 'short', script: { blocks: [] }, shots: { items: [] }, frames: { items: [{ id: 'f1', image: '', caption: '', dialogue: '', duration: 3 }] } }
    const { container } = render(
      <StoryboardTab project={project} canEdit canComment editPart={editPart} openByTarget={{}} onComment={vi.fn()} focus={null}
        stats={{ storyboardSeconds: 3 }} onPlay={vi.fn()} onPrint={vi.fn()} />,
    )
    fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
    await act(async () => {})
    expect(fetchMock).not.toHaveBeenCalled()
    expect(editPart).not.toHaveBeenCalled()
  })
})

describe('the shot list as a CSV download', () => {
  it('downloads the shots, named after the project', async () => {
    let blob = null
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: (b) => { blob = b; return 'blob:shots' }, revokeObjectURL: vi.fn() }))
    const clicks = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { clicks.push({ href: this.href, download: this.download }) })
    const project = {
      id: 'p1', title: 'Why bees dance!', kind: 'video',
      script: { blocks: [{ id: 'b1', kind: 'hook', title: '', text: 'x' }] },
      shots: { items: [
        { id: 's1', blockId: 'b1', size: 'cu', angle: 'eye', move: 'static', lens: '50mm', location: 'Garden', desc: 'Bee lands', notes: '', done: true },
        { id: 's2', blockId: '', size: '', angle: '', move: '', lens: '', location: '', desc: 'Hive, wide', notes: '', done: false },
      ] },
      frames: { items: [] },
    }
    const user = userEvent.setup()
    render(<ShotsTab project={project} canEdit canComment editPart={vi.fn()} openByTarget={{}} onComment={vi.fn()} focus={null} onPrint={vi.fn()} />)
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'CSV' }))
    expect(clicks).toEqual([{ href: 'blob:shots', download: 'why-bees-dance-shots.csv' }])
    expect(blob.type).toBe('text/csv;charset=utf-8')
    const text = await blob.text()
    expect(text).toContain('#,Done,Script part,Size,Angle,Movement,Lens,Place,What we see,Notes')
    expect(text).toContain('1,yes,Hook 1,Close-up,Eye level,Static,50mm,Garden,Bee lands,')
    expect(text).toContain('2,,,,,,,,"Hive, wide",')
  })
})
