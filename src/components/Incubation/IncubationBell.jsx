import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAppStore } from '../../lib/store';
import {
  fetchIncubationNotifications, markIncubationNotificationsRead, handleAvatar,
} from '../../lib/incubation';
// The trigger wears NotificationBell's own classes, so it is styled by rules
// already proven in this exact nav slot rather than by a second set of my own
// that has to re-derive the size, colour and hover of a nav icon button. Its
// stylesheet is imported here too, so those rules are present whichever bell
// the nav decides to render.
import '../nav/NotificationBell.scss';
import './IncubationBell.scss';
import { useTranslation, Trans } from 'react-i18next';
import { formatTimeAgo } from '../../i18n';
import { Icon } from '../v2/ui';
import PremiumBadge from '../PremiumBadge/PremiumBadge';

const REFRESH_MS = 60 * 1000;

const when = (at) => formatTimeAgo(at, { style: 'narrow' });

// The actor's name in a bell row, with their mark right after it. Only for
// accounts on Hive: a warm-up handle can share a Hive name it does not own.
function ActorName({ account, children }) {
  return <strong>{children}{account && <PremiumBadge username={account} size={11} />}</strong>;
}

/**
 * The notification bell for someone with no Hive account.
 *
 * A SIBLING of NotificationBell rather than a branch inside it. That component
 * is built end to end around bridge.account_notifications -- grouping, whale
 * detection, push subscriptions, 3Speak post resolution -- and none of it
 * applies to a feed derived from two collections. Threading a second source
 * through it would have made both harder to follow.
 *
 * Renders for incubating users only, in the slot the Hive bell occupies for
 * everyone else.
 */
export default function IncubationBell() {
  const { t } = useTranslation();
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();

  const load = useCallback(() => {
    if (!incubationHandle) return;
    fetchIncubationNotifications()
      .then((d) => setData({ items: d.items || [], unread: d.unread || 0 }))
      .catch(() => { /* the bell is not worth an error in the nav */ });
  }, [incubationHandle]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!incubationHandle) return null;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    // Cleared on open, not on close: the list is on screen the moment it opens,
    // so that is when it has been seen.
    if (next && data.unread > 0) {
      setData((d) => ({ ...d, unread: 0 }));
      markIncubationNotificationsRead().catch(() => { /* it will clear next time */ });
    }
  };

  return (
    <div className="notif-bell-wrapper inc-bell" ref={ref}>
      <button
        type="button"
        className="notif-bell-btn"
        title={t('common.nav.notifications')}
        onClick={toggle}
        aria-label={data.unread ? t('incubation.bell.unreadAria', { count: data.unread }) : t('common.nav.notifications')}
      >
        <Icon name="notifications" size={22} />
        {data.unread > 0 && <span className="inc-bell-dot">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>

      {open && (
        <div className="inc-bell-menu" role="dialog" aria-label={t('common.nav.notifications')}>
          <header className="v2-eyebrow">{t('common.nav.notifications')}</header>
          {data.items.length === 0 ? (
            <p className="inc-bell-empty">
              {t('incubation.bell.empty')}
            </p>
          ) : (
            <ul>
              {data.items.map((n) => (
                <li key={`${n.type}-${n.replyPermlink || n.permlink}-${n.at}`}>
                  <Link
                    to={`/@${incubationHandle}/${n.permlink}`}
                    onClick={() => setOpen(false)}
                  >
                    <img
                      src={n.actor.onChain
                        ? `/img/u/${n.actor.name}/avatar/small`
                        : handleAvatar(n.actor.name)}
                      alt=""
                      onError={(e) => { e.target.src = handleAvatar(n.actor.name); }}
                    />
                    <span className="inc-bell-text">
                      <span className="inc-bell-line">
                        <Icon name={n.type === 'reply' ? 'reply' : 'favorite'} size={14} fill={n.type !== 'reply'} className={n.type === 'reply' ? 'is-reply' : 'is-like'} />
                        <Trans
                          i18nKey={n.type === 'reply' ? 'incubation.bell.replied' : 'incubation.bell.liked'}
                          values={{ name: n.actor.name }}
                          components={{ b: <ActorName account={n.actor.onChain ? n.actor.name : null} /> }}
                        />
                      </span>
                      {n.excerpt && <span className="inc-bell-excerpt">{n.excerpt}</span>}
                      <span className="inc-bell-when num">{when(n.at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
