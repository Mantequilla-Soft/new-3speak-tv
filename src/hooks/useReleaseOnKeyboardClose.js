import { useEffect } from 'react';

// Android closes the on-screen keyboard (back key, swipe) without taking the
// focus off the field. On a full-screen page the browser can then keep the page
// shifted up, with a black band where the keys were, until the field lets go.
// So: once the visible height has shrunk for the keyboard and grown back while
// the field still has focus, blur it and undo whatever was scrolled to show it.

// Less than this many px is an address bar, not a keyboard.
const MIN_KEYBOARD = 80;

export default function useReleaseOnKeyboardClose(ref) {
  useEffect(() => {
    const vv = typeof window === 'undefined' ? null : window.visualViewport;
    if (!vv) return undefined;
    let full = vv.height;   // the tallest seen at this width
    let width = vv.width;
    let open = false;

    const onResize = () => {
      // Turned the phone, or pinch zoom: not the keyboard. Start over.
      if (Math.abs(vv.width - width) > 1) {
        width = vv.width;
        full = vv.height;
        open = false;
        return;
      }
      full = Math.max(full, vv.height);
      const hidden = full - vv.height;
      const el = ref.current;
      if (hidden >= MIN_KEYBOARD) {
        if (el && document.activeElement === el) open = true;
        return;
      }
      if (!open) return;
      open = false;
      if (!el) return;
      if (document.activeElement === el) el.blur();
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (p.scrollTop) p.scrollTop = 0;
      }
      window.scrollTo(0, 0);
    };

    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, [ref]);
}
