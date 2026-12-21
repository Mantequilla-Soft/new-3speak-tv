// @vitest-environment jsdom
// Drawing a storyboard frame (src/components/Scripts/FrameSketch.jsx from the
// Storyboard tab): only people who may edit get "Draw"; the sheet draws with
// pointer events, Undo / Redo (buttons and Ctrl/Cmd+Z), saves through the
// storyboard's usual upload to images.3speak.tv and sets the frame's picture,
// asks before closing with a drawing, draws on the frame's picture or on blank
// paper, and a Short's paper stands up. The canvas itself is faked (jsdom has
// none); lib/sketchRender's export and picture loading are stubbed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '../../../src/i18n'

const sonner = vi.hoisted(() => ({}))
vi.mock('sonner', async () => {
  const mod = (await import('./_render.jsx')).sonnerModule()
  sonner.toast = mod.toast
  return mod
})
const fx = vi.hoisted(() => ({ exportSketch: null, loadSketchBackground: null }))
vi.mock('../../../src/lib/sketchRender', async (orig) => ({
  ...(await orig()),
  exportSketch: (...a) => fx.exportSketch(...a),
  loadSketchBackground: (...a) => fx.loadSketchBackground(...a),
}))

const { default: StoryboardTab } = await import('../../../src/components/Scripts/StoryboardTab.jsx')

const fakeCtx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true } })

function mount({ kind = 'video', image = '', canEdit = true } = {}) {
  let frames = [{ id: 'f1', shotId: '', blockId: '', image, caption: 'The paw, the cup, the edge', dialogue: '', duration: 3 }]
  const editPart = vi.fn((part, fn) => { frames = fn({ items: frames }).items })
  const project = { id: 'p1', kind, script: { blocks: [] }, shots: { items: [] }, frames: { items: frames } }
  const user = userEvent.setup()
  render(
    <StoryboardTab project={project} canEdit={canEdit} canComment editPart={editPart} openByTarget={{}} onComment={vi.fn()} focus={null}
      stats={{ storyboardSeconds: 3 }} onPlay={vi.fn()} onPrint={vi.fn()} />,
  )
  return { user, editPart, frames: () => frames }
}

const sheet = () => screen.getByRole('dialog', { name: 'Draw this frame' })
const ink = () => sheet().querySelector('.scripts-sketch__ink')

/** A stroke from (x1, y1) to (x2, y2) on the 320 x 180 paper. */
function drawLine(x1 = 20, y1 = 20, x2 = 160, y2 = 90) {
  const c = ink()
  fireEvent.pointerDown(c, { clientX: x1, clientY: y1, pointerId: 1, pointerType: 'mouse', button: 0 })
  fireEvent.pointerMove(c, { clientX: (x1 + x2) / 2, clientY: (y1 + y2) / 2, pointerId: 1, pointerType: 'mouse' })
  fireEvent.pointerMove(c, { clientX: x2, clientY: y2, pointerId: 1, pointerType: 'mouse' })
  fireEvent.pointerUp(c, { clientX: x2, clientY: y2, pointerId: 1, pointerType: 'mouse' })
}

