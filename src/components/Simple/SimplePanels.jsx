import { cx } from '../v2/helpers';
import { Icon } from '../v2/Icon';
import './Simple.scss';

/**
 * The watch page's panels (Comments, Transcript, Chapters, ...) in the simple
 * layout: one labelled row each, opened in place, any number at a time. Same
 * tab list as WatchTabs. A `keepMounted` one stays in the DOM while closed (the
 * comment draft, the live chat's portal).
 */
export default function SimplePanels({ tabs, open, onToggle, label, panelRef }) {
  const list = tabs.filter(Boolean);
  if (!list.length) return null;
  return (
    <section className="simple-panels wv2-side is-simple" aria-label={label} ref={panelRef}>
      {list.map((tab) => {
        const on = open.has(tab.id);
        return (
          <div key={tab.id} className={cx('simple-fold is-row', on && 'is-open')} id={`simple-panel-${tab.id}`}>
            <h2 className="simple-fold__h">
              <button type="button" className="simple-fold__head" aria-expanded={on} aria-controls={`simple-panel-body-${tab.id}`} onClick={() => onToggle(tab.id, !on)}>
                <span>{tab.simpleLabel || tab.label}{tab.count ? ` (${tab.count})` : ''}</span>
                <Icon name={on ? 'expand_less' : 'expand_more'} size={24} className="simple-fold__chev" />
              </button>
            </h2>
            {(on || tab.keepMounted) && (
              <div className={cx('simple-fold__body', tab.id === 'chat' && 'is-chat')} id={`simple-panel-body-${tab.id}`} hidden={!on}>{tab.content}</div>
            )}
          </div>
        );
      })}
    </section>
  );
}
