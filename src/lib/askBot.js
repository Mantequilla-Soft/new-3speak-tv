/**
 * Speaky AI (was Ask 3Speak), the chat bot (checker routes/askBot.js): short questions about
 * 3Speak, Hive and Magi, answered by Claude with the 3Speak MCP tools.
 *
 * GET  /ask-bot/status  whether the bot is on (the button only shows then).
 * POST /ask-bot/chat    signed-in only (the session vouch), answers as
 *                       server-sent events: { text } pieces, { offTopic },
 *                       { cut }, { error }, then { done, left }.
 *
 * makeAskBotHandler() is the deep-chat `connect.handler`: it sends the turns
 * deep-chat gives it and streams the answer back through its signals.
 */
import { useQuery } from '@tanstack/react-query';
import { CHECKER_URL } from '../utils/config';
import { sessionVouch } from './podcastProgress';

const BASE = `${CHECKER_URL}/ask-bot`;

/** Opens the bot's window from elsewhere (the simple layout's menu). */
export const OPEN_ASK_BOT_EVENT = '3speak:open-ask-bot';

export async function fetchAskBotStatus() {
  const res = await fetch(`${BASE}/status`);
  if (!res.ok) return { enabled: false };
  return res.json();
}

export function useAskBotStatus() {
  return useQuery({
    queryKey: ['ask-bot', 'status'],
    queryFn: fetchAskBotStatus,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
}

/**
 * The conversation is kept on this device, per account, so a reload or closing
 * the window does not lose it, and cleared CHAT_TTL_HOURS after its last
 * message (the note under the chat says so). Nothing is kept on the server.
 */
export const CHAT_TTL_HOURS = 24;
const CHAT_KEY = 'askBot.chats';
const CHAT_MAX = 30;
const chatTtl = () => CHAT_TTL_HOURS * 3600 * 1000;

function readAllChats(now) {
  let all;
  try { all = JSON.parse(localStorage.getItem(CHAT_KEY) || '{}') || {}; } catch { all = {}; }
  const live = {};
  for (const [who, chat] of Object.entries(all)) {
    if (chat && Array.isArray(chat.messages) && now - Number(chat.at) < chatTtl()) live[who] = chat;
  }
  return live;
}

/** This account's messages ({ role, text }, oldest first); [] once timed out. */
export function loadChat(user, now = Date.now()) {
  return user ? [...(readAllChats(now)[user]?.messages || [])] : [];
}

/** Adds one message to this account's chat and drops the timed-out chats. */
export function saveChatMessage(user, message, now = Date.now()) {
  if (!user) return;
  const all = readAllChats(now);
  const messages = [...(all[user]?.messages || []), message].slice(-CHAT_MAX);
  all[user] = { at: now, messages };
  try { localStorage.setItem(CHAT_KEY, JSON.stringify(all)); } catch { /* private mode, full */ }
}

/** deep-chat's turns ({ role: 'user' | 'ai', text }) as the checker takes them. */
export const toTurns = (messages = []) => messages
  .filter((m) => m && typeof m.text === 'string' && m.text.trim())
  .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

/** The data: lines of a server-sent event stream, parsed; the unfinished rest stays in `buffer`. */
export function readEvents(buffer) {
  const parts = buffer.split('\n\n');
  const rest = parts.pop();
  const out = [];
  for (const part of parts) {
    const line = part.split('\n').find((l) => l.startsWith('data: '));
    if (!line) continue;
    try { out.push(JSON.parse(line.slice(6))); } catch { /* not ours */ }
  }
  return { events: out, rest };
}

const ERROR_KEYS = {
  daily_limit: 'askBot.dailyLimit',
  too_long: 'askBot.tooLong',
  busy: 'askBot.busy',
  rate_limited: 'askBot.rateLimited',
  sign_in: 'askBot.sessionFailed',
  off: 'askBot.failed',
};

// The links people are sent to for help, by name: they show as buttons in the
// chat (AskBotChat.jsx styles them), not as long addresses.
const NAMED_LINKS = [
  [/^https?:\/\/(www\.)?(discord\.com\/invite|discord\.gg)\//i, 'Discord'],
  [/^https?:\/\/(www\.)?t\.me\//i, 'Telegram'],
  [/^https?:\/\/(www\.)?(x|twitter)\.com\//i, 'X'],
];
// An address, with what may stand right before it: `](`, `[` or `<` (then it
// is already a markdown link and stays), or an opening bracket (then "(url)"
// becomes the link alone). Sentence punctuation after it is left out.
const URL_RE = /(\]\(|\[|<)?(\()?(https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'"*_])(\))?/g;

/** "Ask the team" (AskBotChat.jsx hands the chat to the team's SnapieChat group). */
export const TEAM_HREF = '#speaky-team';
// Help places that show as buttons under the answer (owner 2026-12-07), not in the text.
const BUTTON_NAMES = new Set(['Discord', 'Telegram']);
// The official places, for an answer that names them without a link (the model
// often leaves the link out in a follow-up).
const HELP_URLS = { Discord: 'https://discord.com/invite/NSFS2VGj83', Telegram: 'https://t.me/threespeak' };
const nameOf = (url) => NAMED_LINKS.find(([re]) => re.test(url))?.[1] || null;

/**
 * deep-chat's markdown has no linkify, so a bare address in an answer would
 * show as plain text. Turns each one into a markdown link, named for the help
 * links (Discord, Telegram, X), else showing the address itself; "Discord
 * (https://…)" becomes just the Discord link.
 *
 * With `buttons` (a Map), Discord and Telegram links stay in the text as their
 * plain name and go into `buttons` (name → address) instead, for the button row.
 */
export function linkifyAnswer(text, buttons = null) {
  const asButton = (name, url) => {
    if (!buttons || !BUTTON_NAMES.has(name)) return false;
    if (!buttons.has(name)) buttons.set(name, url);
    return true;
  };
  const words = String(text || '')
    // [Join our Discord](https://discord…): the words stay, the link goes to the row.
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (all, label, url) => (asButton(nameOf(url), url) ? label : all))
    // "Discord (https://discord…)": the name stays, once.
    .replace(/\b(Discord|Telegram)\s*\((https?:\/\/[^\s)]+)\)/g, (all, name, url) => (nameOf(url) === name && asButton(name, url) ? name : all));
  const linked = words.replace(URL_RE, (all, inLink, open, url, close) => {
    if (inLink) return all;
    const named = nameOf(url);
    if (named && asButton(named, url)) return open && close ? named : `${open || ''}${named}${close || ''}`;
    const link = `[${named || url.replace(/^https?:\/\//, '')}](${url})`;
    if (open && close) return link;
    return `${open || ''}${link}${close || ''}`;
  });
  return linked.replace(/\b(Discord|Telegram|X) \[\1\]\(/g, '[$1](');
}

/**
 * linkifyAnswer for an answer that arrives in pieces: an address is only whole
 * once a space follows it, so the last word waits for the next piece (or the
 * end). `push(piece)` hands on what is ready, `flush()` the rest, `end()` the
 * rest and then the button row: Discord and Telegram if the answer named them
 * (linked or not), and "Ask the team" with them.
 */
export function makeLinkifier(out, { teamLabel = '' } = {}) {
  let held = '';
  const buttons = new Map();
  const send = (text) => {
    const linked = linkifyAnswer(text, buttons);
    for (const [, name] of linked.matchAll(/\b(Discord|Telegram)\b/g)) {
      if (!buttons.has(name)) buttons.set(name, HELP_URLS[name]);
    }
    out(linked);
  };
  return {
    push(piece) {
      held += piece;
      let cut = Math.max(held.lastIndexOf(' '), held.lastIndexOf('\n')) + 1;
      const ready = held.slice(0, cut);
      // "Discord (https://…)" is matched only if the name and its link go out
      // together, so a name at the end waits for what follows it; so does a
      // markdown link whose words are not closed yet.
      const name = ready.search(/\b(Discord|Telegram|X)\s+$/);
      if (name >= 0) cut = name;
      const bracket = ready.lastIndexOf('[');
      if (bracket >= 0 && ready.indexOf(']', bracket) < 0) cut = Math.min(cut, bracket);
      if (cut <= 0) return;
      send(held.slice(0, cut));
      held = held.slice(cut);
    },
    flush() {
      if (held) send(held);
      held = '';
    },
    end() {
      this.flush();
      const row = [...buttons].map(([name, url]) => `[${name}](${url})`);
      if (row.length && teamLabel) row.push(`[${teamLabel}](${TEAM_HREF})`);
      if (row.length) out(`\n\n${row.join(' ')}`);
      buttons.clear();
    },
  };
}

/**
 * The deep-chat handler for `user`. `onLeft(n)` hears how many questions are
 * left today after each answer, `onAnswer(text)` the whole answer as shown
 * (deep-chat's own onMessage never reports a streamed answer, so it is kept
 * from here).
 */
export function makeAskBotHandler({ user, t, maxChars, dailyLimit, onLeft = () => {}, onAnswer = () => {} }) {
  return async (body, signals) => {
    const controller = new AbortController();
    signals.stopClicked.listener = () => controller.abort();
    let shown = '';
    const say = (text) => { shown += text; signals.onResponse({ text }); };
    const keep = () => { if (shown.trim()) onAnswer(shown); };
    const answer = makeLinkifier(say, { teamLabel: t('askBot.teamButton') });
    try {
      const vouch = await sessionVouch(user);
      if (!vouch) { signals.onResponse({ error: t('askBot.sessionFailed') }); return; }
      const res = await fetch(`${BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...vouch, messages: toTurns(body?.messages) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        // A free account at its limit hears that 3Speak Pro gets more questions a day.
        const upsell = data.error === 'daily_limit' && data.pro === false && data.proLimit > (data.limit || 0);
        const key = upsell ? 'askBot.dailyLimitFree' : (ERROR_KEYS[data.error] || 'askBot.failed');
        const count = data.error === 'too_long' ? maxChars : (data.limit || dailyLimit);
        signals.onResponse({ error: t(key, { count, pro: data.proLimit }) });
        return;
      }
      signals.onOpen();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const { events, rest } = readEvents(buffer + decoder.decode(value, { stream: true }));
        buffer = rest;
        for (const ev of events) {
          if (ev.text) { answer.push(ev.text); continue; }
          answer.flush();
          if (ev.offTopic) say(t('askBot.offTopic'));
          else if (ev.cut) say(` … _${t('askBot.cut')}_`);
          else if (ev.error) say(t('askBot.failed'));
          else if (ev.done && typeof ev.left === 'number') onLeft(ev.left);
        }
      }
      answer.end();
      keep();
      signals.onClose();
    } catch (err) {
      if (err?.name === 'AbortError') { keep(); signals.onClose(); return; }
      signals.onResponse({ error: t('askBot.failed') });
    }
  };
}
