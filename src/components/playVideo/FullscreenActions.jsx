import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import { WatchMoreMenu } from './WatchDock';
import './FullscreenActions.scss';

/**
 * The watch page's main actions as a small row over the fullscreen player
 * (owner 2026-12-27, "like on YouTube"): bottom right, just above the
 * timeline. It sits inside the control bar (VideoControls `actionsSlot`), so
 * it comes and goes with the bar and hovering it keeps the bar up. Icons only,
 * the label shows as a tooltip above the button. More opens the dock's menu
 * (WatchMoreMenu) above the row.
 *
 * tiles / moreTiles / moreRows: items in the dock's shape (WatchDock), already
 * picked for fullscreen by PlayVideo. An item with `stay` runs right here: its
 * dialog portals into the fullscreen player (utils/portalDocument). Every
 * other item opens something below the video (the comments, the stats, a new
 * page), so `leave(run)` takes the player out of fullscreen first and runs it
 * after; otherwise it would open where nobody can see it.
 *
 * raised: the timeline carries flags (reactions, timestamped comments) whose
 * avatars stand above the bar; the row moves up clear of them (owner 2026-12-27).
 */
export default function FullscreenActions({ tiles = [], moreTiles = [], moreRows = [], leave, raised = false }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const close = () => setOpen(false);

  // The menu: a click outside or Esc closes it.
  useEffect(() => {
    if (!open) return undefined;
    const doc = wrapRef.current?.ownerDocument || document;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
    };
    doc.addEventListener('mousedown', onDown);
    doc.addEventListener('keydown', onKey, true);
    return () => {
      doc.removeEventListener('mousedown', onDown);
      doc.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const runner = (item) => (e, closeMenu) => {
    if (item.stay || !leave) item.onClick?.(e, closeMenu || close);
    else leave(() => item.onClick?.(e, closeMenu || close));
  };
  // The menu's items run through the same door as the row's.
  const wrapped = (items) => items.map((item) => ({ ...item, onClick: runner(item) }));
  const menuTiles = wrapped(moreTiles);
  const menuRows = wrapped(moreRows);
  const hasMore = menuTiles.length + menuRows.length > 0;
  const moreLabel = t('spotlight.icons.plus');

  // Clicks stay here: the video behind toggles play/pause on a click.
  const stop = (e) => e.stopPropagation();

  return (
    <div
      className={cx('fs-actions', raised && 'is-raised')}
      ref={wrapRef}
      role="toolbar"
      aria-label={t('watch.actions.openActions')}
      onClick={stop}
      onDoubleClick={stop}
      onTouchEnd={stop}
    >
      {tiles.map((item) => {
        const label = item.ariaLabel || item.label;
        return (
          <button
            key={item.id}
            type="button"
            className={cx('fs-actions__btn', `fs-actions__btn--${item.id}`, item.active && 'is-on')}
            aria-label={label}
            aria-pressed={item.active ?? undefined}
            data-tip={item.title || label}
            disabled={item.disabled || undefined}
            onClick={(e) => runner(item)(e)}
            {...(item.lock || {})}
          >
            <Icon name={item.icon} size={22} fill={!!(item.fill || item.active)} />
          </button>
        );
      })}
      {hasMore && (
        <button
          type="button"
          className={cx('fs-actions__btn', open && 'is-open')}
          aria-label={moreLabel}
          data-tip={open ? undefined : moreLabel}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="more_horiz" size={22} />
        </button>
      )}
      {open && (
        <div className="v2-menu fs-actions__menu" role="menu">
          <WatchMoreMenu tiles={menuTiles} rows={menuRows} close={close} />
        </div>
      )}
    </div>
  );
}
