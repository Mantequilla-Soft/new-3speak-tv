// How far the creator turned a video in the edit window: degrees clockwise (0, 90,
// 180, 270). Stored by the checker for the file the video plays (utils/saveVideoRotation.js)
// and handed out by the player API with everything else about it.
//
// Kept light: the home page loads this, and its player kit only when a preview starts.
import { useEffect, useSyncExternalStore } from 'react'
import { getPlayerUrl } from '../utils/playerUrl'
import { resolveVideoMeta } from './videoMetaCache'

const turns = new Map() // "author/permlink" -> degrees
const listeners = new Set()
const keyOf = (author, permlink) => (author && permlink ? `${String(author).toLowerCase()}/${permlink}` : null)

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The turn of a video, from now on and in every player open in this tab. */
export function noteVideoRotation(author, permlink, degrees) {
  const key = keyOf(author, permlink)
  if (!key) return
  turns.set(key, [90, 180, 270].includes(degrees) ? degrees : 0)
  listeners.forEach((l) => l())
}

// What the player library's ThreeSpeakApi asks: new uploads first, then the old ones.
const api = {
  async fetchVideoMetadata(author, permlink) {
    for (const path of ['/api/embed', '/api/watch']) {
      const r = await fetch(`${getPlayerUrl()}${path}?v=${author}/${permlink}`)
      const d = r.ok ? await r.json() : null
      if (d && !d.error) return d
    }
    return null
  },
}

/** The turn of a video, 0 when it is not known. Shares its request with the rest of the page. */
export async function fetchVideoRotation(author, permlink) {
  const key = keyOf(author, permlink)
  if (!key) return 0
  if (!turns.has(key)) {
    const meta = await resolveVideoMeta(api, author, permlink)
    // Saved in the meantime: that is newer than what was asked for.
    if (meta && !turns.has(key)) noteVideoRotation(author, permlink, meta.isPlaceholder ? 0 : meta.rotation)
  }
  return turns.get(key) || 0
}

/** The turn of a video as state: 0 until it is known, and at once when its creator saves another. */
export function useVideoRotation(author, permlink) {
  const key = keyOf(author, permlink)
  const degrees = useSyncExternalStore(subscribe, () => (key && turns.get(key)) || 0)
  useEffect(() => { fetchVideoRotation(author, permlink) }, [author, permlink])
  return degrees
}
