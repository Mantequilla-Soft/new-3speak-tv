import { useTranslation } from 'react-i18next';
import { useSimpleLayout, useSimpleUi } from '../../lib/simpleLayout';
import { Icon } from '../v2/Icon';

/** The menu row that opens the layout choice: "Layout", and which one is on. */
export default function LayoutRow({ className, onOpen, role }) {
  const { t } = useTranslation();
  const simple = useSimpleLayout();
  const openLayout = useSimpleUi((s) => s.openLayout);
  return (
    <button type="button" className={className} role={role} onClick={() => { onOpen?.(); openLayout(); }}>
      <Icon name="view_agenda" size={20} className="pn-folder-icon is-plain" />
      <span className="pn-folder-title">{t('simple.layout.title')}</span>
      <span className="simple-menu__value">{t(simple ? 'simple.layout.simple' : 'simple.layout.full')}</span>
    </button>
  );
}
