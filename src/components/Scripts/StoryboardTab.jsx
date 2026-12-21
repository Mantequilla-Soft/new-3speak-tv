import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, Icon, IconButton } from '../v2/ui';
import AutoText from './AutoText';
import CommentBadge from './CommentBadge';
import FrameSketch from './FrameSketch';
import useFocusTarget from './useFocusTarget';
import { blockLabel } from './labels';
import { resizeImage, imageFromTransfer } from './imageResize';
import { uploadStaticImage } from '../../utils/uploadThumbnail';
import { DEFAULT_DURATION, LIMITS, clampNum, formatClock, moveItem, newFrame } from '../../lib/scriptsModel';
import { toastIn } from '../../utils/toast';

const toast = toastIn('Scripts');

/** Upload a storyboard picture: made small, then to images.3speak.tv only. */
export async function uploadFramePicture(file) {
  const small = await resizeImage(file);
  return uploadStaticImage(small);
}

function FrameImage({ frame, canEdit, busy, onFile, onRemove, onDraw, short }) {
  const { t } = useTranslation();
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const pick = () => input.current?.click();
  return (
    <div
      className={`scripts-frame__img${short ? ' is-short' : ''}${over ? ' is-over' : ''}`}
      onDragOver={canEdit ? (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); setOver(true); } } : undefined}
      onDragLeave={() => setOver(false)}
      onDrop={canEdit ? (e) => { const f = imageFromTransfer(e.dataTransfer); setOver(false); if (f) { e.preventDefault(); onFile(f); } } : undefined}
    >
      {frame.image ? <img src={frame.image} alt="" loading="lazy" draggable={false} /> : (
        <span className="scripts-frame__empty">
          <Icon name="add_photo_alternate" size={28} />
          {canEdit && <span>{t('scripts.board.dropHint')}</span>}
        </span>
      )}
      {busy && <span className="scripts-frame__busy"><Icon name="progress_activity" size={24} className="v2-spin" /></span>}
      {canEdit && !busy && (
        <span className="scripts-frame__imgtools">
          <Button variant="media" size={32} icon={frame.image ? 'image' : 'upload'} onClick={pick}>
            {frame.image ? t('scripts.board.replace') : t('scripts.board.pick')}
          </Button>
          <Button variant="media" size={32} icon="brush" onClick={onDraw}>{t('scripts.sketch.draw')}</Button>
          {frame.image && <IconButton icon="close" label={t('scripts.board.removeImage')} size={32} variant="media" onClick={onRemove} />}
        </span>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </div>
  );
}

/**
 * The Storyboard tab: frames in order, each a picture (uploaded, dropped,
 * pasted or drawn in FrameSketch), what happens, what is said and how long it shows. Play shows them
 * full screen at their times; a frame can point at a shot.
 */
