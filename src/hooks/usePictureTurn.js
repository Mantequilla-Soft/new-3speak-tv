import { useEffect, useRef } from 'react'
import { createPictureTurn } from '../lib/pictureTurn'
import { useVideoRotation } from '../lib/videoRotation'

/**
 * Shows a video the way its creator turned it (lib/videoRotation.js). One line in every
 * player:
 *
 *   usePictureTurn({ elRef, attached, author, permlink })
 *
 * `attached`  true once elRef holds the <video>, for players that mount it later.
 * `inSpot`    () => boolean, for a player with sponsor spots inside its stream.
 * `off`       something else plays in this <video> right now.
 * Returns the degrees, 0 for a video nobody turned.
 */
export default function usePictureTurn({ elRef, attached = true, author, permlink, inSpot, off = false }) {
  const rotation = useVideoRotation(author, permlink)
  const degrees = off ? 0 : rotation
  const spotRef = useRef(inSpot)
  useEffect(() => { spotRef.current = inSpot })
  const hasSpots = !!inSpot

  useEffect(() => {
    const el = attached ? elRef.current : null
    if (!el || !degrees) return undefined
    const turn = createPictureTurn(el, hasSpots ? { inSpot: () => !!spotRef.current?.() } : {})
    turn.set(degrees)
    return () => turn.destroy()
  }, [elRef, attached, degrees, hasSpots])

  return degrees
}
