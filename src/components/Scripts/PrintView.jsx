import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { blockKindName, blockLabel } from './labels';
import { shotLabels } from './ShotsTab';
import { blockStarts, formatClock, projectStats, wpmOf } from '../../lib/scriptsModel';

/**
 * A plain page for the printer (or Save as PDF): the script, the shot list or
 * the storyboard. Mounted, printed, gone. Everything else on the page is
 * hidden while it prints (body.scripts-printing, Scripts.scss).
 */
export default function PrintView({ project, what, onDone }) {
  const { t } = useTranslation();
  useEffect(() => {
    document.body.classList.add('scripts-printing');
    const done = () => {
      document.body.classList.remove('scripts-printing');
      onDone?.();
    };
    window.addEventListener('afterprint', done, { once: true });
    const id = setTimeout(() => {
      try { window.print(); } catch { done(); }
      // Browsers without afterprint (or a print that returned at once) clean up here.
      setTimeout(() => { if (document.body.classList.contains('scripts-printing')) done(); }, 1000);
    }, 50);
    return () => {
      clearTimeout(id);
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('scripts-printing');
    };
    // Once per print.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blocks = project.script?.blocks || [];
  const stats = projectStats(project);
  const starts = blockStarts(blocks, wpmOf(project.script));
  const L = shotLabels(t);

  return createPortal(
    <div className="scripts-print" data-what={what}>
      <h1>{project.title || t('scripts.untitled')}</h1>
      <p className="scripts-print__meta">
        @{project.owner} · {t(`scripts.print.${what}`)} · {new Date().toLocaleDateString()}
      </p>
      {what === 'script' && (
        <>
          <p className="scripts-print__meta">{t('scripts.script.stats', { words: stats.words, time: formatClock(stats.seconds) })}</p>
          {blocks.map((b) => (
            <section key={b.id} className="scripts-print__block">
              <h2>{b.kind === 'note' ? '' : `${formatClock(starts[b.id])} `}{blockKindName(t, b.kind)}{b.title ? `: ${b.title}` : ''}</h2>
              {project.script?.format === 'av' && b.kind !== 'note' ? (
                <table><tbody><tr><td>{b.visual}</td><td>{b.text}</td></tr></tbody></table>
              ) : <p>{b.text}</p>}
            </section>
          ))}
        </>
      )}
      {what === 'shots' && (
        <table className="scripts-print__table">
          <thead>
            <tr><th>#</th><th>{L.done}</th><th>{L.block}</th><th>{L.size}</th><th>{L.angle}</th><th>{L.move}</th><th>{L.lens}</th><th>{L.location}</th><th>{L.desc}</th><th>{L.notes}</th></tr>
          </thead>
          <tbody>
            {(project.shots?.items || []).map((s, i) => (
              <tr key={s.id}>
                <td>{i + 1}</td><td>{s.done ? '✓' : ''}</td><td>{blockLabel(t, blocks, s.blockId)}</td>
                <td>{L.sizeName(s.size)}</td><td>{L.angleName(s.angle)}</td><td>{L.moveName(s.move)}</td>
                <td>{s.lens}</td><td>{s.location}</td><td>{s.desc}</td><td>{s.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {what === 'storyboard' && (
        <div className={`scripts-print__frames${project.kind === 'short' ? ' is-short' : ''}`}>
          {(project.frames?.items || []).map((f, i) => (
            <figure key={f.id}>
              <div className="scripts-print__img">{f.image ? <img src={f.image} alt="" /> : null}</div>
              <figcaption>
                <b>{i + 1}</b> · {f.duration}s
                {f.caption && <span>{f.caption}</span>}
                {f.dialogue && <i>{f.dialogue}</i>}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
