/**
 * "Ask the team" (owner 2026-12-07): the whole Speaky AI chat goes to the 3Speak
 * team in SnapieChat. Each account gets one private group with the team
 * ("3Speak team · @user"), made on first use and reused after, and the chat is
 * posted there by the user's own chat session. The team answers in that group,
 * so the reply comes back as an ordinary chat message (unread badge, push).
 */
import { TEAM_HREF } from './askBot';

export const TEAM = ['meno', 'stevenson7', 'tibfox'];

// SnapieChat refuses a message over 2000 characters (snapie-io lib/chat/messages.ts).
const MAX_MESSAGE = 1900;

export const teamGroupName = (user) => `3Speak team · @${user}`;

const clean = (who) => String(who || '').trim().replace(/^@/, '').toLowerCase();

/**
 * The bot chat as plain text for the group, packed into as few messages as fit
 * under the chat's size cap: the header first, then each turn as "Me: …" or
 * "Speaky AI: …". Markdown links become "label (address)", the "Ask the team"
 * button drops out.
 */
export function transcriptMessages(messages, { header, me, bot }) {
  const turns = (messages || [])
    .map((m) => {
      const text = String(m?.text || '')
        .replace(new RegExp(`\\s*\\[[^\\]]*\\]\\(${TEAM_HREF}\\)`, 'g'), '')
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
        .trim();
      return text ? `${m.role === 'user' ? me : bot}: ${text}` : '';
    })
    .filter(Boolean);

  const out = [];
  let current = header;
  for (const turn of turns) {
    if (`${current}\n\n${turn}`.length <= MAX_MESSAGE) { current = `${current}\n\n${turn}`; continue; }
    out.push(current);
    // One turn over the cap on its own (an answer is at most 1200, so rare): cut it up.
    let rest = turn;
    while (rest.length > MAX_MESSAGE) { out.push(rest.slice(0, MAX_MESSAGE)); rest = rest.slice(MAX_MESSAGE); }
    current = rest;
  }
  if (current) out.push(current);
  return out;
}

/**
 * This account's team group if it has one: the right name, and the whole team
 * in it (a look-alike group someone else made and added the user to is not it).
 */
export function findTeamGroup(groups, user) {
  const name = teamGroupName(user);
  return (groups || []).find((g) => g?.name === name
    && TEAM.every((m) => m === clean(user) || (g.members || []).map(clean).includes(m))) || null;
}

/**
 * Posts the chat into the account's team group (made first if needed) and
 * returns the group as a conversation to open. `createPrivateRoom` is
 * ChatContext's (it also opens the new group).
 */
export async function handToTeam({ client, createPrivateRoom, user, messages, texts }) {
  const me = clean(user);
  let group = findTeamGroup(await client.getGroups(), me);
  if (group) group = { ...group, type: 'group' };
  else {
    group = await createPrivateRoom({
      name: teamGroupName(me),
      description: texts.description,
      members: TEAM.filter((m) => m !== me),
    });
  }
  for (const text of transcriptMessages(messages, texts)) {
    await client.sendMessage(group._id, 'group', text);
  }
  return group;
}
