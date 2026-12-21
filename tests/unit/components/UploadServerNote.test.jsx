// @vitest-environment jsdom
// The small line under every upload progress bar that names the server taking
// the file (src/components/UploadServerNote): host only, nothing until known.
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import '../../../src/i18n'

const { default: UploadServerNote } = await import('../../../src/components/UploadServerNote/UploadServerNote.jsx')

describe('UploadServerNote', () => {
  it('names the server by its host', () => {
    render(<UploadServerNote url="https://embed2.3speak.tv" />)
    expect(screen.getByTestId('upload-server-note')).toHaveTextContent('Upload server: embed2.3speak.tv')
  })

  it('never shows a path, query string or token', () => {
    render(<UploadServerNote url="https://user:pw@embed3.3speak.tv/uploads/token?token=s3cr3t" />)
    const note = screen.getByTestId('upload-server-note')
    expect(note).toHaveTextContent('Upload server: embed3.3speak.tv')
    expect(note.textContent).not.toMatch(/uploads|token|s3cr3t|user|pw/)
  })

  it('takes a bare host as it is', () => {
    render(<UploadServerNote url="audio.3speak.tv" />)
    expect(screen.getByTestId('upload-server-note')).toHaveTextContent('Upload server: audio.3speak.tv')
  })

  it('renders nothing while the server is not known yet', () => {
    const { container, rerender } = render(<UploadServerNote url="" />)
    expect(container).toBeEmptyDOMElement()
    rerender(<UploadServerNote />)
    expect(container).toBeEmptyDOMElement()
    rerender(<UploadServerNote url="javascript:alert(1)" />)
    expect(container).toBeEmptyDOMElement()
  })

  it('follows a switch to another server', () => {
    const { rerender } = render(<UploadServerNote url="https://embed-okinoko.3speak.tv" />)
    expect(screen.getByTestId('upload-server-note')).toHaveTextContent('embed-okinoko.3speak.tv')
    rerender(<UploadServerNote url="https://embed.3speak.tv" />)
    expect(screen.getByTestId('upload-server-note')).toHaveTextContent('Upload server: embed.3speak.tv')
  })

  it('is a small muted line with its own class, plus the caller\'s', () => {
    render(<UploadServerNote url="https://embed2.3speak.tv" className="extra" />)
    const note = screen.getByTestId('upload-server-note')
    expect(note.tagName).toBe('SMALL')
    expect(note).toHaveClass('upload-server-note', 'extra')
  })
})
