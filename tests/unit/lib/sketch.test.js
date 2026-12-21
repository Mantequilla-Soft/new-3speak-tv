// The storyboard sketch pad's drawing model (src/lib/sketch.js): strokes in
// paper units, pen and eraser lines that skip tiny steps, shapes that follow
// the pointer's end, and Undo / Redo / Clear over the whole stroke list.
import { describe, it, expect } from 'vitest'
import {
  ERASER_SIZE, HISTORY_MAX, MIN_STEP, SKETCH_COLORS, SKETCH_SIZES, SKETCH_TOOLS, STROKES_MAX,
  addStroke, arrowHead, boxRect, canRedo, canUndo, clearSketch, emptySketch, extendStroke, hasDrawing,
  isDrawable, redo, smoothPieces, startStroke, strokeWidth, toPoint, undo,
} from '../../../src/lib/sketch.js'

const pen = (pts) => ({ tool: 'pen', color: '#111111', size: SKETCH_SIZES[1], points: pts })

describe('points and strokes', () => {
  it('turns a pointer position into a paper point, kept on the paper', () => {
    expect(toPoint(160, 90, 320, 180, 0.5)).toEqual([0.5, 0.5, 0.5])
    expect(toPoint(-10, 400, 320, 180)).toEqual([0, 1, 0.5]) // no pressure: the plain size
    expect(toPoint(10, 10, 0, 180)).toBe(null)
  })

  it('has five tools and six colors; the eraser has its own size and no color', () => {
    expect(SKETCH_TOOLS).toEqual(['pen', 'eraser', 'line', 'arrow', 'rect'])
    expect(SKETCH_COLORS.map((c) => c.key)).toEqual(['black', 'white', 'grey', 'red', 'cyan', 'yellow'])
    const e = startStroke('eraser', { color: '#ff5252', size: SKETCH_SIZES[0] }, [0.1, 0.1, 0.5])
    expect(e).toMatchObject({ tool: 'eraser', color: '', size: ERASER_SIZE })
    expect(startStroke('spray', {}, [0, 0, 0.5])).toBe(null)
  })

  it('a pen line skips steps too small to see, and keeps the others', () => {
    let s = startStroke('pen', { color: '#111111' }, [0.1, 0.1, 0.5])
    s = extendStroke(s, [0.1 + MIN_STEP / 2, 0.1, 0.5])
    expect(s.points).toHaveLength(1)
    s = extendStroke(s, [0.2, 0.1, 0.5])
    s = extendStroke(s, [0.3, 0.2, 0.5])
    expect(s.points).toEqual([[0.1, 0.1, 0.5], [0.2, 0.1, 0.5], [0.3, 0.2, 0.5]])
  })

  it('a line, arrow or box keeps its start and follows the pointer with its end', () => {
    let s = startStroke('arrow', {}, [0.1, 0.1, 0.5])
    expect(s.points).toEqual([[0.1, 0.1, 0.5], [0.1, 0.1, 0.5]])
    s = extendStroke(s, [0.4, 0.3, 0.5])
    s = extendStroke(s, [0.6, 0.5, 0.5])
    expect(s.points).toEqual([[0.1, 0.1, 0.5], [0.6, 0.5, 0.5]])
  })

  it('a shape needs a length to be kept; a pen tap is a dot', () => {
    expect(isDrawable(startStroke('rect', {}, [0.5, 0.5, 0.5]))).toBe(false)
    expect(isDrawable(extendStroke(startStroke('rect', {}, [0.5, 0.5, 0.5]), [0.7, 0.6, 0.5]))).toBe(true)
    expect(isDrawable(startStroke('pen', {}, [0.5, 0.5, 0.5]))).toBe(true)
  })
})

