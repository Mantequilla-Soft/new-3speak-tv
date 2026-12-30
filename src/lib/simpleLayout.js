import { create } from 'zustand';
import { useAppStore } from './store';

/**
 * The two layouts of 3Speak: 'full' (the usual pages) and 'simple' (fewer
 * things on screen, larger text, nothing moving by itself; everything else sits
 * behind the Content and Menu buttons, tabs and folds). No feature is missing in simple, it is
 * only one press further away. The choice is per browser (store `layout`), made
 * in the menu or in Settings, never offered by a popup (owner 2026-12-30).
 *
 * CSS: <html data-layout="simple"> (styles/simple-layout.scss), set by lib/store.js.
 */
export const LAYOUTS = ['full', 'simple'];

export const useSimpleLayout = () => useAppStore((s) => s.layout === 'simple');
export const isSimpleLayout = () => useAppStore.getState().layout === 'simple';

/** The simple layout's two menus (Content and Menu), and the dialog that picks the layout: open or not. */
export const useSimpleUi = create((set) => ({
  menuOpen: false,
  // Which one: 'content' (what there is to watch) or 'menu' (the account and 3Speak).
  menuKind: 'menu',
  layoutOpen: false,
  // Unread notifications, kept by the top bar (SimpleMenuButton) for the menu.
  unread: 0,
  setUnread: (unread) => set({ unread }),
  openContent: () => set({ menuOpen: true, menuKind: 'content' }),
  openMenu: () => set({ menuOpen: true, menuKind: 'menu' }),
  closeMenu: () => set({ menuOpen: false }),
  openLayout: () => set({ layoutOpen: true, menuOpen: false }),
  closeLayout: () => set({ layoutOpen: false }),
}));
