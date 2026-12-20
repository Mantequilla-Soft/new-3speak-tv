import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, EmptyState, Icon, Segmented } from '../v2/ui';
import DialogShell from '../modal/DialogShell';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import AutoText from './AutoText';
import { addComment, deleteComment, resolveComment } from '../../lib/scriptsApi';
import { LIMITS, can } from '../../lib/scriptsModel';
import { blockLabel } from './labels';
import { formatTimeAgo } from '../../i18n';
import { toastIn } from '../../utils/toast';

const toast = toastIn('Scripts');

/** What a comment is about, in words: "Script: Intro", "Shot 4", "Frame 2", "Mood board item 3", "The idea". */
export function targetLabel(t, project, target) {
  if (!target || target.kind === 'project') return t('scripts.comments.onProject');
  if (target.kind === 'block') {
    const name = blockLabel(t, project.script?.blocks, target.id);
    return name ? t('scripts.comments.onBlock', { name }) : t('scripts.comments.gone');
  }
  const lists = { shot: project.shots?.items, frame: project.frames?.items, mood: project.mood?.items };
  const i = (lists[target.kind] || []).findIndex((x) => x.id === target.id);
  if (i < 0) return t('scripts.comments.gone');
  const key = { shot: 'onShot', frame: 'onFrame', mood: 'onMood' }[target.kind];
  return t(`scripts.comments.${key}`, { n: i + 1 });
}

const sameTarget = (a, b) => a && b && a.kind === b.kind && (a.id || '') === (b.id || '');

/**
 * Comments on the project, a script block, a shot, a frame or a mood board item. A side sheet on
 * a wide screen, a bottom sheet on a phone. Opened from a badge, it shows that
 * item's comments and a new comment goes there.
 */
export default function CommentsPanel({ project, me, comments, setComments, reload, target, setTarget, onJump, onClose }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('open');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const role = project.role || 'view';
  const canComment = can(role, 'comment');
  const canResolveAny = can(role, 'edit');
  const isOwner = role === 'owner';

  const shown = comments
    .filter((c) => (filter === 'all' ? true : filter === 'open' ? !c.resolved : c.resolved))
    .filter((c) => !target || sameTarget(c.target, target));
  const openN = comments.filter((c) => !c.resolved && (!target || sameTarget(c.target, target))).length;

  const send = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy('send');
    try {
      const c = await addComment(me, project.id, target || { kind: 'project', id: '' }, body);
      setComments((list) => [...list, c]);
      setText('');
      setFilter('open');
    } catch (err) {
      toast.error(err?.code === 'too_many' ? t('scripts.errors.tooMany') : err?.code === 'limit' ? t('scripts.comments.full') : t('scripts.comments.failed'));
    } finally {
      setBusy('');
    }
  };
  const resolve = async (c) => {
    setBusy(c.id);
    try {
      const next = await resolveComment(me, project.id, c.id, !c.resolved);
      setComments((list) => list.map((x) => (x.id === c.id ? next : x)));
    } catch {
      toast.error(t('scripts.comments.failed'));
      reload?.();
    } finally {
      setBusy('');
    }
  };
  const remove = async (c) => {
    if (!window.confirm(t('scripts.comments.deleteConfirm'))) return;
    setBusy(c.id);
    try {
      await deleteComment(me, project.id, c.id);
      setComments((list) => list.filter((x) => x.id !== c.id));
    } catch {
      toast.error(t('scripts.comments.failed'));
    } finally {
      setBusy('');
    }
  };

  const footer = canComment ? (
    <form className="scripts-compose" onSubmit={send}>
      <AutoText value={text} minRows={2} maxLength={LIMITS.comment} onChange={(e) => setText(e.target.value)}
        placeholder={t('scripts.comments.placeholder')} aria-label={t('scripts.comments.add')}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }} />
      <Button type="submit" variant="primary" size={40} icon="send" loading={busy === 'send'} disabled={!text.trim()}>{t('scripts.comments.send')}</Button>
    </form>
  ) : null;

  return (
    <DialogShell open onClose={onClose} side tone="cyan" title={t('scripts.comments.title')} footer={footer} className="scripts-comments" width={440}>
      <div className="scripts-comments__tools">
        <Segmented
          value={filter}
          onChange={setFilter}
          label={t('scripts.comments.filter')}
          options={[
            { value: 'open', label: t('scripts.comments.open'), count: openN || undefined },
            { value: 'resolved', label: t('scripts.comments.resolved') },
            { value: 'all', label: t('scripts.comments.all') },
          ]}
        />
        {target && (
          <Chip selected icon="filter_alt" onClick={() => setTarget(null)} className="scripts-comments__target">
            {targetLabel(t, project, target)}<Icon name="close" size={14} />
          </Chip>
        )}
      </div>
      {shown.length === 0 ? (
        <EmptyState icon="forum" title={t(filter === 'resolved' ? 'scripts.comments.noneResolved' : 'scripts.comments.none')}>
          {canComment && filter !== 'resolved' ? t('scripts.comments.noneSub') : null}
        </EmptyState>
      ) : (
        <ul className="scripts-comments__list">
          {shown.map((c) => (
            <li key={c.id} className={c.resolved ? 'is-resolved' : ''}>
              <HiveAvatar username={c.author} size="small" alt="" badgeSize={0} className="scripts-avatar is-md" />
              <div className="scripts-comments__body">
                <div className="scripts-comments__meta">
                  <b>@{c.author}</b>
                  <span>{formatTimeAgo(c.createdAt)}</span>
                </div>
                {!target && (
                  <button type="button" className="scripts-comments__on" onClick={() => onJump(c.target)}>
                    <Icon name="arrow_forward" size={14} />{targetLabel(t, project, c.target)}
                  </button>
                )}
                <p>{c.text}</p>
                {c.resolved && c.resolvedBy && <span className="scripts-comments__done">{t('scripts.comments.resolvedBy', { user: c.resolvedBy })}</span>}
                <div className="scripts-comments__actions">
                  {(canResolveAny || (canComment && c.author === me)) && (
                    <Button variant="ghost" size={28} icon={c.resolved ? 'undo' : 'check'} loading={busy === c.id} onClick={() => resolve(c)}>
                      {t(c.resolved ? 'scripts.comments.reopen' : 'scripts.comments.resolve')}
                    </Button>
                  )}
                  {(c.author === me || isOwner) && (
                    <Button variant="ghost" size={28} icon="delete" disabled={busy === c.id} onClick={() => remove(c)}>{t('scripts.actions.delete')}</Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </DialogShell>
  );
}
