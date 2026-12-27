// @vitest-environment jsdom
// The player link at the end of a saved moment's comment (utils/timestamps.js): other
// Hive sites show it as a player that starts at the moment, 3Speak never does.
import { describe, it, expect } from 'vitest'
import { dropMomentPlayer, momentPlayerUrl, REPLIED_TO_RE } from '../../../src/utils/timestamps'
import { momentComment } from '../../../src/lib/moments'
import { createHiveRenderer } from '../../../src/lib/hiveRenderer/renderer'

const { body } = momentComment({ author: 'tibfox', permlink: 'my-last-video-771', start: 59, end: 89, note: 'pretty cool story', stash: 'a' })
const line = 'https://play.3speak.tv/watch?v=tibfox/my-last-video-771--t59'
const render = createHiveRenderer({ usertagUrlFn: (a) => `/@${a}`, hashtagUrlFn: (x) => `/t/${x}`, convertHiveUrls: true, internalUrlPrefix: '' })

describe('the link', () => {
  it('stands on its own line under the time mark, the second inside `v`', () => {
    expect(body.split('\n').at(-1)).toBe(line)
    expect(body.split('\n').at(-3)).toContain('replied to [0:59]')
    expect(momentPlayerUrl('a', 'b', 0)).toBe('https://play.3speak.tv/watch?v=a/b--t0')
    expect(momentPlayerUrl('a', 'b', 12.9)).toBe('https://play.3speak.tv/watch?v=a/b--t12')
  })

  // What each site takes from it (their own patterns, read 2026-12-27); both drop `&t=`.
  it('gets through PeakD and Ecency whole', () => {
    const rest = line.replace('https://play.3speak.tv/', '')
    expect(/^(?:(?:watch|embed)\?v=)([0-9a-z-.]+\/[0-9a-z-]+)(?:&.*)?$/.exec(rest)[1]).toBe('tibfox/my-last-video-771--t59')
    expect(/3speak\.([a-z]+)\/watch\?v=([A-Za-z0-9_\-./]+)(&.*)?/i.exec(line)[2]).toBe('tibfox/my-last-video-771--t59')
  })
})

describe('on 3Speak', () => {
  it('the comment renders without a player', () => {
    const html = render(body)
    expect(html).toContain('pretty cool story')
    expect(html).not.toContain('--t59')
  })

  it('a player link anywhere else still becomes one', () => {
    expect(render(`Look at this\n\n${line}`)).toContain('<iframe')
    expect(render('https://play.3speak.tv/watch?v=tibfox/my-last-video-771')).toContain('<iframe')
    const plain = '<sup>replied to [0:59](x) on [y](z)</sup>\n\nhttps://play.3speak.tv/watch?v=tibfox/other'
    expect(dropMomentPlayer(plain)).toBe(plain)
  })

  it('an edit keeps the time mark and the player out of the text box, and puts both back', () => {
    const m = REPLIED_TO_RE.exec(body)
    expect(body.slice(0, m.index)).toBe('pretty cool story')
    expect(m[0]).toContain(line)
    const old = 'words\n<br><sup>replied to [0:59](https://x) on [3speak.tv](https://3speak.tv)</sup>'
    expect(old.slice(0, REPLIED_TO_RE.exec(old).index)).toBe('words')
  })
})
