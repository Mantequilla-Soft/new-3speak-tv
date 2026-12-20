import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, Icon, IconButton, Progress } from '../v2/ui';
import AutoText from './AutoText';
import CommentBadge from './CommentBadge';
import useFocusTarget from './useFocusTarget';
import { angleName, blockKindName, blockLabel, moveName, sizeName } from './labels';
import { LIMITS, SHOT_ANGLES, SHOT_MOVES, SHOT_SIZES, fileSlug, moveItem, newShot, shotsCsv } from '../../lib/scriptsModel';

// One empty list for every render, so the memos below do not rerun for nothing.
const NONE = [];

/** Download `text` as a file. */
export function downloadText(text, name, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The words the CSV and the print use for the shot list's columns and values. */
export function shotLabels(t) {
  return {
    done: t('scripts.shots.done'),
    block: t('scripts.shots.block'),
    size: t('scripts.shots.size'),
    angle: t('scripts.shots.angle'),
    move: t('scripts.shots.move'),
    lens: t('scripts.shots.lens'),
    location: t('scripts.shots.location'),
    desc: t('scripts.shots.desc'),
    notes: t('scripts.shots.notes'),
    yes: t('scripts.shots.yes'),
    sizeName: (v) => sizeName(t, v),
    angleName: (v) => angleName(t, v),
    moveName: (v) => moveName(t, v),
    blockKind: (k) => blockKindName(t, k),
  };
}

function Pick({ value, options, name, label, disabled, onChange, className = '' }) {
  const { t } = useTranslation();
  return (
    <label className={`scripts-pick ${className}`.trim()}>
      <span className="v2-eyebrow">{label}</span>
      <select value={value || ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o || 'none'} value={o}>{o ? name(o) : t('scripts.shots.any')}</option>)}
      </select>
    </label>
  );
}

/**
 * The Shots tab: one row per camera shot (size, angle, movement, lens, place,
 * what we see, notes), tied to a script block, ticked off while filming.
 */
