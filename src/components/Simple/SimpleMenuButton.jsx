import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { useSimpleUi } from '../../lib/simpleLayout';
import { useHiveNotifications } from '../../hooks/useHiveNotifications';
import { Icon } from '../v2/Icon';
import './Simple.scss';

/**
 * "Menu (3 new)" in the simple layout's top bar. It also counts the unread
 * notifications, for itself, the bottom bar and the menu's Notifications row.
 */
export default function SimpleMenuButton() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const authenticated = useAppStore((s) => s.authenticated);
  const openMenu = useSimpleUi((s) => s.openMenu);
  const open = useSimpleUi((s) => s.menuOpen && s.menuKind === 'menu');
  const setUnread = useSimpleUi((s) => s.setUnread);
  const { unreadCount } = useHiveNotifications(authenticated ? user : null, { limit: 1 });
  useEffect(() => { setUnread(unreadCount); }, [unreadCount, setUnread]);
  return (
    <button type="button" className="v2-btn v2-btn--secondary h48 simple-menu-btn" onClick={openMenu} aria-haspopup="dialog" aria-expanded={open}>
      <Icon name="menu" size={24} />
      <span className="v2-btn__label">{t('simple.menu.title')}{unreadCount > 0 ? ` (${t('simple.menu.unread', { count: unreadCount })})` : ''}</span>
    </button>
  );
}

/** "Content", beside the logo: opens the menu of what there is to watch. */
export function SimpleContentButton() {
  const { t } = useTranslation();
  const openContent = useSimpleUi((s) => s.openContent);
  const open = useSimpleUi((s) => s.menuOpen && s.menuKind === 'content');
  return (
    <button type="button" className="v2-btn v2-btn--secondary h48 simple-menu-btn simple-content-btn" onClick={openContent} aria-haspopup="dialog" aria-expanded={open}>
      <Icon name="grid_view" size={24} />
      <span className="v2-btn__label">{t('simple.menu.content')}</span>
    </button>
  );
}
