// @vitest-environment jsdom
// The reaction video's review popup (components/ReactVideoModal/ReactionPostModal):
// while the reaction uploads, the server taking it is named small under the bar.
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/components/common/Composer/Composer', () => ({ default: () => <textarea aria-label="description" /> }))

const { default: ReactionPostModal } = await import('../../../src/components/ReactVideoModal/ReactionPostModal.jsx')

const props = (over = {}) => ({
  open: true, onClose: vi.fn(), previewUrl: '', upright: true,
  thumbSrc: '', onEditThumb: vi.fn(),
  description: '', onDescription: vi.fn(),
  reward: 'default', onReward: vi.fn(),
  beneficiaryCount: 0, onBeneficiaries: vi.fn(),
  nsfw: false, onNsfw: vi.fn(),
  isShort: false, onIsShort: vi.fn(), shortsNote: null,
  needsAuth: false, authorizing: false, onAuthorize: vi.fn(),
  uploading: false, uploadProgress: 0, uploadServer: '', statusText: '',
  canPost: true, onPost: vi.fn(),
  ...over,
})

describe('ReactionPostModal: the upload server', () => {
  it('names the server under the progress bar while the reaction uploads, host only', () => {
    renderWithProviders(<ReactionPostModal {...props({ uploading: true, uploadProgress: 40, statusText: 'Uploading', uploadServer: 'https://embed.3speak.tv/uploads' })} />)
    const note = screen.getByTestId('upload-server-note')
    expect(note).toHaveTextContent('Upload server: embed.3speak.tv')
    const bar = screen.getByRole('progressbar')
    expect(bar.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('has no server line and no bar before the upload starts', () => {
    renderWithProviders(<ReactionPostModal {...props({ uploadServer: 'https://embed.3speak.tv/uploads' })} />)
    expect(screen.queryByTestId('upload-server-note')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })
})
