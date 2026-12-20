// The 3Speak Pro stats downloads (src/lib/statsCsv.js, owner 2026-12-20): the
// channel's numbers a day and one video's curves, built from what the stats
// page already loaded. Quoting and the byte-order mark: csvExport.test.js.
import { describe, it, expect } from 'vitest'
import i18n from '../../../src/i18n'
import { fileSafe, channelStatsCsv, videoStatsCsv } from '../../../src/lib/statsCsv.js'

const t = i18n.t.bind(i18n)
const lines = (text) => text.split('\r\n').filter(Boolean)

describe('file names', () => {
  it('keeps letters, digits, dots and dashes', () => {
    expect(fileSafe('badadib')).toBe('badadib')
    expect(fileSafe('My Video: part 2!')).toBe('my-video-part-2')
    expect(fileSafe('../etc/passwd')).toBe('etc-passwd')
    expect(fileSafe('')).toBe('x')
    expect(fileSafe(null)).toBe('x')
    expect(fileSafe('a'.repeat(200))).toHaveLength(80)
  })
})

describe('channel stats CSV', () => {
  const series = [
    { date: '2026-12-18', views: 10, viewers: 7, watchSeconds: 300 },
    { date: '2026-12-19', views: 4, watchSeconds: 61.5 },
    { date: '2026-12-20', views: 'x', viewers: 0, watchSeconds: null },
  ]

  it('one row a day under a header in the reader\'s language', () => {
    const { filename, text } = channelStatsCsv({ t, user: 'badadib', days: 28, series })
    expect(filename).toBe('3speak-stats-badadib-28d.csv')
    expect(lines(text)).toEqual([
      'Date,Views,Unique viewers,Watch time (seconds)',
      '2026-12-18,10,7,300',
      // No viewers count: the views stand in; a bad number is 0.
      '2026-12-19,4,4,61.5',
      '2026-12-20,0,0,0',
    ])
  })

  it('names all time and the content filter in the file name', () => {
    expect(channelStatsCsv({ t, user: 'badadib', days: 0, series }).filename).toBe('3speak-stats-badadib-all.csv')
    expect(channelStatsCsv({ t, user: 'badadib', days: 7, content: 'shorts', series }).filename).toBe('3speak-stats-badadib-7d-shorts.csv')
  })

  it('adds new followers only when they cover every day, lined up from today', () => {
    const withFollows = channelStatsCsv({ t, user: 'badadib', days: 7, series, followsPerDay: [9, 9, 1, 2, 3] })
    expect(lines(withFollows.text)[0]).toBe('Date,Views,Unique viewers,Watch time (seconds),New followers')
    expect(lines(withFollows.text).slice(1).map((l) => l.split(',').pop())).toEqual(['1', '2', '3'])
    const short = channelStatsCsv({ t, user: 'badadib', days: 7, series, followsPerDay: [3] })
    expect(lines(short.text)[0]).not.toMatch(/New followers/)
  })

  it('an empty series is just the header', () => {
    expect(lines(channelStatsCsv({ t, user: 'badadib', days: 7, series: null }).text)).toHaveLength(1)
  })
})

describe('video stats CSV', () => {
  it('a row per retention point, with its moment and the most replayed value there', () => {
    const { filename, text } = videoStatsCsv({
      t,
      permlink: 'my-first-video',
      data: { duration: 100, retention: [100, 80, 60, 50], replay: { normalized: [0.2, 1] } },
    })
    expect(filename).toBe('3speak-video-stats-my-first-video.csv')
    expect(lines(text)).toEqual([
      'Position (%),Time (seconds),Still watching (%),Most replayed (0 to 1)',
      '0,0,100,0.2',
      '25,25,80,0.2',
      '50,50,60,1',
      '75,75,50,1',
    ])
  })

  it('leaves the replay column empty without a replay curve', () => {
    const { text } = videoStatsCsv({ t, permlink: 'x', data: { duration: 10, retention: [100, 50] } })
    expect(lines(text).slice(1)).toEqual(['0,0,100,', '50,5,50,'])
  })
})
