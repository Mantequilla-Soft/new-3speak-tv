import { createContext, useContext, useEffect, useReducer } from 'react';
import { createPortal } from 'react-dom';

// The document portals and outside-click listeners belong to: the page's own,
// or the audio player's pop-out window while the player sits in there
// (components/GlobalAudioPlayer/AudioPip.jsx). Outside a provider, the page's.
export const PortalDocContext = createContext(null);

export const usePortalDoc = () => useContext(PortalDocContext) || document;

/**
 * The element a popup portals into. In fullscreen only the fullscreen
 * element's subtree is painted, so a dialog opened there (the fullscreen
 * player's action row, playVideo/FullscreenActions) goes inside it, or it
 * would open unseen. A turned phone's CSS fullscreen (.landscape-fullscreen,
 * fixed at z-index 9999) counts too. Otherwise, and when the whole page is
 * fullscreen, the body as always.
 */
export function portalRoot(doc = document) {
  return fullscreenOf(doc) || doc.querySelector('.landscape-fullscreen') || doc.body;
}

/**
 * portalRoot that follows fullscreen while the popup is open: leaving
 * fullscreen with the popup still up moves it back to the body.
 */
export function usePortalRoot(doc = document, active = true) {
  const [, rerender] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    if (!active) return undefined;
    doc.addEventListener('fullscreenchange', rerender);
    return () => doc.removeEventListener('fullscreenchange', rerender);
  }, [doc, active]);
  return portalRoot(doc);
}

// The element in fullscreen, or null; the whole page in fullscreen counts as none.
const fullscreenOf = (doc) => {
  const fs = doc.fullscreenElement;
  return fs && fs !== doc.documentElement && fs !== doc.body ? fs : null;
};

/** The element in fullscreen (see fullscreenOf), kept current. */
export function useFullscreenElement(doc = document) {
  const [, rerender] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    doc.addEventListener('fullscreenchange', rerender);
    return () => doc.removeEventListener('fullscreenchange', rerender);
  }, [doc]);
  return fullscreenOf(doc);
}

/**
 * Its children inside the element in fullscreen while there is one, in place
 * otherwise. The app's toasts go through it (App.jsx): a toast raised over the
 * fullscreen player (its action row) shows there instead of behind it.
 */
export function InFullscreen({ children }) {
  const el = useFullscreenElement();
  return el ? createPortal(children, el) : children;
}
