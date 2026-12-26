// @vitest-environment jsdom
// "Make a Short from this video" (lib/teaserSourceFile.js): the uploaded file is
// kept for this tab, and the editor event carries the whole file plus the video
// it teases (the creator picks the moment in the editor).
import { describe, it, expect, beforeEach } from 'vitest'
import { rememberTeaserSource, teaserSourceFor, openTeaserEditor, teaserEligible, teaserLengthOk, _resetTeaserSource, TEASER_MAX_BYTES, POST_AS_SHORT_MIN_SECONDS } from '../../../src/lib/teaserSourceFile'

const file = () => new File(['v'], 'talk.mp4', { type: 'video/mp4' })
// A File that says it is `size` bytes, without allocating them
const sized = (size) => { const f = file(); Object.defineProperty(f, 'size', { value: size }); return f }

beforeEach(() => _resetTeaserSource())

describe('teaserSourceFile', () => {
  it('remembers only a real file with an author and a permlink', () => {
    expect(rememberTeaserSource({ file: 'blob:x', author: 'badadib', permlink: 'p' })).toBeNull()
    expect(rememberTeaserSource({ file: file(), author: '', permlink: 'p' })).toBeNull()
    expect(rememberTeaserSource({ file: file(), author: 'BadAdib', permlink: 'my-talk' })).toMatchObject({ author: 'badadib', permlink: 'my-talk' })
  })

  it('finds the source only for the video it is of', () => {
    rememberTeaserSource({ file: file(), author: 'badadib', permlink: 'my-talk' })
    expect(teaserSourceFor({ author: 'BADADIB', permlink: 'my-talk' })).not.toBeNull()
    expect(teaserSourceFor({ author: 'badadib', permlink: 'other' })).toBeNull()
    expect(teaserSourceFor(null)).toBeNull()
  })

  it('opens the Shorts editor with the whole file and the teased video, no range', () => {
    const f = file()
    const src = rememberTeaserSource({ file: f, author: 'badadib', permlink: 'my-talk' })
    const got = []
    const on = (e) => got.push(e.detail)
    window.addEventListener('open-shorts-editor', on)
    openTeaserEditor(src)
    openTeaserEditor(teaserSourceFor({ author: 'badadib', permlink: 'my-talk' }))
    window.removeEventListener('open-shorts-editor', on)
    const detail = { file: f, teaser: { author: 'badadib', permlink: 'my-talk' } }
    expect(got).toEqual([detail, detail])
    expect(openTeaserEditor(null)).toBe(false)
  })

  it('is offered for 5 to 30 minutes and at most 1 GB only (owner 2026-11-22)', () => {
    expect(teaserEligible({ file: file(), duration: 300 })).toBe(true)
    expect(teaserEligible({ file: file(), duration: 1800 })).toBe(true)
    expect(teaserEligible({ file: file(), duration: 299 })).toBe(false)
    expect(teaserEligible({ file: file(), duration: 1801 })).toBe(false)
    expect(teaserEligible({ file: sized(TEASER_MAX_BYTES), duration: 600 })).toBe(true)
    expect(teaserEligible({ file: sized(TEASER_MAX_BYTES + 1), duration: 600 })).toBe(false)
    // length unknown, or no file: no button
    expect(teaserEligible({ file: file(), duration: 0 })).toBe(false)
    expect(teaserEligible({ file: file(), duration: NaN })).toBe(false)
    expect(teaserEligible({ file: null, duration: 600 })).toBe(false)
    expect(teaserEligible()).toBe(false)
  })

  it('lengths without a file: 5 to 30 minutes by default', () => {
    expect(teaserLengthOk(300)).toBe(true)
    expect(teaserLengthOk(1800)).toBe(true)
    expect(teaserLengthOk('900')).toBe(true)
    expect(teaserLengthOk(299)).toBe(false)
    expect(teaserLengthOk(1801)).toBe(false)
    expect(teaserLengthOk(0)).toBe(false)
    expect(teaserLengthOk(undefined)).toBe(false)
    expect(teaserLengthOk(NaN)).toBe(false)
  })

  it('the watch page\'s "Post as Short": 2 to 30 minutes (owner 2026-12-26)', () => {
    expect(POST_AS_SHORT_MIN_SECONDS).toBe(120)
    expect(teaserLengthOk(120, POST_AS_SHORT_MIN_SECONDS)).toBe(true)
    expect(teaserLengthOk(1800, POST_AS_SHORT_MIN_SECONDS)).toBe(true)
    expect(teaserLengthOk(119, POST_AS_SHORT_MIN_SECONDS)).toBe(false)
    expect(teaserLengthOk(1801, POST_AS_SHORT_MIN_SECONDS)).toBe(false)
    expect(teaserLengthOk(undefined, POST_AS_SHORT_MIN_SECONDS)).toBe(false)
  })
})
