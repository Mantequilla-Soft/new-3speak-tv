// @vitest-environment jsdom
// Voting on a live stream (components/openpods/StreamVoteButton): a stream the
// host announced on Hive gets the watch page's vote (sign-in gate, the vote
// dialog, the count); an unannounced one (or a 3Speak-only post) shows nothing.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import i18n from '../../../src/i18n'

const m = vi.hoisted(() => ({
  store: { user: 'badadib', authenticated: true },
  loggedIn: true,
  content: { active_votes: [{ voter: 'someone' }, { voter: 'other' }] },
  toastInfo: vi.fn(),
}))
vi.mock('../../../src/lib/store', () => ({
  useAppStore: (sel) => (sel ? sel(m.store) : m.store),
}))
vi.mock('../../../src/hive-api/aioha', () => ({ isLoggedIn: () => m.loggedIn }))
vi.mock('../../../src/utils/hiveUtils', () => ({ getUersContent: vi.fn(async () => m.content) }))
vi.mock('../../../src/utils/toast', () => ({ toastIn: () => ({ info: m.toastInfo, error: vi.fn(), success: vi.fn() }) }))
vi.mock('../../../src/components/tooltip/CommentVoteTooltip', () => ({
  default: ({ showTooltip, author, permlink, onVoteSuccess }) => (showTooltip
    ? <div data-testid="vote-dialog" data-post={`${author}/${permlink}`}><button type="button" onClick={() => onVoteSuccess(author, permlink, true)}>cast</button></div>
    : null),
}))

const { getUersContent } = await import('../../../src/utils/hiveUtils')
const { default: StreamVoteButton } = await import('../../../src/components/openpods/StreamVoteButton.jsx')

const post = { title: 'Live now', created_at: '2026-12-09T10:00:00', stats: { num_votes: 2, total_hive_reward: 0 } }

describe('StreamVoteButton', () => {
  beforeEach(async () => {
    m.store = { user: 'badadib', authenticated: true }
    m.loggedIn = true
    m.content = { active_votes: [{ voter: 'someone' }, { voter: 'other' }] }
    m.toastInfo.mockClear()
    await i18n.changeLanguage('en')
  })

  it('no Hive post: draws nothing, on the dock and the rail', () => {
    const { container } = render(<><StreamVoteButton author="host1" permlink="room1" post={null} /><StreamVoteButton variant="rail" author="host1" permlink="room1" post={null} /></>)
    expect(container).toBeEmptyDOMElement()
  })

  it('a 3Speak-only (off-chain) post: draws nothing', () => {
    const { container } = render(<StreamVoteButton author="host1" permlink="room1" post={{ ...post, _incubation: true }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('dock: announced stream shows the count and opens the vote dialog on its post', async () => {
    render(<StreamVoteButton author="host1" permlink="room1" post={post} />)
    const tile = screen.getByRole('button', { name: 'Vote on this video' })
    expect(tile).toHaveTextContent('2')
    await waitFor(() => expect(getUersContent).toHaveBeenCalledWith('host1', 'room1'))
    await Promise.resolve()
    fireEvent.click(tile)
    expect(screen.getByTestId('vote-dialog')).toHaveAttribute('data-post', 'host1/room1')
    fireEvent.click(screen.getByText('cast'))
    await waitFor(() => expect(tile).toHaveTextContent('3'))
    expect(tile).toHaveAttribute('aria-pressed', 'true')
  })

  it('rail: marks a vote the viewer already cast', async () => {
    m.content = { active_votes: [{ voter: 'badadib' }] }
    render(<StreamVoteButton variant="rail" author="host1" permlink="room1" post={post} />)
    const item = screen.getByRole('button', { name: 'Vote on this video' })
    await waitFor(() => expect(item).toHaveAttribute('aria-pressed', 'true'))
    expect(item).toHaveTextContent('1')
  })

  it('signed out: asks to sign in instead of opening the dialog', () => {
    m.store = { user: null, authenticated: false }
    m.loggedIn = false
    render(<StreamVoteButton variant="rail" author="host1" permlink="room1" post={post} />)
    fireEvent.click(screen.getByRole('button', { name: 'Vote on this video' }))
    expect(m.toastInfo).toHaveBeenCalledWith('Sign in to vote')
    expect(screen.queryByTestId('vote-dialog')).not.toBeInTheDocument()
  })

  it('the host on their own stream cannot vote for it', () => {
    m.store = { user: 'host1', authenticated: true }
    render(<StreamVoteButton author="host1" permlink="room1" post={post} />)
    const tile = screen.getByRole('button', { name: 'Vote on this video' })
    expect(tile).toBeDisabled()
    expect(screen.queryByTestId('vote-dialog')).not.toBeInTheDocument()
  })
})
