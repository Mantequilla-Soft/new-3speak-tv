// @vitest-environment jsdom
// The Scripts Mood board tab (src/components/Scripts/MoodTab.jsx): colours and
// notes go on the board, the search sheet adds a found picture with its credit
// (its colours follow), Copy credits gives the lines for a
// video description, a picture opens big with its source, and someone who may
// only view gets no edit tools. The search and colour reading are mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '../../../src/i18n'

vi.mock('sonner', async () => (await import('./_render.jsx')).sonnerModule())
vi.mock('../../../src/hive-api/aioha', async () => (await import('./_render.jsx')).aiohaModule())
const search = vi.hoisted(() => ({ searchImages: null }))
vi.mock('../../../src/lib/imageSearch', () => ({
  searchImages: (...a) => search.searchImages(...a),
}))
const pal = vi.hoisted(() => ({ fromUrl: null, fromFile: null }))
vi.mock('../../../src/lib/palette', () => ({
  paletteFromUrl: (...a) => pal.fromUrl(...a),
  paletteFromFile: (...a) => pal.fromFile(...a),
}))

const { toast } = await import('sonner')
const { stubClipboard } = await import('./_render.jsx')
const { default: MoodTab, inkOn } = await import('../../../src/components/Scripts/MoodTab.jsx')

const commons = (n, extra = {}) => ({
  key: `commons:${n}`, provider: 'commons', thumb: `https://upload.wikimedia.org/t/${n}/500px-${n}.jpg`, image: `https://upload.wikimedia.org/t/${n}/960px-${n}.jpg`,
  w: 4000, h: 3000, title: `Rain ${n}`, credit: 'Ann', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0', page: `https://commons.wikimedia.org/wiki/File:Rain_${n}.jpg`, ...extra,
})
const onBoard = (n, extra = {}) => ({
  id: `m${n}`, kind: 'image', image: `https://upload.wikimedia.org/t/${n}/960px-${n}.jpg`, thumb: `https://upload.wikimedia.org/t/${n}/500px-${n}.jpg`, w: 400, h: 300,
  color: '', palette: ['#112233', '#ddeeff'], note: '',
  source: { provider: 'commons', title: `Rain ${n}`, credit: 'Ann', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0', page: `https://commons.wikimedia.org/wiki/File:Rain_${n}.jpg` },
  ...extra,
})

// A tab over a live list: editPart runs the change on it and renders again.
function mountTab(items = [], { canEdit = true, canComment = true } = {}) {
  let list = items
  const editPart = vi.fn((part, fn) => { list = fn({ items: list }).items ?? list; rerender(view()) })
  const onComment = vi.fn()
  const view = () => (
    <MoodTab project={{ id: 'p1', kind: 'video', mood: { items: list, rev: 1 } }} canEdit={canEdit} canComment={canComment}
      editPart={editPart} openByTarget={{ 'mood:m1': 2 }} onComment={onComment} focus={null} />
  )
  const utils = render(view())
  const { rerender } = utils
  return { ...utils, editPart, onComment, items: () => list }
}

beforeEach(() => {
  toast.success.mockClear()
  toast.error.mockClear()
  search.searchImages = vi.fn(async () => ({ items: [commons(1), commons(2)], next: 30 }))
  pal.fromUrl = vi.fn(async () => ['#334455'])
  pal.fromFile = vi.fn(async () => ({ palette: ['#abcdef'], w: 800, h: 600 }))
})

describe('the mood board: an empty board', () => {
  it('explains itself and offers Find images and Upload', () => {
    mountTab([])
    expect(screen.getByText('No mood board yet')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Find images' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Copy credits' })).toBeDisabled()
  })
})

