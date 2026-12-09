// How an audio upload is published (AudioUploadModal):
//   'snaps'  → each audio = a comment under the latest peak.snaps container
//   'single' → 1 audio embedded in a standalone Hive post (1 track only)
//   'album'  → a main post (no audio) + each audio as a comment reply (2+ tracks)

// The mode a set of tracks starts with: one track is its own post, more are an
// album. A mode the creator picked stays while the track count allows it
// (a standalone post holds exactly one track, an album two or more; snaps any).
export function modeForTracks(count, current = null) {
  if (current === 'snaps') return 'snaps';
  if (current === 'single' && count <= 1) return 'single';
  if (current === 'album' && count >= 2) return 'album';
  return count >= 2 ? 'album' : 'single';
}
export function modeFits(mode, count) {
  if (mode === 'single') return count === 1;
  if (mode === 'album') return count >= 2;
  return count >= 1;
}