export default function ShotsTab({ project, canEdit, canComment, editPart, openByTarget, onComment, focus, onPrint }) {
  const { t } = useTranslation();
  const items = project.shots?.items || NONE;
  const blocks = project.script?.blocks || NONE;
  const [onlyBlock, setOnlyBlock] = useState('');
  useFocusTarget(focus, 'shot');

  const edit = (fn) => editPart('shots', (s) => fn(s.items || []));
  const editShot = (id, fields) => edit((list) => ({ items: list.map((s) => (s.id === id ? { ...s, ...fields } : s)) }));
  const add = () => edit((list) => (list.length >= LIMITS.shots ? {} : { items: [...list, newShot(onlyBlock)] }));
  const remove = (id) => edit((list) => ({ items: list.filter((s) => s.id !== id) }));
  const move = (from, to) => edit((list) => ({ items: moveItem(list, from, to) }));

  // One shot for each spoken block that has none yet, in script order.
  const fromScript = () => edit((list) => {
    const have = new Set(list.map((s) => s.blockId).filter(Boolean));
    const extra = blocks.filter((b) => b.kind !== 'note' && !have.has(b.id)).map((b) => ({ ...newShot(b.id), desc: String(b.visual || '').slice(0, LIMITS.shotText) }));
    return { items: [...list, ...extra].slice(0, LIMITS.shots) };
  });
  const missing = blocks.some((b) => b.kind !== 'note' && !items.some((s) => s.blockId === b.id));

  const done = items.filter((s) => s.done).length;
  const shown = useMemo(() => items.map((s, i) => ({ s, i })).filter(({ s }) => !onlyBlock || s.blockId === onlyBlock), [items, onlyBlock]);
  const csv = () => downloadText(shotsCsv(project, shotLabels(t)), `${fileSlug(project.title)}-shots.csv`);

  return (
    <div className="scripts-shots">
      <div className="scripts-toolbar">
        {canEdit && blocks.length > 0 && missing && (
          <Button variant="secondary" size={36} icon="auto_awesome" onClick={fromScript}>{t('scripts.shots.fromScript')}</Button>
        )}
        {blocks.length > 0 && (
          <label className="scripts-pick is-inline">
            <span className="v2-eyebrow">{t('scripts.shots.filter')}</span>
            <select value={onlyBlock} onChange={(e) => setOnlyBlock(e.target.value)}>
              <option value="">{t('scripts.shots.allBlocks')}</option>
              {blocks.filter((b) => b.kind !== 'note').map((b) => <option key={b.id} value={b.id}>{blockLabel(t, blocks, b.id)}</option>)}
            </select>
          </label>
        )}
        <span className="scripts-toolbar__spacer" />
        {items.length > 0 && (
          <span className="scripts-shots__progress">
            <span className="scripts-tabular">{t('scripts.shots.progress', { done, n: items.length })}</span>
            <Progress value={items.length ? (done / items.length) * 100 : 0} thin />
          </span>
        )}
        <Button variant="ghost" size={36} icon="download" onClick={csv} disabled={!items.length}>{t('scripts.shots.csv')}</Button>
        <Button variant="ghost" size={36} icon="article" onClick={onPrint} disabled={!items.length}>{t('scripts.print.action')}</Button>
      </div>

      {items.length === 0 ? (
        <EmptyState icon="photo_camera" title={t('scripts.shots.emptyTitle')}
          action={canEdit ? (
            <span className="scripts-empty-actions">
              {blocks.length > 0 && <Button variant="primary" size={40} icon="auto_awesome" onClick={fromScript}>{t('scripts.shots.fromScript')}</Button>}
              <Button variant="secondary" size={40} icon="add" onClick={add}>{t('scripts.shots.add')}</Button>
            </span>
          ) : null}>
          {t('scripts.shots.empty')}
        </EmptyState>
      ) : (
        <ol className="scripts-shotlist">
          {shown.map(({ s, i }) => (
            <li key={s.id} className={`scripts-shot${s.done ? ' is-done' : ''}`} data-focus={`shot:${s.id}`}>
              <div className="scripts-shot__head">
                <span className="scripts-shot__n num">{i + 1}</span>
                <button type="button" className={`scripts-shot__done${s.done ? ' is-on' : ''}`} role="checkbox" aria-checked={!!s.done}
                  disabled={!canEdit} aria-label={t('scripts.shots.done')} title={t('scripts.shots.done')}
                  onClick={() => editShot(s.id, { done: !s.done })}>
                  <Icon name={s.done ? 'check_circle' : 'radio_button_unchecked'} size={22} fill={!!s.done} />
                </button>
                <label className="scripts-pick is-block">
                  <span className="v2-eyebrow">{t('scripts.shots.block')}</span>
                  <select value={s.blockId || ''} disabled={!canEdit} onChange={(e) => editShot(s.id, { blockId: e.target.value })}>
                    <option value="">{t('scripts.shots.noBlock')}</option>
                    {blocks.filter((b) => b.kind !== 'note').map((b) => <option key={b.id} value={b.id}>{blockLabel(t, blocks, b.id)}</option>)}
                  </select>
                </label>
                <Pick className="is-size" value={s.size} options={SHOT_SIZES} name={(v) => sizeName(t, v)} label={t('scripts.shots.size')} disabled={!canEdit} onChange={(v) => editShot(s.id, { size: v })} />
                <Pick className="is-angle" value={s.angle} options={SHOT_ANGLES} name={(v) => angleName(t, v)} label={t('scripts.shots.angle')} disabled={!canEdit} onChange={(v) => editShot(s.id, { angle: v })} />
                <Pick className="is-move" value={s.move} options={SHOT_MOVES} name={(v) => moveName(t, v)} label={t('scripts.shots.move')} disabled={!canEdit} onChange={(v) => editShot(s.id, { move: v })} />
                <label className="scripts-pick is-lens">
                  <span className="v2-eyebrow">{t('scripts.shots.lens')}</span>
                  <input value={s.lens || ''} maxLength={LIMITS.lens} readOnly={!canEdit} placeholder="35mm" onChange={(e) => editShot(s.id, { lens: e.target.value })} />
                </label>
                <label className="scripts-pick is-place">
                  <span className="v2-eyebrow">{t('scripts.shots.location')}</span>
                  <input value={s.location || ''} maxLength={LIMITS.location} readOnly={!canEdit} placeholder={t('scripts.shots.locationPlaceholder')} onChange={(e) => editShot(s.id, { location: e.target.value })} />
                </label>
                <span className="scripts-shot__tools">
                  <CommentBadge n={openByTarget[`shot:${s.id}`]} canComment={canComment} onClick={() => onComment({ kind: 'shot', id: s.id })} />
                  {canEdit && (
                    <>
                      <IconButton icon="arrow_upward" label={t('scripts.actions.up')} size={28} variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} />
                      <IconButton icon="arrow_downward" label={t('scripts.actions.down')} size={28} variant="ghost" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} />
                      <IconButton icon="delete" label={t('scripts.actions.delete')} size={28} variant="ghost" onClick={() => remove(s.id)} />
                    </>
                  )}
                </span>
              </div>
              <div className="scripts-shot__text">
                <AutoText value={s.desc} minRows={1} maxLength={LIMITS.shotText} readOnly={!canEdit}
                  placeholder={t('scripts.shots.descPlaceholder')} aria-label={t('scripts.shots.desc')}
                  onChange={(e) => editShot(s.id, { desc: e.target.value })} />
                <AutoText value={s.notes} minRows={1} maxLength={LIMITS.shotText} readOnly={!canEdit} className="is-note"
                  placeholder={t('scripts.shots.notesPlaceholder')} aria-label={t('scripts.shots.notes')}
                  onChange={(e) => editShot(s.id, { notes: e.target.value })} />
              </div>
            </li>
          ))}
        </ol>
      )}
      {canEdit && items.length > 0 && items.length < LIMITS.shots && (
        <div className="scripts-addbar">
          <Button variant="secondary" size={36} icon="add" onClick={add}>{t('scripts.shots.add')}</Button>
        </div>
      )}
    </div>
  );
}
