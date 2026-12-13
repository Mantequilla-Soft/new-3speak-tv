import { Aioha, Asset, KeyTypes, Providers } from '@aioha/aioha'
import { IS_VSC_TESTNET, VSC_NET_ID } from '../utils/vscContract.js'
import { ENABLE_METAMASK_SNAP, EMBED_API_KEY } from '../utils/config.js'
import { getHiveUrl, ensureHealthyNode } from '../utils/hiveNode.js'

const HIVE_API = IS_VSC_TESTNET ? 'https://testnet.techcoderx.com' : getHiveUrl()
const CHAIN_ID = IS_VSC_TESTNET
  ? '18dcf0a285365fc58b71f18b3d3fec954aa0c141c44e4e5cb4cf777b9eab274e'
  : 'beeab0de00000000000000000000000000000000000000000000000000000000'

// Where aioha keeps a HiveSigner login (written by /hivesigner.html).
const HIVESIGNER_KEYS = ['hivesignerToken', 'hivesignerExpiry', 'hivesignerUsername']

// Drop the stored HiveSigner token, e.g. once the server says HiveSigner refused
// it: the next HiveSigner login then has to bring a fresh one.
export const forgetHiveSignerToken = () => {
  for (const k of HIVESIGNER_KEYS) {
    try { localStorage.removeItem(k) } catch { /* storage blocked */ }
  }
}

// aioha's HiveSigner logout revokes the token FIRST and only then deletes it from
// localStorage, in one try/catch. Revoking a token HiveSigner already refuses
// throws, so the dead token stayed. Its login then reads localStorage when the
// HiveSigner window closes and took that leftover token as a fresh login. Result:
// "log out and back in" logged straight back in with the same dead token, and
// every upload said the session had expired (@devid.araf, 2026-11-22).
// Patched on the provider object because the HiveSigner login runs inside
// @aioha/react-ui's AiohaModal, not through our own code.
export function hardenHiveSignerLogin(client) {
  const hs = client?.providers?.[Providers.HiveSigner]
  if (!hs || hs.__threespeakHardened) return
  hs.__threespeakHardened = true

  const logout = hs.logout.bind(hs)
  hs.logout = async () => {
    try { await logout() } finally {
      forgetHiveSignerToken()
      try { hs.provider?.removeAccessToken?.() } catch { /* already gone */ }
      delete hs.username
    }
  }

  const login = hs.login.bind(hs)
  hs.login = async (...args) => {
    // Only a token the callback page writes during THIS login counts. Keep the
    // old values to put back if the login does not complete, so cancelling an
    // "add account" leaves the current HiveSigner login as it was.
    const saved = HIVESIGNER_KEYS.map((k) => {
      try { return [k, localStorage.getItem(k)] } catch { return [k, null] }
    })
    forgetHiveSignerToken()
    const result = await login(...args)
    if (!result?.success) {
      for (const [k, v] of saved) {
        try { if (v != null && localStorage.getItem(k) == null) localStorage.setItem(k, v) } catch { /* storage blocked */ }
      }
    }
    return result
  }
}

// Manual Aioha setup so we can conditionally register MetaMask Snap
const aioha = new Aioha(HIVE_API)
aioha.registerKeychain()
aioha.registerLedger()
aioha.registerPeakVault()
if (ENABLE_METAMASK_SNAP) {
  aioha.registerMetaMaskSnap()
}
aioha.registerHiveAuth({ name: '3Speak', description: '3Speak - Decentralized Video Platform' })
aioha.registerHiveSigner({
  app: import.meta.env.VITE_HIVESIGNER_APP,
  callbackURL: window.location.origin + '/hivesigner.html',
  scope: ['login', 'vote', 'comment', 'follow', 'transfer'],
})
hardenHiveSignerLogin(aioha)
aioha.setApi(HIVE_API)
// Upgrade to the session's healthy node once the probe resolves.
if (!IS_VSC_TESTNET) {
  ensureHealthyNode().then((u) => { try { aioha.setApi(u) } catch { /* ignore */ } })
}
// The Butter Auth login popup (/callback?state=popup) shares localStorage with
// the tab that opened it. Restoring that tab's wallet login here would have the
// popup sign as the account being switched AWAY from (a Keychain prompt, and a
// fresh wallet session minted behind the switch), so the popup stays logged out.
const isButrauthPopup = typeof window !== 'undefined'
  && window.location.pathname === '/callback'
  && new URLSearchParams(window.location.search).get('state') === 'popup'
if (!isButrauthPopup) aioha.loadAuth()
aioha.vscSetNetId(VSC_NET_ID)
if (typeof aioha.setChainId === 'function') {
  aioha.setChainId(CHAIN_ID)
}

// Store for HiveAuth waiting callbacks
let hiveAuthCallbacks = {
  onWaiting: null,
  onComplete: null
};

// Set HiveAuth waiting callbacks (called from React component)
export const setHiveAuthCallbacks = (onWaiting, onComplete) => {
  hiveAuthCallbacks.onWaiting = onWaiting;
  hiveAuthCallbacks.onComplete = onComplete;
};

// Butter Auth sessions only carry posting authority. When an active-key op is
// attempted under a Butter Auth login we don't fail — we hand the operations
// to a registered modal handler that lets the user complete the signature
// themselves (Hive Keychain wallet, or a pasted private active key). The
// handler resolves with { success, result } or rejects if the user cancels.
let activeAuthHandler = null;
export const setActiveAuthHandler = (fn) => { activeAuthHandler = fn; };