describe('the mood board: colours and notes', () => {
  it('Color adds a colour from the pictures not picked yet; its swatch changes it and copies its hex', async () => {
    const user = userEvent.setup()
    const clip = stubClipboard() // after setup: user-event puts its own clipboard in
    const t = mountTab([onBoard(1)])
    await user.click(screen.getByRole('button', { name: 'Color' }))
    const added = t.items()[1]
    expect(added).toMatchObject({ kind: 'color', color: '#112233' })
    fireEvent.input(screen.getByLabelText('Change the color'), { target: { value: '#AA0000' } })
    expect(t.items()[1].color).toBe('#aa0000')
    await user.click(screen.getAllByRole('button', { name: 'Copy #aa0000' })[0])
    expect(clip.writeText).toHaveBeenCalledWith('#aa0000')
    expect(toast.success).toHaveBeenCalled()
    clip.restore()
  })

  it('Note adds a note card to write in', async () => {
    const user = userEvent.setup()
    const t = mountTab([])
    await user.click(screen.getByRole('button', { name: 'Note' }))
    const box = screen.getByRole('textbox', { name: 'Note' })
    expect(box).toHaveFocus()
    await user.type(box, 'Warm light')
    expect(t.items()[0]).toMatchObject({ kind: 'note', note: 'Warm light' })
  })

  it('moves and deletes items; deleting one with a note asks first', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const t = mountTab([onBoard(1, { note: 'keep' }), onBoard(2)])
    const later = screen.getAllByRole('button', { name: 'Move later' })[0]
    await user.click(later)
    expect(t.items().map((x) => x.id)).toEqual(['m2', 'm1'])
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[1])
    expect(confirm).toHaveBeenCalled()
    expect(t.items()).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0])
    expect(t.items().map((x) => x.id)).toEqual(['m1'])
    confirm.mockRestore()
  })

  it('the board colours sit on top, and a comment badge opens that item', async () => {
    const user = userEvent.setup()
    const t = mountTab([onBoard(1)])
    const row = screen.getByLabelText('Colors')
    expect(within(row).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Copy #112233', 'Copy #ddeeff'])
    await user.click(screen.getByRole('button', { name: /open comments/i }))
    expect(t.onComment).toHaveBeenCalledWith({ kind: 'mood', id: 'm1' })
  })

  it('dark text on light colours, light on dark', () => {
    expect(inkOn('#ffffff')).toBe('dark')
    expect(inkOn('#101010')).toBe('light')
    expect(inkOn('nope')).toBe('dark')
  })
})

describe('the mood board: finding pictures', () => {
  it('searches Photos, adds a result with its credit and colours, and shows it as added', async () => {
    const user = userEvent.setup()
    const t = mountTab([])
    await user.click(screen.getAllByRole('button', { name: 'Find images' })[0])
    const sheet = await screen.findByRole('dialog', { name: 'Find images' })
    expect(within(sheet).getByText('Type what you are looking for and press Search.')).toBeInTheDocument()
    await user.type(within(sheet).getByRole('searchbox'), 'rainy street')
    await user.click(within(sheet).getByRole('button', { name: 'Search' }))
    expect(search.searchImages).toHaveBeenCalledWith('rainy street', null, expect.objectContaining({ signal: expect.anything() }))
    await user.click(await within(sheet).findByRole('button', { name: 'Add to the board: Rain 1' }))
    await waitFor(() => expect(t.items()[0].palette).toEqual(['#334455']))
    expect(t.items()[0]).toMatchObject({
      kind: 'image', image: commons(1).image, thumb: commons(1).thumb, w: 4000, h: 3000,
      source: { provider: 'commons', title: 'Rain 1', credit: 'Ann', license: 'CC BY 4.0', licenseUrl: commons(1).licenseUrl, page: commons(1).page },
    })
    expect(pal.fromUrl).toHaveBeenCalledWith(commons(1).thumb)
    expect(within(sheet).getByRole('button', { name: 'On the board: Rain 1' })).toHaveAttribute('aria-pressed', 'true')

    // Load more follows the cursor.
    search.searchImages = vi.fn(async () => ({ items: [commons(3)], next: null }))
    await user.click(await within(sheet).findByRole('button', { name: 'Load more' }))
    expect(search.searchImages).toHaveBeenCalledWith('rainy street', 30, expect.anything())
    expect(await within(sheet).findByRole('button', { name: 'Add to the board: Rain 3' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: 'Load more' })).toBe(null)
  })

  it('busy, nothing found and a retry', async () => {
    search.searchImages = vi.fn(async () => { throw Object.assign(new Error('busy'), { code: 'busy' }) })
    const user = userEvent.setup()
    mountTab([])
    await user.click(screen.getAllByRole('button', { name: 'Find images' })[0])
    const sheet = await screen.findByRole('dialog', { name: 'Find images' })
    await user.type(within(sheet).getByRole('searchbox'), 'sea{Enter}')
    expect(await within(sheet).findByText('Wikimedia Commons is busy. Try again in a moment.')).toBeInTheDocument()
    search.searchImages = vi.fn(async () => ({ items: [], next: null }))
    await user.click(within(sheet).getByRole('button', { name: 'Retry' }))
    expect(await within(sheet).findByText(/Nothing found/)).toBeInTheDocument()
  })
})

