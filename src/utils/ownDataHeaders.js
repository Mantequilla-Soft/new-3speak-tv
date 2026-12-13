import { useAppStore } from '../lib/store';
import { pointsAuthHeaders } from './pointsApi';

const name = (u) => String(u || '').trim().toLowerCase().replace(/^@/, '');

/**
 * Headers for reading `user`'s own data on the checker (drafts and queued posts,
 * unlisted uploads, listening progress, watch history, creator stats): the
 * session vouch, when `user` is the account signed in here. {} otherwise
 * (signed out, someone else's page, our API down), without asking our API.
 * Never asks the wallet.
 */
export async function ownDataHeaders(user) {
  const me = name(useAppStore.getState().user);
  if (!me || me !== name(user)) return {};
  return (await pointsAuthHeaders(me).catch(() => null)) || {};
}