const requestButrauthActiveSign = async (operations) => {
  if (typeof activeAuthHandler !== 'function') {
    throw new Error('Active key operations need a Hive wallet. Please reload and try again.')
  }
  // Handler shows the modal and returns the broadcast result, or throws on cancel.
  return activeAuthHandler(operations)
}

// Aioha logins (Keychain/HiveAuth/PeakVault/Ledger/HiveSigner) broadcast
// posting-level ops via @threespeak (the user granted it posting authority), the
// same way ButrAuth uses its cookie path. ButrAuth itself is handled by
// isManteAuthLogin(); a logged-out state returns false. Active-key ops never use
// this — @threespeak only holds posting authority.
const usesThreespeakProxy = () => !!aioha.getCurrentProvider();

// True when a @threespeak broadcast bounced because the user hasn't granted
// @threespeak posting authority yet — the one case where we fall back to letting
// them sign client-side (rather than surfacing a hard error).
const isNotGrantedError = (e) => /Authorization required/i.test(e?.message || '');

// Check if current provider is HiveAuth
export const isHiveAuthProvider = () => {
  return aioha.getCurrentProvider() === Providers.HiveAuth;
};

// Extract a human-readable reason from aioha's `result.error` (which may be a
// string, an object with .message, or a nested Hive node error). Falls back to
// a default label when aioha returns success:false with nothing useful.
const extractAiohaError = (result, fallback) => {
  if (!result) return fallback;
  const e = result.error;
  if (typeof e === 'string' && e.trim()) return e;
  if (e && typeof e === 'object') {
    if (typeof e.message === 'string' && e.message.trim()) return e.message;
    try { return JSON.stringify(e); } catch { /* ignore */ }
  }
  if (typeof result.message === 'string' && result.message.trim()) return result.message;
  return `${fallback} (no error returned by aioha)`;
};

// Wrapper to handle HiveAuth waiting state
export const withHiveAuthWaiting = async (operation, message = 'Waiting for approval...') => {
  const isHiveAuth = isHiveAuthProvider();

  if (isHiveAuth && hiveAuthCallbacks.onWaiting) {
    hiveAuthCallbacks.onWaiting(message);
  }

  try {
    const result = await operation();
    return result;
  } finally {
    if (isHiveAuth && hiveAuthCallbacks.onComplete) {
      hiveAuthCallbacks.onComplete();
    }
  }
};

// Custom_json id for the crowd-sourced "viewer-tag" a user assigns from the vote
// dialog. Broadcast in the SAME transaction as the vote (see voteWithAioha).
export const VIEWER_TAG_CJ_ID = '3speak-viewer-tag';

// Helper function to vote on content. When `viewerTag` is supplied, the vote and
// a `3speak-viewer-tag` custom_json are broadcast together as ONE transaction
// (both posting-auth ops), so the tag choice is atomic with the vote — one signature.

// ---------------------------------------------------------------------------
// Incubating users: no Hive account, so nothing can be signed or broadcast.
//
// Intercepted HERE, at the one place every vote and every posting broadcast
// already passes through, rather than at each button. There are three vote
// entry points and six follow ones today, and wiring them individually would
// mean the next one someone adds silently tries to sign as an account that does
// not exist. A choke point cannot be forgotten.
//
// Only the operations that HAVE an off-chain equivalent are diverted. Anything
// else falls through to the normal path and fails as it should: an incubating
// user genuinely cannot transfer funds or update a witness.
// ---------------------------------------------------------------------------
const incubatingHandle = () => {
  try { return localStorage.getItem('incubation_handle') || null; } catch { return null; }
};

// Lazily imported so the aioha module keeps no static dependency on the
// incubation client (and the code is absent from bundles that never need it).
const incubationApi = () => import('../lib/incubation');

/**
 * Divert one posting operation to the off-chain store, or return null if this
 * operation has no off-chain equivalent.
 */
async function divertToIncubation([opType, opData]) {
  const api = await incubationApi();
  if (opType === 'vote') {
    await api.voteIncubation(opData.author, opData.permlink, opData.weight);
    return { success: true, incubation: true };
  }
  if (opType === 'custom_json' && opData?.id === 'follow') {
    // Hive models follow and unfollow as the same op, distinguished by whether
    // what[] is empty. The off-chain store keeps the same distinction so the
    // replay at graduation reproduces the user's END state.
    const payload = JSON.parse(opData.json);
    const body = Array.isArray(payload) ? payload[1] : payload;
    const state = (body.what || []).length ? 'following' : 'unfollowed';
    await api.followIncubation(body.following, state);
    return { success: true, incubation: true };
  }
  if (opType === 'account_update2') {
    const meta = JSON.parse(opData.posting_json_metadata || '{}');
    await api.saveIncubationProfile(meta.profile || {}, meta.profile?.interests);
    return { success: true, incubation: true };
  }
  // Playlists: the playlist service takes them from our server for a warm-up
  // handle (no Hive account to sign the custom_json), applied the same way.
  if (opType === 'custom_json' && isPlaylistOp(opData?.id)) {
    const data = await api.playlistIncubation(opData.id.slice(PLAYLIST_OP_PREFIX.length), JSON.parse(opData.json || '{}'));
    return { success: true, incubation: true, result: data };
  }
  return null;
}

const PLAYLIST_OP_PREFIX = '3speak_playlist_';
const isPlaylistOp = (id) => typeof id === 'string' && id.startsWith(PLAYLIST_OP_PREFIX);

