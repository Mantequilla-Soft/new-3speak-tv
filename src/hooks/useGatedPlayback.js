import { useEffect, useState } from 'react';
import { establishWalletSession, syncWalletSession } from '../hive-api/aioha';

const GATE_URL = import.meta.env.VITE_GATE_URL || 'https://gate.3speak.tv';

/**
 * 🔐 Resolves playback for a supporters-only (gated) video.
 *
 * Signed-out viewers ask too: after a video's early access ends the gate hands
 * them a session as well (the segments stay encrypted), so never skip the call.
 *
 * Gated videos are AES-128 encrypted on IPFS. The gate decides whether this
 * viewer may watch, and if so returns a manifest URL whose key requests carry a
 * short-lived session token. Segments still stream straight from the CDN, so
 * this call is a few hundred bytes, once, before playback starts.
 *
 * The credentials matter: entitlement is read from the viewer's
 * `threespeak_wsession` cookie, so the request must be made with
 * `credentials: 'include'` or every viewer looks anonymous.
 *
 * States:
 *   idle      not a gated video, play normally
 *   loading   asking the gate
 *   entitled  play `manifestUrl`
 *   locked    show the paywall, optionally playing `previewUrl`
 *   error     gate unreachable — treated as locked, never as open
 *
 * @param {string|null} videoId  gate's id for the asset (the embed permlink)
 * @param {boolean} isGated      whether the post is marked supporters-only
 */
export function useGatedPlayback(videoId, isGated) {
  const [state, setState] = useState(() => (isGated && videoId ? 'loading' : 'idle'));
  const [manifestUrl, setManifestUrl] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [creator, setCreator] = useState(null);
  // From the 402: whose membership opens it (join: true), and when it opens up for
  // everyone (early access, ISO while still ahead).
  const [lock, setLock] = useState({ channel: null, join: false, publicAt: null });
  // Bumped by retry() (after joining or unlocking) to ask the gate again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isGated || !videoId) {
      setState('idle');
      setManifestUrl(null);
      setPreviewUrl(null);
      setLock({ channel: null, join: false, publicAt: null });
      return undefined;
    }

    let cancelled = false;
    setState('loading');

    (async () => {
      try {
        const askGate = () => fetch(`${GATE_URL}/v1/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Entitlement is decided from the wallet-session cookie.
          credentials: 'include',
          body: JSON.stringify({ videoId }),
        });

        // Make sure the session cookie names the account that is signed in now,
        // before asking who is entitled. It outlives an account switch, and the
        // gate believes it over the page.
        await syncWalletSession().catch(() => false);
        if (cancelled) return;

        let resp = await askGate();

        // "anonymous" means the gate saw no session cookie, not that the viewer
        // is unentitled. That happens whenever the login completed somewhere
        // that did not mint one — a HiveSigner redirect callback, or a session
        // predating this being established at login. Mint one and ask again,
        // once, so an entitled viewer is not shown a paywall over a bookkeeping
        // gap. Any other 402 is a real answer and is left alone.
        if (resp.status === 402) {
          const peek = await resp.clone().json().catch(() => ({}));
          if (peek?.reason === 'anonymous') {
            const established = await establishWalletSession().catch(() => false);
            if (cancelled) return;
            if (established) resp = await askGate();
          }
        }

        if (cancelled) return;

        // 402 is the paywall: a price, not a prohibition. The body carries the
        // preview so the page has something to play behind the lock.
        if (resp.status === 402) {
          const data = await resp.json().catch(() => ({}));
          if (cancelled) return;
          setPreviewUrl(data.previewUrl || null);
          setCreator(data.creator || null);
          setLock({
            channel: data.channel || data.creator || null,
            join: data.join === true,
            publicAt: data.publicAt || null,
          });
          setState('locked');
          return;
        }

        if (!resp.ok) throw new Error(`gate returned ${resp.status}`);

        const data = await resp.json();
        if (cancelled) return;

        if (data.entitled && data.manifestUrl) {
          setManifestUrl(data.manifestUrl);
          setState('entitled');
        } else {
          setState('locked');
        }
      } catch (err) {
        if (cancelled) return;
        // Fail closed, matching the gate itself: if we cannot confirm access we
        // show the paywall rather than an error the viewer cannot act on.
        console.warn('[gated] session lookup failed:', err?.message || err);
        setState('error');
      }
    })();

    return () => { cancelled = true; };
  }, [videoId, isGated, attempt]);

  return {
    state,
    manifestUrl,
    previewUrl,
    creator,
    channel: lock.channel,
    join: lock.join,
    publicAt: lock.publicAt,
    retry: () => setAttempt((n) => n + 1),
    isLocked: state === 'locked' || state === 'error',
    isEntitled: state === 'entitled',
  };
}

export default useGatedPlayback;