let fetchMock
let restore = []
beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, url: 'https://images.3speak.tv/images/drawn.jpg' }) }))
  vi.stubGlobal('fetch', fetchMock)
  fx.exportSketch = vi.fn(async ({ short }) => new File(['x'], 'storyboard-sketch.webp', { type: 'image/webp', lastModified: short ? 1 : 0 }))
  fx.loadSketchBackground = vi.fn(async () => null)
  const proto = HTMLCanvasElement.prototype
  const getContext = proto.getContext
  const rect = proto.getBoundingClientRect
  proto.getContext = function getContextStub() { return fakeCtx() }
  proto.getBoundingClientRect = function rectStub() { return { left: 0, top: 0, right: 320, bottom: 180, width: 320, height: 180, x: 0, y: 0 } }
  restore = [() => { proto.getContext = getContext; proto.getBoundingClientRect = rect }]
})
afterEach(() => {
  restore.forEach((f) => f())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Draw on a storyboard frame', () => {
  it('shows Draw only to people who may edit', () => {
    mount()
    expect(screen.getByRole('button', { name: 'Draw' })).toBeInTheDocument()
    cleanup()
    mount({ canEdit: false })
    expect(screen.queryByRole('button', { name: 'Draw' })).not.toBeInTheDocument()
  })

  it('draws, saves through the storyboard upload to images.3speak.tv and puts the drawing on the frame', async () => {
    const { user, editPart, frames } = mount()
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    expect(sheet()).toHaveTextContent('Draw here with your mouse, finger or pen.')
    const save = within(sheet()).getByRole('button', { name: 'Save drawing' })
    expect(save).toBeDisabled()
    drawLine()
    expect(save).toBeEnabled()
    await user.click(save)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Draw this frame' })).not.toBeInTheDocument())
    const [{ strokes, background, short }] = fx.exportSketch.mock.calls[0]
    expect(strokes).toHaveLength(1)
    expect(strokes[0]).toMatchObject({ tool: 'pen', color: '#111111' })
    expect(strokes[0].points[0].slice(0, 2)).toEqual([20 / 320, 20 / 180])
    expect(background).toBe(null)
    expect(short).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/upload$/)
    expect(fetchMock.mock.calls[0][0]).not.toMatch(/hive/)
    expect(editPart).toHaveBeenCalledWith('frames', expect.any(Function))
    expect(frames()[0].image).toBe('https://images.3speak.tv/images/drawn.jpg')
  })

  it('picks tools, sizes and colors; a shape keeps where it started', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    const s = within(sheet())
    await user.click(s.getByRole('button', { name: 'Arrow' }))
    expect(s.getByRole('button', { name: 'Arrow' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(s.getByRole('button', { name: 'Thick' }))
    await user.click(s.getByRole('button', { name: 'Red' }))
    drawLine(0, 90, 320, 90)
    // A color picked while erasing goes back to the pen.
    await user.click(s.getByRole('button', { name: 'Eraser' }))
    await user.click(s.getByRole('button', { name: 'Cyan' }))
    expect(s.getByRole('button', { name: 'Pen' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(s.getByRole('button', { name: 'Save drawing' }))
    await waitFor(() => expect(fx.exportSketch).toHaveBeenCalled())
    const [stroke] = fx.exportSketch.mock.calls[0][0].strokes
    expect(stroke).toMatchObject({ tool: 'arrow', color: '#ff5252', size: 0.032 })
    expect(stroke.points.map((p) => p.slice(0, 2))).toEqual([[0, 0.5], [1, 0.5]])
  })

  it('Undo and Redo, from the buttons and from Ctrl+Z / Ctrl+Shift+Z; Clear asks first', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    const s = within(sheet())
    const save = s.getByRole('button', { name: 'Save drawing' })
    expect(s.getByRole('button', { name: 'Undo' })).toBeDisabled()
    drawLine()
    await user.click(s.getByRole('button', { name: 'Undo' }))
    expect(save).toBeDisabled()
    await user.click(s.getByRole('button', { name: 'Redo' }))
    expect(save).toBeEnabled()
    fireEvent.keyDown(document, { key: 'z', ctrlKey: true })
    expect(save).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Z', ctrlKey: true, shiftKey: true })
    expect(save).toBeEnabled()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    await user.click(s.getByRole('button', { name: 'Clear' }))
    expect(save).toBeEnabled()
    await user.click(s.getByRole('button', { name: 'Clear' }))
    expect(confirm).toHaveBeenCalledWith('Clear the whole drawing?')
    expect(save).toBeDisabled()
  })

  it('asks before closing with a drawing, and not without one', async () => {
    const { user } = mount()
    const confirm = vi.spyOn(window, 'confirm')
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog', { name: 'Draw this frame' })).not.toBeInTheDocument()
    expect(confirm).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Draw' }))
    drawLine()
    confirm.mockReturnValueOnce(false)
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }))
    expect(confirm).toHaveBeenCalledWith('Close without saving your drawing?')
    expect(sheet()).toBeInTheDocument()
    confirm.mockReturnValueOnce(true)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Draw this frame' })).not.toBeInTheDocument())
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("draws on the frame's picture, or on blank paper with On the picture off", async () => {
    const pic = { naturalWidth: 640, naturalHeight: 360 }
    fx.loadSketchBackground = vi.fn(async () => pic)
    const { user } = mount({ image: 'https://images.3speak.tv/images/cup.webp' })
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    expect(fx.loadSketchBackground).toHaveBeenCalledWith('https://images.3speak.tv/images/cup.webp')
    const toggle = await within(sheet()).findByRole('button', { name: 'On the picture' })
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    drawLine()
    await user.click(within(sheet()).getByRole('button', { name: 'Save drawing' }))
    await waitFor(() => expect(fx.exportSketch).toHaveBeenCalledTimes(1))
    expect(fx.exportSketch.mock.calls[0][0].background).toBe(pic)
  })

  it('blank paper when On the picture is switched off', async () => {
    fx.loadSketchBackground = vi.fn(async () => ({ naturalWidth: 640, naturalHeight: 360 }))
    const { user } = mount({ image: 'https://images.3speak.tv/images/cup.webp' })
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    const toggle = await within(sheet()).findByRole('button', { name: 'On the picture' })
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    drawLine()
    await user.click(within(sheet()).getByRole('button', { name: 'Save drawing' }))
    await waitFor(() => expect(fx.exportSketch).toHaveBeenCalledTimes(1))
    expect(fx.exportSketch.mock.calls[0][0].background).toBe(null)
  })

  it("a Short's drawing stands up", async () => {
    const { user } = mount({ kind: 'short' })
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    expect(sheet().closest('.v2-dialog__panel') || sheet()).toHaveClass('is-short')
    drawLine()
    await user.click(within(sheet()).getByRole('button', { name: 'Save drawing' }))
    await waitFor(() => expect(fx.exportSketch).toHaveBeenCalled())
    expect(fx.exportSketch.mock.calls[0][0].short).toBe(true)
  })

  it('keeps the sheet open with the drawing when the upload fails', async () => {
    fetchMock.mockImplementation(async () => { throw new Error('offline') })
    const { user, frames } = mount()
    await user.click(screen.getByRole('button', { name: 'Draw' }))
    drawLine()
    await user.click(within(sheet()).getByRole('button', { name: 'Save drawing' }))
    await waitFor(() => expect(sonner.toast.error).toHaveBeenCalled())
    expect(sheet()).toBeInTheDocument()
    expect(within(sheet()).getByRole('button', { name: 'Save drawing' })).toBeEnabled()
    expect(frames()[0].image).toBe('')
    await act(async () => {})
  })
})
