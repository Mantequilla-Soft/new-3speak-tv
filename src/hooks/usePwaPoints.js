import { useEffect } from 'react';
import { isStandalone } from '../utils/pwaInstall';
import { pointsAuthHeaders } from '../utils/pointsApi';

/**
 * The once-ever points for using the installed app (checker POST /points/pwa).
 * This is the one award the app claims itself, so the server pays it once per
 * account at most. Only when the app runs installed (display-mode standalone,
 * or navigator.standalone on iOS) and someone is signed in: the session vouch
 * (utils/pointsApi.js, never a wallet popup), then the claim, once per account
 * from this browser. Without a vouch nothing happens; the next load tries again.
 */

const KEY = 'points-pwa:';
const DELAY_MS = 8000;
// A live server without the route (404): ask again after a few days.
const RETRY_MS = 3 * 24 * 3600 * 1000;

function shouldClaim(user, now) {
  try {
    const v = localStorage.getItem(KEY + user);
    if (v === 'done') return false;
    const later = /^later:(\d+)$/.exec(v || '');
    return !later || now - Number(later[1]) > RETRY_MS;
  } catch { return true; }
}

function remember(user, value) {
  try { localStorage.setItem(KEY + user, value); } catch { /* private mode: the server pays once anyway */ }
}

/** `getHeaders(user)` resolves the points auth headers or null (pointsAuthHeaders). */
export default function usePwaPoints({ apiUrl, user, authenticated, getHeaders = pointsAuthHeaders, standalone = isStandalone }) {
  useEffect(() => {
    if (!apiUrl || !authenticated || !user || !standalone() || !shouldClaim(user, Date.now())) return undefined;
    let gone = false;
    // After the page settled, and after the day's sign-in claim.
    const t = setTimeout(async () => {
      try {
        const auth = await getHeaders(user);
        if (gone || !auth) return;
        const res = await fetch(`${apiUrl.replace(/\/+$/, '')}/points/pwa`, {
          method: 'POST',
          headers: auth,
        });
        // Paid now, or paid before (409): done for good.
        if (res.ok || res.status === 409) remember(user, 'done');
        else if (res.status === 404) remember(user, `later:${Date.now()}`);
      } catch { /* offline or no session: the next load tries again */ }
    }, DELAY_MS);
    return () => { gone = true; clearTimeout(t); };
  }, [apiUrl, user, authenticated, getHeaders, standalone]);
}
