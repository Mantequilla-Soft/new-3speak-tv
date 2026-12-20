import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconButton } from '../v2/ui';
import { useEscapeLayer } from '../../hooks/useDialog';

const KEY = '3speak_scripts_prompter';
const SPEED = { min: 1, max: 10 };
const SIZE = { min: 24, max: 96, step: 8 };
// Pixels a second at speed 1..10.
const pxPerSec = (speed) => 12 + speed * 14;

const readSettings = () => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      speed: Math.min(SPEED.max, Math.max(SPEED.min, Number(s.speed) || 3)),
      size: Math.min(SIZE.max, Math.max(SIZE.min, Number(s.size) || 48)),
      mirror: !!s.mirror,
    };
  } catch {
    return { speed: 3, size: 48, mirror: false };
  }
};

/**
 * The script full screen, scrolling at a set pace: space starts and pauses
 * (after 3, 2, 1), the arrows change the speed, + and - the size; Mirror for a
 * glass teleprompter. Speed, size and mirror are remembered on this device.
 */
export default function Teleprompter({ text, onClose, onRecord }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(readSettings);
  const [playing, setPlaying] = useState(false);
  const [count, setCount] = useState(0);
  const panel = useRef(null);
  const view = useRef(null);
  const raf = useRef(0);
  const last = useRef(0);
  const carry = useRef(0);

  useEscapeLayer(panel, onClose, { active: true });

  const save = (next) => {
    setSettings(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const speed = (d) => save({ ...settings, speed: Math.min(SPEED.max, Math.max(SPEED.min, settings.speed + d)) });
  const size = (d) => save({ ...settings, size: Math.min(SIZE.max, Math.max(SIZE.min, settings.size + d * SIZE.step)) });

  const toggle = useCallback(() => {
    if (playing || count) { setPlaying(false); setCount(0); return; }
    setCount(3);
  }, [playing, count]);

  // 3, 2, 1, then roll.
  useEffect(() => {
    if (!count) return undefined;
    const id = setTimeout(() => {
      if (count === 1) { setCount(0); setPlaying(true); } else setCount(count - 1);
    }, 800);
    return () => clearTimeout(id);
  }, [count]);

  useEffect(() => {
    if (!playing) return undefined;
    last.current = 0;
    const step = (now) => {
      const el = view.current;
      if (!el) return;
      if (last.current) {
        carry.current += (pxPerSec(settings.speed) * (now - last.current)) / 1000;
        const whole = Math.floor(carry.current);
        if (whole) { el.scrollTop += whole; carry.current -= whole; }
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) { setPlaying(false); return; }
      }
      last.current = now;
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, settings.speed]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('button, input, select, textarea') && e.key === ' ') return;
      if (e.key === ' ') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); speed(1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); speed(-1); }
      else if (e.key === '+' || e.key === '=') size(1);
      else if (e.key === '-') size(-1);
      else if (e.key === 'Home' && view.current) view.current.scrollTop = 0;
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

  const paragraphs = String(text || '').split(/\n{2,}/).filter((p) => p.trim());

  return createPortal(
    <div className="scripts-prompter" role="dialog" aria-modal="true" aria-label={t('scripts.prompter.title')} tabIndex={-1} ref={panel}>
      <div className="scripts-prompter__bar">
        <IconButton icon="close" label={t('common.actions.close')} size={40} variant="media" round onClick={onClose} />
        <Button variant="primary" size={40} icon={playing || count ? 'pause' : 'play_arrow'} onClick={toggle}>
          {t(playing || count ? 'scripts.prompter.pause' : 'scripts.prompter.start')}
        </Button>
        <span className="scripts-prompter__group" aria-label={t('scripts.prompter.speed')}>
          <IconButton icon="remove" label={t('scripts.prompter.slower')} size={36} variant="media" onClick={() => speed(-1)} />
          <span className="scripts-prompter__val num"><Icon name="speed" size={16} />{settings.speed}</span>
          <IconButton icon="add" label={t('scripts.prompter.faster')} size={36} variant="media" onClick={() => speed(1)} />
        </span>
        <span className="scripts-prompter__group" aria-label={t('scripts.prompter.size')}>
          <IconButton icon="remove" label={t('scripts.prompter.smaller')} size={36} variant="media" onClick={() => size(-1)} />
          <span className="scripts-prompter__val num"><Icon name="format_size" size={16} />{settings.size}</span>
          <IconButton icon="add" label={t('scripts.prompter.bigger')} size={36} variant="media" onClick={() => size(1)} />
        </span>
        <Button variant="media" size={36} icon="swap_horiz" aria-pressed={settings.mirror} className={settings.mirror ? 'is-on' : ''}
          onClick={() => save({ ...settings, mirror: !settings.mirror })}>
          {t('scripts.prompter.mirror')}
        </Button>
        <span className="scripts-prompter__spacer" />
        {onRecord && <Button variant="media" size={36} icon="videocam" onClick={onRecord}>{t('scripts.project.record')}</Button>}
      </div>
      <div className={`scripts-prompter__view${settings.mirror ? ' is-mirror' : ''}`} ref={view} style={{ fontSize: `${settings.size}px` }}>
        <div className="scripts-prompter__pad" />
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        <div className="scripts-prompter__pad" />
      </div>
      <div className="scripts-prompter__line" aria-hidden="true" />
      {count > 0 && <div className="scripts-prompter__count num" aria-live="assertive">{count}</div>}
      <p className="scripts-prompter__keys">{t('scripts.prompter.keys')}</p>
    </div>,
    document.body,
  );
}