// A vote cast here, on Hive, is reported to the checker so the voter's curator
// page lists it (lib/curation.js noteSiteVote). Off-chain warm-up votes are not.
export const voteWithAioha = async (author, permlink, weight = 10000, viewerTag = null) => {
  const result = await castVote(author, permlink, weight, viewerTag);
  if (result?.success && !result.incubation) {
    const voter = isManteAuthLogin() ? localStorage.getItem('user_id') : aioha.getCurrentUser();
    import('../lib/curation').then((m) => m.noteSiteVote(voter, author, permlink, weight)).catch(() => {});
  }
  return result;
};

const castVote = async (author, permlink, weight, viewerTag) => {
  const tag = viewerTag ? String(viewerTag).trim().toLowerCase() : null;

  // Ops for a given voter: the vote (weight may be NEGATIVE = downvote), plus the
  // tag custom_json when there is one. The tag always records the ABSOLUTE weight.
  const buildOps = (voter) => {
    const ops = [['vote', { voter, author, permlink, weight }]];
    if (tag) {
      ops.push(['custom_json', {
        required_auths: [],
        required_posting_auths: [voter],
        id: VIEWER_TAG_CJ_ID,
        json: JSON.stringify({ app: 'threespeak', author, permlink, tag, weight: Math.abs(weight) }),
      }]);
    }
    return ops;
  };

  // No Hive account: the vote is recorded off-chain instead. The viewer tag is
  // dropped on purpose — it is an on-chain custom_json about an on-chain vote,
  // and there is no vote on chain to tag.
  if (incubatingHandle()) {
    const { voteIncubation } = await import('../lib/incubation');
    await voteIncubation(author, permlink, weight);
    return { success: true, incubation: true };
  }
  if (isManteAuthLogin()) {
    const voter = localStorage.getItem('user_id')
    return broadcastViaManteAuth(buildOps(voter))
  }
  if (usesThreespeakProxy()) {
    try {
      return await broadcastViaThreespeak(buildOps(aioha.getCurrentUser()))
    } catch (e) {
      if (!isNotGrantedError(e)) throw e // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    try {
      // No tag → keep the dedicated single-op vote helper (unchanged for every
      // other caller: comment votes, card votes without a tag, etc).
      const result = tag
        ? await aioha.signAndBroadcastTx(buildOps(aioha.getCurrentUser()), KeyTypes.Posting)
        : await aioha.vote(author, permlink, weight);
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Vote rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Vote failed'));
      }
    } catch (error) {
      console.error('Vote error:', error);
      throw error;
    }
  }, 'Approve vote on HiveAuth...');
};

// Tag a video WITHOUT voting — used once the payout window has closed, when a
// vote would be pointless. Broadcasts only the 3speak-viewer-tag custom_json
// (posting auth). weight defaults to 10000 (interpreted as a 100% vote).
export const tagVideoWithAioha = async (author, permlink, tag, weight = 10000) => {
  const t = String(tag || '').trim().toLowerCase();
  if (!t) throw new Error('No tag provided');
  const op = (voter) => ['custom_json', {
    required_auths: [],
    required_posting_auths: [voter],
    id: VIEWER_TAG_CJ_ID,
    json: JSON.stringify({ app: 'threespeak', author, permlink, tag: t, weight }),
  }];

  if (isManteAuthLogin()) {
    return broadcastViaManteAuth([op(localStorage.getItem('user_id'))]);
  }
  if (usesThreespeakProxy()) {
    try {
      return await broadcastViaThreespeak([op(aioha.getCurrentUser())]);
    } catch (e) {
      if (!isNotGrantedError(e)) throw e; // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    const result = await aioha.signAndBroadcastTx([op(aioha.getCurrentUser())], KeyTypes.Posting);
    if (result.success) return { success: true, result: result.result };
    console.error('Tag broadcast rejected, full aioha result:', result);
    throw new Error(extractAiohaError(result, 'Tag failed'));
  }, 'Approve tag on HiveAuth...');
};

// Helper function to transfer HIVE or HBD
export const transferWithAioha = async (to, amount, currency, memo = '') => {
  // Transfers are an active-key op — a Butter Auth session can't sign them.
  // Route through the same active-auth modal handler as broadcastWithAioha.
  if (isManteAuthLogin()) {
    const from = localStorage.getItem('user_id')
    const formatted = `${Number(amount).toFixed(3)} ${currency}`
    return requestButrauthActiveSign([
      ['transfer', { from, to, amount: formatted, memo: memo || '' }]
    ])
  }
  return withHiveAuthWaiting(async () => {
    try {
      const result = await aioha.transfer(to, amount, currency, memo);
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Transfer rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Transfer failed'));
      }
    } catch (error) {
      console.error('Transfer error:', error);
      throw error;
    }
  }, 'Approve transfer on HiveAuth...');
};

/**
 * Award (or withdraw) a badge by making the BADGE account follow someone.
 *
 * A badge is a Hive account and its FOLLOWING list is the roll of who holds it,
 * so awarding is a follow whose follower is the badge rather than the person
 * pressing the button. That is signable without ever logging in as the badge:
 * whoever created it is in its posting authority, so their own posting key
 * satisfies `required_posting_auths: [badgeAccount]`.
 *
 * ⚠️ NOT usable by an incubating user, and it does not silently divert to the
 * off-chain store like followWithAioha does: a badge is an on-chain account and
 * an off-chain "follow" from it would award nothing to anybody.
 */
