import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSimpleLayout } from '../../lib/simpleLayout';
import { Icon } from '../v2/Icon';
import { cx } from '../v2/helpers';
import './Simple.scss';

/**
 * Part of a page that the simple layout folds away behind one labelled button.
 * In the full layout it is only its children, with no markup of its own.
 *
 * `row`: a full-width row (the watch page's lists) instead of a button.
 * `open` / `onToggle`: controlled by the page; otherwise it keeps its own state.
 * `keepMounted`: hidden, not removed, while closed (drafts, portals).
 */
export default function SimpleFold({ label, count, icon = 'tune', row = false, open, onToggle, keepMounted = false, className, id: idProp, children }) {
  const { t } = useTranslation();
  const simple = useSimpleLayout();
  const [own, setOwn] = useState(false);
  const autoId = useId();
  if (!simple) return children;
  const isOpen = open ?? own;
  const id = idProp || autoId;
  const toggle = () => (onToggle ? onToggle(!isOpen) : setOwn(!isOpen));
  return (
    <div className={cx('simple-fold', row && 'is-row', isOpen && 'is-open', className)}>
      <button type="button" className="simple-fold__head" aria-expanded={isOpen} aria-controls={id} onClick={toggle}>
        {!row && <Icon name={icon} size={24} />}
        <span>{label || t('simple.options')}{count ? ` (${count})` : ''}</span>
        <Icon name={isOpen ? 'expand_less' : 'expand_more'} size={24} className="simple-fold__chev" />
      </button>
      {(isOpen || keepMounted) && <div className="simple-fold__body" id={id} hidden={!isOpen}>{children}</div>}
    </div>
  );
}
