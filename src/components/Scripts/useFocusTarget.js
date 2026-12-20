import { useEffect } from 'react';

/**
 * Scroll to the block, shot or frame a comment points at (`focus` = { kind, id,
 * at }), and mark it for a moment (.is-focus). Elements carry data-focus="<kind>:<id>".
 */
export default function useFocusTarget(focus, kind) {
  useEffect(() => {
    if (!focus || focus.kind !== kind || !focus.id) return undefined;
    let el = null;
    const t1 = setTimeout(() => {
      el = document.querySelector(`[data-focus="${kind}:${CSS?.escape ? CSS.escape(focus.id) : focus.id}"]`);
      if (!el) return;
      el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      el.classList.add('is-focus');
    }, 60);
    const t2 = setTimeout(() => el?.classList.remove('is-focus'), 2200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [focus, kind]);
}
