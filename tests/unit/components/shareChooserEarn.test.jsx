// Share & earn in the share sheet (components/Chat/ShareChooserModal): with a
// personal link (&s=) it splits what earns (your link: apps, QR, Copy link) from
// what does not (Reblog, For a Hive post: Hive shows those as an embed), and the
// Embed tab says embedded views do not count. A plain link keeps the usual sheet.
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

vi.mock('../../../src/hooks/useReblog', () => ({ default: () => ({ canReblog: true, label: 'Reblog', press: () => {} }) }))
vi.mock('../../../src/components/modal/usePostThumb', () => ({ default: () => ({}) }))
vi.mock('../../../src/hive-api/api', () => ({ getFollowers: async () => ({ follower_count: 0 }) }))
vi.mock('../../../src/hive-api/aioha', () => ({ isLoggedIn: () => false, getOperationUser: () => null }))
vi.mock('../../../src/context/ChatContext', () => ({ useChat: () => ({ setShareDraft: () => {} }) }))
vi.mock('../../../src/hooks/useOpenChat', () => ({ useOpenChat: () => () => {} }))

const { default: ShareChooserModal } = await import('../../../src/components/Chat/ShareChooserModal.jsx')

const POST = { author: 'badadib', permlink: 'test' }
const sheet = (url) => renderWithProviders(
  <ShareChooserModal open url={url} title="Test" embed={POST} hivePost={POST} onClose={() => {}} />,
)

describe('share sheet with a Share & earn link', () => {
  it('puts the apps under "Earns with your link" and Reblog, For a Hive post under "Does not earn"', () => {
    sheet('https://3speak.tv/watch?v=badadib/test&s=fan')
    const earns = screen.getByRole('region', { name: 'Earns with your link' })
    const not = screen.getByRole('region', { name: 'Does not earn' })
    expect(within(earns).getByRole('button', { name: 'X' })).toBeTruthy()
    expect(within(earns).queryByRole('button', { name: /Reblog/ })).toBeNull()
    expect(within(not).getByRole('button', { name: /Reblog/ })).toBeTruthy()
    expect(within(not).getByRole('button', { name: /For a Hive post/ })).toBeTruthy()
    expect(within(not).getByText(/embedded views do not count/)).toBeTruthy()
  })

  it('the Embed tab says embedded views do not count', async () => {
    const { user } = sheet('https://3speak.tv/watch?v=badadib/test&s=fan')
    await user.click(screen.getByRole('tab', { name: 'Embed' }))
    expect(screen.getByRole('note')).toHaveTextContent('Embedded views do not count for Share & earn.')
  })

  it('a plain link keeps the usual sheet, without the earn groups', async () => {
    const { user } = sheet('https://3speak.tv/watch?v=badadib/test')
    expect(screen.queryByRole('region', { name: 'Earns with your link' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Does not earn' })).toBeNull()
    expect(screen.getByRole('button', { name: /Reblog/ })).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Embed' }))
    expect(screen.queryByRole('note')).toBeNull()
  })
})
