import { isProfilePath, isWatchPath } from '../../utils/urls';

// Where the mini player stays away, matched as path prefixes (subpaths
// included): the studios and the upload flow, the Shorts feed (Stories too),
// live streams (/watch/<room>, /l/<room>) and the audio pages, which bring a
// player of their own.
const HIDDEN_PREFIXES = ['/embed-studio', '/studio', '/upload', '/shorts', '/watch', '/l', '/audio'];

export function miniPlayerHiddenOn(pathname) {
  const p = String(pathname || '');
  if (HIDDEN_PREFIXES.some((r) => p === r || p.startsWith(`${r}/`))) return true;
  return isWatchPath(p) || isProfilePath(p);
}
