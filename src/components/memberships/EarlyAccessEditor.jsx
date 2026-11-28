import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Field } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { toastIn } from '../../utils/toast';
import { formatDate } from '../../i18n';
import { fetchGatedPublicAt, saveGatedPublicAt, toLocalInput, validPublicAt } from '../../lib/memberships';
import './memberships.scss';

const toast = toastIn('Memberships');

/**
 * 🔐 Early access on the creator's own members-only video (watch page, next to
 * the guest list): members first, everyone from the date picked. The preview
 * API re-checks ownership; the gate stores the date.
 */
export default function EarlyAccessEditor({ permlink }) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [current, setCurrent] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let gone = false;
    fetchGatedPublicAt(permlink)
      .then(({ publicAt }) => { if (!gone) { setCurrent(publicAt); setValue(toLocalInput(publicAt)); } })
      .catch(() => {})
      .finally(() => { if (!gone) setLoaded(true); });
    return () => { gone = true; };
  }, [permlink]);

  const save = async (next) => {
    setSaving(true);
    try {
      const at = await saveGatedPublicAt(permlink, next);
      setCurrent(at);
      setValue(toLocalInput(at));
      toast.success(at ? t('memberships.earlyAccess.saved') : t('memberships.earlyAccess.cleared'));
    } catch (err) {
      toast.error(err?.message || t('memberships.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const iso = value ? new Date(value).toISOString() : null;
  const invalid = !!value && !validPublicAt(iso);
  const isOpen = current && new Date(current).getTime() <= Date.now();

  return (
    <Card className="mearly" dense>
      <div className="mearly__head">
        <Icon name="schedule" size={18} />
        <span>{t('memberships.earlyAccess.label')}</span>
        <span className="v2-field__hint">
          {current ? t('memberships.earlyAccess.hintOn', { date: formatDate(current, { dateStyle: 'medium', timeStyle: 'short' }) }) : t('memberships.earlyAccess.off')}
        </span>
      </div>
      <Field
        label={t('memberships.earlyAccess.date')}
        type="datetime-local"
        value={value}
        disabled={!loaded || saving}
        onChange={(e) => setValue(e.target.value)}
        error={invalid ? t('memberships.earlyAccess.invalid') : null}
        hint={t('memberships.earlyAccess.dateHint')}
      />
      <div className="mearly__actions">
        <Button variant="cyan" size={40} onClick={() => save(iso)} disabled={!loaded || saving || !value || invalid} loading={saving}>
          {t('common.actions.save')}
        </Button>
        {current && !isOpen && (
          <Button variant="secondary" size={40} onClick={() => save(new Date().toISOString())} disabled={saving}>
            {t('memberships.earlyAccess.openNow')}
          </Button>
        )}
        {current && (
          <Button variant="ghost" size={40} onClick={() => save(null)} disabled={saving}>
            {t('memberships.earlyAccess.off')}
          </Button>
        )}
      </div>
    </Card>
  );
}
