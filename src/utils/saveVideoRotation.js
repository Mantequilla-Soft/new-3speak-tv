import axios from 'axios'
import { CHECKER_URL, CHECKER_API_KEY } from './config'
import { getPlayerUrl } from './playerUrl'
import { withVideoOwnerProof } from './videoOwnerProof'
import { noteVideoRotation } from '../lib/videoRotation'

/**
 * Stores how far the creator turned one of their own videos (degrees clockwise) and
 * shows it in every player open in this tab. `asset` is the video's own id, which some
 * players load it by.
 */
export async function saveVideoRotation(author, permlink, rotation, { asset } = {}) {
  await axios.put(`${CHECKER_URL}/video/rotation`,
    await withVideoOwnerProof({ owner: author, permlink, rotation }, 'rotation', author, permlink, { establish: true }),
    { headers: { Authorization: `Bearer ${CHECKER_API_KEY}` } })
  for (const p of new Set([permlink, asset].filter(Boolean))) {
    noteVideoRotation(author, p, rotation)
    // The browser keeps the player's answer for five minutes; a reload would show the old turn.
    fetch(`${getPlayerUrl()}/api/embed?v=${author}/${p}`, { cache: 'reload' }).catch(() => {})
  }
}
