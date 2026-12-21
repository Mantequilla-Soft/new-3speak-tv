import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconButton } from '../v2/ui';
import DialogShell from '../modal/DialogShell';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import { removeCollaborator, setCollaborator } from '../../lib/scriptsApi';
import { LIMITS, NAME_RE, ROLES } from '../../lib/scriptsModel';
import { roleName } from './labels';

/**
 * Who may open this project, and what they may do there: view, comment, or
 * edit. Only the owner adds people or changes roles (with one line on what
 * sharing means); anyone else can leave.
 */
export default function ShareSheet({ project, me, onClose, onChange, onLeft }) {
  const { t } = useTranslation();
  const isOwner = project.owner === me;
  const people = project.collaborators || [];
  const [name, setName] = useState('');
  const [role, setRole] = useState('edit');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const errorText = (e) => {
    if (e?.code === 'limit') return t('scripts.share.full', { n: e.limit || LIMITS.collaborators });
    if (e?.code === 'invalid') return t('scripts.share.noAccount');
    if (e?.code === 'too_many') return t('scripts.errors.tooMany');
    return t('scripts.share.failed');
  };

  const add = async (e) => {
    e.preventDefault();
    const user = name.trim().toLowerCase().replace(/^@/, '');
    if (!NAME_RE.test(user)) { setError(t('scripts.share.badName')); return; }
    if (user === project.owner) { setError(t('scripts.share.isOwner')); return; }
    setBusy('add');
    setError('');
    try {
      const r = await setCollaborator(me, project.id, user, role);
      onChange(r.collaborators || []);
      setName('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy('');
    }
  };
  const change = async (user, nextRole) => {
    setBusy(user);
    try {
      const r = await setCollaborator(me, project.id, user, nextRole);
      onChange(r.collaborators || []);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy('');
    }
  };
  const remove = async (user) => {
    setBusy(user);
    try {
      const r = await removeCollaborator(me, project.id, user);
      if (user === me) { onClose(); onLeft?.(); return; }
      onChange(r.collaborators || []);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy('');
    }
  };

  return (
    <DialogShell open onClose={onClose} title={t('scripts.share.title')} sub={project.title} width={480} className="scripts-share">
      {isOwner && <p className="scripts-hint scripts-share__intro">{t('scripts.share.intro')}</p>}
      {isOwner && (
        <form className="scripts-share__add" onSubmit={add}>
          <label className="scripts-share__name">
            <span aria-hidden="true">@</span>
            <input value={name} onChange={(e) => { setName(e.target.value); setError(''); }} autoCapitalize="none" autoCorrect="off"
              spellCheck={false} placeholder={t('scripts.share.namePlaceholder')} aria-label={t('scripts.share.name')} />
          </label>
          <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={t('scripts.share.role')}>
            {ROLES.map((r) => <option key={r} value={r}>{roleName(t, r)}</option>)}
          </select>
          <Button type="submit" variant="primary" size={40} icon="person_add" loading={busy === 'add'}
            disabled={!name.trim() || people.length >= LIMITS.collaborators}>
            {t('scripts.share.add')}
          </Button>
        </form>
      )}
      {error && <p className="scripts-error" role="alert">{error}</p>}

      <ul className="scripts-share__list">
        <li>
          <HiveAvatar username={project.owner} size="small" alt="" badgeSize={0} className="scripts-avatar is-md" />
          <span className="scripts-share__who"><b>@{project.owner}</b>{project.owner === me && <span>{t('scripts.share.you')}</span>}</span>
          <span className="scripts-share__role">{t('scripts.roles.owner')}</span>
        </li>
        {people.map((p) => (
          <li key={p.user}>
            <HiveAvatar username={p.user} size="small" alt="" badgeSize={0} className="scripts-avatar is-md" />
            <span className="scripts-share__who"><b>@{p.user}</b>{p.user === me && <span>{t('scripts.share.you')}</span>}</span>
            {isOwner ? (
              <>
                <select value={p.role} disabled={busy === p.user} onChange={(e) => change(p.user, e.target.value)} aria-label={t('scripts.share.roleOf', { user: p.user })}>
                  {ROLES.map((r) => <option key={r} value={r}>{roleName(t, r)}</option>)}
                </select>
                <IconButton icon="person_remove" label={t('scripts.share.remove', { user: p.user })} size={36} variant="ghost" disabled={busy === p.user} onClick={() => remove(p.user)} />
              </>
            ) : p.user === me ? (
              <Button variant="danger" size={32} icon="logout" loading={busy === me} onClick={() => remove(me)}>{t('scripts.project.leave')}</Button>
            ) : (
              <span className="scripts-share__role">{roleName(t, p.role)}</span>
            )}
          </li>
        ))}
      </ul>
      {people.length === 0 && <p className="scripts-hint">{t('scripts.share.empty')}</p>}

      <div className="scripts-share__roles">
        {ROLES.map((r) => (
          <p key={r}><Icon name={r === 'view' ? 'visibility' : r === 'comment' ? 'chat_bubble' : 'edit'} size={16} /><b>{roleName(t, r)}</b> {t(`scripts.share.about.${r}`)}</p>
        ))}
      </div>
    </DialogShell>
  );
}
