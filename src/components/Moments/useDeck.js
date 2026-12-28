import { useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

/**
 * The swipe player's place in the address (`?m=<permlink>`). Opening adds an entry
 * to the history, so Back closes it; swiping replaces that entry. Opened from a
 * shared link there is no entry of ours to go back to, and closing just drops the
 * parameter. Everything else in the address (a profile's `tab`) stays.
 */
export default function useDeck(items) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const pushed = useRef(false);
  const at = params.get('m');
  const index = at ? items.findIndex((m) => m.permlink === at) : -1;
  const show = (i, replace) => setParams((p) => { p.set('m', items[i].permlink); return p; }, { replace });
  return {
    wanted: at,
    index,
    open: (i) => { pushed.current = true; show(i, false); },
    move: (i) => show(i, true),
    close: () => {
      if (pushed.current) { pushed.current = false; navigate(-1); } else setParams((p) => { p.delete('m'); return p; }, { replace: true });
    },
    leave: () => { pushed.current = false; },
  };
}
