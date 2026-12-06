import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../lib/store';
import { aiKey, isAiFlagged, loadAiFlags } from '../utils/aiFlags';

/**
 * "Hide AI-generated" for a list that is cut to a few cards (the search page's
 * previews, "More like this"): Card3 drops AI cards on its own, but only after
 * the list was cut, so a preview would come up short and cards would blink out.
 * This drops them first. A video only comes through once the checker answered
 * for it, and the list stops at the first one still waiting, so nothing shows
 * and then goes. The viewer's own videos always stay, as in Card3.
 *
 * `keysOf(item)`: [author, permlink] pairs the checker may know the video by.
 * Costs nothing with the setting off.
 */
export default function useHideAiFilter(items, keysOf) {
  const hideAi = useAppStore((s) => s.hideAi);
  const viewer = String(useAppStore((s) => s.user) || '').toLowerCase();
  const keyLists = useMemo(
    () => (hideAi ? items.map((x) => keysOf(x).map(([a, p]) => aiKey(a, p)).filter(Boolean)) : []),
    // keysOf is a module-level function at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, hideAi],
  );
  const joined = useMemo(() => [...new Set(keyLists.flat())].join('\n'), [keyLists]);
  const [answered, setAnswered] = useState('');
  useEffect(() => {
    if (!joined) return undefined;
    let alive = true;
    loadAiFlags(joined.split('\n')).then(() => { if (alive) setAnswered(joined); });
    return () => { alive = false; };
  }, [joined]);

  return useMemo(() => {
    if (!hideAi) return { items, pending: false };
    const known = new Set(answered ? answered.split('\n') : []);
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const keys = keyLists[i] || [];
      const own = !!viewer && keysOf(items[i]).some(([a]) => String(a || '').toLowerCase() === viewer);
      if (own) { out.push(items[i]); continue; }
      if (keys.some((k) => !known.has(k))) return { items: out, pending: true };
      if (!keys.some((k) => { const [a, ...p] = k.split('/'); return isAiFlagged(a, p.join('/')); })) out.push(items[i]);
    }
    return { items: out, pending: false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, keyLists, answered, hideAi, viewer]);
}