export const awardBadgeWithAioha = async (badgeAccount, target, award = true) => {
  if (incubatingHandle()) {
    throw new Error('Badges are awarded from a Hive account. Yours is still being set up.');
  }
  const json = JSON.stringify(['follow', {
    follower: badgeAccount,
    following: target,
    what: award ? ['blog'] : [],
  }]);
  const ops = [['custom_json', {
    required_auths: [],
    // The BADGE authorises this, not the signer. Hive resolves the signer's own
    // posting authority through the badge's account_auths.
    required_posting_auths: [badgeAccount],
    id: 'follow',
    json,
  }]];

  if (isManteAuthLogin()) return broadcastViaManteAuth(ops);
  if (usesThreespeakProxy()) {
    try {
      return await broadcastViaThreespeak(ops);
    } catch (e) {
      if (!isNotGrantedError(e)) throw e; // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(
    () => broadcastWithAioha(ops, KeyTypes.Posting),
    'Approve the badge award on HiveAuth...',
  );
};

// Helper function to follow/unfollow a user
export const followWithAioha = async (target, follow = true) => {
  // No Hive account: the follow is recorded off-chain, like the vote and the
  // comment above. Without this it fell through to the ButrAuth branch, which
  // reads `user_id` -- null while incubating -- and broadcast a custom_json with
  // required_posting_auths: [null]. That is refused, and the refusal surfaced as
  // "Follow action failed: Unauthorized".
  //
  // It also made "follow 10 creators" impossible to satisfy, since nothing was
  // ever stored to count.
  if (incubatingHandle()) {
    const { followIncubation } = await import('../lib/incubation');
    await followIncubation(target, follow ? 'following' : 'unfollowed');
    return { success: true, incubation: true };
  }
  if (isManteAuthLogin()) {
    const follower = localStorage.getItem('user_id')
    const json = JSON.stringify(['follow', {
      follower,
      following: target,
      what: follow ? ['blog'] : []
    }])
    return broadcastViaManteAuth([['custom_json', {
      required_auths: [],
      required_posting_auths: [follower],
      id: 'follow',
      json
    }]])
  }
  if (usesThreespeakProxy()) {
    const follower = aioha.getCurrentUser()
    const json = JSON.stringify(['follow', { follower, following: target, what: follow ? ['blog'] : [] }])
    try {
      return await broadcastViaThreespeak([['custom_json', {
        required_auths: [], required_posting_auths: [follower], id: 'follow', json,
      }]])
    } catch (e) {
      if (!isNotGrantedError(e)) throw e // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    try {
      let result;
      if (follow) {
        result = await aioha.follow(target);
      } else {
        // Unfollow via custom_json (aioha has no unfollow method)
        const json = JSON.stringify(['follow', {
          follower: aioha.getCurrentUser(),
          following: target,
          what: []
        }]);
        result = await aioha.customJSON(KeyTypes.Posting, 'follow', json, 'Unfollow @' + target);
      }
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Follow/Unfollow rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Follow/Unfollow failed'));
      }
    } catch (error) {
      console.error('Follow error:', error);
      throw error;
    }
  }, follow ? 'Approve follow on HiveAuth...' : 'Approve unfollow on HiveAuth...');
};

/**
 * Reblog a post onto the user's own Hive blog: the `follow` custom_json with a
 * "reblog" action, which is what PeakD, Ecency and hive.blog show as a reblog.
 * Not the 3Speak "Hype" (utils/reshares.js), an off-chain ranking signal.
 *
 * ⚠️ Refused for an incubating user BEFORE any broadcast: there is no Hive blog
 * to reblog to, and divertToIncubation would read this `follow` id as a follow.
 */
export const reblogWithAioha = async (author, permlink) => {
  if (incubatingHandle()) {
    throw new Error('Reblogging needs a Hive account. Yours is still being set up.');
  }
  const json = JSON.stringify(['reblog', { account: getOperationUser(), author, permlink }]);
  return customJsonWithAioha(KeyTypes.Posting, 'follow', json, `Reblog @${author}/${permlink}`);
};

// Helper function for custom_json operations
export const customJsonWithAioha = async (keyType, id, json, displayTitle = '') => {
  if (incubatingHandle() && keyType === KeyTypes.Posting) {
    const diverted = await divertToIncubation(['custom_json', { id, json }]);
    if (diverted) return diverted;
  }
  if (isManteAuthLogin() && keyType === KeyTypes.Posting) {
    const user = localStorage.getItem('user_id')
    return broadcastViaManteAuth([['custom_json', {
      required_auths: [],
      required_posting_auths: [user],
      id,
      json
    }]])
  }
  if (usesThreespeakProxy() && keyType === KeyTypes.Posting) {
    const u = aioha.getCurrentUser()
    try {
      return await broadcastViaThreespeak([['custom_json', {
        required_auths: [], required_posting_auths: [u], id, json,
      }]])
    } catch (e) {
      if (!isNotGrantedError(e)) throw e // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    try {
      const result = await aioha.customJSON(keyType, id, json, displayTitle);
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Custom JSON rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Custom JSON failed'));
      }
    } catch (error) {
      console.error('Custom JSON error:', error);
      throw error;
    }
  }, 'Approve action on HiveAuth...');
};

