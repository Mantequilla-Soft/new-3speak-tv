// The preview of a directory show before following it (ShowPreviewModal): the
// checker's row and newest episodes when it answers, the directory's own data
// and a note when it can't, Follow / Following and "Open podcast".
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ShowPreviewModal from '../../../src/components/Podcasts/ShowPreviewModal.jsx'
import { feedKey } from '../../../src/lib/podcasts'

const show = { url: 'https://feeds.example/hotel.xml', title: 'Hotel Matze', author: 'Matze', art: 'tok', episodes: 677, last_episode_at: '2026-12-02T16:05:00Z' }
const preview = {
  success: true,
  feed: { id: 'f1', title: 'Hotel Matze', author: 'Matze Hielscher', description: 'Gespräche über das Leben. '.repeat(20), categories: ['Society'], item_count: 677, art: 'tok2' },
  episodes: [
    { id: 'f1:1', feed_id: 'f1', title: 'Folge eins', published_at: '2026-12-02T16:05:00Z', duration: 3723 },
    { id: 'f1:2', feed_id: 'f1', title: 'Folge zwei', published_at: '2026-11-25T16:05:00Z' },
  ],
  total: 677,
}

function renderModal(data, props = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (data !== undefined) qc.setQueryData(['podcasts', 'preview', show.url], data)
  const onFollow = vi.fn(async () => true)
  const onOpenShow = vi.fn()
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={qc}>
      <ShowPreviewModal show={show} followed={new Set()} busy={false} onFollow={onFollow} onOpenShow={onOpenShow} onClose={onClose} {...props} />
    </QueryClientProvider>,
  )
  return { onFollow, onOpenShow, onClose }
}

describe('ShowPreviewModal', () => {
  it('shows the description, the newest episodes and the counts from the checker', () => {
    renderModal(preview)
    expect(screen.getByText('Matze Hielscher')).toBeTruthy()
    expect(screen.getByText(/Gespräche über das Leben/)).toBeTruthy()
    expect(screen.getByText('Folge eins')).toBeTruthy()
    expect(screen.getByText('Folge zwei')).toBeTruthy()
    expect(screen.getByText(/1h 2m/)).toBeTruthy()
    expect(screen.getByText('Society')).toBeTruthy()
    expect(screen.getByText(/677 episodes/)).toBeTruthy()
  })

  it('opens and closes a long description', () => {
    renderModal(preview)
    fireEvent.click(screen.getByText('Show more'))
    expect(screen.getByText('Show less')).toBeTruthy()
  })

  it('follows from the popup and closes when it worked', async () => {
    const { onFollow, onClose } = renderModal(preview)
    fireEvent.click(screen.getByRole('button', { name: /^Follow/ }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onFollow).toHaveBeenCalledWith([show.url])
  })

  it('opens the full show page', () => {
    const { onOpenShow, onClose } = renderModal(preview)
    fireEvent.click(screen.getByRole('button', { name: /Open podcast/ }))
    expect(onClose).toHaveBeenCalled()
    expect(onOpenShow).toHaveBeenCalledWith('f1')
  })

  it('falls back to what the directory listed when the checker cannot read the show', () => {
    renderModal({ success: false, code: 'not_listed' })
    expect(screen.getByText('Matze')).toBeTruthy()
    expect(screen.getByText(/677 episodes/)).toBeTruthy()
    expect(screen.getByText(/could not be loaded/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Open podcast/ })).toBeNull()
  })

  it('says Following for a show already followed', () => {
    renderModal(preview, { followed: new Set([feedKey(show.url)]) })
    expect(screen.getByText('Following')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Follow/ })).toBeNull()
  })
})
