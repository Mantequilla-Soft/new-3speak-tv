// The host shown under an upload's progress bar (src/utils/uploadServerHost.js):
// the server's name and nothing else, so a screenshot never carries a token.
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { uploadServerHost } from '../../../src/utils/uploadServerHost'

describe('uploadServerHost', () => {
  it.each([
    ['a base', 'https://embed2.3speak.tv', 'embed2.3speak.tv'],
    ['a base with a trailing slash', 'https://embed-okinoko.3speak.tv/', 'embed-okinoko.3speak.tv'],
    ['the /uploads URL', 'https://embed3.3speak.tv/uploads', 'embed3.3speak.tv'],
    ['a URL with a token in the query', 'https://embed2.3speak.tv/uploads/token?token=s3cr3t&x=1', 'embed2.3speak.tv'],
    ['a URL with a hash', 'https://images.3speak.tv/upload#frag', 'images.3speak.tv'],
    ['a login in the URL', 'https://user:pw@audio.3speak.tv/api/audio/upload', 'audio.3speak.tv'],
    ['a port', 'http://localhost:8080/uploads', 'localhost:8080'],
    ['a bare host', 'embed4.local', 'embed4.local'],
    ['a bare host with a path', 'embed4.local/uploads?token=x', 'embed4.local'],
    ['a protocol-relative URL', '//embed2.3speak.tv/uploads', 'embed2.3speak.tv'],
    ['spaces around it', '  https://embed2.3speak.tv  ', 'embed2.3speak.tv'],
  ])('names the host of %s', (_label, url, host) => {
    expect(uploadServerHost(url)).toBe(host)
  })

  it('a same-origin path (the dev proxy) is the page\'s own host', () => {
    expect(uploadServerHost('/image-api')).toBe(window.location.host)
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty string', ''],
    ['blanks', '   '],
    ['a number', 42],
    ['an object', { host: 'x' }],
    ['a non-web scheme', 'javascript:alert(1)'],
    ['a data URL', 'data:text/plain,hi'],
    ['a file URL', 'file:///etc/passwd'],
  ])('gives nothing for %s', (_label, url) => {
    expect(uploadServerHost(url)).toBe('')
  })
})