// Helper function to post a comment
export const commentWithAioha = async (parentAuthor, parentPermlink, permlink, title, body, jsonMetadata = {}, options = null) => {
  // No Hive account: store it off-chain instead of signing as an author who
  // does not exist. This is the same divert applied to votes and broadcasts,
  // and it belongs here too — commentWithAioha is a SEPARATE path used by
  // uploads, snaps, reactions and edits, so leaving it out meant every one of
  // those still tried to publish for a nonexistent account.
  //
  // comment_options is dropped: it sets beneficiaries and payout terms on a
  // post that has no payout, and it would be meaningless to replay against the
  // reward window of whenever the user eventually publishes.
  if (incubatingHandle()) {
    const { postIncubationContent } = await import('../lib/incubation');
    const res = await postIncubationContent({
      title,
      body,
      // The SAME permlink the on-chain post would have used. A 3Speak video
      // resolves its play source from the post's author/permlink, which only
      // works because the uploader gives the post and the embed asset the same
      // one. Letting the store invent its own broke playback now, and would
      // have broken it again on the post replayed at graduation.
      permlink,
      parentAuthor: parentAuthor || '',
      parentPermlink: parentPermlink || '',
      jsonMetadata: jsonMetadata || {},
      videoId: jsonMetadata?.video?.info?.permlink || jsonMetadata?.videoId || null
    });
    return { success: true, incubation: true, permlink: res.permlink };
  }
  if (isManteAuthLogin()) {
    const author = localStorage.getItem('user_id')
    const ops = [['comment', {
      parent_author: parentAuthor,
      parent_permlink: parentPermlink,
      author,
      permlink,
      title,
      body,
      json_metadata: JSON.stringify(jsonMetadata)
    }]]
    if (options) {
      ops.push(['comment_options', { author, permlink, ...options }])
    }
    return broadcastViaManteAuth(ops)
  }
  if (usesThreespeakProxy()) {
    const author = aioha.getCurrentUser()
    const ops = [['comment', {
      parent_author: parentAuthor, parent_permlink: parentPermlink, author, permlink,
      title, body, json_metadata: JSON.stringify(jsonMetadata),
    }]]
    if (options) ops.push(['comment_options', { author, permlink, ...options }])
    try {
      return await broadcastViaThreespeak(ops)
    } catch (e) {
      if (!isNotGrantedError(e)) throw e // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    try {
      const result = await aioha.comment(parentAuthor, parentPermlink, permlink, title, body, JSON.stringify(jsonMetadata), options);
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Comment rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Comment failed'));
      }
    } catch (error) {
      console.error('Comment error:', error);
      throw error;
    }
  }, 'Approve comment on HiveAuth...');
};

// Generic broadcast for raw operations
// ManteAuth only supports posting-level ops — active key ops (transfers, etc.) will fail
export const broadcastWithAioha = async (operations, keyType = KeyTypes.Active) => {
  // Single-op posting broadcasts with an off-chain equivalent (follow, profile)
  // are diverted. Multi-op transactions are deliberately NOT: they are atomic on
  // chain, and half-applying one off-chain would be worse than refusing.
  if (incubatingHandle() && keyType === KeyTypes.Posting && operations?.length === 1) {
    const diverted = await divertToIncubation(operations[0]);
    if (diverted) return diverted;
  }
  // The one multi-op exception: playlist ops only (create, then add the item). In
  // order, so the add finds the playlist the create just made.
  if (incubatingHandle() && keyType === KeyTypes.Posting && operations?.length > 1
    && operations.every(([type, data]) => type === 'custom_json' && isPlaylistOp(data?.id))) {
    for (const op of operations) await divertToIncubation(op);
    return { success: true, incubation: true };
  }
  if (isManteAuthLogin() && keyType === KeyTypes.Posting) {
    return broadcastViaManteAuth(operations)
  }
  if (isManteAuthLogin() && keyType === KeyTypes.Active) {
    // Posting-only Butter Auth session — let the user sign this active op
    // with their own wallet / active key via the modal handler.
    return requestButrauthActiveSign(operations)
  }
  if (usesThreespeakProxy() && keyType === KeyTypes.Posting) {
    try {
      return await broadcastViaThreespeak(operations)
    } catch (e) {
      if (!isNotGrantedError(e)) throw e // not granted → sign it client-side below
    }
  }
  return withHiveAuthWaiting(async () => {
    try {
      const result = await aioha.signAndBroadcastTx(operations, keyType);
      if (result.success) {
        return { success: true, result: result.result };
      } else {
        console.error('Broadcast rejected, full aioha result:', result);
        throw new Error(extractAiohaError(result, 'Broadcast failed'));
      }
    } catch (error) {
      console.error('Broadcast error:', error);
      throw error;
    }
  }, 'Approve transaction on HiveAuth...');
};

// Sign an arbitrary message with the given key (used for image-upload challenges).
export const signMessageWithAioha = async (message, keyType = KeyTypes.Posting, displayTitle = 'Approve image upload signature') => {
  return withHiveAuthWaiting(async () => {
    try {
      const result = await aioha.signMessage(message, keyType);
      if (result.success && result.result) {
        return { success: true, result: result.result };
      }
      console.error('Sign message rejected, full aioha result:', result);
      throw new Error(result.error || result.errorMessage || 'Sign message failed');
    } catch (error) {
      console.error('Sign message error:', error);
      throw error;
    }
  }, displayTitle);
};

// ManteAuth proxy broadcast via 3speak backend service
// Auth happens via httpOnly cookie set during /api/manteauth/exchange — no token in JS.
const THREESPEAK_API = import.meta.env.VITE_THREESPEAK_API || '/api'

// Honors the VITE_ENABLE_BUTRAUTH=false flag (when disabled, treat ManteAuth
// state as absent so no manteauth-specific code paths run) unless the hidden
// soft-launch unlock (butrauth_unlocked) has been set, which forces it on.
export const isManteAuthLogin = () => {
  const unlocked = localStorage.getItem('butrauth_unlocked') === 'true';
  if (import.meta.env.VITE_ENABLE_BUTRAUTH === 'false' && !unlocked) return false;
  return localStorage.getItem('manteauth_login') === 'true'
}

