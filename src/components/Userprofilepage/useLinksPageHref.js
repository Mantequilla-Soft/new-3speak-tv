import { useEffect, useState } from 'react';
import { fetchSpotlight } from '../../utils/spotlight';

/**
 * The creator's links page (/links/<user>) when a visitor's screen needs a way
 * to it, else null. The More menu of the channel header lists it from this.
 *
 * The framed links page beside the Overview tab (ProfileLinksPanel) only exists
 * from 1025px up, so below that a visitor had no way to reach the page at all.
 * This is its exact complement: same breakpoint, other side of it. Only once
 * the creator is known to have a page: a way through to an empty one is worse
 * than none. A plain href, not a router path: /links/<user> is standalone HTML
 * served by nginx, and it carries its own way back to the profile.
 */
export function useLinksPageHref(username) {
  const [isNarrow, setIsNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const on = () => setIsNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const [hasPage, setHasPage] = useState(false);
  useEffect(() => {
    if (!isNarrow || !username) return undefined;
    let alive = true;
    fetchSpotlight(username)
      .then((r) => { if (alive) setHasPage(!!(r.exists && r.page?.sections?.length)); })
      .catch(() => { if (alive) setHasPage(false); });
    return () => { alive = false; };
  }, [isNarrow, username]);

  return isNarrow && hasPage ? `/links/${username}` : null;
}

export default useLinksPageHref;
