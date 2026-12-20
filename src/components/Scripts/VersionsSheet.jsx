import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, EmptyState, Icon, IconButton } from '../v2/ui';
import DialogShell from '../modal/DialogShell';
import { getVersion, listVersions, saveVersion } from '../../lib/scriptsApi';
import { blockKindName } from './labels';
import { formatNumber, formatTimeAgo } from '../../i18n';

/**
 * Earlier states of the script: saved by hand with a name, and on their own
 * every 15 minutes while someone writes. Open one to read it; Restore puts its
 * text back as the script (the current text stays in the list).
 */
export default function VersionsSheet({ project, me, canEdit, onClose, onRestore }) {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const [error, setError] = useState(false);
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(null); // a loaded version
  const [opening, setOpening] = useState('');

  useEffect(() => {
    let alive = true;
    listVersions(me, project.id)
      .then((v) => { if (alive) setList(v || []); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [me, project.id]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const v = await saveVersion(me, project.id, label.trim().slice(0, 80));
      setList((l) => [v, ...(l || [])]);
      setLabel('');
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };
  const show = async (v) => {
    setOpening(v.id);
    try {
      setOpen(await getVersion(me, project.id, v.id));
    } catch {
      setError(true);
    } finally {
      setOpening('');
    }
  };

  if (open) {
    const blocks = open.script?.blocks || [];
    return (
      <DialogShell open onClose={onClose} width={560} className="scripts-versions"
        leading={<IconButton icon="arrow_back" label={t('common.actions.back')} size={32} variant="ghost" round onClick={() => setOpen(null)} />}
        title={open.label || t('scripts.versions.auto')}
        sub={t('scripts.versions.byWhen', { user: open.by, when: formatTimeAgo(open.at) })}
        footer={canEdit ? (
          <Button variant="primary" size={40} icon="history" onClick={() => {
            if (window.confirm(t('scripts.versions.restoreConfirm'))) onRestore(open.script || { blocks: [] });
          }}>{t('scripts.versions.restore')}</Button>
        ) : null}>
        <div className="scripts-versions__read">
          {blocks.length === 0 && <p className="scripts-hint">{t('scripts.versions.emptyVersion')}</p>}
          {blocks.map((b) => (
            <section key={b.id}>
              <span className="v2-eyebrow">{blockKindName(t, b.kind)}{b.title ? ` · ${b.title}` : ''}</span>
              {b.visual && <p className="is-visual">{b.visual}</p>}
              {b.text && <p>{b.text}</p>}
            </section>
          ))}
        </div>
      </DialogShell>
    );
  }

  return (
    <DialogShell open onClose={onClose} title={t('scripts.versions.title')} sub={t('scripts.versions.sub')} width={520} className="scripts-versions">
      {canEdit && (
        <form className="scripts-inline-add" onSubmit={save}>
          <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder={t('scripts.versions.labelPlaceholder')} aria-label={t('scripts.versions.label')} />
          <Button type="submit" variant="secondary" size={36} icon="bookmark_add" loading={saving}>{t('scripts.versions.save')}</Button>
        </form>
      )}
      {error && <Banner tone="warn" title={t('scripts.versions.failed')} />}
      {list === null && !error ? (
        <p className="scripts-hint"><Icon name="progress_activity" size={16} className="v2-spin" /> {t('common.status.loading')}</p>
      ) : list && list.length === 0 ? (
        <EmptyState icon="history" title={t('scripts.versions.none')}>{t('scripts.versions.noneSub')}</EmptyState>
      ) : (
        <ul className="scripts-versions__list">
          {(list || []).map((v) => (
            <li key={v.id}>
              <button type="button" onClick={() => show(v)} disabled={opening === v.id}>
                <Icon name={v.label ? 'bookmark' : 'history'} size={18} className={v.label ? 'is-accent' : ''} />
                <span className="scripts-versions__name">
                  <b>{v.label || t('scripts.versions.auto')}</b>
                  <span>{t('scripts.versions.byWhen', { user: v.by, when: formatTimeAgo(v.at) })}</span>
                </span>
                <span className="scripts-tabular">{t('scripts.script.wordsN', { n: formatNumber(v.words || 0) })}</span>
                <Icon name={opening === v.id ? 'progress_activity' : 'chevron_right'} size={18} className={opening === v.id ? 'v2-spin' : ''} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </DialogShell>
  );
}
