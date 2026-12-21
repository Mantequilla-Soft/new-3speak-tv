import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, Icon, IconButton, Segmented } from '../v2/ui';
import AutoText from './AutoText';
import CommentBadge from './CommentBadge';
import useFocusTarget from './useFocusTarget';
import { blockKindName } from './labels';
import {
  BLOCK_ICONS, BLOCK_KINDS, DEFAULT_WPM, LIMITS, blockStarts, chaptersOf, clampNum, countWords, formatClock,
  moveItem, newBlock, templateBlocks, wpmOf,
} from '../../lib/scriptsModel';
import { formatNumber } from '../../i18n';

// One empty list for every render, so the memos below do not rerun for nothing.
const NONE = [];

/**
 * The Script tab: blocks (hook, intro, sections, call to action, outro, notes)
 * in one column, or two (Picture | Words) for videos with a lot of B-roll.
 * Each block shows when it starts at the speaking pace; section titles are the
 * chapters. Reorder by the handle (drag) or the arrows.
 */
export default function ScriptTab({ project, canEdit, canComment, editPart, openByTarget, onComment, focus, stats, onPrompter, onVersions }) {
  const { t } = useTranslation();
  const script = project.script || {};
  const blocks = script.blocks || NONE;
  const format = script.format === 'av' ? 'av' : 'single';
  const wpm = wpmOf(script);
  const starts = useMemo(() => blockStarts(blocks, wpm), [blocks, wpm]);
  const chapters = useMemo(() => chaptersOf(blocks, wpm), [blocks, wpm]);
  const [dragFrom, setDragFrom] = useState(-1);
  const [dragOver, setDragOver] = useState(-1);
  const [wpmDraft, setWpmDraft] = useState(null);
  const listRef = useRef(null);
  useFocusTarget(focus, 'block');

  const edit = (fn) => editPart('script', (s) => fn(s));
  const editBlock = (id, fields) => edit((s) => ({ blocks: (s.blocks || []).map((b) => (b.id === id ? { ...b, ...fields } : b)) }));
  const add = (kind, after = -1) => edit((s) => {
    const list = s.blocks || [];
    if (list.length >= LIMITS.blocks) return {};
    const b = newBlock(kind);
    const next = list.slice();
    next.splice(after < 0 ? next.length : after + 1, 0, b);
    setTimeout(() => listRef.current?.querySelector(`[data-focus="block:${b.id}"] textarea`)?.focus(), 30);
    return { blocks: next };
  });
  const remove = (id) => {
    const b = blocks.find((x) => x.id === id);
    if (b && (b.text || b.visual) && !window.confirm(t('scripts.script.deleteConfirm'))) return;
    edit((s) => ({ blocks: (s.blocks || []).filter((x) => x.id !== id) }));
  };
  const move = (from, to) => edit((s) => ({ blocks: moveItem(s.blocks || [], from, to) }));
  const commitWpm = () => {
    if (wpmDraft === null) return;
    const v = Math.round(clampNum(wpmDraft, LIMITS.wpmMin, LIMITS.wpmMax, DEFAULT_WPM));
    setWpmDraft(null);
    if (v !== wpm) edit(() => ({ wpm: v }));
  };

  const onDrop = (to) => (e) => {
    e.preventDefault();
    const from = Number(e.dataTransfer.getData('text/x-block'));
    setDragFrom(-1);
    setDragOver(-1);
    if (Number.isInteger(from) && from !== to) move(from, to);
  };

  return (
    <div className="scripts-script">
      <div className="scripts-toolbar">
        <Segmented
          block={false}
          value={format}
          onChange={(v) => canEdit && edit(() => ({ format: v }))}
          label={t('scripts.script.format')}
          options={[
            { value: 'single', label: t('scripts.script.single'), icon: 'subject', disabled: !canEdit },
            { value: 'av', label: t('scripts.script.av'), icon: 'view_agenda', disabled: !canEdit },
          ]}
        />
        <label className="scripts-wpm">
          <Icon name="speed" size={18} />
          <input
            type="number"
            min={LIMITS.wpmMin}
            max={LIMITS.wpmMax}
            value={wpmDraft ?? wpm}
            readOnly={!canEdit}
            onChange={(e) => setWpmDraft(e.target.value)}
            onBlur={commitWpm}
            onKeyDown={(e) => { if (e.key === 'Enter') commitWpm(); }}
            aria-label={t('scripts.script.wpm')}
          />
          <span>{t('scripts.script.wpmUnit')}</span>
        </label>
        <span className="scripts-toolbar__stats">
          {t('scripts.script.stats', { words: formatNumber(stats.words), time: formatClock(stats.seconds) })}
        </span>
        <span className="scripts-toolbar__spacer" />
        {onVersions && <Button variant="ghost" size={36} icon="history" onClick={onVersions}>{t('scripts.project.versions')}</Button>}
        <Button variant="secondary" size={36} icon="subtitles" className="scripts-toolbar__prompter" onClick={onPrompter} disabled={!stats.words}>{t('scripts.project.teleprompter')}</Button>
      </div>

      {blocks.length === 0 ? (
        <EmptyState icon="article" title={t('scripts.script.emptyTitle')}
          action={canEdit ? (
            <span className="scripts-empty-actions">
              <Button variant="primary" size={40} icon="auto_awesome" onClick={() => edit(() => ({ blocks: templateBlocks() }))}>{t('scripts.script.template')}</Button>
              <Button variant="secondary" size={40} icon="add" onClick={() => add('section')}>{t('scripts.script.addSection')}</Button>
            </span>
          ) : null}>
          {t('scripts.script.empty')}
        </EmptyState>
      ) : (
        <>
          {format === 'av' && (
            <div className="scripts-av-head" aria-hidden="true">
              <span />
              <span className="v2-eyebrow">{t('scripts.script.picture')}</span>
              <span className="v2-eyebrow">{t('scripts.script.words')}</span>
            </div>
          )}
          <ol className={`scripts-blocks is-${format}`} ref={listRef}>
            {blocks.map((b, i) => {
              const words = countWords(b.text);
              const isNote = b.kind === 'note';
              return (
                <li
                  key={b.id}
                  className={`scripts-block is-${b.kind}${dragOver === i && dragFrom !== i ? ' is-over' : ''}${dragFrom === i ? ' is-dragging' : ''}`}
                  data-focus={`block:${b.id}`}
                  onDragOver={canEdit ? (e) => { if (dragFrom < 0) return; e.preventDefault(); if (dragOver !== i) setDragOver(i); } : undefined}
                  onDrop={canEdit ? onDrop(i) : undefined}
                >
                  <div className="scripts-block__gutter">
                    <span className="scripts-block__time num" title={t('scripts.script.startsAt')}>{isNote ? '' : formatClock(starts[b.id])}</span>
                    {canEdit && (
                      <span
                        className="scripts-block__handle"
                        draggable
                        role="button"
                        tabIndex={-1}
                        aria-label={t('scripts.actions.drag')}
                        title={t('scripts.actions.drag')}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/x-block', String(i));
                          e.dataTransfer.effectAllowed = 'move';
                          const li = e.currentTarget.closest('li');
                          if (li && e.dataTransfer.setDragImage) e.dataTransfer.setDragImage(li, 24, 24);
                          setDragFrom(i);
                        }}
                        onDragEnd={() => { setDragFrom(-1); setDragOver(-1); }}
                      >
                        <Icon name="drag_indicator" size={18} />
                      </span>
                    )}
                  </div>
                  <div className="scripts-block__main">
                    <div className="scripts-block__head">
                      <label className="scripts-block__kind">
                        <Icon name={BLOCK_ICONS[b.kind] || 'notes'} size={16} />
                        <select value={b.kind} disabled={!canEdit} aria-label={t('scripts.script.kind')}
                          onChange={(e) => editBlock(b.id, { kind: e.target.value })}>
                          {BLOCK_KINDS.map((k) => <option key={k} value={k}>{blockKindName(t, k)}</option>)}
                        </select>
                      </label>
                      <input
                        className="scripts-block__title"
                        value={b.title || ''}
                        maxLength={LIMITS.blockTitle}
                        readOnly={!canEdit}
                        placeholder={t(b.kind === 'section' ? 'scripts.script.chapterTitle' : 'scripts.script.blockTitle')}
                        aria-label={t('scripts.script.blockTitle')}
                        onChange={(e) => editBlock(b.id, { title: e.target.value })}
                      />
                      {!isNote && words > 0 && <span className="scripts-block__words">{t('scripts.script.wordsN', { n: words })}</span>}
                      <CommentBadge n={openByTarget[`block:${b.id}`]} canComment={canComment} onClick={() => onComment({ kind: 'block', id: b.id })} />
                      {canEdit && (
                        <span className="scripts-block__tools">
                          <IconButton icon="arrow_upward" label={t('scripts.actions.up')} size={28} variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} />
                          <IconButton icon="arrow_downward" label={t('scripts.actions.down')} size={28} variant="ghost" disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} />
                          <IconButton icon="add" label={t('scripts.script.insertBelow')} size={28} variant="ghost" onClick={() => add(b.kind === 'hook' ? 'intro' : 'section', i)} />
                          <IconButton icon="delete" label={t('scripts.actions.delete')} size={28} variant="ghost" onClick={() => remove(b.id)} />
                        </span>
                      )}
                    </div>
                    {format === 'av' && !isNote ? (
                      <div className="scripts-block__cols">
                        <AutoText value={b.visual} minRows={2} maxLength={LIMITS.blockVisual} readOnly={!canEdit}
                          className="is-visual" placeholder={t('scripts.script.picturePlaceholder')} aria-label={t('scripts.script.picture')}
                          onChange={(e) => editBlock(b.id, { visual: e.target.value })} />
                        <AutoText value={b.text} minRows={2} maxLength={LIMITS.blockText} readOnly={!canEdit}
                          placeholder={t('scripts.script.wordsPlaceholder')} aria-label={t('scripts.script.words')}
                          onChange={(e) => editBlock(b.id, { text: e.target.value })} />
                      </div>
                    ) : (
                      <AutoText value={b.text} minRows={isNote ? 1 : 3} maxLength={LIMITS.blockText} readOnly={!canEdit}
                        className={isNote ? 'is-note' : ''}
                        placeholder={t(`scripts.script.placeholders.${b.kind}`)} aria-label={blockKindName(t, b.kind)}
                        onChange={(e) => editBlock(b.id, { text: e.target.value })} />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {canEdit && blocks.length < LIMITS.blocks && (
            <div className="scripts-addbar">
              <Button variant="secondary" size={36} icon="add" onClick={() => add('section')}>{t('scripts.script.addSection')}</Button>
              {BLOCK_KINDS.filter((k) => k !== 'section').map((k) => (
                <Button key={k} variant="ghost" size={36} icon={BLOCK_ICONS[k]} onClick={() => add(k)}>{blockKindName(t, k)}</Button>
              ))}
            </div>
          )}
          {chapters.length > 0 && (
            <section className="scripts-chapters" aria-labelledby="scripts-chapters-title">
              <h3 id="scripts-chapters-title">{t('scripts.script.chapters')}</h3>
              <p className="scripts-hint">{t('scripts.script.chaptersHint')}</p>
              <ol>
                {chapters.map((c) => <li key={`${c.at}-${c.title}`}><span className="num">{formatClock(c.at)}</span>{c.title}</li>)}
              </ol>
            </section>
          )}
        </>
      )}
    </div>
  );
}
