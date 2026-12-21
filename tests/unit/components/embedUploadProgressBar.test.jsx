// @vitest-environment jsdom
// The upload progress card in the embed studio (components/embed-studio/
// EmbedUploadProgressBar): its chunk strip. On prod 2.0.153 every upload in more
// than one chunk took the page down ("Cannot read properties of undefined
// (reading 'length')" on /embed-studio/preview and /timeline): the strip read a
// third argument Array.from never passes.
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import '../../../src/i18n'

const upload = vi.hoisted(() => ({ value: {} }))
vi.mock('../../../src/context/EmbedUploadContext', () => ({ useEmbedUpload: () => upload.value }))
const { default: EmbedUploadProgressBar } = await import('../../../src/components/embed-studio/EmbedUploadProgressBar.jsx')

const uploading = (detail) => {
  upload.value = { videoUploadStatus: 'uploading', uploadProgress: 40, uploading: false, prefilled: false, selectedEndpoint: 'https://embed2.3speak.tv', statusText: '', uploadDetail: detail, cancelEarlyUpload: vi.fn() }
}
const cells = (c) => [...c.querySelectorAll('.embed-upload-progress-chunks > span')].map((s) => s.className)

describe('EmbedUploadProgressBar: the chunk strip', () => {
  it('draws one cell per chunk: the confirmed ones done, the next one live', () => {
    uploading({ method: 'resumable', chunksTotal: 5, chunksDone: 2 })
    const { container } = render(<EmbedUploadProgressBar />)
    expect(cells(container)).toEqual(['is-done', 'is-done', 'is-live', '', ''])
  })

  it('caps a long upload at 24 cells, each standing for several chunks', () => {
    uploading({ method: 'resumable', chunksTotal: 240, chunksDone: 120 })
    const { container } = render(<EmbedUploadProgressBar />)
    const c = cells(container)
    expect(c).toHaveLength(24)
    expect(c.filter((x) => x === 'is-done')).toHaveLength(12)
    expect(c[12]).toBe('is-live')
  })

  it('has no strip for a single chunk or the compact card', () => {
    uploading({ chunksTotal: 1, chunksDone: 0 })
    expect(cells(render(<EmbedUploadProgressBar />).container)).toEqual([])
    uploading({ chunksTotal: 5, chunksDone: 1 })
    expect(cells(render(<EmbedUploadProgressBar compact />).container)).toEqual([])
  })
})

describe('EmbedUploadProgressBar: the server line under the bar', () => {
  const note = (c) => c.querySelector('[data-testid="upload-server-note"]')

  it('names the server the upload went to, by its host only', () => {
    uploading({ method: 'resumable' })
    upload.value.selectedEndpoint = 'https://embed2.3speak.tv/uploads?token=s3cr3t'
    const { container } = render(<EmbedUploadProgressBar />)
    expect(note(container)).toHaveTextContent('Upload server: embed2.3speak.tv')
    expect(note(container).textContent).not.toMatch(/token|s3cr3t|uploads/)
    // under the bar, not above it
    const bar = container.querySelector('.v2-progress')
    expect(bar.compareDocumentPosition(note(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the new server after a switch to the reliable method mid-way', () => {
    uploading({ method: 'resumable' })
    const { container, rerender } = render(<EmbedUploadProgressBar />)
    expect(note(container)).toHaveTextContent('embed2.3speak.tv')
    upload.value = { ...upload.value, selectedEndpoint: 'https://embed.3speak.tv', uploadDetail: { method: 'reliable' } }
    rerender(<EmbedUploadProgressBar />)
    expect(note(container)).toHaveTextContent('Upload server: embed.3speak.tv')
  })

  it('is there in the compact card too, and when the upload is done', () => {
    uploading({})
    expect(note(render(<EmbedUploadProgressBar compact />).container)).toHaveTextContent('embed2.3speak.tv')
    upload.value = { ...upload.value, videoUploadStatus: 'done' }
    expect(note(render(<EmbedUploadProgressBar />).container)).toHaveTextContent('embed2.3speak.tv')
  })

  it('has no line before a server is picked', () => {
    uploading({})
    upload.value.selectedEndpoint = ''
    expect(note(render(<EmbedUploadProgressBar />).container)).toBeNull()
  })
})
