// @vitest-environment jsdom
// "Save this part" (components/Moments/SavePartDialog): a part of the video
// into a stash or onto a quote card.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const h = vi.hoisted(() => ({ save: vi.fn(), stashes: vi.fn(), langs: vi.fn(), cues: vi.fn(), showTime: vi.fn(), blocked: vi.fn(), play: vi.fn(), stop: vi.fn(), video: { current: null } }))
vi.mock('../../../src/lib/moments', async (orig) => ({ ...(await orig()), saveMoment: h.save, fetchStashes: h.stashes }))
vi.mock('../../../src/hooks/useSeekPreview', () => ({ default: () => ({ videoRef: h.video, showTime: h.showTime, playFrom: h.play, stopPlaying: h.stop }) }))
vi.mock('../../../src/hooks/useSubtitles', () => ({ listSubtitleLanguages: h.langs, loadSubtitleCues: h.cues, pickSubtitleLang: (l) => l[0]?.lang }))
vi.mock('../../../src/lib/uploadsPaused', () => ({ blockIfMaintenance: h.blocked }))

const { default: SavePartDialog } = await import('../../../src/components/Moments/SavePartDialog.jsx')

const open = (props = {}) => {
  const on = { onClose: vi.fn(), onQuote: vi.fn(), onSaved: vi.fn() }
  const r = renderWithProviders(
    <SavePartDialog user="badadib" author="creator" permlink="podcast-1" currentTime={890} duration={3600} videoId="creator/podcast-1" canQuote {...on} {...props} />,
  )
  return { ...r, ...on }
}

beforeEach(() => {
  localStorage.clear()
  h.save.mockReset().mockResolvedValue({ stash: 'Creator tips', listed: Promise.resolve(true) })
  h.stashes.mockReset().mockResolvedValue({ stashes: [{ key: 'funny', name: 'Funny' }], saved: 0 })
  h.langs.mockReset().mockResolvedValue([{ lang: 'en' }])
  h.cues.mockReset().mockResolvedValue([{ start: 861, end: 865, text: 'Ignore your views.' }])
  h.blocked.mockReset().mockResolvedValue(false)
  h.play.mockReset().mockResolvedValue()
  h.stop.mockReset()
  h.showTime.mockReset()
})