describe('Undo, Redo and Clear', () => {
  it('adds strokes; Undo takes the last off, Redo puts it back', () => {
    let s = emptySketch()
    expect(hasDrawing(s)).toBe(false)
    expect(canUndo(s)).toBe(false)
    const a = pen([[0.1, 0.1, 0.5]])
    const b = pen([[0.2, 0.2, 0.5]])
    s = addStroke(addStroke(s, a), b)
    expect(s.present).toEqual([a, b])
    s = undo(s)
    expect(s.present).toEqual([a])
    expect(canRedo(s)).toBe(true)
    s = redo(s)
    expect(s.present).toEqual([a, b])
    expect(canRedo(s)).toBe(false)
  })

  it('a new stroke after Undo drops what Redo would have brought back', () => {
    let s = addStroke(addStroke(emptySketch(), pen([[0.1, 0.1, 0.5]])), pen([[0.2, 0.2, 0.5]]))
    s = undo(s)
    s = addStroke(s, pen([[0.9, 0.9, 0.5]]))
    expect(canRedo(s)).toBe(false)
    expect(s.present.map((x) => x.points[0][0])).toEqual([0.1, 0.9])
  })

  it('Clear empties the paper, and Undo brings the drawing back', () => {
    let s = addStroke(emptySketch(), pen([[0.1, 0.1, 0.5]]))
    s = clearSketch(s)
    expect(hasDrawing(s)).toBe(false)
    s = undo(s)
    expect(hasDrawing(s)).toBe(true)
    expect(clearSketch(emptySketch())).toEqual(emptySketch())
  })

  it('Undo and Redo do nothing at the ends', () => {
    const s = emptySketch()
    expect(undo(s)).toBe(s)
    expect(redo(s)).toBe(s)
  })

  it('keeps at most HISTORY_MAX undo steps and STROKES_MAX strokes', () => {
    let s = emptySketch()
    for (let i = 0; i < HISTORY_MAX + 20; i += 1) s = addStroke(s, pen([[i / 1000, 0, 0.5]]))
    expect(s.past).toHaveLength(HISTORY_MAX)
    const full = { past: [], present: Array.from({ length: STROKES_MAX }, () => pen([[0, 0, 0.5]])), future: [] }
    expect(addStroke(full, pen([[1, 1, 0.5]]))).toBe(full)
  })

  it('a stroke that cannot be kept changes nothing', () => {
    const s = emptySketch()
    expect(addStroke(s, startStroke('line', {}, [0.5, 0.5, 0.5]))).toBe(s)
    expect(addStroke(s, null)).toBe(s)
  })
})

describe('geometry', () => {
  it('sizes follow the shorter side of the paper; a stylus presses thinner or thicker', () => {
    const s = pen([[0, 0, 0.5]])
    expect(strokeWidth(s, 1280, 720)).toBeCloseTo(SKETCH_SIZES[1] * 720)
    expect(strokeWidth(s, 720, 1280)).toBeCloseTo(SKETCH_SIZES[1] * 720)
    expect(strokeWidth(s, 1280, 720, 1)).toBeGreaterThan(strokeWidth(s, 1280, 720, 0.5))
    expect(strokeWidth(s, 1280, 720, 0.1)).toBeLessThan(strokeWidth(s, 1280, 720, 0.5))
    // Shapes and the eraser keep one width.
    const line = { tool: 'line', size: SKETCH_SIZES[2], points: [] }
    expect(strokeWidth(line, 1280, 720, 1)).toBeCloseTo(SKETCH_SIZES[2] * 720)
    expect(strokeWidth({ tool: 'pen', size: 0.0001, points: [] }, 10, 10)).toBe(1)
  })

  it('an arrow head points back along the line, one side each', () => {
    const [l, r] = arrowHead(0, 0, 100, 0, 10)
    expect(l[0]).toBeLessThan(100)
    expect(r[0]).toBeLessThan(100)
    expect(l[1]).toBeCloseTo(-r[1])
    expect(Math.hypot(100 - l[0], l[1])).toBeCloseTo(10)
  })

  it('a box from two corners in any order', () => {
    expect(boxRect([30, 40], [10, 10])).toEqual({ x: 10, y: 10, w: 20, h: 30 })
  })

  it('a line is drawn as smooth pieces from middle to middle', () => {
    const pts = [[0, 0, 0.5], [0.2, 0, 0.6], [0.4, 0.2, 0.7], [0.6, 0.2, 0.8]]
    const pieces = smoothPieces(pts)
    expect(pieces).toHaveLength(3)
    expect(pieces[0].from).toEqual([0, 0, 0.5])
    expect(pieces[0].ctrl).toEqual([0.2, 0, 0.6])
    expect(pieces[0].to[0]).toBeCloseTo(0.3)
    expect(pieces[0].to[1]).toBeCloseTo(0.1)
    expect(pieces[0].p).toBe(0.6)
    expect(pieces[2].to).toEqual([0.6, 0.2, 0.8])
    expect(smoothPieces([[0.5, 0.5, 0.5]])).toHaveLength(1)
    expect(smoothPieces([])).toEqual([])
  })
})
