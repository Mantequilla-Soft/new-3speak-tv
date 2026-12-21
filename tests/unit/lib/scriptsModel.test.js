// @vitest-environment jsdom
// What Scripts works out on the site (src/lib/scriptsModel.js): the speaking
// time, the chapters from the section titles, the upload description, the shot
// list as CSV for a spreadsheet, and the handoff to the upload flow
// (src/lib/scriptsHandoff.js).
import { describe, it, expect, beforeEach } from 'vitest'
import {
  MOOD_IMAGE_HOSTS, PARTS, can, chaptersOf, cleanTag, formatClock, imageAllowed, moodCredits, moodDims, moodPalette, moveItem, newMood, partBody,
  projectStats, shotsCsv, speakSeconds, spokenText, uploadDescription, uploadTitle, watchLinkOf,
} from '../../../src/lib/scriptsModel.js'

const words = (n) => Array.from({ length: n }, () => 'word').join(' ')
const blocks = [
  { id: 'h', kind: 'hook', title: '', text: words(30) },
  { id: 'i', kind: 'intro', title: 'Intro', text: words(120) },
  { id: 'n', kind: 'note', title: 'Bring the jar', text: words(500) },
  { id: 's1', kind: 'section', title: 'How a hive votes', text: words(300) },
  { id: 's2', kind: 'section', title: 'The waggle', text: words(150) },
]

describe('time and chapters', () => {
  it('speaks 150 words a minute unless told otherwise', () => {
    expect(speakSeconds(150)).toBe(60)
    expect(speakSeconds(300, 100)).toBe(180)
    expect(formatClock(65)).toBe('1:05')
    expect(formatClock(3725)).toBe('1:02:05')
  })

  it('makes chapters from titled blocks after the hook, notes left out, the first at 0:00', () => {
    expect(chaptersOf(blocks)).toEqual([
      { at: 0, title: 'Intro' },
      { at: 60, title: 'How a hive votes' },
      { at: 180, title: 'The waggle' },
    ])
  })

  it('one titled block is no chapter list', () => {
    expect(chaptersOf([{ id: 'a', kind: 'section', title: 'Only', text: 'x' }])).toEqual([])
  })

  it('the upload description is the hook, then the chapter lines', () => {
    const project = { idea: { hook: 'Bees vote.' }, script: { wpm: 150, blocks } }
    expect(uploadDescription(project)).toBe('Bees vote.\n\n0:00 Intro\n1:00 How a hive votes\n3:00 The waggle')
  })

  it('the upload title is the picked title idea, else the project title', () => {
    expect(uploadTitle({ title: 'Bees', idea: { titles: [{ id: 'a', text: 'A', picked: false }, { id: 'b', text: 'Bees vote', picked: true }] } })).toBe('Bees vote')
    expect(uploadTitle({ title: 'Bees', idea: { titles: [] } })).toBe('Bees')
  })

  it('the teleprompter reads the spoken words only, without notes', () => {
    const text = spokenText({ blocks: [{ kind: 'hook', text: 'Hello' }, { kind: 'note', text: 'secret' }, { kind: 'cta', text: 'Follow' }] })
    expect(text).toContain('Hello')
    expect(text).toContain('Follow')
    expect(text).not.toContain('secret')
  })
})

