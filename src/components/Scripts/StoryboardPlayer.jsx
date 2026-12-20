import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Icon, IconButton } from '../v2/ui';
import { useEscapeLayer } from '../../hooks/useDialog';
import { DEFAULT_DURATION, LIMITS, clampNum } from '../../lib/scriptsModel';

const durOf = (f) => clampNum(f.duration, LIMITS.durationMin, LIMITS.durationMax, DEFAULT_DURATION) * 1000;

/**
 * The storyboard as a slideshow, each frame for its own time: a rough cut of
 * the video before it is filmed. Space plays and pauses, the arrows step.
 */
export default function StoryboardPlayer({ project, onClose }) {
  const { t } = useTranslation();
  const frames = project.frames?.items || [];
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const panel = useRef(null);
  useEscapeLayer(panel, onClose, { active: true });

  const frame = frames[i];
  const dur = frame ? durOf(frame) : 0;

  useEffect(() => {
    if (!playing || !frame) return undefined;
    const start = performance.now() - elapsed;
    let raf = 0;
    const tick = (now) => {
      const e = now - start;
      if (e >= dur) {
        if (i + 1 < frames.length) { setI(i + 1); setElapsed(0); } else { setPlaying(false); setElapsed(dur); }
        return;
      }
      setElapsed(e);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `elapsed` is read once when play starts; the frame index restarts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, i, dur, frames.length]);

  const go = (n) => { setI(Math.max(0, Math.min(frames.length - 1, n))); setElapsed(0); };
  const toggle = () => {
    if (!playing && i === frames.length - 1 && elapsed >= dur) { go(0); setPlaying(true); return; }
    setPlaying((p) => !p);
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    panel.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  if (!frame) return null;
  return createPortal(
    <div className="scripts-player" role="dialog" aria-modal="true" aria-label={t('scripts.board.playerTitle')} tabIndex={-1} ref={panel}>
      <div className="scripts-player__bars" aria-hidden="true">
        {frames.map((f, n) => (
          <span key={f.id} className="scripts-player__seg">
            <span style={{ width: `${n < i ? 100 : n > i ? 0 : Math.min(100, (elapsed / dur) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div className="scripts-player__top">
        <span className="scripts-player__count num">{i + 1} / {frames.length}</span>
        <span className="scripts-player__title">{project.title}</span>
        <IconButton icon="close" label={t('common.actions.close')} size={40} variant="media" round onClick={onClose} />
      </div>
      <div className={`scripts-player__stage${project.kind === 'short' ? ' is-short' : ''}`}>
        {frame.image ? <img src={frame.image} alt="" /> : (
          <span className="scripts-player__blank"><Icon name="image" size={48} /></span>
        )}
      </div>
      {(frame.caption || frame.dialogue) && (
        <div className="scripts-player__text">
          {frame.caption && <p>{frame.caption}</p>}
          {frame.dialogue && <p className="is-dialogue">{frame.dialogue}</p>}
        </div>
      )}
      <div className="scripts-player__controls">
        <IconButton icon="skip_previous" label={t('scripts.board.previous')} size={44} variant="media" round disabled={i === 0} onClick={() => go(i - 1)} />
        <IconButton icon={playing ? 'pause' : 'play_arrow'} label={t(playing ? 'scripts.prompter.pause' : 'scripts.board.play')} size={56} variant="media" round onClick={toggle} />
        <IconButton icon="skip_next" label={t('scripts.board.next')} size={44} variant="media" round disabled={i === frames.length - 1} onClick={() => go(i + 1)} />
      </div>
    </div>,
    document.body,
  );
}
