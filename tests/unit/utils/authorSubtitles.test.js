// The creator's own subtitles (src/utils/authorSubtitles.js): where a typed line
// lands, how lines make room for each other, the file formats, and the copy
// kept in the browser until the video is published.
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import {
  SUBTITLE_LANGUAGES, subtitleLanguage, defaultSubtitleLanguage, COMMON_SUBTITLE_LANGUAGES,
  placeLine, insertLine, moveLine, retimeLine, roomFor, lineIndexAt, readingSeconds,
  linesForSaving, writtenLineCount, cleanLineText, formatLineTime, parseLineTime,
  parseSubtitleFile, linesToSrt, draftKeyFor, loadDraft, saveDraft, clearDraft,
  MAX_AUTO_SECONDS, MIN_LINE_SECONDS, subtitleLanguageName, linesFromCues,
} from '../../../src/utils/authorSubtitles.js'

const L = (k, start, end, text = k) => ({ _k: k, start, end, text })

describe('languages', () => {
  it('names a language in the site\'s language, capitalised for the list', () => {
    expect(subtitleLanguageName('de', 'en')).toBe('German')
    expect(subtitleLanguageName('en', 'fr')).toBe('Anglais')
    expect(subtitleLanguageName('jw', 'en')).toBe('Javanese')
  })

  it('knows the codes the generator translates from, and the site\'s spellings of them', () => {
    expect(SUBTITLE_LANGUAGES).toContain('en')
    expect(SUBTITLE_LANGUAGES).toContain('yue')
    expect(subtitleLanguage('de-AT')).toBe('de')
    expect(subtitleLanguage('fil')).toBe('tl')
    expect(subtitleLanguage('PT_br')).toBe('pt')
    expect(subtitleLanguage('zxx')).toBeNull()
    expect(subtitleLanguage('')).toBeNull()
  })

  it('starts in the spoken language, else the site language, else English', () => {
    expect(defaultSubtitleLanguage('es', 'de')).toBe('es')
    expect(defaultSubtitleLanguage('zxx', 'de')).toBe('de')
    expect(defaultSubtitleLanguage('zxx', 'xx')).toBe('en')
    expect(defaultSubtitleLanguage(null, 'fil')).toBe('tl')
  })

  it('every common language is one the generator knows', () => {
    for (const c of COMMON_SUBTITLE_LANGUAGES) expect(SUBTITLE_LANGUAGES).toContain(c)
    expect(COMMON_SUBTITLE_LANGUAGES).toContain('tl')
  })
})

describe('placeLine: where a typed line goes', () => {
  it('covers what was just heard, ending where typing started', () => {
    // Played from 10 s, typed at 13 s: "Hello and welcome" needs ~2 s
    expect(placeLine({ text: 'Hello and welcome', heardFrom: 10, at: 13 })).toEqual({ start: 10, end: 13 })
  })

  it('leaves out a long stretch before the words', () => {
    // 20 s of intro music, then a short line: reaches back only as far as the text needs
    const p = placeLine({ text: 'Hi there', heardFrom: 0, at: 22 })
    expect(p.end).toBe(22)
    expect(p.end - p.start).toBeLessThanOrEqual(MAX_AUTO_SECONDS)
    expect(p.end - p.start).toBeGreaterThanOrEqual(2.5)
    expect(p.start).toBeGreaterThan(10)
  })

  it('starts at the playhead when nothing played since (stopped at a spot and typed)', () => {
    const p = placeLine({ text: 'Exactly here', heardFrom: 42, at: 42 })
    expect(p.start).toBe(42)
    expect(p.end).toBeCloseTo(42 + readingSeconds('Exactly here'), 1)
  })

  it('stays inside the video', () => {
    const p = placeLine({ text: 'The end', heardFrom: 59.8, at: 59.8, duration: 60 })
    expect(p.end).toBeLessThanOrEqual(60)
    expect(p.end - p.start).toBeGreaterThanOrEqual(MIN_LINE_SECONDS)
    expect(placeLine({ text: 'x', heardFrom: -5, at: -3 }).start).toBe(0)
  })

  it('longer text is given longer on screen, within limits', () => {
    expect(readingSeconds('Hi')).toBe(1.2)
    expect(readingSeconds('x'.repeat(400))).toBe(7)
    expect(readingSeconds('a fairly ordinary sentence of words')).toBeGreaterThan(readingSeconds('short'))
  })
})