describe('the shot list as CSV', () => {
  const labels = {
    done: 'Done', block: 'Script part', size: 'Size', angle: 'Angle', move: 'Movement', lens: 'Lens', location: 'Place',
    desc: 'What we see', notes: 'Notes', yes: 'yes',
    sizeName: (v) => ({ cu: 'Close-up', ws: 'Wide' }[v]), angleName: (v) => ({ eye: 'Eye level' }[v]), moveName: (v) => ({ pan: 'Pan' }[v]),
    blockKind: (k) => ({ hook: 'Hook' }[k]),
  }
  const project = {
    script: { blocks: [{ id: 'h', kind: 'hook', title: '' }, { id: 's', kind: 'section', title: 'The waggle' }] },
    shots: { items: [
      { id: 'a', blockId: 'h', size: 'cu', angle: 'eye', move: '', lens: '50mm', location: 'Garden', desc: 'Bee lands, "close"', notes: 'Line 1\nLine 2', done: true },
      { id: 'b', blockId: 's', size: 'ws', angle: '', move: 'pan', lens: '', location: '', desc: 'Hive, wide', notes: '', done: false },
      { id: 'c', blockId: 'gone', size: '', angle: '', move: '', lens: '', location: '', desc: '=SUM(A1)', notes: '', done: false },
    ] },
  }

  it('starts with a BOM, ends rows with CRLF, a header row and one row a shot', () => {
    const csv = shotsCsv(project, labels)
    expect(csv.startsWith('﻿')).toBe(true)
    const rows = csv.slice(1).split('\r\n')
    expect(rows.at(-1)).toBe('')
    expect(rows[0]).toBe('#,Done,Script part,Size,Angle,Movement,Lens,Place,What we see,Notes')
    expect(rows).toHaveLength(5)
  })

  it('writes the names a person reads, quotes commas, quotes and line breaks', () => {
    const csv = shotsCsv(project, labels)
    expect(csv).toContain('1,yes,Hook 1,Close-up,Eye level,,50mm,Garden,"Bee lands, ""close""","Line 1\nLine 2"')
    expect(csv).toContain('2,,The waggle,Wide,,Pan,,,"Hive, wide",')
  })

  it('a shot whose part was deleted has no part name; a formula is not left to run', () => {
    const row = shotsCsv(project, labels).split('\r\n').find((r) => r.startsWith('3,'))
    expect(row.split(',')[2]).toBe('')
    expect(row).not.toMatch(/,=SUM/)
    expect(row).toContain(",'=SUM(A1),")
  })
})

describe('the rest of the model', () => {
  it('roles climb view < comment < edit < owner', () => {
    expect(can('edit', 'comment')).toBe(true)
    expect(can('comment', 'edit')).toBe(false)
    expect(can('owner', 'edit')).toBe(true)
    expect(can('view', 'view')).toBe(true)
    expect(can(undefined, 'view')).toBe(false)
  })

  it('a part is saved with the rev it was loaded at', () => {
    const p = { script: { format: 'av', wpm: 140, blocks: [], rev: 4, updatedBy: 'x' }, shots: { items: [1], rev: 2 }, frames: { items: [], rev: 0 } }
    expect(partBody(p, 'script')).toEqual({ rev: 4, format: 'av', wpm: 140, blocks: [] })
    expect(partBody(p, 'shots')).toEqual({ rev: 2, items: [1] })
  })

  it('tags are lowercased and cleaned; only https pictures on the image hosts', () => {
    expect(cleanTag('#Bee-Keeping')).toBe('bee-keeping')
    expect(cleanTag('no spaces')).toBe('no-spaces')
    expect(imageAllowed('https://images.3speak.tv/abc.jpg')).toBe(true)
    expect(imageAllowed('http://images.3speak.tv/abc.jpg')).toBe(false)
    expect(imageAllowed('https://evil.example/abc.jpg')).toBe(false)
  })

  it('knows a 3Speak watch link', () => {
    expect(watchLinkOf('https://3speak.tv/watch?v=badadib/abc123')).toEqual({ author: 'badadib', permlink: 'abc123' })
    expect(watchLinkOf('https://example.com/watch?v=a/b')).toBe(null)
  })

  it('moves an item and counts the project', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
    const stats = projectStats({ script: { blocks }, shots: { items: [{ done: true }, { done: false }] }, frames: { items: [{ duration: 2 }, { duration: 4.5 }] } })
    expect(stats).toMatchObject({ words: 600, blocks: 5, shots: 2, shotsDone: 1, frames: 2, storyboardSeconds: 6.5 })
  })
})

describe('the handoff to the upload flow', () => {
  beforeEach(() => sessionStorage.clear())

  it('is taken once, and an old one is dropped', async () => {
    const h = await import('../../../src/lib/scriptsHandoff.js')
    h.saveUploadHandoff({ title: 'Bees vote', description: '0:00 Intro', tags: ['bees', 'BAD TAG'], projectId: 'p1' })
    const got = h.takeUploadHandoff()
    expect(got).toMatchObject({ title: 'Bees vote', description: '0:00 Intro', projectId: 'p1' })
    expect(got.tags).toContain('bees')
    expect(h.takeUploadHandoff()).toBe(null)
    h.saveUploadHandoff({ title: 'Old' })
    expect(h.takeUploadHandoff(Date.now() + 3 * 60 * 60 * 1000)).toBe(null)
  })

  it('the recorder gets the script through the router state', async () => {
    const h = await import('../../../src/lib/scriptsHandoff.js')
    expect(h.scriptFromState(h.recordState('Hello bees'))).toBe('Hello bees')
    expect(h.scriptFromState(null)).toBe('')
    expect(h.scriptFromState({ scriptsTeleprompter: 42 })).toBe('')
  })
})

