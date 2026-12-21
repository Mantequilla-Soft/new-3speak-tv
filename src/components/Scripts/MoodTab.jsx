import { Suspense, lazy, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, Icon, IconButton } from '../v2/ui';
import AutoText from './AutoText';
import CommentBadge from './CommentBadge';
import useFocusTarget from './useFocusTarget';
import { imageFromTransfer } from './imageResize';
import { uploadFramePicture } from './StoryboardTab';
import { LIMITS, clip, moodCredits, moodDims, moodPalette, moveItem, newMood } from '../../lib/scriptsModel';
import { paletteFromFile, paletteFromUrl } from '../../lib/palette';
import { toastIn } from '../../utils/toast';

const MoodSearchSheet = lazy(() => import('./MoodSearchSheet'));
const MoodLightbox = lazy(() => import('./MoodLightbox'));
const toast = toastIn('Scripts');

const MAX_UPLOAD = 20 * 1024 * 1024;
const FALLBACK_COLOR = '#808080';

/** Dark text on a light colour, light text on a dark one. */
export function inkOn(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  if (!m) return 'dark';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? 'dark' : 'light';
}

async function copyText(text) {
  await navigator.clipboard.writeText(text);
}

/** The small line under a tile: who made the picture and its licence, or "Your upload". */
function creditOf(t, it) {
  const s = it.source || {};
  if (it.kind !== 'image') return '';
  if (s.provider === 'upload' || !s.provider) return t('scripts.mood.yourUpload');
  return [s.credit || s.title, s.license].filter(Boolean).join(' · ');
}

/**
 * The Mood board tab: the look of the video. Pictures (free ones found on
 * Wikimedia Commons, or uploaded), colours and notes, on a masonry
 * board. A picture brings its main colours; the board's colours sit on top,
 * and Copy credits gives the lines a video description needs.
 */
