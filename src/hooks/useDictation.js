import { useCallback, useEffect, useRef, useState } from 'react';
import { pickMimeType, transcribePiece } from '../utils/dictation';

// Shorter than this is a mis-tap
const MIN_PIECE_MS = 600;

/**
 * Records the microphone and hands over what was said, piece by piece.
 *
 * state: 'idle' | 'starting' (the browser is asking for the microphone) |
 * 'recording' | 'writing' (the mic is off, words are on the way).
 * onText(text, lang) gets every piece in the order it was spoken; onError(code)
 * ('mic', 'signin', 'limit', 'failed') is called once per recording.
 * `pieceMs`: how long a piece is, so how soon words show up while talking.
 */
export default function useDictation({ user, lang, pieceMs = 45000, onText, onError }) {
  const [state, setState] = useState('idle');
  const cb = useRef({});
  cb.current = { onText, onError };
  // The recording in progress or being written out: { user, lang, abort, stream,
  // recorder, timer, pending, queue, failed, ended, flushing }
  const session = useRef(null);

  const micOff = (s) => {
    clearInterval(s.timer);
    s.stream?.getTracks().forEach((track) => track.stop());
  };

  // Done once nothing is left to write AND the last recorder has handed over its
  // piece: a browser's recorder says so (onstop) a moment after stop(), and a
  // session closed before that would leave the microphone on.
  const settle = useCallback((s) => {
    if (session.current !== s || !s.ended || s.pending || s.flushing) return;
    session.current = null;
    setState('idle');
  }, []);

  const fail = useCallback((s, code) => {
    if (session.current !== s || s.failed) return;
    s.failed = true;
    cb.current.onError?.(code);
  }, []);

  const stop = useCallback(() => {
    const s = session.current;
    if (!s || s.ended) return;
    s.ended = true;
    const rec = s.recorder;
    if (rec && rec.state !== 'inactive') {
      setState('writing');
      s.flushing = true;
      rec.stop(); // its onstop sends the last piece and turns the mic off
    } else {
      micOff(s);
      settle(s);
    }
  }, [settle]);

  /** Throws everything away: the page or the account changed. */
  const drop = useCallback(() => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    s.ended = true;
    s.abort.abort();
    if (s.recorder && s.recorder.state !== 'inactive') s.recorder.stop();
    micOff(s);
    setState('idle');
  }, []);

  const send = useCallback((s, blob) => {
    s.pending++;
    // Pieces are written out side by side, but land in the order they were said
    const job = transcribePiece(blob, { user: s.user, lang: s.lang, signal: s.abort.signal });
    job.catch(() => {});
    s.queue = s.queue.then(async () => {
      try {
        const text = await job;
        if (session.current === s && text) cb.current.onText(text, s.lang);
      } catch (err) {
        fail(s, ['signin', 'limit'].includes(err?.code) ? err.code : 'failed');
        // Going on recording would only lose more words
        if (session.current === s) stop();
      } finally {
        s.pending--;
        settle(s);
      }
    });
  }, [fail, settle, stop]);

  // A new recorder for every piece: only the first chunk of a recording has the
  // file header, so later chunks cannot be read on their own.
  const record = useCallback((s) => {
    try {
      const mimeType = pickMimeType();
      const rec = new MediaRecorder(s.stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      const startedAt = Date.now();
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        if (session.current !== s) return;
        if (chunks.length && Date.now() - startedAt >= MIN_PIECE_MS) send(s, new Blob(chunks, { type: rec.mimeType }));
        if (s.recorder !== rec) return; // the next piece took over
        // Stopped by the writer, or by itself (microphone unplugged)
        s.ended = true;
        s.flushing = false;
        micOff(s);
        if (s.pending) setState('writing');
        settle(s);
      };
      s.recorder = rec;
      rec.start();
    } catch {
      fail(s, 'mic');
      s.ended = true;
      micOff(s);
      if (s.pending) setState('writing');
      settle(s);
    }
  }, [fail, send, settle]);

  const start = useCallback(async () => {
    if (session.current || !user || !lang) return;
    const s = { user, lang, abort: new AbortController(), pending: 0, queue: Promise.resolve(), failed: false, ended: false };
    session.current = s;
    setState('starting');
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      fail(s, 'mic');
      s.ended = true;
      settle(s);
      return;
    }
    // Left the page (or stopped) while the browser was asking for the microphone
    if (session.current !== s || s.ended) { micOff(s); return; }
    setState('recording');
    record(s);
    if (s.ended) return;
    s.timer = setInterval(() => {
      if (s.ended) return; // stopped, the last recorder is handing over its piece
      const previous = s.recorder;
      record(s);
      if (previous.state !== 'inactive') previous.stop();
    }, pieceMs);
  }, [user, lang, pieceMs, record, fail, settle]);

  useEffect(() => drop, [user, drop]);

  return { state, start, stop };
}