export const broadcastViaManteAuth = async (operations) => {
  const res = await fetch(`${THREESPEAK_API}/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ operations })
  })
  const data = await res.json()
  if (!res.ok || !data.success) {
    throw new Error(data.error || data.message || 'Broadcast failed')
  }
  return { success: true, result: data.result }
}

// "Sign in with Hive" session for wallet logins (Keychain/HiveAuth/PeakVault/
// Ledger). The user signs a server-issued nonce once, with the posting key (or the
// active/owner key a Ledger login holds); the server verifies it against the
// account's on-chain posting, active or owner authority and sets an
// httpOnly session cookie. The @threespeak broadcast proxy then trusts that
// cookie instead of a public app key + a claimed username — so nobody can act as
// another user. No-op for ManteAuth (own cookie) and HiveSigner (own token).
/**
 * Make the server session belong to whoever is signed in NOW.
 *
 * The session cookie is httpOnly and survives an account switch, and the gate
 * trusts it over anything the page claims. So after switching accounts the
 * cookie still named the previous user — and since a video's own creator is
 * always entitled, a creator who switched accounts kept watching their own
 * supporters-only videos in full instead of hitting the paywall.
 *
 * Clearing before re-establishing matters: a stale cookie outranks the new
 * login on the server, so leaving it in place would keep the old identity even
 * after a successful mint.
 */
export const syncWalletSession = async () => {
  const current = aioha.getCurrentUser()
  try {
    const resp = await fetch(`${THREESPEAK_API}/auth/wallet/status`, { credentials: 'include' })
    if (!resp.ok) return false
    const { user } = await resp.json()
    if (user === current) return true          // already correct
    if (!user && !current) return false        // nobody logged in either side
    await fetch(`${THREESPEAK_API}/auth/wallet/logout`, { method: 'POST', credentials: 'include' })
      .catch(() => {})
    walletSessionPromise = null                // the de-dupe cache is for the OLD user
    if (!current) return false                 // logged out — cleared, nothing to mint
    return await establishWalletSession()
  } catch {
    return false
  }
}

// Keychain's extension injects `window.hive_keychain` a moment after the page
// starts, and the sign-in right after a reload can run before that. aioha's
// Keychain wrapper then throws inside a promise that never settles (its
// keychain-mini `challenge`), so the sign-in hung for good and every later
// broadcast waited on it. Wait a little for the extension, and never wait on a
// signature forever.
const KEYCHAIN_WAIT_MS = 5000
const SIGN_IN_TIMEOUT_MS = 120000
export async function keychainReady(waitMs = KEYCHAIN_WAIT_MS) {
  if (typeof window === 'undefined') return false
  const end = Date.now() + waitMs
  while (!window.hive_keychain) {
    if (Date.now() >= end) return false
    await new Promise((r) => setTimeout(r, 200))
  }
  return true
}
export function withTimeout(promise, ms, message) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms) }),
  ]).finally(() => clearTimeout(timer))
}

let walletSessionPromise = null
export const establishWalletSession = async (wantAccount = null) => {
  if (isManteAuthLogin()) return false
  // This module holds its OWN Aioha instance, separate from the one the login
  // hook builds, and each only calls loadAuth() when it is constructed. This
  // one is constructed at page load, so a login that happens afterwards on the
  // other instance is invisible to it until the next reload. Re-reading the
  // persisted auth here picks it up. Without this, establishing at login is a
  // no-op and the session is only ever minted lazily, on the first broadcast —
  // so a viewer who never posts stays anonymous to the gate and sees the
  // paywall on videos they are entitled to.
  //
  // 🚨 And re-read it when this instance holds a DIFFERENT account from the one
  // being acted for. Switching accounts happens on the other instance, so an
  // "is anybody logged in" check passes with the OLD user still loaded here —
  // and re-minting then produces a session for the account you just left. That
  // is what made a switched account keep signing as the previous one.
  const current = aioha.getCurrentUser()
  const stale = !!wantAccount && !!current
    && String(current).toLowerCase() !== String(wantAccount).toLowerCase()
  if (!current || stale) {
    try { aioha.loadAuth() } catch { /* nothing persisted yet */ }
  }
  const provider = aioha.getCurrentProvider()
  if (!provider) return false

  // HiveSigner cannot do the SIWH challenge — it has no posting key to sign
  // with — so it trades its access token for the same cookie instead. The
  // server verifies the token against hivesigner.com before minting anything.
  if (provider === Providers.HiveSigner) {
    const hsToken = localStorage.getItem('hivesignerToken')
    if (!hsToken) return false
    try {
      const resp = await fetch(`${THREESPEAK_API}/auth/hivesigner/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hsToken}` },
        credentials: 'include',
        body: '{}',
      })
      // 401 = HiveSigner refused the token (503 is HiveSigner being unreachable).
      if (resp.status === 401) forgetHiveSignerToken()
      return resp.ok
    } catch {
      return false
    }
  }

  const username = aioha.getCurrentUser()
  if (!username) return false
  if (walletSessionPromise) return walletSessionPromise // de-dupe concurrent calls
  walletSessionPromise = (async () => {
    try {
      const chRes = await fetch(`${THREESPEAK_API}/auth/wallet/challenge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username })
      })
      const chData = await chRes.json().catch(() => ({}))
      if (!chRes.ok || !chData.challenge) throw new Error(chData.error || 'Could not start sign-in')
      // MUST go through withHiveAuthWaiting: on HiveAuth the approval happens in
      // the user's phone app, and this wrapper is what raises the "waiting for
      // approval" prompt (QR / deep link). Without it the signature request is
      // sent but the user is never shown anything to approve, so sign-in silently
      // times out — and every HiveAuth user then fails /api/broadcast with 401.
      if (provider === Providers.Keychain && !await keychainReady()) {
        throw new Error('Hive Keychain is not available in this page')
      }
      const signed = await withTimeout(
        withHiveAuthWaiting(
          () => aioha.signMessage(chData.challenge, KeyTypes.Posting),
          'Approve sign-in on HiveAuth...',
        ),
        SIGN_IN_TIMEOUT_MS,
        'Sign-in was not approved in time',
      )
      if (!signed?.success || !signed.result) {
        throw new Error(extractAiohaError(signed, 'Sign-in signature was declined'))
      }
      const loginRes = await fetch(`${THREESPEAK_API}/auth/wallet/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, challenge: chData.challenge, signature: signed.result })
      })
      const loginData = await loginRes.json().catch(() => ({}))
      if (!loginRes.ok || !loginData.success) throw new Error(loginData.error || 'Sign-in failed')
      return true
    } catch (e) {
      console.warn('Wallet session establishment failed:', e?.message || e)
      return false
    } finally {
      walletSessionPromise = null
    }
  })()
  return walletSessionPromise
}

/**
 * Open the server session from the login itself: the login popup has the wallet
 * sign a challenge our API issued for "any account" (App.jsx asks for one when the
 * popup opens, POST /auth/wallet/challenge { any: true }), and that signature is
 * all /auth/wallet/login needs. One prompt, and every wallet login has a session
 * from the start, so the proofs the upload service, the checker and playlists ask
 * for can be had without asking the wallet again. HiveSigner signs nothing at
 * login: it trades its token instead (silent). Never throws; false when no
 * session came of it (an old message, a provider that returned no signature).
 */
export async function sessionFromLogin(loginResult, challenges) {
  if (!loginResult?.success || isManteAuthLogin()) return false
  const username = String(loginResult.username || '').toLowerCase()
  if (!username) return false
  if (loginResult.provider === Providers.HiveSigner) return establishWalletSession(username)
  const signature = typeof loginResult.result === 'string' ? loginResult.result : ''
  // The newest first: the popup may have swapped in a fresh challenge while a
  // slow approval (HiveAuth on a phone) was still signing the one before.
  const tries = [].concat(challenges || []).filter((c) => String(c || '').startsWith('3speak-login:'))
  if (!signature) return false
  for (const challenge of tries) {
    try {
      const r = await fetch(`${THREESPEAK_API}/auth/wallet/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, challenge, signature }),
      })
      const d = await r.json().catch(() => ({}))
      if (r.ok && d.success) { sessionKnownFor(username); return true }
    } catch { /* the next one, or none */ }
  }
  return false
}

