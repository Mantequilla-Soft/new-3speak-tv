// @vitest-environment jsdom
// The Speaky AI button: only for a signed-in Hive account (owner 2026-12-07),
// only on the home page (owner 2026-12-06), only while the checker has the bot
// on, and not while the mini player holds the corner.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithProviders } from './_render.jsx'

const bot = vi.hoisted(() => ({ status: { enabled: true, maxChars: 300, dailyLimit: 10 } }))
vi.mock('../../../src/lib/askBot', () => ({ CHAT_TTL_HOURS: 24, OPEN_ASK_BOT_EVENT: '3speak:open-ask-bot', useAskBotStatus: () => ({ data: bot.status }) }))

const { default: AskBot } = await import('../../../src/components/AskBot/AskBot.jsx')
const { useAppStore } = await import('../../../src/lib/store')

const button = () => screen.queryByRole('button', { name: 'Ask Speaky AI a question' })

beforeEach(() => {
  bot.status = { enabled: true, maxChars: 300, dailyLimit: 10 }
  useAppStore.setState({ miniPlayer: null, user: 'badadib' })
})

describe('the Speaky AI button', () => {
  it('shows on the home page', async () => {
    renderWithProviders(<AskBot />, { route: '/' })
    await waitFor(() => expect(button()).not.toBeNull())
  })

  it('is not there signed out, or for a warm-up account (no Hive name yet)', () => {
    useAppStore.setState({ user: null })
    renderWithProviders(<AskBot />, { route: '/' })
    expect(button()).toBeNull()
  })

  it.each(['/trending', '/new', '/@alice', '/watch?v=alice/x', '/shorts'])('is not on %s', (route) => {
    renderWithProviders(<AskBot />, { route })
    expect(button()).toBeNull()
  })

  it('is not there while the bot is off, or while the mini player is up', () => {
    bot.status = { enabled: false }
    const { unmount } = renderWithProviders(<AskBot />, { route: '/' })
    expect(button()).toBeNull()
    unmount()
    bot.status = { enabled: true }
    useAppStore.setState({ miniPlayer: { id: 'x' } })
    renderWithProviders(<AskBot />, { route: '/' })
    expect(button()).toBeNull()
  })
})
