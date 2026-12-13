// Streaming speech-to-text client for the teleprompter.
//
// Taps the SAME MediaStreamTrack that MediaRecorder is recording (via Web Audio —
// no second getUserMedia, so it can't starve the browser recognizer the way a
// second mic capture does), downsamples it in an AudioWorklet, and streams 16 kHz
// mono Int16 PCM to a self-hosted STT server over a WebSocket. Transcripts come
// back as JSON and are handed to `onTranscript`.
//
// Wire protocol (must match the STT server — see the hand-off plan):
//   connect:  `${url}?lang=<bcp47>&token=<exp.hmac>`
//   client → server:  first a text frame {"type":"start","lang":"en-US"}, then
//                     binary frames of PCM16 mono 16 kHz little-endian
//   server → client:  {"type":"partial"|"final","text":"..."}  and
//                     {"type":"error","message":"..."}
//
// Returns a handle with stop(); tears everything down safely.
import { EMBED_API_KEY } from './config';

// ── Tokens ──────────────────────────────────────────────────────────────────
// A short-lived signed token from our server (which holds the signing secret,
// never the browser). The server asks for a proven login of the account
// (/api/stt-token, STT_TOKEN_LOGIN there), so this sends the signed-in account
// and, for a HiveSigner login, its token. Any number of sockets may use a token
// while it lasts, so one is kept until shortly before it ends.

const kept = new Map(); // `${scope}|${account}` -> { token, exp }

async function signedInAccount() {
  try {
    const { useAppStore } = await import('../lib/store');
    return useAppStore.getState().user || '';
  } catch { return ''; }
}

async function tokenHeaders() {
  const headers = EMBED_API_KEY ? { 'X-API-Key': EMBED_API_KEY } : {};
  try {
    const { getCurrentProvider, Providers } = await import('../hive-api/aioha');
    if (getCurrentProvider() === Providers.HiveSigner) {
      const proof = localStorage.getItem('hivesignerToken');
      if (proof) headers.Authorization = `Bearer ${proof}`;
    }
  } catch { /* cookies only */ }
  return headers;
}

/**
 * A speech token: { token, exp, status }, `status` the server's answer (0 when it
 * could not be reached) and `token` '' unless that is 200.
 *   scope: none (transcripts, teleprompters, captions off Pro), 'live' (stream
 *     captions, Pro only) or 'dictate' (dictation, limited per account).
 *   user: the account (default: the signed-in one).
 *   purpose: which tool asks, for the server's log ('transcript',
 *     'teleprompter', 'captions', 'editor').
 *   renew: on a refused login (401), renew the wallet session for the account
 *     once and ask again. Only right after the person pressed something: it may
 *     ask their wallet to sign.
 */
export async function requestSttToken({ scope = '', user, purpose = '', renew = false } = {}) {
  const account = String((user ?? await signedInAccount()) || '').toLowerCase();
  const key = `${scope}|${account}`;
  const had = kept.get(key);
  if (had && had.exp - 30 > Date.now() / 1000) return { token: had.token, exp: had.exp, status: 200 };

  const q = new URLSearchParams();
  if (scope) q.set('scope', scope);
  if (account) q.set('user', account);
  if (purpose) q.set('for', purpose);
  const query = q.toString();
  const headers = await tokenHeaders();
  const ask = async () => {
    try {
      return await fetch(`/api/stt-token${query ? `?${query}` : ''}`, { credentials: 'include', headers });
    } catch { return null; }
  };
  let res = await ask();
  if (res?.status === 401 && renew && account) {
    const { establishWalletSession } = await import('../hive-api/aioha');
    if (await establishWalletSession(account).catch(() => false)) res = await ask();
  }
  if (!res?.ok) return { token: '', exp: 0, status: res?.status || 0 };
  const body = await res.json().catch(() => null);
  if (!body?.token) return { token: '', exp: 0, status: res.status };
  kept.set(key, { token: body.token, exp: body.exp });
  return { token: body.token, exp: body.exp, status: res.status };
}

/** Test hook: forget the kept tokens. */
export function resetSttTokens() { kept.clear(); }

// The token alone, '' on any failure so a no-auth STT box (local testing) still
// connects; an auth-required box will then close 4401.
export async function getSttToken(opts = {}) {
  try { return (await requestSttToken(opts)).token; } catch { return ''; }
}

// `purpose`: which tool streams, for the token server's log (see requestSttToken).
export function createSttStream({ track, url, lang, onTranscript, onStatus, tokenScope, user, purpose = 'teleprompter' }) {
  let ctx = null;
  let source = null;
  let worklet = null;
  let ws = null;
  let closed = false;

  const status = (s, msg) => { try { onStatus?.(s, msg); } catch { /* ignore */ } };

  (async () => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || !track) { status('error', 'audio unavailable'); return; }
      ctx = new AudioCtx();
      await ctx.audioWorklet.addModule('/stt-downsampler.js');
      if (closed) { try { ctx.close(); } catch { /* ignore */ } return; }

      source = ctx.createMediaStreamSource(new MediaStream([track]));
      worklet = new AudioWorkletNode(ctx, 'stt-downsampler', { processorOptions: { targetRate: 16000 } });

      const token = await getSttToken({ scope: tokenScope, user, purpose });
      if (closed) { try { ctx.close(); } catch { /* ignore */ } return; }
      const wsUrl = new URL(url);
      wsUrl.searchParams.set('lang', lang || 'en-US');
      if (token) wsUrl.searchParams.set('token', token);
      ws = new WebSocket(wsUrl.toString());
      ws.binaryType = 'arraybuffer';
      status('connecting');

      ws.onopen = () => {
        status('connected');
        try { ws.send(JSON.stringify({ type: 'start', lang: lang || 'en-US' })); } catch { /* ignore */ }
      };
      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          // isFinal closes the utterance so the matcher restarts its word count.
          if (msg.type === 'partial' || msg.type === 'final') onTranscript?.(msg.text || '', msg.type === 'final');
          else if (msg.type === 'error') status('error', msg.message || 'server error');
        } catch { /* ignore non-JSON */ }
      };
      ws.onerror = () => status('error', 'connection failed');
      ws.onclose = (ev) => { if (closed) return; status('error', ev && ev.code === 4401 ? 'unauthorized' : 'closed'); };

      worklet.port.onmessage = (e) => {
        if (ws && ws.readyState === 1) { try { ws.send(e.data); } catch { /* ignore */ } }
      };

      source.connect(worklet);
      worklet.connect(ctx.destination); // pulls the graph; the processor emits silence
    } catch (err) {
      status('error', err?.message || 'stt init failed');
    }
  })();

  return {
    stop() {
      closed = true;
      try { ws?.close(); } catch { /* ignore */ }
      try { source?.disconnect(); } catch { /* ignore */ }
      try { worklet?.disconnect(); } catch { /* ignore */ }
      try { ctx?.close(); } catch { /* ignore */ }
    },
  };
}

export default createSttStream;