export default function StoryboardTab({ project, canEdit, canComment, editPart, openByTarget, onComment, focus, stats, onPlay, onPrint }) {
  const { t } = useTranslation();
  const items = project.frames?.items || [];
  const shots = project.shots?.items || [];
  const blocks = project.script?.blocks || [];
  const short = project.kind === 'short';
  const [busy, setBusy] = useState({});
  const [sketchFor, setSketchFor] = useState(null);
  const sketchFrame = canEdit && sketchFor ? items.find((f) => f.id === sketchFor) : null;
  useFocusTarget(focus, 'frame');

  const edit = (fn) => editPart('frames', (f) => fn(f.items || []));
  const editFrame = (id, fields) => edit((list) => ({ items: list.map((f) => (f.id === id ? { ...f, ...fields } : f)) }));
  const add = () => edit((list) => (list.length >= LIMITS.frames ? {} : { items: [...list, newFrame()] }));
  const remove = (id) => {
    const f = items.find((x) => x.id === id);
    if (f && (f.image || f.caption || f.dialogue) && !window.confirm(t('scripts.board.deleteConfirm'))) return;
    edit((list) => ({ items: list.filter((x) => x.id !== id) }));
  };
  const move = (from, to) => edit((list) => ({ items: moveItem(list, from, to) }));

  // One frame for each shot that has none yet, its description as the caption.
  const fromShots = () => edit((list) => {
    const have = new Set(list.map((f) => f.shotId).filter(Boolean));
    const extra = shots.filter((s) => !have.has(s.id)).map((s) => newFrame({ shotId: s.id, blockId: s.blockId || '', caption: String(s.desc || '').slice(0, LIMITS.caption) }));
    return { items: [...list, ...extra].slice(0, LIMITS.frames) };
  });
  const missing = shots.some((s) => !items.some((f) => f.shotId === s.id));

  const upload = async (id, file) => {
    if (!/^image\//.test(file?.type || '')) { toast.error(t('scripts.board.notImage')); return; }
    if (file.size > 20 * 1024 * 1024) { toast.error(t('scripts.board.tooBig')); return; }
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const url = await uploadFramePicture(file);
      editFrame(id, { image: url });
    } catch {
      toast.error(t('scripts.board.uploadFailed'));
    } finally {
      setBusy((b) => { const n = { ...b }; delete n[id]; return n; });
    }
  };

  // A drawing from FrameSketch: the same upload as a picked picture. True once it is on the frame.
  const saveDrawing = async (id, file) => {
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const url = await uploadFramePicture(file);
      editFrame(id, { image: url });
      return true;
    } catch {
      toast.error(t('scripts.board.uploadFailed'));
      return false;
    } finally {
      setBusy((b) => { const n = { ...b }; delete n[id]; return n; });
    }
  };

  return (
    <div className="scripts-board-tab">
      <div className="scripts-toolbar">
        {canEdit && shots.length > 0 && missing && (
          <Button variant="secondary" size={36} icon="auto_awesome" onClick={fromShots}>{t('scripts.board.fromShots')}</Button>
        )}
        <span className="scripts-toolbar__stats">{t('scripts.board.stats', { n: items.length, time: formatClock(stats.storyboardSeconds) })}</span>
        <span className="scripts-toolbar__spacer" />
        <Button variant="ghost" size={36} icon="article" onClick={onPrint} disabled={!items.length}>{t('scripts.print.action')}</Button>
        <Button variant="primary" size={36} icon="play_arrow" onClick={onPlay} disabled={!items.length}>{t('scripts.board.play')}</Button>
      </div>

      {items.length === 0 ? (
        <EmptyState icon="view_carousel" title={t('scripts.board.emptyTitle')}
          action={canEdit ? (
            <span className="scripts-empty-actions">
              {shots.length > 0 && <Button variant="primary" size={40} icon="auto_awesome" onClick={fromShots}>{t('scripts.board.fromShots')}</Button>}
              <Button variant="secondary" size={40} icon="add" onClick={add}>{t('scripts.board.add')}</Button>
            </span>
          ) : null}>
          {t('scripts.board.empty')}
        </EmptyState>
      ) : (
        <ol className={`scripts-frames${short ? ' is-short' : ''}`}>
          {items.map((f, i) => (
            <li
              key={f.id}
              className="scripts-frame"
              data-focus={`frame:${f.id}`}
              onPaste={canEdit ? (e) => { const file = imageFromTransfer(e.clipboardData); if (file) { e.preventDefault(); upload(f.id, file); } } : undefined}
            >
              <div className="scripts-frame__head">
                <span className="scripts-frame__n num">{i + 1}</span>
                <label className="scripts-frame__dur" title={t('scripts.board.duration')}>
                  <Icon name="timer" size={16} />
                  <input type="number" min={LIMITS.durationMin} max={LIMITS.durationMax} step="0.5" readOnly={!canEdit}
                    value={f.duration ?? DEFAULT_DURATION} aria-label={t('scripts.board.duration')}
                    onChange={(e) => editFrame(f.id, { duration: clampNum(e.target.value, LIMITS.durationMin, LIMITS.durationMax, DEFAULT_DURATION) })} />
                  <span>{t('scripts.board.seconds')}</span>
                </label>
                <span className="scripts-frame__tools">
                  <CommentBadge n={openByTarget[`frame:${f.id}`]} canComment={canComment} onClick={() => onComment({ kind: 'frame', id: f.id })} />
                  {canEdit && (
                    <>
                      <IconButton icon="chevron_left" label={t('scripts.actions.earlier')} size={28} variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} />
                      <IconButton icon="chevron_right" label={t('scripts.actions.later')} size={28} variant="ghost" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} />
                      <IconButton icon="delete" label={t('scripts.actions.delete')} size={28} variant="ghost" onClick={() => remove(f.id)} />
                    </>
                  )}
                </span>
              </div>
              <FrameImage frame={f} canEdit={canEdit} busy={!!busy[f.id]} short={short}
                onFile={(file) => upload(f.id, file)} onRemove={() => editFrame(f.id, { image: '' })} onDraw={() => setSketchFor(f.id)} />
              <AutoText value={f.caption} minRows={2} maxLength={LIMITS.caption} readOnly={!canEdit}
                placeholder={t('scripts.board.captionPlaceholder')} aria-label={t('scripts.board.caption')}
                onChange={(e) => editFrame(f.id, { caption: e.target.value })} />
              <AutoText value={f.dialogue} minRows={1} maxLength={LIMITS.dialogue} readOnly={!canEdit} className="is-dialogue"
                placeholder={t('scripts.board.dialoguePlaceholder')} aria-label={t('scripts.board.dialogue')}
                onChange={(e) => editFrame(f.id, { dialogue: e.target.value })} />
              {(shots.length > 0 || blocks.length > 0) && (
                <label className="scripts-pick is-block">
                  <span className="v2-eyebrow">{t('scripts.board.shot')}</span>
                  <select value={f.shotId || ''} disabled={!canEdit}
                    onChange={(e) => { const s = shots.find((x) => x.id === e.target.value); editFrame(f.id, { shotId: e.target.value, blockId: s?.blockId || f.blockId || '' }); }}>
                    <option value="">{t('scripts.board.noShot')}</option>
                    {shots.map((s, n) => (
                      <option key={s.id} value={s.id}>
                        {t('scripts.board.shotN', { n: n + 1 })}{s.blockId ? ` · ${blockLabel(t, blocks, s.blockId)}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </li>
          ))}
          {canEdit && items.length < LIMITS.frames && (
            <li className="scripts-frame is-add">
              <button type="button" onClick={add}>
                <Icon name="add" size={28} />
                <span>{t('scripts.board.add')}</span>
              </button>
            </li>
          )}
        </ol>
      )}
      {sketchFrame && (
        <FrameSketch key={sketchFrame.id} image={sketchFrame.image} short={short}
          onSave={(file) => saveDrawing(sketchFrame.id, file)} onClose={() => setSketchFor(null)} />
      )}
    </div>
  );
}
