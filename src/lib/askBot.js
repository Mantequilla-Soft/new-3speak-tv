/**
 * Ask 3Speak, the chat bot (checker routes/askBot.js): short questions about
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

/**
 * The deep-chat handler for `user`. `onLeft(n)` hears how many questions are
 * left today after each answer.
 */
export function makeAskBotHandler({ user, t, maxChars, dailyLimit, onLeft = () => {} }) {
  return async (body, signals) => {
    const controller = new AbortController();
    signals.stopClicked.listener = () => controller.abort();
    const say = (text) => signals.onResponse({ text });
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
          if (ev.text) say(ev.text);
          else if (ev.offTopic) say(t('askBot.offTopic'));
          else if (ev.cut) say(` … _${t('askBot.cut')}_`);
          else if (ev.error) say(t('askBot.failed'));
          else if (ev.done && typeof ev.left === 'number') onLeft(ev.left);
        }
      }
      signals.onClose();
    } catch (err) {
      if (err?.name === 'AbortError') { signals.onClose(); return; }
      signals.onResponse({ error: t('askBot.failed') });
    }
  };
}
