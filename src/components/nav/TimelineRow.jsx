import { pressKeys } from '../../lib/pressable';
/**
 * The frame of a notification row that is not on Hive (points earned, a new
 * podcast episode, the checker's "went live" / collab invite), so each source
 * draws the same row wherever it shows:
 *
 * - `section`: a row of that source's own section (the bell's 3SP and Pods
 *   tabs, the 3SP chip of /notifications), StoryNotifications.scss look;
 * - `bell`: a sibling of the bell's Hive rows under All, placed by its time
 *   among them (NotificationBell.scss `.notif-row`), a keyboard menu item;
 * - `page`: a sibling of the Hive rows in a time section of /notifications
 *   (Notifications.scss `.notifications-row`).
 *
 * `media` fills the avatar slot (the row picks it per variant), `msg` is the
 * sentence, `meta` the line under it, `extra` anything below (invite buttons).
 * `kind` names the source in the class (`notif-row-points`, ...).
 */
export default function TimelineRow({ variant = 'section', kind, className = '', unseen, onOpen, media, msg, meta, extra }) {
  const more = className ? ` ${className}` : '';

  if (variant === 'bell') {
    return (
      <li
        className={`notif-row notif-row-${kind}${more}${unseen ? ' notif-row-unread' : ''}`}
        role="menuitem"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          onOpen();
        }}
      >
        <div className="notif-avatar-wrap">{media}</div>
        <div className="notif-body">
          <div className="notif-msg">{msg}</div>
          <div className="notif-meta">{meta}</div>
          {extra}
        </div>
        {unseen && <span className="notif-unread-dot" aria-hidden="true" />}
      </li>
    );
  }

  if (variant === 'page') {
    return (
      <li className={`notifications-row notifications-row-${kind}${more}${unseen ? ' unread' : ''}`} {...pressKeys(onOpen)} role={undefined} onClick={onOpen}>
        <div className="notifications-avatar-wrap">{media}</div>
        <div className="notifications-body">
          <div className="notifications-msg">{msg}</div>
          <div className="notifications-meta">{meta}</div>
          {extra}
        </div>
        {unseen && <span className="notifications-unread-dot" aria-hidden="true" />}
      </li>
    );
  }

  return (
    <li className={`podcast-notif ${kind}-notif${more}${unseen ? ' podcast-notif--unseen' : ''}`} {...pressKeys(onOpen)} role={undefined} onClick={onOpen}>
      {media}
      <div className="podcast-notif-body">
        <div className="podcast-notif-msg">{msg}</div>
        <div className="podcast-notif-age">{meta}</div>
        {extra}
      </div>
    </li>
  );
}

/** The time line under a row's message, per variant ("3SP · 2h" on the page). */
export function RowMeta({ variant, label, time, children }) {
  if (variant === 'page') {
    return (
      <>
        {children}
        {label && <span className="notifications-type">{label}</span>}
        {label && <span className="notifications-dot">·</span>}
        <span className="notifications-time">{time}</span>
      </>
    );
  }
  if (variant === 'bell') return <>{children}<span className="notif-time">{time}</span></>;
  return <>{children}{time}</>;
}
