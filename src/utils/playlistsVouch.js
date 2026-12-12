import { pointsAuthHeaders } from './pointsApi';

/**
 * Request config for the playlists API's per-user routes (watch history,
 * reshares): the session vouch for `username` as the X-Points-* headers, so the
 * service knows the request comes from that account. {} when there is none
 * (signed out, another account); never asks the wallet.
 */
export async function vouchConfig(username) {
  const headers = await pointsAuthHeaders(username).catch(() => null);
  return headers ? { headers } : {};
}
