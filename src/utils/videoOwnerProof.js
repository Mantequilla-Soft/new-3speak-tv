// The owner's proof for a change to one of their own videos on the checker
// (thumbnail, nsfw, listing, rotation, reinstate, openpod) or the upload service (Hive post
// link, thumbnail, media replacement). Both take the public app key, which says
// nothing about who is asking; this proof does.
//
// Our API signs it as @threespeak for an account this browser is verifiably
// signed in as (POST /api/video-owner/signature, server/video-owner-proof.cjs),
// over `video-owner|<action>|<owner>|<permlink>|<ms>`, good for 10 minutes. It
// travels in the request body as `ownerProof: { signature, timestamp }`.
//
// Quiet by default: no proof (not signed in as the owner, API unreachable) is
// `null` and the change goes out without one. `establish: true` lets a wallet
// login with no server session sign in once and ask again (a wallet prompt), for
// changes the services already refuse without a proof.
import {
  establishWalletSession,
  getCurrentProvider,
  isManteAuthLogin,
  Providers,
} from '../hive-api/aioha';

const THREESPEAK_API = import.meta.env.VITE_THREESPEAK_API || '/api';
const SIGN_CAPABLE_PROVIDERS = new Set([Providers.Keychain, Providers.HiveAuth, Providers.PeakVault, Providers.Ledger]);

async function ask(fields) {
  const headers = { 'Content-Type': 'application/json' };
  if (!isManteAuthLogin() && getCurrentProvider() === Providers.HiveSigner) {
    const token = localStorage.getItem('hivesignerToken');
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const r = await fetch(`${THREESPEAK_API}/video-owner/signature`, {
    method: 'POST', headers, credentials: 'include', body: JSON.stringify(fields),
  });
  const d = await r.json().catch(() => null);
  return { r, d };
}

/** `{ signature, timestamp }` for this change, or null when there is none to be had. */
export async function videoOwnerProof(action, owner, permlink, { establish = false } = {}) {
  const fields = { action, owner: String(owner || '').toLowerCase(), permlink: String(permlink || '') };
  if (!fields.owner || !fields.permlink) return null;
  try {
    let { r, d } = await ask(fields);
    const isWallet = !isManteAuthLogin() && SIGN_CAPABLE_PROVIDERS.has(getCurrentProvider());
    if (establish && isWallet && r.status === 401 && await establishWalletSession(fields.owner)) {
      ({ r, d } = await ask(fields));
    }
    if (!r.ok || !d?.signature || !d?.timestamp) return null;
    // Never send a proof for somebody else (the services check this too).
    if (d.username && String(d.username).toLowerCase() !== fields.owner) return null;
    return { signature: d.signature, timestamp: d.timestamp };
  } catch {
    return null;
  }
}

/** `body` with `ownerProof` added when one could be had. */
export async function withVideoOwnerProof(body, action, owner, permlink, opts) {
  const ownerProof = await videoOwnerProof(action, owner, permlink, opts);
  return ownerProof ? { ...body, ownerProof } : body;
}

/** The permlink an upload's proof names: the video has none yet. */
export const UPLOAD_PERMLINK = 'new';

/**
 * For an upload in `owner`'s name made with the app key: `{ owner_proof:
 * '<signature>:<timestamp>' }` to spread into the upload's metadata, or {}.
 * (A token mint takes the proof in its body: withVideoOwnerProof(body, 'upload',
 * owner, UPLOAD_PERMLINK).)
 */
export async function uploadProofMetadata(owner, opts) {
  const p = await videoOwnerProof('upload', owner, UPLOAD_PERMLINK, opts);
  return p ? { owner_proof: `${p.signature}:${p.timestamp}` } : {};
}
