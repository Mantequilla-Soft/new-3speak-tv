/**
 * Links into the Settings dialog: /settings/<tab> opens it on that tab.
 *
 * The dialog has five fixed tabs (components/SettingsModal). Older names of the
 * tabs (Content, Connections, Ads & rewards) still resolve, so a bookmark or an
 * old link lands on the tab that holds those settings now.
 *
 * - settingsPath('money')  -> '/settings/money', for an href or a copied link
 * - openSettings('money')  -> opens the dialog over the current page; false when
 *   nothing on the page could open it (then navigate to settingsPath instead)
 * - components/SettingsModal/SettingsLink.jsx does both for a plain link.
 */

export const SETTINGS_TABS = ['general', 'feed', 'money', 'privacy', 'about'];

const ALIASES = {
  content: 'feed',
  connections: 'money',
  rewards: 'money',
  earn: 'money',
  data: 'privacy',
};

/** The tab id for a name or an alias, or null when there is no such tab. */
export function settingsTab(name) {
  if (!name || typeof name !== 'string') return null;
  const id = name.toLowerCase();
  if (SETTINGS_TABS.includes(id)) return id;
  return ALIASES[id] || null;
}

/** The address of a tab: '/settings' for General, else '/settings/<tab>'. */
export function settingsPath(tab) {
  const id = settingsTab(tab);
  return id && id !== 'general' ? `/settings/${id}` : '/settings';
}

export const OPEN_SETTINGS_EVENT = '3speak:open-settings';

/**
 * Opens Settings on `tab` over the page the user is on (the top bar listens,
 * components/nav/Nav.jsx). Returns true when something opened it.
 */
export function openSettings(tab) {
  if (typeof window === 'undefined') return false;
  const ev = new CustomEvent(OPEN_SETTINGS_EVENT, { detail: { tab: settingsTab(tab) }, cancelable: true });
  return !window.dispatchEvent(ev);
}
