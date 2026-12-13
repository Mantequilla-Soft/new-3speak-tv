// Dictation: what the writer says, typed into a post field. The microphone is
// recorded in short pieces (hooks/useDictation.js) and each one goes through the
// transcripts' Whisper (utils/transcribe.js), so there is no second speech
// service to run. This file holds the parts without React.

import { EMBED_API_KEY } from './config';
import { modelIdToTag } from './detectLang';
import { speechInfo, transcribe } from './transcribe';

/** One piece, from upload to text. A stuck one must not hold back the rest. */
const PIECE_TIMEOUT_MS = 90 * 1000;
// Whisper can be quiet for a while before the first words of a piece; it says
// "done" when it is, so waiting longer than a file's session does costs nothing.
const IDLE_MS = 20 * 1000;
// Languages written without spaces between words.
const UNSPACED = new Set(['ja', 'zh', 'th']);

export function isDictationSupported() {
  return typeof window !== 'undefined' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
}

export function pickMimeType(Recorder = window.MediaRecorder) {
  return ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => Recorder.isTypeSupported(m)) || '';
}

/**
 * The speech server's tag for a content language ('pt' -> 'pt-BR'), '' when
 * Whisper does not offer it, or null when the server has no Whisper at all (then
 * there is no Dictate button). Whisper only: the live models give no punctuation.
 */
export async function dictationLanguage(code) {
  const whisper = (await speechInfo()).transcribe;
  if (!whisper) return null;
  const offer = whisper.langs || [];
  const tag = modelIdToTag(code);
  return offer.some((l) => modelIdToTag(l) === tag) ? tag : '';
}

// ── Token ───────────────────────────────────────────────────────────────────

const coded = (code) => Object.assign(new Error(code), { code });
let cached = null; // { user, token, exp }

/**
 * A speech token for a signed-in account. Unlike the transcripts' token the
 * server proves the login first and limits each account, so this throws
 * ('signin', 'limit', 'unavailable') instead of carrying on without one. A lapsed
 * wallet session gets one renewal and a retry.
 */
export async function getDictationToken(user) {
  if (cached?.user === user && cached.exp - 30 > Date.now() / 1000) return cached.token;
  const { establishWalletSession, getCurrentProvider, Providers } = await import('../hive-api/aioha');
  const headers = EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {};
  if (getCurrentProvider() === Providers.HiveSigner) {
    const proof = localStorage.getItem('hivesignerToken');
    if (proof) headers.Authorization = `Bearer ${proof}`;
  }
  const go = () => fetch(`/api/stt-token?${new URLSearchParams({ scope: 'dictate', user })}`, {
    credentials: 'include',
    headers,
  });
  let res = await go();
  // For this account: a switch of account leaves the previous one loaded here
  if (res.status === 401 && await establishWalletSession(user).catch(() => false)) res = await go();
  if (res.status === 401) throw coded('signin');
  if (res.status === 429) throw coded('limit');
  const body = res.ok ? await res.json() : null;
  if (!body?.token) throw coded('unavailable');
  cached = { user, token: body.token, exp: body.exp };
  return body.token;
}

/** One recorded piece as text. */
export async function transcribePiece(blob, { user, lang, signal }) {
  const abort = new AbortController();
  const stop = () => abort.abort();
  const timer = setTimeout(stop, PIECE_TIMEOUT_MS);
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  try {
    const sentences = await transcribe(blob, {
      lang, signal: abort.signal, idleMs: IDLE_MS, getToken: () => getDictationToken(user),
    });
    return sentences.join(UNSPACED.has(lang.split('-')[0]) ? '' : ' ').trim();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// ── Text ────────────────────────────────────────────────────────────────────

/** As many whole words of `text` as fit in `room` characters. */
function fitWords(text, room) {
  if (text.length <= room) return text;
  if (room <= 0) return '';
  const cut = text.slice(0, room + 1);
  const space = cut.search(/\s\S*$/);
  // No space at all: a language without them is cut anywhere, a long word is not
  // worth half of it.
  if (space < 0) return /^[\p{L}\p{M}]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(text) ? text.slice(0, room) : '';
  return cut.slice(0, space).trimEnd();
}

/**
 * `piece` put into `value` over the selection, spaced from its neighbours and
 * kept within `max` characters. Returns { text, caret, full }: `full` when some
 * of it did not fit.
 */
export function insertDictated(value, start, end, piece, { max = Infinity, lang = '' } = {}) {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const spaced = !UNSPACED.has(lang.split('-')[0]);
  const lead = spaced && before && !/\s$/.test(before) ? ' ' : '';
  const trail = spaced && after && !/^[\s.,;:!?)]/.test(after) ? ' ' : '';
  const said = fitWords(piece, max - before.length - after.length - lead.length - trail.length);
  if (!said) return { text: value, caret: start, full: !!piece };
  const text = `${before}${lead}${said}${trail}${after}`;
  return { text, caret: text.length - after.length - trail.length, full: said.length < piece.length };
}

/** Test hook: forget the cached token. */
export function resetDictationToken() { cached = null; }
