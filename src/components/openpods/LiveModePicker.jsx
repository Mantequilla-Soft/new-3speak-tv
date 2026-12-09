import { useTranslation } from 'react-i18next';
import { ChoiceCard } from '../v2/ui';

/**
 * Solo or Group, on top of the create form (/openpods). The Create menu has
 * one "Go live" entry; this picks what the form creates: a solo stream
 * ('standalone', the stepped Stream Studio) or a group chat with guests
 * ('conference'). The page keys the form, its steps and the studio tabs off
 * the value, as it did when the menu had two entries.
 *
 * value: 'standalone' | 'conference'. onChange(next) only fires on a change.
 */
export default function LiveModePicker({ value, onChange }) {
  const { t } = useTranslation();
  const options = [
    { id: 'standalone', icon: 'sensors', title: t('live.createMode.solo'), sub: t('misc.uploadLinks.subtitles.goLiveNow') },
    { id: 'conference', icon: 'groups', title: t('live.createMode.group'), sub: t('misc.uploadLinks.subtitles.groupChat') },
  ];
  return (
    <div className="openpods-mode-pick v2-choices is-grid" role="radiogroup" aria-label={t('live.createForm.modeLabel')}>
      {options.map((o) => (
        <ChoiceCard
          key={o.id}
          icon={o.icon}
          title={o.title}
          sub={o.sub}
          selected={value === o.id}
          onClick={() => { if (value !== o.id) onChange?.(o.id); }}
        />
      ))}
    </div>
  );
}
