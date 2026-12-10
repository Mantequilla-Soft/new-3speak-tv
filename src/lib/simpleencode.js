// Vendored from the Simple Encode SDK (github.com/Mantequilla-Soft/simpleencoder,
// sdk/simpleencode.js). Keep it a verbatim copy: update by copying the file again.

/**
 * Simple Encode client: open the encoder in a popup (or, on phones and tablets,
 * a full-screen layer on your own page), get the encoded video back.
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
 *
 * The encoder's page must allow being framed by yours for the layer
 * (simpleencode.3speak.tv allows any https page).
 */

export const DEFAULT_URL = 'https://simpleencode.3speak.tv/'
const PROTOCOL = 'simpleencode'

// Phones and tablets get the layer: a popup there is a whole new tab, and
// Firefox for Android deletes its copy of every picked file as soon as any tab
// opens another site, so the encoder in a new tab could no longer read it.
function touchDevice() {
  try { return window.matchMedia?.('(pointer: coarse)').matches === true } catch { return false }
}

// Full-screen layer with the encoder in an iframe. Its own close button shows
// until the encoder answers (from then on the encoder has one), so a page that
// never loads cannot trap the user.
function mountLayer(src, onClose) {
  const root = document.createElement('div')
  root.setAttribute('data-simpleencode', '')
  root.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;background:#161107'
  const frame = document.createElement('iframe')
  frame.src = src
  frame.title = 'Simple Encode'
  frame.style.cssText = 'flex:1;width:100%;height:100%;border:0;display:block;background:#161107'
  const close = document.createElement('button')
  close.type = 'button'
  close.setAttribute('aria-label', 'Close')
  close.textContent = '\u00d7'
  close.style.cssText = 'position:absolute;top:12px;right:12px;width:40px;height:40px;padding:0;border:0;'
    + 'border-radius:50%;background:rgba(255,255,255,.14);color:#fff;font:26px/40px system-ui,sans-serif;cursor:pointer'
  close.addEventListener('click', onClose)
  root.append(frame, close)
  document.body.appendChild(root)
  const html = document.documentElement
  const overflow = html.style.overflow
  html.style.overflow = 'hidden'
  return {
    win: frame.contentWindow,
    answered() { close.remove() },
    remove() { root.remove(); html.style.overflow = overflow },
  }
}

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
 * @param {'auto'|'popup'|'layer'} [options.display]  'auto' (default): a full-screen layer on
 *          this page on touch devices, a popup elsewhere.
 * @returns {Promise<{ file: File, encoded: boolean, originalSize: number|null, engine: 'gpu'|'browser'|'ffmpeg'|null }>}
 *          `encoded` is false when the user chose to send the original back
 *          (because the encoded file came out bigger). `engine` says what encoded it.
 */
export function openEncoder(options = {}) {
  const { file, preset, resolution, autoStart, hardware, onProgress, signal, url = DEFAULT_URL, display = 'auto' } = options
  const target = new URL(url, typeof location !== 'undefined' ? location.href : undefined)
  target.searchParams.set('popup', '1')
  const origin = target.origin
  const useLayer = display === 'layer' || (display !== 'popup' && touchDevice())

  let layer = null
  let popup = null
  let closeLayer = () => {}
  if (useLayer) {
    target.searchParams.set('frame', '1')
    layer = mountLayer(target.href, () => closeLayer())
  } else {
    const w = Math.min(720, Math.max(420, Math.round(screen.availWidth * 0.42)))
    const h = Math.min(980, Math.max(680, Math.round(screen.availHeight * 0.9)))
    const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2)
    const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2)
    // No "noopener": the popup needs window.opener to hand the file back.
    popup = window.open(target.href, 'simpleencode', `popup,width=${w},height=${h},left=${left},top=${top}`)
    if (!popup) {
      return Promise.reject(new SimpleEncodeError('popup_blocked', 'The browser blocked the encoder popup.'))
    }
  }
  const peer = layer ? layer.win : popup
  const shut = () => {
    if (layer) layer.remove()
    else { try { popup.close() } catch { /* already closed */ } }
  }

  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      clearInterval(watch)
      signal?.removeEventListener('abort', onAbort)
      if (layer) layer.remove()
      fn(value)
    }
    closeLayer = () => finish(reject, new SimpleEncodeError('closed', 'The encoder was closed.'))

    const onMessage = (e) => {
      if (e.source !== peer || e.origin !== origin) return
      const d = e.data
      if (!d || typeof d !== 'object' || typeof d.type !== 'string') return
      switch (d.type) {
        case `${PROTOCOL}:ready`:
          layer?.answered()
          peer.postMessage(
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
          shut()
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
      shut()
      finish(reject, new SimpleEncodeError('aborted', 'Aborted.'))
    }

    window.addEventListener('message', onMessage)
    const watch = popup && setInterval(() => {
      if (popup.closed) finish(reject, new SimpleEncodeError('closed', 'The encoder window was closed.'))
    }, 500)
    if (signal) {
      if (signal.aborted) onAbort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
  })
}
