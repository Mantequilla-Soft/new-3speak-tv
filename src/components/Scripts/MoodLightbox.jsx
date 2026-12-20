import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, IconButton } from '../v2/ui';
import DialogShell from '../modal/DialogShell';

/**
 * One mood board picture, big: who made it, its licence and where it came
 * from (links open the source), its main colours (click copies the hex) and
 * the note. Arrows (and the arrow keys) go through the board's pictures.
 */
export default function MoodLightbox({ items, index, onIndex, onCopyHex, onClose }) {
  const { t } = useTranslation();
  const it = items[index];
  const n = items.length;

  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      if (e.key === 'ArrowRight' && index < n - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, n, onIndex]);

  if (!it) return null;
  const s = it.source || {};
  const upload = !s.provider || s.provider === 'upload';
  const sub = upload ? t('scripts.mood.yourUpload') : [s.credit, s.license].filter(Boolean).join(' · ');

  return (
    <DialogShell open onClose={onClose} title={s.title || t('scripts.mood.image')} sub={sub} width={960}
      className="scripts-mood-box" bodyClassName="scripts-mood-box__body"
      headExtra={n > 1 ? (
        <span className="scripts-mood-box__nav">
          <IconButton icon="chevron_left" label={t('scripts.mood.previous')} size={32} variant="ghost" disabled={index === 0} onClick={() => onIndex(index - 1)} />
          <span className="num">{index + 1} / {n}</span>
          <IconButton icon="chevron_right" label={t('scripts.mood.next')} size={32} variant="ghost" disabled={index === n - 1} onClick={() => onIndex(index + 1)} />
        </span>
      ) : null}>
      <div className="scripts-mood-box__img">
        <img src={it.image || it.thumb} alt={s.title || ''} />
      </div>
      {it.palette?.length > 0 && (
        <div className="scripts-mood-palette is-box">
          {it.palette.map((c) => (
            <button key={c} type="button" className="scripts-mood-palette__chip is-labelled" style={{ background: c }}
              onClick={() => onCopyHex(c)} aria-label={t('scripts.mood.copyHex', { hex: c })}><span className="num">{c}</span></button>
          ))}
        </div>
      )}
      {it.note && <p className="scripts-mood-box__note">{it.note}</p>}
      {!upload && (s.page || s.licenseUrl) && (
        <div className="scripts-mood-box__links">
          {s.page && <Button as="a" variant="secondary" size={36} icon="open_in_new" href={s.page} target="_blank" rel="noopener noreferrer">{t('scripts.mood.source')}</Button>}
          {s.licenseUrl && <Button as="a" variant="ghost" size={36} icon="copyright" href={s.licenseUrl} target="_blank" rel="noopener noreferrer">{s.license || t('scripts.mood.license')}</Button>}
        </div>
      )}
    </DialogShell>
  );
}
