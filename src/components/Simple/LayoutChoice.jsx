import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { useSimpleUi } from '../../lib/simpleLayout';
import { Dialog, Icon } from '../v2/ui';
import { cx } from '../v2/helpers';
import './Simple.scss';

/** Full or Simple, as two cards with a small drawing of each. Picks at once. */
export default function LayoutChoice({ onPicked }) {
  const { t } = useTranslation();
  const layout = useAppStore((s) => (s.layout === 'simple' ? 'simple' : 'full'));
  const setLayout = useAppStore((s) => s.setLayout);
  const pick = (id) => { setLayout(id); onPicked?.(id); };
  return (
    <div className="layout-choice" role="radiogroup" aria-label={t('simple.layout.title')}>
      {['full', 'simple'].map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={layout === id}
          className={cx('layout-choice__card', layout === id && 'is-on')}
          onClick={() => pick(id)}
        >
          <span className={`layout-choice__pic is-${id}`} aria-hidden="true">
            {Array.from({ length: id === 'full' ? 12 : 7 }, (_, i) => <i key={i} />)}
          </span>
          <span className="layout-choice__name">
            <b>{t(`simple.layout.${id}`)}</b>
            {layout === id && <Icon name="check_circle" size={24} />}
          </span>
          <span className="layout-choice__sub">{t(`simple.layout.${id}Sub`)}</span>
        </button>
      ))}
    </div>
  );
}

/** The same choice as a dialog, opened from either layout's menu (mounted in App). */
export function LayoutDialog() {
  const { t } = useTranslation();
  const open = useSimpleUi((s) => s.layoutOpen);
  const close = useSimpleUi((s) => s.closeLayout);
  return (
    <Dialog open={open} onClose={close} title={t('simple.layout.question')} width={720} closeLabel={t('common.actions.close')}>
      <p className="layout-choice__hint">{t('simple.layout.hint')}</p>
      <LayoutChoice onPicked={close} />
    </Dialog>
  );
}
