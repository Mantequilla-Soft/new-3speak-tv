// Share & earn joins from the share sheet (components/Chat/ShareChooserModal): a
// personal link (&s=) that leaves by copy, Telegram/X or chat joins its pool
// (lib/shareJoined.js), so the Home card stops offering it. A plain link joins nothing.
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hooks/useReblog', () => ({ default: () => ({ canReblog: false }) }))
vi.mock('../../../src/components/modal/usePostThumb', () => ({ default: () => ({}) }))
vi.mock('../../../src/hive-api/api', () => ({ getFollowers: async () => ({ follower_count: 0 }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ isLoggedIn: () => false, getOperationUser: () => null }))
vi.mock('../../../src/context/ChatContext', () => ({ useChat: () => ({ setShareDraft: () => {} }) }))
vi.mock('../../../src/hooks/useOpenChat', () => ({ useOpenChat: () => () => {} }))

const { default: ShareChooserModal } = await import('../../../src/components/Chat/ShareChooserModal.jsx')
const { readShareJoined } = await import('../../../src/lib/shareJoined.js')

const PERSONAL = 'https://3speak.tv/watch?v=badadib/test&s=fan'

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue() }, configurable: true })
})

describe('share sheet joins a Share & earn pool', () => {
  it('copying the personal link joins its pool', async () => {
    const { user } = renderWithProviders(<ShareChooserModal open url={PERSONAL} title="Test" onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: /Copy link/ }))
    expect(readShareJoined('fan')).toEqual(['badadib/test'])
  })

  it('sending it to X joins too', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const { user } = renderWithProviders(<ShareChooserModal open url={PERSONAL} title="Test" onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'X' }))
    expect(open).toHaveBeenCalled()
    expect(readShareJoined('fan')).toEqual(['badadib/test'])
  })

  it('a plain link joins nothing', async () => {
    const { user } = renderWithProviders(
      <ShareChooserModal open url="https://3speak.tv/watch?v=badadib/test" title="Test" onClose={() => {}} />,
    )
    await user.click(screen.getByRole('button', { name: /Copy link/ }))
    expect(localStorage.getItem('3speak_share_joined:fan')).toBeNull()
  })
})