export default function MoodTab({ project, canEdit, canComment, editPart, openByTarget, onComment, focus }) {
  const { t } = useTranslation();
  const items = project.mood?.items || [];
  const [sheet, setSheet] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [uploading, setUploading] = useState(0);
  const [over, setOver] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const fileInput = useRef(null);
  useFocusTarget(focus, 'mood');

  const edit = (fn) => editPart('mood', (m) => fn(m.items || []));
  const patch = (id, fields) => edit((list) => ({ items: list.map((x) => (x.id === id ? { ...x, ...fields } : x)) }));
  const add = (item) => {
    if (items.length >= LIMITS.moods) { toast.error(t('scripts.mood.full', { n: LIMITS.moods })); return false; }
    edit((list) => (list.length >= LIMITS.moods ? {} : { items: [...list, item] }));
    return true;
  };
  const remove = (id) => {
    const it = items.find((x) => x.id === id);
    if (it?.note && !window.confirm(t('scripts.mood.deleteConfirm'))) return;
    edit((list) => ({ items: list.filter((x) => x.id !== id) }));
  };
  const move = (from, to) => edit((list) => ({ items: moveItem(list, from, to) }));

  const copyHex = async (hex) => {
    try { await copyText(hex); toast.success(t('scripts.mood.hexCopied', { hex })); } catch { /* no clipboard: the hex is on screen */ }
  };

  // A found picture goes on the board at once; its colours follow.
  const addFound = (r) => {
    const [w, h] = moodDims(r.w, r.h);
    const item = newMood('image', {
      image: r.image || r.thumb,
      thumb: r.thumb,
      w,
      h,
      source: { provider: r.provider, title: r.title, credit: r.credit, license: r.license, licenseUrl: r.licenseUrl, page: r.page },
    });
    if (!add(item)) return;
    paletteFromUrl(r.thumb || r.image).then((palette) => { if (palette.length) patch(item.id, { palette }); });
  };

  const upload = async (file) => {
    if (!/^image\//.test(file?.type || '')) { toast.error(t('scripts.board.notImage')); return; }
    if (file.size > MAX_UPLOAD) { toast.error(t('scripts.board.tooBig')); return; }
    if (items.length >= LIMITS.moods) { toast.error(t('scripts.mood.full', { n: LIMITS.moods })); return; }
    setUploading((n) => n + 1);
    try {
      // The colours come from the file: images.3speak.tv does not let the page read its pictures.
      const [{ palette, w, h }, url] = await Promise.all([paletteFromFile(file), uploadFramePicture(file)]);
      const [dw, dh] = moodDims(w, h);
      add(newMood('image', { image: url, w: dw, h: dh, palette, source: { provider: 'upload', title: clip(String(file.name || '').replace(/\.[^.]+$/, ''), LIMITS.moodTitle) } }));
    } catch {
      toast.error(t('scripts.board.uploadFailed'));
    } finally {
      setUploading((n) => n - 1);
    }
  };

  const addColor = () => {
    const have = new Set(items.filter((x) => x.kind === 'color').map((x) => x.color));
    const color = moodPalette(items, 24).find((c) => !have.has(c)) || FALLBACK_COLOR;
    const item = newMood('color', { color });
    if (add(item)) setFocusId(item.id);
  };
  const addNote = () => {
    const item = newMood('note');
    if (add(item)) setFocusId(item.id);
  };

  const credits = moodCredits(items, (c) => (c.credit ? t('scripts.mood.creditLine', c) : t('scripts.mood.creditLineNoBy', c)));
  const copyCredits = async () => {
    try {
      await copyText(credits.join('\n'));
      toast.success(t('scripts.mood.creditsCopied'));
    } catch {
      toast.error(t('scripts.mood.copyFailed'));
    }
  };

  const palette = moodPalette(items);
  const images = items.filter((x) => x.kind === 'image');
  const openIndex = images.findIndex((x) => x.id === openId);
  const added = new Set(images.map((x) => x.source?.page).filter(Boolean));

  const dropProps = canEdit ? {
    onDragOver: (e) => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
    onDrop: (e) => { const f = imageFromTransfer(e.dataTransfer); setOver(false); if (f) { e.preventDefault(); upload(f); } },
    onPaste: (e) => { const f = imageFromTransfer(e.clipboardData); if (f) { e.preventDefault(); upload(f); } },
  } : {};

  return (
    <div className={`scripts-mood-tab${over ? ' is-over' : ''}`} {...dropProps}>
      <div className="scripts-toolbar">
        {canEdit && (
          <>
            <Button variant="primary" size={36} icon="search" onClick={() => setSheet(true)}>{t('scripts.mood.find')}</Button>
            <Button variant="secondary" size={36} icon="upload" onClick={() => fileInput.current?.click()}>{t('scripts.mood.upload')}</Button>
            <Button variant="secondary" size={36} icon="palette" onClick={addColor}>{t('scripts.mood.addColor')}</Button>
            <Button variant="secondary" size={36} icon="notes" onClick={addNote}>{t('scripts.mood.addNote')}</Button>
          </>
        )}
        <span className="scripts-toolbar__stats">{t('scripts.mood.stats', { n: items.length })}</span>
        <span className="scripts-toolbar__spacer" />
        <Button variant="ghost" size={36} icon="content_copy" onClick={copyCredits} disabled={!credits.length}
          title={credits.length ? undefined : t('scripts.mood.noCredits')}>
          {t('scripts.mood.copyCredits')}
        </Button>
        <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
      </div>

      {palette.length > 0 && (
        <div className="scripts-mood-palette" aria-label={t('scripts.mood.palette')}>
          <span className="v2-eyebrow">{t('scripts.mood.palette')}</span>
          {palette.map((c) => (
            <button key={c} type="button" className="scripts-mood-palette__chip" style={{ background: c }}
              onClick={() => copyHex(c)} title={t('scripts.mood.copyHex', { hex: c })} aria-label={t('scripts.mood.copyHex', { hex: c })} />
          ))}
        </div>
      )}

      {items.length === 0 && uploading === 0 ? (
        <EmptyState icon="palette" title={t('scripts.mood.emptyTitle')}
          action={canEdit ? (
            <span className="scripts-empty-actions">
              <Button variant="primary" size={40} icon="search" onClick={() => setSheet(true)}>{t('scripts.mood.find')}</Button>
              <Button variant="secondary" size={40} icon="upload" onClick={() => fileInput.current?.click()}>{t('scripts.mood.upload')}</Button>
            </span>
          ) : null}>
          {t('scripts.mood.empty')}
        </EmptyState>
      ) : (
        <ul className="scripts-mood">
          {items.map((it, i) => (
            <li key={it.id} className={`scripts-mood__item is-${it.kind}`} data-focus={`mood:${it.id}`}>
              {it.kind === 'image' && (
                <button type="button" className="scripts-mood__img" onClick={() => setOpenId(it.id)}
                  aria-label={t('scripts.mood.open', { title: it.source?.title || t('scripts.mood.image') })}>
                  <img src={it.thumb || it.image} alt="" loading="lazy" draggable={false}
                    style={it.w > 0 && it.h > 0 ? { aspectRatio: `${it.w} / ${it.h}` } : undefined} />
                  {it.palette?.length > 0 && (
                    <span className="scripts-mood__dots" aria-hidden="true">
                      {it.palette.map((c) => <span key={c} style={{ background: c }} />)}
                    </span>
                  )}
                </button>
              )}
              {it.kind === 'color' && (
                <div className={`scripts-mood__swatch is-${inkOn(it.color)}`} style={{ background: it.color }}>
                  <button type="button" className="scripts-mood__hex num" onClick={() => copyHex(it.color)}
                    title={t('scripts.mood.copyHex', { hex: it.color })}>{it.color}</button>
                  {canEdit && (
                    <label className="scripts-mood__pick" title={t('scripts.mood.pickColor')}>
                      <Icon name="palette" size={18} />
                      <input type="color" value={it.color || FALLBACK_COLOR} aria-label={t('scripts.mood.pickColor')}
                        autoFocus={focusId === it.id}
                        onChange={(e) => patch(it.id, { color: e.target.value.toLowerCase() })} />
                    </label>
                  )}
                </div>
              )}
              {(canEdit || it.note) && (
                <AutoText value={it.note} minRows={it.kind === 'note' ? 3 : 1} maxLength={LIMITS.moodNote} readOnly={!canEdit}
                  className={it.kind === 'note' ? 'is-card' : 'is-caption'}
                  autoFocus={it.kind === 'note' && focusId === it.id}
                  placeholder={t(it.kind === 'note' ? 'scripts.mood.notePlaceholder' : 'scripts.mood.captionPlaceholder')}
                  aria-label={t(it.kind === 'note' ? 'scripts.mood.note' : 'scripts.mood.caption')}
                  onChange={(e) => patch(it.id, { note: e.target.value })} />
              )}
              <div className="scripts-mood__foot">
                <span className="scripts-mood__credit" title={creditOf(t, it) || undefined}>{creditOf(t, it)}</span>
                <span className="scripts-mood__tools">
                  <CommentBadge n={openByTarget[`mood:${it.id}`]} canComment={canComment} onClick={() => onComment({ kind: 'mood', id: it.id })} />
                  {canEdit && (
                    <>
                      <IconButton icon="chevron_left" label={t('scripts.actions.earlier')} size={28} variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)} />
                      <IconButton icon="chevron_right" label={t('scripts.actions.later')} size={28} variant="ghost" disabled={i === items.length - 1} onClick={() => move(i, i + 1)} />
                      <IconButton icon="delete" label={t('scripts.actions.delete')} size={28} variant="ghost" onClick={() => remove(it.id)} />
                    </>
                  )}
                </span>
              </div>
            </li>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <li key={`up${i}`} className="scripts-mood__item is-busy" aria-live="polite">
              <Icon name="progress_activity" size={24} className="v2-spin" />
              <span>{t('scripts.mood.uploading')}</span>
            </li>
          ))}
        </ul>
      )}
      {canEdit && items.length > 0 && <p className="scripts-hint scripts-mood-tab__hint">{t('scripts.mood.dropHint')}</p>}

      <Suspense fallback={null}>
        {sheet && <MoodSearchSheet added={added} full={items.length >= LIMITS.moods} onAdd={addFound} onClose={() => setSheet(false)} />}
        {openIndex >= 0 && (
          <MoodLightbox items={images} index={openIndex} onIndex={(n) => setOpenId(images[n]?.id || null)}
            onCopyHex={copyHex} onClose={() => setOpenId(null)} />
        )}
      </Suspense>
    </div>
  );
}
