// "Ask the team" (src/lib/askBotTeam.js): the whole Speaky AI chat goes to the
// account's private SnapieChat group with the team, made once and reused.
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../../src/lib/podcastProgress', () => ({ sessionVouch: async () => null }))
vi.mock('../../../src/utils/config', () => ({ CHECKER_URL: 'https://checker.test' }))
const { TEAM, teamGroupName, transcriptMessages, findTeamGroup, handToTeam } = await import('../../../src/lib/askBotTeam.js')

const texts = { header: 'My chat:', me: 'Me', bot: 'Speaky AI', description: 'Questions' }

describe('transcriptMessages', () => {
  it('writes each turn with who said it, links as text, the team button left out', () => {
    const out = transcriptMessages([
      { role: 'user', text: 'who can help?' },
      { role: 'ai', text: 'Try [Discord](https://discord.com/invite/x).\n\n[Ask the team](#speaky-team)' },
    ], texts)
    expect(out).toEqual(['My chat:\n\nMe: who can help?\n\nSpeaky AI: Try Discord (https://discord.com/invite/x).'])
  })

  it('packs the turns into messages under the chat\'s 2000-character cap', () => {
    const long = (n) => ({ role: 'ai', text: 'x'.repeat(n) })
    const out = transcriptMessages([long(1000), long(1000), long(1000), long(2500)], texts)
    expect(out.every((m) => m.length <= 2000)).toBe(true)
    expect(out.join('').replace(/[^x]/g, '').length).toBe(5500)
  })
})

describe('findTeamGroup', () => {
  const full = { _id: 'g1', name: teamGroupName('alice'), members: ['alice', ...TEAM] }
  it('finds the account\'s group with the whole team in it', () => {
    expect(findTeamGroup([{ _id: 'x', name: 'other' }, full], 'alice')).toBe(full)
  })
  it('skips a look-alike group without the whole team', () => {
    expect(findTeamGroup([{ ...full, members: ['alice', 'meno', 'mallory'] }], 'alice')).toBe(null)
  })
  it('a team member asking is in the group without being listed twice', () => {
    const own = { _id: 'g2', name: teamGroupName('tibfox'), members: ['meno', 'stevenson7', 'tibfox'] }
    expect(findTeamGroup([own], 'tibfox')).toBe(own)
  })
})

describe('handToTeam', () => {
  const chat = [{ role: 'user', text: 'hi' }, { role: 'ai', text: 'hello' }]
  const client = (groups) => ({ getGroups: vi.fn(async () => groups), sendMessage: vi.fn(async () => ({})) })

  it('makes the group the first time, with the team, and posts the chat there', async () => {
    const c = client([])
    const createPrivateRoom = vi.fn(async (opts) => ({ _id: 'new', type: 'group', name: opts.name }))
    const group = await handToTeam({ client: c, createPrivateRoom, user: 'Alice', messages: chat, texts })
    expect(createPrivateRoom).toHaveBeenCalledWith({ name: '3Speak team · @alice', description: 'Questions', members: TEAM })
    expect(c.sendMessage).toHaveBeenCalledWith('new', 'group', 'My chat:\n\nMe: hi\n\nSpeaky AI: hello')
    expect(group._id).toBe('new')
  })

  it('reuses the group after that, and leaves the asking team member out of the invite', async () => {
    const c = client([{ _id: 'g1', name: teamGroupName('alice'), members: ['alice', ...TEAM] }])
    const createPrivateRoom = vi.fn()
    const group = await handToTeam({ client: c, createPrivateRoom, user: 'alice', messages: chat, texts })
    expect(createPrivateRoom).not.toHaveBeenCalled()
    expect(group).toMatchObject({ _id: 'g1', type: 'group' })

    const create = vi.fn(async (opts) => ({ _id: 'n2', ...opts }))
    await handToTeam({ client: client([]), createPrivateRoom: create, user: 'tibfox', messages: chat, texts })
    expect(create.mock.calls[0][0].members).toEqual(['meno', 'stevenson7'])
  })
})