describe('insertLine: lines never overlap', () => {
  it('the line before ends where the new one starts', () => {
    const { lines, line } = insertLine([L('a', 0, 5)], L('n', 3, 6))
    expect(lines.map((l) => [l._k, l.start, l.end])).toEqual([['a', 0, 3], ['n', 3, 6]])
    expect(line.start).toBe(3)
  })

  it('starts after the one before when cutting it would leave it too short', () => {
    const { lines } = insertLine([L('a', 2, 5)], L('n', 2.2, 6))
    expect(lines.map((l) => [l._k, l.start, l.end])).toEqual([['a', 2, 5], ['n', 5, 6]])
  })

  it('ends before the next line', () => {
    const { lines } = insertLine([L('b', 8, 10)], L('n', 6, 9))
    expect(lines.map((l) => [l._k, l.start, l.end])).toEqual([['n', 6, 8], ['b', 8, 10]])
  })

  it('keeps the list in time order', () => {
    const { lines } = insertLine([L('c', 20, 22), L('a', 0, 2)], L('n', 10, 12))
    expect(lines.map((l) => l._k)).toEqual(['a', 'n', 'c'])
  })
})

describe('moving and retiming', () => {
  const list = [L('a', 0, 2), L('b', 4, 6), L('c', 9, 10)]

  it('a line has the room between its neighbours', () => {
    expect(roomFor(list, 'b', 30)).toEqual({ lo: 2, hi: 9 })
    expect(roomFor(list, 'a', 30)).toEqual({ lo: 0, hi: 4 })
    expect(roomFor(list, 'c', 30)).toEqual({ lo: 6, hi: 30 })
  })

  it('a move keeps the length and stops at the neighbours', () => {
    expect(moveLine(list, 'b', 5).find((l) => l._k === 'b')).toMatchObject({ start: 5, end: 7 })
    expect(moveLine(list, 'b', 100).find((l) => l._k === 'b')).toMatchObject({ start: 7, end: 9 })
    expect(moveLine(list, 'b', -3).find((l) => l._k === 'b')).toMatchObject({ start: 2, end: 4 })
  })

  it('an edge stays inside the room and the line keeps its minimum length', () => {
    expect(retimeLine(list, 'b', 'start', 1).find((l) => l._k === 'b').start).toBe(2)
    expect(retimeLine(list, 'b', 'start', 5.9).find((l) => l._k === 'b').start).toBe(5.5)
    expect(retimeLine(list, 'b', 'end', 12).find((l) => l._k === 'b').end).toBe(9)
    expect(retimeLine(list, 'b', 'end', 4.1).find((l) => l._k === 'b').end).toBe(4.5)
    expect(retimeLine(list, 'b', 'end', 7.04).find((l) => l._k === 'b').end).toBe(7)
  })

  it('finds the line on screen', () => {
    expect(lineIndexAt(list, 4.5)).toBe(1)
    expect(lineIndexAt(list, 3)).toBe(-1)
    expect(lineIndexAt(list, 6)).toBe(-1) // the end is exclusive
  })
})

describe('the lines as saved', () => {
  it('cleans the text, drops empty lines, sorts, and loses the editing keys', () => {
    const out = linesForSaving([L('b', 5, 6, '  second  '), L('a', 1, 2, ' one \n two \n three '), L('e', 3, 4, '   ')])
    expect(out).toEqual([{ start: 1, end: 2, text: 'one\ntwo' }, { start: 5, end: 6, text: 'second' }])
    expect(writtenLineCount([L('a', 0, 1, 'x'), L('b', 1, 2, ' ')])).toBe(1)
  })

  it('keeps two rows and the checker\'s length', () => {
    expect(cleanLineText('a\r\nb\nc')).toBe('a\nb')
    expect(cleanLineText('x'.repeat(600))).toHaveLength(500)
  })
})

describe('times as text', () => {
  it('formats to the tenth of a second', () => {
    expect(formatLineTime(83.44)).toBe('1:23.4')
    expect(formatLineTime(3723)).toBe('1:02:03.0')
    expect(formatLineTime(59.96)).toBe('1:00.0')
  })

  it('reads what people type', () => {
    expect(parseLineTime('1:23.4')).toBeCloseTo(83.4)
    expect(parseLineTime('1:23,4')).toBeCloseTo(83.4)
    expect(parseLineTime('83.4')).toBeCloseTo(83.4)
    expect(parseLineTime('1:02:03')).toBe(3723)
    expect(parseLineTime('0:7')).toBeNull()
    expect(parseLineTime('soon')).toBeNull()
  })
})