// The last account the server session was seen to belong to, for a few minutes,
// so a burst of actions does not ask the API each time.
const SESSION_SEEN_MS = 10 * 60 * 1000
let sessionSeen = { user: null, at: 0 }
function sessionKnownFor(user) { sessionSeen = { user, at: Date.now() } }

/**
 * Make sure our API holds a server session for `user` before something that
 * needs one (an upload, a change to a video, saving watch history ...). Butter
 * Auth logins have their own and count as one. A session cookie of another
 * account (left from before a switch) is cleared. With no session, HiveSigner
 * trades its token silently; a wallet is asked to sign in only with
 * `interactive` (something the user just started), once per call.
 * Resolves true when there is a session for `user`; never throws.
 */
export async function ensureServerSession(user, { interactive = false } = {}) {
  const want = String(user || aioha.getCurrentUser() || '').toLowerCase()
  if (!want) return false
  if (isManteAuthLogin()) return true
  if (sessionSeen.user === want && Date.now() - sessionSeen.at < SESSION_SEEN_MS) return true
  try {
    const r = await fetch(`${THREESPEAK_API}/auth/wallet/status`, { credentials: 'include' })
    const have = r.ok ? String((await r.json().catch(() => ({}))).user || '').toLowerCase() : ''
    if (have === want) { sessionKnownFor(want); return true }
    if (have) {
      await fetch(`${THREESPEAK_API}/auth/wallet/logout`, { method: 'POST', credentials: 'include' }).catch(() => {})
      walletSessionPromise = null
    }
  } catch { /* API unreachable: try to sign in below if allowed */ }
  const silent = getCurrentProvider() === Providers.HiveSigner
  if (!silent && !interactive) return false
  const ok = await establishWalletSession(want)
  if (ok) sessionKnownFor(want)
  return ok
}

// A Butter Auth login REPLACES a wallet login instead of sitting on top of it:
// the wallet stops being aioha's current account and its SIWH cookie goes, so
// nothing keeps signing or identifying as it. The wallet login is PARKED in
// aioha's account list rather than logged out, so "Change account" can switch
// straight back to it (aioha.switchUser works with no current account).
export const endWalletSession = async () => {
  walletSessionPromise = null
  const current = aioha.getCurrentUser()
  if (aioha.isLoggedIn() && current) {
    let parked = false
    try {
      // Not the provider's own logout: for HiveAuth/HiveSigner that would end
      // the very session being parked. addOtherLogin/handleLogout are private
      // in aioha's types but plain methods at runtime; fall back to a logout.
      const info = aioha.getPI()?.getLoginInfo?.()
      if (info) {
        aioha.addOtherLogin(current, info)
        aioha.handleLogout()
        parked = true
      }
    } catch { /* fall through */ }
    if (!parked) {
      try { await aioha.logout() } catch { /* already gone */ }
    }
  }
  await fetch(`${THREESPEAK_API}/auth/wallet/logout`, { method: 'POST', credentials: 'include' })
    .catch(() => {})
}