describe('the mood board', () => {
  const img = (page, extra = {}) => newMood('image', { image: 'https://upload.wikimedia.org/a.jpg', source: { provider: 'commons', title: 'Rain', credit: 'Ann', license: 'CC BY 4.0', page }, ...extra })

  it('is a part saved like the storyboard, with Commons as an extra picture host', () => {
    expect(PARTS).toEqual(['script', 'shots', 'frames', 'mood'])
    expect(partBody({ mood: { rev: 4, items: [{ id: 'm1' }] } }, 'mood')).toEqual({ rev: 4, items: [{ id: 'm1' }] })
    expect(partBody({}, 'mood')).toEqual({ rev: 0, items: [] })
    expect(MOOD_IMAGE_HOSTS).toEqual(expect.arrayContaining(['images.3speak.tv', 'upload.wikimedia.org']))
    expect(MOOD_IMAGE_HOSTS).not.toContain('images-assets.nasa.gov')
  })

  it('newMood fills every field and keeps the source whole', () => {
    const m = newMood('color', { color: '#112233', source: { title: 'x' } })
    expect(m).toMatchObject({ kind: 'color', color: '#112233', image: '', thumb: '', w: 0, h: 0, palette: [], note: '' })
    expect(m.source).toEqual({ provider: 'upload', title: 'x', credit: '', license: '', licenseUrl: '', page: '' })
    expect(m.id).toMatch(/^[a-z0-9]{1,24}$/)
    expect(newMood().kind).toBe('note')
  })

  it('credits: one line per found picture, uploads and repeats left out', () => {
    const items = [
      img('https://commons.wikimedia.org/wiki/File:A.jpg'),
      img('https://commons.wikimedia.org/wiki/File:A.jpg'),
      newMood('image', { image: 'https://images.3speak.tv/u.jpg', source: { provider: 'upload', title: 'mine' } }),
      newMood('note', { note: 'warm light' }),
      img('https://commons.wikimedia.org/wiki/File:Moon.jpg', { source: { provider: 'commons', title: 'Moon', credit: '', license: 'Public domain', page: 'https://commons.wikimedia.org/wiki/File:Moon.jpg' } }),
    ]
    const lines = moodCredits(items, (c) => `${c.title}|${c.credit}|${c.license}|${c.page}`)
    expect(lines).toEqual([
      'Rain|Ann|CC BY 4.0|https://commons.wikimedia.org/wiki/File:A.jpg',
      'Moon||Public domain|https://commons.wikimedia.org/wiki/File:Moon.jpg',
    ])
  })

  it('the board colours: picked ones, then the pictures\' accents, then their tones; no near-black or near twins; at most 12', () => {
    const items = [
      img('p1', { palette: ['#AA0000', '#00aa00', '#0000aa', '#ffffff'] }),
      newMood('color', { color: '#00AA00' }),
      newMood('color', { color: 'red' }),
      newMood('color', { color: '#050505' }), // picked: stays even so
      img('p2', { palette: ['#111111', '#606060', '#0000ab', '#f0a000'] }),
    ]
    expect(moodPalette(items)).toEqual(['#00aa00', '#050505', '#0000aa', '#ffffff', '#f0a000', '#aa0000', '#606060'])
    const many = Array.from({ length: 20 }, (_, i) => newMood('color', { color: `#0000${String(i).padStart(2, '0')}` }))
    expect(moodPalette(many)).toHaveLength(12)
  })

  it('sizes: whole numbers, 20000 px a side at most, the same shape', () => {
    expect(moodDims(30000, 15000)).toEqual([20000, 10000])
    expect(moodDims(640.4, 480)).toEqual([640, 480])
    expect(moodDims(0, 10)).toEqual([0, 0])
    expect(moodDims('x', 10)).toEqual([0, 0])
  })

  it('the project counts its mood board', () => {
    expect(projectStats({ mood: { items: [{}, {}, {}] } }).moods).toBe(3)
    expect(projectStats({}).moods).toBe(0)
  })
})
