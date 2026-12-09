// Vendored from the Simple Encode SDK (github.com/Mantequilla-Soft/simpleencoder,
// sdk/simpleencode.js). Keep it a verbatim copy: update by copying the file again.

/**
 * Simple Encode client: open the encoder in a popup, get the encoded video back.
 *
 *   import { openEncoder } from './simpleencode.js'
 *
 *   button.onclick = async () => {
 *     try {
 *       const { file, encoded } = await openEncoder({ file: pickedFile })
 *       upload(file)                      // your normal upload flow
 *     } catch (err) {
 *       if (err.code !== 'closed' && err.code !== 'cancelled') console.error(err)
 *     }
 *   }
 *
 * Call openEncoder() straight from a click handler (no await before it), or the
 * browser blocks the popup. Zero dependencies, ESM, browser only.
 */

export const DEFAULT_URL = 'https://simpleencode.3speak.tv/'
const PROTOCOL = 'simpleencode'

export class SimpleEncodeError extends Error {
  /** @param {'popup_blocked'|'closed'|'cancelled'|'aborted'|'bad_result'} code */
  constructor(code, message) {
    super(message)
    this.name = 'SimpleEncodeError'
    this.code = code
  }
}

/**
 * @param {object} [options]
 * @param {File|Blob} [options.file]   Video to encode. Without it the user picks one in the popup.
 * @param {'light'|'medium'|'strong'} [options.preset]   Starting preset (user can change it).
 * @param {'original'|'1080'|'720'} [options.resolution]  Starting size limit (short side).
 * @param {boolean} [options.autoStart]  Start encoding as soon as the engine is ready.
 * @param {boolean} [options.hardware]  Hardware acceleration on or off to start with (user can change it).
 *          Default: the user's last choice, else on where the browser supports it.
 * @param {(p: { stage: string, progress: number|null }) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]  Abort closes the popup and rejects with code 'aborted'.
 * @param {string} [options.url]  Encoder URL (default: the hosted one).
 * @returns {Promise<{ file: File, encoded: boolean, originalSize: number|null, engine: 'gpu'|'browser'|'ffmpeg'|null }>}
 *          `encoded` is false when the user chose to send the original back
 *          (because the encoded file came out bigger). `engine` says what encoded it.
 */
export function openEncoder(options = {}) {
  const { file, preset, resolution, autoStart, hardware, onProgress, signal, url = DEFAULT_URL } = options
  const target = new URL(url, typeof location !== 'undefined' ? location.href : undefined)
  target.searchParams.set('popup', '1')
  const origin = target.origin

  const w = Math.min(720, Math.max(420, Math.round(screen.availWidth * 0.42)))
  const h = Math.min(980, Math.max(680, Math.round(screen.availHeight * 0.9)))
  const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2)
  const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2)
  // No "noopener": the popup needs window.opener to hand the file back.
  const popup = window.open(target.href, 'simpleencode', `popup,width=${w},height=${h},left=${left},top=${top}`)
  if (!popup) {
    return Promise.reject(new SimpleEncodeError('popup_blocked', 'The browser blocked the encoder popup.'))
  }

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      clearInterval(watch)
      signal?.removeEventListener('abort', onAbort)
      fn(value)
    }

    const onMessage = (e) => {
      if (e.source !== popup || e.origin !== origin) return
      const d = e.data
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return
      switch (d.type) {
        case `${PROTOCOL}:ready`:
          popup.postMessage(
            { type: `${PROTOCOL}:init`, v: 1, file: file || null, options: { preset, resolution, autoStart: !!autoStart, hardware: typeof hardware === 'boolean' ? hardware : undefined } },
            origin,
          )
          break
        case `${PROTOCOL}:progress`:
          try { onProgress?.({ stage: String(d.stage || ''), progress: Number.isFinite(d.progress) ? d.progress : null }) } catch { /* caller's bug */ }
          break
        case `${PROTOCOL}:done`: {
          if (!(d.file instanceof Blob)) return finish(reject, new SimpleEncodeError('bad_result', 'The encoder sent no file.'))
          const out = d.file instanceof File ? d.file : new File([d.file], String(d.name || 'video.mp4'), { type: 'video/mp4' })
          try { popup.close() } catch { /* already closed */ }
          finish(resolve, {
            file: out,
            encoded: d.encoded !== false,
            originalSize: Number.isFinite(d.originalSize) ? d.originalSize : null,
            engine: ['gpu', 'browser', 'ffmpeg'].includes(d.engine) ? d.engine : null,
          })
          break
        }
        case `${PROTOCOL}:cancel`:
          finish(reject, new SimpleEncodeError('cancelled', 'Encoding was cancelled.'))
          break
      }
    }

    const onAbort = () => {
      try { popup.close() } catch { /* ignore */ }
      finish(reject, new SimpleEncodeError('aborted', 'Aborted.'))
    }

    window.addEventListener('message', onMessage)
    const watch = setInterval(() => {
      if (popup.closed) finish(reject, new SimpleEncodeError('closed', 'The encoder window was closed.'))
    }, 500)
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
  })
}