// Did /api/broadcast refuse because the only session it holds belongs to ANOTHER
// account than `me` (e.g. a Butter Auth login in another tab, and no wallet
// session for this tab yet)? Two shapes:
//   • 403 "Operation not allowed" (older server wording for any op).
//   • 403 "You do not hold posting authority over @me": a custom_json naming `me`
//     (playlists, follows) while the cookie says someone else. When it names a
//     DIFFERENT account (acting for a badge) it is a real refusal, not a mismatch.
export function isSessionMismatch(status, error, me) {
  if (status !== 403) return false;
  const msg = String(error || '');
  if (/operation not allowed/i.test(msg)) return true;
  const m = msg.match(/posting authority over @([a-z0-9.-]+)/i);
  return !!(m && me && m[1].toLowerCase() === String(me).toLowerCase());
}

// @threespeak proxy broadcast — the user granted @threespeak posting authority
// (via the upload gate), so the server signs posting-level ops on their behalf,
// no wallet popup per action. Authentication of WHICH user, by provider:
//   • HiveSigner → Authorization: Bearer <token> (verified against hivesigner.com).
//   • ManteAuth → its own httpOnly session cookie (see broadcastViaManteAuth).
//   • Keychain/HiveAuth/PeakVault/Ledger → the SIWH session cookie (credentials:
//     include). The legacy X-API-Key + claimed username is still sent as a
//     fallback while the server keeps ALLOW_APPKEY_AUTH on; once that's off, a
//     401 here means "no session yet" → establish one and retry.
export const broadcastViaThreespeak = async (operations) => {
  const provider = aioha.getCurrentProvider()
  const isWallet = provider && provider !== Providers.HiveSigner

  const doPost = async () => {
    const headers = { 'Content-Type': 'application/json' }
    const body = { operations }
    if (provider === Providers.HiveSigner) {
      const token = localStorage.getItem('hivesignerToken')
      if (!token) {
        throw new Error('HiveSigner session expired — please reconnect HiveSigner and try again')
      }
      headers.Authorization = `Bearer ${token}`
    } else {
      headers['X-API-Key'] = EMBED_API_KEY // legacy fallback; SIWH cookie is preferred
      body.username = aioha.getCurrentUser()
    }
    const res = await fetch(`${THREESPEAK_API}/broadcast`, {
      method: 'POST',
      headers,
      credentials: 'include', // send the SIWH / ManteAuth session cookie
      body: JSON.stringify(body)
    })
    const data = await res.json().catch(() => ({}))
    return { res, data }
  }

  let { res, data } = await doPost()
  // Recover from a missing OR mismatched server session:
  //   • 401                          → no session yet (app-key auth disabled).
  //   • 403 mismatch (isSessionMismatch) → the server only holds a session for
  //     ANOTHER account (e.g. a Butter Auth login in another tab). Sign this
  //     wallet in too and retry: with both sessions present the server uses the
  //     one the operations act for. Nothing is logged out: the other session is
  //     someone's live login, not ours to end.
  // A 403 "Authorization required" is different (no @threespeak grant) and is
  // left to the caller's client-side-signing fallback.
  const mismatch = isSessionMismatch(res.status, data.error, aioha.getCurrentUser())
  if (mismatch && isWallet) {
    if (await establishWalletSession(aioha.getCurrentUser())) {
      ({ res, data } = await doPost())
    }
  } else if (isWallet && res.status === 401) {
    if (await establishWalletSession()) {
      ({ res, data } = await doPost())
    }
  }
  if (!res.ok || !data.success) {
    // A bare 401 "Unauthorized" from the server tells the user nothing. Since
    // ALLOW_APPKEY_AUTH=0 the legacy public-app-key path is closed, so a 401
    // here always means "this login has no usable server session" — say which
    // login and what to do about it.
    if (res.status === 401) {
      // The token is dead: drop it so logging out and back in gets a fresh one.
      if (provider === Providers.HiveSigner) forgetHiveSignerToken()
      throw new Error(
        provider === Providers.HiveSigner
          ? 'Your HiveSigner session has expired. Please reconnect HiveSigner (log out and back in) and try again.'
          : 'Could not verify your Hive account. Approve the sign-in request from your wallet, or log out and back in, then try again.',
      )
    }
    throw new Error(data.error || data.message || 'Broadcast via @threespeak failed')
  }
  return { success: true, result: data.result }
}

// Check if user is logged in (aioha or ManteAuth)
export const isLoggedIn = () => {
  return aioha.isLoggedIn() || isManteAuthLogin();
};

// Get current user
export const getCurrentUser = () => {
  return aioha.getCurrentUser();
};

/**
 * The account an operation should be attributed to.
 *
 * A ButrAuth session never logs into aioha (there is no wallet provider behind
 * it), so `aioha.getCurrentUser()` is null for those users. Building an op with
 * that null puts `required_posting_auths: [null]` on the wire, and the server
 * rejects it as "Operation not allowed" — which is why every broadcast helper
 * above reads `user_id` on the ButrAuth branch. Anything assembling ops BY HAND
 * must use this instead of getCurrentUser().
 */
export const getOperationUser = () => {
  if (isManteAuthLogin()) {
    try { return localStorage.getItem('user_id') || null; } catch { return null; }
  }
  return aioha.getCurrentUser();
};

// Get current provider
export const getCurrentProvider = () => {
  return aioha.getCurrentProvider();
};

export { Asset, KeyTypes, Providers };
export default aioha;
