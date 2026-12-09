import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DockTile, Dialog, MenuRow } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import './WatchDock.scss';

// Room kept free at the window's bottom edge (the fixed "Powered by Hive" strip)
// and top edge (the nav), and the gap between the tiles and the popover.
const EDGE_BOTTOM = 56;
const EDGE_TOP = 72;
const GAP = 8;

/**
 * Where the popover goes: under the tiles when it fits there, else above them
 * when there is more room above (owner 2026-12-02: with the page scrolled to
 * the top it opened behind the bottom strip). `maxHeight` caps it to the room
 * on the side it opens to; it scrolls inside then.
 */
export function popoverPlacement(anchor, menuHeight, viewportHeight) {
  const below = viewportHeight - anchor.bottom - GAP - EDGE_BOTTOM;
  const above = anchor.top - GAP - EDGE_TOP;
  const up = menuHeight > below && above > below;
  return { up, maxHeight: Math.max(160, Math.floor(up ? above : below)) };
}

// One action. `lock` (lockProps from PlayVideo) is spread last so a locked
// action keeps its title and refuses the click with the reason.
const actionProps = (item, onClick) => ({
  onClick,
  title: item.title || undefined,
  'aria-label': item.ariaLabel || undefined,
  disabled: item.disabled || undefined,
  ...(item.lock || {}),
});

/**
 * The More menu's contents (07d), the same in the popover and the sheet: a grid
 * of tiles, then rows. `close` shuts the menu; an item with `keepOpen` gets it
 * as its handler's second argument instead. Also the live page's More menu.
 */
export function WatchMoreMenu({ tiles = [], rows = [], close }) {
  const runMenu = (item) => (e) => {
    if (!item.keepOpen) close();
    item.onClick?.(e, close);
  };

  return (
    <div className="wv2-more">
      {tiles.length > 0 && (
        <div className="wv2-more__grid">
          {tiles.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={cx('wv2-more__tile', item.active && `is-on is-${item.tone || 'accent'}`)}
              aria-keyshortcuts={item.keys || undefined}
              {...actionProps(item, runMenu(item))}
            >
              <Icon name={item.icon} size={24} fill={!!item.active} />
              <span className="wv2-more__label">
                <span>{item.label}</span>
                {item.kbd && <kbd className="wv2-more__kbd" aria-hidden="true">{item.kbd}</kbd>}
              </span>
            </button>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className="wv2-more__rows">
          {rows.map((item) => (
            <MenuRow key={item.id} icon={<Icon name={item.icon} size={20} />} danger={item.danger} on={item.active} className={cx(item.muted && 'is-muted')} {...actionProps(item, runMenu(item))}>
              {item.label}
            </MenuRow>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The action dock under the player (Watch v2, 02): 60px tiles for the main
 * actions, and a "More" tile that opens the video action menu (07d): a grid of
 * tiles for the extras, then rows, the destructive one in accent. On a wide
 * screen the menu is a popover under the tile; on a narrow one it is a sheet.
 *
 * tiles / moreTiles / moreRows: [{ id, icon, label, onClick(e, close), active,
 * tone, fill, title, ariaLabel, disabled, lock, danger, muted, wideOnly,
 * narrowOnly, keepOpen, primary, kbd, keys }]. `kbd` is the key chip a menu
 * tile shows ("S"), `keys` its aria-keyshortcuts ("Shift+S"); `muted` greys a
 * row (the feed-tuning rows of 07d). A `primary` tile is tinted at rest. `keepOpen` leaves the menu open after the click (the reblog's
 * first tap only arms it); the handler gets `close` to shut it itself.
 */
export default function WatchDock({ tiles, moreTiles = [], moreRows = [], wide, className }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const close = () => setOpen(false);

  // Popover: a click outside or Esc closes it. The sheet brings its own.
  useEffect(() => {
    if (!open || !wide) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, wide]);

  // Measured before paint, so it never flashes on the wrong side.
  useLayoutEffect(() => {
    if (!open || !wide) { setPlace(null); return undefined; }
    const measure = () => {
      const anchor = wrapRef.current?.getBoundingClientRect();
      const menuEl = menuRef.current;
      if (!anchor || !menuEl) return;
      setPlace(popoverPlacement(anchor, menuEl.scrollHeight, window.innerHeight));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure);
    };
  }, [open, wide]);

  const visible = (item) => item && !(wide ? item.narrowOnly : item.wideOnly);
  const extraTiles = moreTiles.filter(visible);
  const extraRows = moreRows.filter(visible);
  const hasMore = extraTiles.length + extraRows.length > 0;

  const menu = <WatchMoreMenu tiles={extraTiles} rows={extraRows} close={close} />;

  return (
    <div className={cx('wv2-dock', className)} ref={wrapRef}>
      <div className="wv2-dock__tiles">
        {tiles.filter(visible).map((item) => (
          <DockTile
            key={item.id}
            icon={item.icon}
            iconSize={24}
            label={item.label}
            active={item.active}
            tone={item.tone}
            fill={item.fill}
            // The primary tiles (vote, Share & earn) wear the accent tint at rest
            // (02), icon and label in the text colour (owner 2026-12-01);
            // aria-pressed still says whether it is on.
            className={cx(`wv2-dock__${item.id}`, item.primary && 'is-on is-accent is-primary', item.primary && item.active && 'is-voted')}
            {...actionProps(item, (e) => item.onClick?.(e, close))}
          />
        ))}
        {hasMore && (
          <DockTile
            icon="more_horiz"
            label={t('spotlight.icons.plus')}
            active={open}
            tone="cyan"
            fill={false}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          />
        )}
      </div>
      {open && wide && (
        <div
          ref={menuRef}
          className={cx('v2-menu wv2-dock__menu', place?.up && 'wv2-dock__menu--up')}
          style={place ? { maxHeight: place.maxHeight } : undefined}
          role="menu"
        >
          {menu}
        </div>
      )}
      {!wide && (
        <Dialog open={open} onClose={close} title={t('spotlight.icons.plus')} closeLabel={t('common.actions.close')} className="wv2-more-sheet">
          {menu}
        </Dialog>
      )}
    </div>
  );
}