describe('SavePartDialog', () => {
  it('starts with the last 30 seconds and saves them with the line and the stash', async () => {
    const { user, onClose, onSaved } = open()
    expect(screen.getByText('30 s')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save to stash' })).toBeDisabled()
    await user.type(screen.getByLabelText('Why is it worth watching?'), 'So true')
    await user.type(screen.getByLabelText('Stash'), 'Creator tips')
    await user.click(screen.getByRole('button', { name: 'Save to stash' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(h.save).toHaveBeenCalledWith({ user: 'badadib', author: 'creator', permlink: 'podcast-1', start: 860, end: 890, note: 'So true', stash: 'Creator tips' })
    expect(onSaved).toHaveBeenCalled()
  })

  it('moving a handle changes the part and shows its frame', () => {
    open()
    fireEvent.change(screen.getByLabelText('Start of the part'), { target: { value: '870' } })
    expect(screen.getByText('20 s')).toBeInTheDocument()
    expect(h.showTime).toHaveBeenLastCalledWith(870)
  })

  describe('the play button', () => {
    const at = (s) => { h.video.current.currentTime = s; fireEvent.timeUpdate(h.video.current) }

    it('plays the part with sound and goes back to its start at the end', async () => {
      localStorage.setItem('3speak-volume', '0.4')
      const { user } = open()
      await user.click(screen.getByRole('button', { name: 'Play' }))
      expect(h.play).toHaveBeenCalledWith(860)
      expect(h.video.current.muted).toBe(false)
      expect(h.video.current.volume).toBe(0.4)
      at(888)
      expect(screen.getByText('14:48')).toBeInTheDocument()
      at(890.1)
      expect(h.stop).toHaveBeenCalled()
      expect(h.showTime).toHaveBeenLastCalledWith(860)
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    })

    it('the time update that pausing itself sends does not start it again', async () => {
      const { user } = open()
      await user.click(screen.getByRole('button', { name: 'Play' }))
      const v = h.video.current
      act(() => {
        v.currentTime = 890.1; v.dispatchEvent(new Event('timeupdate'))
        v.currentTime = 860; v.dispatchEvent(new Event('timeupdate'))
      })
      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
      expect(document.querySelector('.save-part__at')).toBeNull()
    })

    it('stays quiet when the player is muted, stops on a second press', async () => {
      localStorage.setItem('3speak-muted', '1')
      const { user } = open()
      await user.click(screen.getByRole('button', { name: 'Play' }))
      expect(h.video.current.muted).toBe(true)
      await user.click(screen.getByRole('button', { name: 'Pause' }))
      expect(h.stop).toHaveBeenCalled()
    })

    it('moving a handle stops it and shows that frame', async () => {
      const { user } = open()
      await user.click(screen.getByRole('button', { name: 'Play' }))
      fireEvent.change(screen.getByLabelText('End of the part'), { target: { value: '880' } })
      expect(h.stop).toHaveBeenCalled()
      expect(h.showTime).toHaveBeenLastCalledWith(880)
    })

    it('a browser that refuses to play leaves the button as it was', async () => {
      h.play.mockRejectedValueOnce(new Error('NotAllowedError'))
      const { user } = open()
      await user.click(screen.getByRole('button', { name: 'Play' }))
      expect(await screen.findByRole('button', { name: 'Play' })).toBeInTheDocument()
    })
  })

  it('offers the stashes there are already', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Funny' }))
    expect(screen.getByLabelText('Stash')).toHaveValue('Funny')
  })

  it('says when a name has no letters, and does not save it', async () => {
    const { user } = open()
    await user.type(screen.getByLabelText('Why is it worth watching?'), 'x')
    await user.type(screen.getByLabelText('Stash'), '🔥')
    expect(screen.getByRole('alert')).toHaveTextContent('letters or numbers')
    expect(screen.getByRole('button', { name: 'Save to stash' })).toBeDisabled()
  })

  it('a failed save keeps the window and the words', async () => {
    h.save.mockRejectedValueOnce(new Error('rejected'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { user, onClose } = open()
    await user.type(screen.getByLabelText('Why is it worth watching?'), 'So true')
    await user.type(screen.getByLabelText('Stash'), 'a')
    await user.click(screen.getByRole('button', { name: 'Save to stash' }))
    await waitFor(() => expect(h.save).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save to stash' })).toBeEnabled())
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Why is it worth watching?')).toHaveValue('So true')
  })

  it('a quote card gets the words said in the part', async () => {
    const { user, onQuote, onClose } = open()
    await user.click(screen.getByRole('radio', { name: /Quote card/ }))
    await user.click(screen.getByRole('button', { name: 'Make a quote card' }))
    await waitFor(() => expect(onQuote).toHaveBeenCalledWith({ start: 860, end: 890, text: 'Ignore your views.' }))
    expect(onClose).toHaveBeenCalledWith({ keepPaused: true })
  })

  it('no quote card where nobody speaks', async () => {
    h.cues.mockResolvedValue([{ start: 10, end: 12, text: 'elsewhere' }])
    const { user, onQuote, onClose } = open()
    await user.click(screen.getByRole('radio', { name: /Quote card/ }))
    await user.click(screen.getByRole('button', { name: 'Make a quote card' }))
    await waitFor(() => expect(h.cues).toHaveBeenCalled())
    expect(onQuote).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('has no clip in it: that is its own entry under Extras', () => {
    open()
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(screen.queryByText('Clip')).toBeNull()
  })

  it('without a transcript the quote card says why', () => {
    open({ canQuote: false })
    expect(screen.getByRole('radio', { name: /no transcript/ })).toBeDisabled()
  })
})