describe('the mood board: uploads, credits, the big view, viewers', () => {
  let fetchMock
  beforeEach(() => {
    fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://images.3speak.tv/up.png' }) }))
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('an upload goes to images.3speak.tv with the colours read from the file', async () => {
    const t = mountTab([])
    const input = document.querySelector('input[type="file"]')
    fireEvent.change(input, { target: { files: [new File(['png'], 'my sketch.png', { type: 'image/png' })] } })
    await waitFor(() => expect(t.items()).toHaveLength(1))
    expect(t.items()[0]).toMatchObject({ kind: 'image', image: 'https://images.3speak.tv/up.png', w: 800, h: 600, palette: ['#abcdef'], source: { provider: 'upload', title: 'my sketch' } })
    expect(fetchMock.mock.calls[0][0]).not.toMatch(/hive/)
    expect(screen.getByText('Your upload')).toBeInTheDocument()
  })

  it('a file that is no picture is not sent', async () => {
    const t = mountTab([])
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } })
    await act(async () => {})
    expect(fetchMock).not.toHaveBeenCalled()
    expect(t.items()).toEqual([])
  })

  it('Copy credits puts one line per found picture on the clipboard', async () => {
    const user = userEvent.setup()
    const clip = stubClipboard()
    mountTab([onBoard(1), onBoard(2, { source: { provider: 'commons', title: 'Moon', credit: '', license: 'Public domain', licenseUrl: '', page: 'https://commons.wikimedia.org/wiki/File:Moon.jpg' } }),
      onBoard(3, { image: 'https://images.3speak.tv/x.png', source: { provider: 'upload', title: 'mine' } })])
    await user.click(screen.getByRole('button', { name: 'Copy credits' }))
    expect(clip.writeText).toHaveBeenCalledWith([
      '"Rain 1" by Ann, CC BY 4.0: https://commons.wikimedia.org/wiki/File:Rain_1.jpg',
      '"Moon", Public domain: https://commons.wikimedia.org/wiki/File:Moon.jpg',
    ].join('\n'))
    expect(toast.success).toHaveBeenCalled()
    clip.restore()
  })

  it('a picture opens big with its credit, licence and source; arrows go through the board', async () => {
    const user = userEvent.setup()
    mountTab([onBoard(1, { note: 'The neon' }), onBoard(2)])
    await user.click(screen.getByRole('button', { name: 'Open Rain 1' }))
    const box = await screen.findByRole('dialog', { name: 'Rain 1' })
    expect(within(box).getByText('Ann · CC BY 4.0')).toBeInTheDocument()
    expect(within(box).getByText('The neon')).toBeInTheDocument()
    expect(within(box).getByRole('link', { name: /Source page/ })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:Rain_1.jpg')
    expect(within(box).getByRole('link', { name: /CC BY 4.0/ })).toHaveAttribute('rel', 'noopener noreferrer')
    expect(box.querySelector('img')).toHaveAttribute('src', onBoard(1).image)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(await screen.findByRole('dialog', { name: 'Rain 2' })).toBeInTheDocument()
  })

  it('someone who may only view sees the board and the credits, no edit tools', () => {
    mountTab([onBoard(1)], { canEdit: false, canComment: false })
    expect(screen.queryByRole('button', { name: 'Find images' })).toBe(null)
    expect(screen.queryByRole('button', { name: 'Delete' })).toBe(null)
    expect(screen.queryByRole('textbox')).toBe(null)
    expect(screen.getByRole('button', { name: 'Copy credits' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Open Rain 1' })).toBeInTheDocument()
  })
})