describe('subtitle files', () => {
  it('reads SRT', () => {
    const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\nHello <i>world</i>\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nOne\r\nTwo\r\nThree\r\n'
    const out = parseSubtitleFile(srt)
    expect(out.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 1, end: 2.5, text: 'Hello world' },
      { start: 60, end: 62, text: 'One\nTwo Three' },
    ])
    expect(out[0]._k).toBeTruthy()
  })

  it('reads WebVTT: header, notes, ids, cue settings and short times', () => {
    const vtt = '\uFEFFWEBVTT\n\nNOTE made by hand\n\nintro\n00:05.000 --> 00:07.250 align:start position:10%\n<c.yellow>Hi</c> &amp; welcome\n\n00:00:08.000 --> 00:00:09.000\nBye\n'
    expect(parseSubtitleFile(vtt).map(({ start, end, text }) => [start, end, text])).toEqual([[5, 7.3, 'Hi & welcome'], [8, 9, 'Bye']])
  })

  it('skips broken cues and finds nothing in other files', () => {
    expect(parseSubtitleFile('00:00:05,000 --> 00:00:04,000\nbackwards\n\n1\nno times here')).toEqual([])
    expect(parseSubtitleFile('just some text')).toEqual([])
  })

  it('writes an SRT the checker would build the same way', () => {
    expect(linesToSrt([L('b', 61.5, 62, 'B'), L('a', 0, 1.5, 'A')])).toBe('1\n00:00:00,000 --> 00:00:01,500\nA\n\n2\n00:01:01,500 --> 00:01:02,000\nB\n\n')
  })

  it('reads back what it writes', () => {
    const lines = [L('a', 0, 1.5, 'A'), L('b', 3, 4.2, 'two\nrows')]
    expect(parseSubtitleFile(linesToSrt(lines)).map(({ start, end, text }) => ({ start, end, text }))).toEqual(linesForSaving(lines))
  })
})

describe('drafts kept in the browser', () => {
  const file = { name: 'talk.mp4', size: 1234, lastModified: 99 }
  beforeEach(() => localStorage.clear())

  it('belong to one file', () => {
    expect(draftKeyFor(file)).toBe('3speak_subtitle_draft:talk.mp4|1234|99')
    expect(draftKeyFor(null)).toBeNull()
  })

  it('come back for the same file, with fresh editing keys', () => {
    const key = draftKeyFor(file)
    saveDraft(key, { lang: 'de', lines: [L('a', 1, 2, 'Hallo')] })
    const back = loadDraft(key)
    expect(back.lang).toBe('de')
    expect(back.lines.map(({ start, end, text }) => ({ start, end, text }))).toEqual([{ start: 1, end: 2, text: 'Hallo' }])
    expect(back.lines[0]._k).toBeTruthy()
    expect(loadDraft(draftKeyFor({ ...file, size: 1 }))).toBeNull()
  })

  it('no lines forgets the draft, and clearing removes it', () => {
    const key = draftKeyFor(file)
    saveDraft(key, { lang: 'en', lines: [L('a', 1, 2, 'x')] })
    saveDraft(key, { lang: 'en', lines: [L('a', 1, 2, '  ')] })
    expect(localStorage.getItem(key)).toBeNull()
    saveDraft(key, { lang: 'en', lines: [L('a', 1, 2, 'x')] })
    clearDraft(key)
    expect(loadDraft(key)).toBeNull()
  })

  it('tidies away drafts older than a month', () => {
    localStorage.setItem('3speak_subtitle_draft:old.mp4|1|1', JSON.stringify({ lang: 'en', lines: [{ start: 0, end: 1, text: 'x' }], at: Date.now() - 40 * 86400000 }))
    localStorage.setItem('3speak_subtitle_draft:new.mp4|1|1', JSON.stringify({ lang: 'en', lines: [{ start: 0, end: 1, text: 'x' }], at: Date.now() - 86400000 }))
    localStorage.setItem('other', 'kept')
    saveDraft(draftKeyFor(file), { lang: 'en', lines: [L('a', 1, 2, 'x')] })
    expect(localStorage.getItem('3speak_subtitle_draft:old.mp4|1|1')).toBeNull()
    expect(localStorage.getItem('3speak_subtitle_draft:new.mp4|1|1')).not.toBeNull()
    expect(localStorage.getItem('other')).toBe('kept')
  })

  it('a damaged draft reads as none', () => {
    localStorage.setItem(draftKeyFor(file), '{not json')
    expect(loadDraft(draftKeyFor(file))).toBeNull()
  })
})

describe('the shorts editor\'s captions as lines', () => {
  it('become lines: rounded, sorted, two rows at most, each with an editing key', () => {
    const lines = linesFromCues([
      { start: 2.04, end: 3.96, text: ' Second ' },
      { start: 0, end: 1.5, text: 'First\nrow two\nrow three' },
    ])
    expect(lines.map(({ start, end, text }) => ({ start, end, text }))).toEqual([
      { start: 0, end: 1.5, text: 'First\nrow two' },
      { start: 2, end: 4, text: 'Second' },
    ])
    expect(new Set(lines.map((l) => l._k)).size).toBe(2)
  })

  it('leave out empty, backwards and too short cues; a start that is not a number is 0', () => {
    expect(linesFromCues([
      { start: 1, end: 2, text: '   ' },
      { start: 3, end: 2, text: 'backwards' },
      { start: 1, end: 1.02, text: 'too short to time' },
      null,
      { start: 'x', end: 2, text: 'from 0' },
    ]).map((l) => [l.start, l.text])).toEqual([[0, 'from 0']])
    expect(linesFromCues(undefined)).toEqual([])
  })
})
