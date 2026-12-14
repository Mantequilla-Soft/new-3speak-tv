// The GPU relay's text (live.gpuRelay) in the site language: every key the
// SDK has (the studio's OBS dialog reads them through useGpuRelayLabels), each
// with the SDK's single-brace placeholders, and a name for every state.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_GPU_RELAY_LABELS, GPU_RELAY_LABEL_KEYS } from '@snapie/hangouts-react/dist/lib/gpuRelay.js'
import { LANGUAGE_CODES } from '../../../src/i18n/languages.js'

const ROOT = path.resolve(__dirname, '../../../src/locales')
const read = (lang) => JSON.parse(fs.readFileSync(path.join(ROOT, lang, 'live.json'), 'utf8'))
const relayOf = (d) => d.gpuRelay
const singleBraces = (s) => [...String(s).matchAll(/(?<!\{)\{(\w+)\}(?!\})/g)].map((m) => m[1]).sort()
const STATES = ['idle', 'starting', 'ready', 'live', 'failed']

describe('GPU relay labels', () => {
  it('the SDK keys are its default text keys', () => {
    expect([...GPU_RELAY_LABEL_KEYS].sort()).toEqual(Object.keys(DEFAULT_GPU_RELAY_LABELS).sort())
  })

  it.each(LANGUAGE_CODES)('%s has every key with the SDK placeholders, and every state', (lang) => {
    const relay = relayOf(read(lang))
    for (const k of GPU_RELAY_LABEL_KEYS) {
      expect(typeof relay[k], `${lang} ${k}`).toBe('string')
      expect(singleBraces(relay[k]), `${lang} ${k}`).toEqual(singleBraces(DEFAULT_GPU_RELAY_LABELS[k]))
    }
    for (const s of STATES) expect(relay.state[s], `${lang} state.${s}`).toBeTruthy()
    expect(relay.about, `${lang} about`).toBeTruthy()
  })
})
