import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useEyeControl } from '../../lib/eyeControl/store';
import { EyeSession } from '../../lib/eyeControl/session';
import { DOTS } from '../../lib/eyeControl/gaze';
import { usePortalRoot } from '../../utils/portalDocument';
import { toastIn } from '../../utils/toast';
import { Icon } from '../v2/ui';
import { cx } from '../v2/helpers';
import './EyeControl.scss';

const toast = toastIn('Settings');
const START = { phase: 'loading', dots: [], picker: null };
const nothing = () => () => {};
const atStart = () => START;

/**
 * Eye control while it is on (lib/eyeControl): the training, the ring that
 * follows the eyes, the bar with large buttons, and the tiles to pick from.
 * Loaded and mounted only then (App.jsx). Everything marked data-eye-key can be
 * pressed by looking at it, and with a mouse or the keyboard as well.
 */
export default function EyeControl() {
  const on = useEyeControl((s) => s.on);
  const run = useEyeControl((s) => s.run);
  return on ? <Running key={run} byItself={run === 0} /> : null;
}

function Running({ byItself }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const brow = useEyeControl((s) => s.options.press === 'brow');
  const [session, setSession] = useState(null);
  const state = useSyncExternalStore(session?.subscribe || nothing, session?.getState || atStart);
  const root = usePortalRoot(document, true);
  const { phase, picker } = state;

  // The tiles of "Menu", in the current language.
  const menu = useCallback(() => {
    const go = (path) => () => navigate(path);
    return [
      { name: t('common.nav.home'), icon: 'home', run: go('/') },
      { name: t('common.nav.shorts'), icon: 'smart_display', run: go('/shorts') },
      { name: t('feeds.home.sections.discover'), icon: 'explore', run: go('/discover') },
      { key: 'straighten', name: t('eyeControl.pick.straighten'), icon: 'center_focus_strong' },
      { key: 'teach', name: t('eyeControl.settings.teachAgain'), icon: 'school' },
      { name: t('eyeControl.pick.off'), icon: 'visibility_off', run: () => useEyeControl.getState().stop() },
    ];
  }, [navigate, t]);

  useEffect(() => {
    const store = useEyeControl.getState();
    const s = new EyeSession({
      wish: store.wish,
      options: () => useEyeControl.getState().options,
      onSave: (net, view) => useEyeControl.getState().saveTraining(net, view),
    });
    setSession(s);
    s.start();
    return () => s.stop();
  }, []);
  useEffect(() => { session?.setMenu(menu); }, [session, menu]);

  // It started by itself and could not: say so in a toast, not over the page.
  const reason = phase === 'error' ? state.reason : null;
  useEffect(() => {
    if (!reason || !byItself) return;
    toast.info(t(`eyeControl.error.${reason}`));
    useEyeControl.getState().stop();
  }, [reason, byItself, t]);

  const attach = session?.attach || {};
  const stop = () => useEyeControl.getState().stop();
  const full = ['loading', 'face', 'teach', 'ready', 'error'].includes(phase);

  // Escape: out of the tiles, or out of the training.
  useEffect(() => {
    if (!full && !picker) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || !e.isTrusted) return;
      e.stopPropagation();
      if (picker) session.closePicker(); else useEyeControl.getState().stop();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full, picker, session]);

  if (reason && byItself) return null;
  const press = (key) => () => session?.act(key);

  return createPortal(
    <div className={cx('eye-control', `is-${phase}`)} data-eye-control="" ref={attach.root}>
      {full && (
        <div className="eye-full" role="dialog" aria-modal="true" aria-label={t('eyeControl.title')}>
          {phase === 'loading' && (
            <Message icon="visibility" title={t('eyeControl.loading.title')} text={t('eyeControl.loading.text')} busy />
          )}
          {phase === 'face' && (
            <>
              <Preview stream={session?.stream} />
              {state.count == null
                ? <Message title={t('eyeControl.face.looking')} text={t('eyeControl.face.lookingHint')} />
                : (
                  <Message title={t('eyeControl.face.seen')} text={t(state.dots === DOTS ? 'eyeControl.face.nine' : 'eyeControl.face.one')}>
                    <b className="eye-count">{t('eyeControl.face.starts', { n: state.count })}</b>
                  </Message>
                )}
            </>
          )}
          {phase === 'teach' && (
            <>
              {state.dots.map(([left, top], i) => (
                <span key={`${left} ${top}`} className={cx('eye-dot', i === state.dot && 'is-on', i < state.dot && 'is-done')} style={{ left: `${left}%`, top: `${top}%` }} aria-hidden="true" />
              ))}
              <p className="eye-sr" aria-live="polite">{t('eyeControl.teach.dot', { n: Math.min(state.dot + 1, state.dots.length), all: state.dots.length })}</p>
              {state.lost && <p className="eye-lost" role="alert">{t('eyeControl.teach.lost')}</p>}
            </>
          )}
          {phase === 'ready' && (
            <Ready t={t} off={state.off} brow={brow} press={press} />
          )}
          {phase === 'error' && (
            <Message icon="videocam_off" title={t('eyeControl.error.title')} text={t(`eyeControl.error.${state.reason}`)}>
              <div className="eye-row">
                <button type="button" className="eye-big is-main" onClick={() => useEyeControl.getState().start(state.reason === 'eyes' ? 'teach' : undefined)}>{t('eyeControl.error.again')}</button>
              </div>
            </Message>
          )}
          {phase !== 'ready' && <button type="button" className="eye-stop" onClick={stop}>{t(phase === 'error' ? 'common.actions.close' : 'common.actions.cancel')}</button>}
        </div>
      )}

      {phase === 'on' && !picker && <Bar t={t} state={state} press={press} />}
      {phase === 'rest' && (
        <div className="eye-bar is-rest" role="toolbar" aria-label={t('eyeControl.bar.label')}>
          <BarButton id="wake" icon="visibility" label={t('eyeControl.bar.wake')} press={press} margin={24} />
          <span className="eye-bar__state">{t('eyeControl.bar.resting')}</span>
        </div>
      )}
      {picker && <Picker t={t} picker={picker} press={press} />}

      <div className="eye-frame" ref={attach.frame} hidden aria-hidden="true" />
      {['on', 'ready'].includes(phase) && <div className="eye-ring is-idle" ref={attach.ring} aria-hidden="true"><i /></div>}
    </div>,
    root,
  );
}

function Message({ icon, title, text, busy, children }) {
  return (
    <div className="eye-message">
      {icon && <Icon name={icon} size={40} className={cx('eye-message__icon', busy && 'is-busy')} />}
      <h2 role="status">{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

// What the camera sees, so people can sit right. Only on this screen.
function Preview({ stream }) {
  const show = useCallback((el) => {
    if (el && stream && el.srcObject !== stream) { el.srcObject = stream; el.play?.()?.catch?.(() => {}); }
  }, [stream]);
  return <video className="eye-preview" ref={show} muted playsInline aria-hidden="true" />;
}

function Ready({ t, off, brow, press }) {
  // Further off than a tenth of the window: more light and another round.
  const poor = off > Math.hypot(window.innerWidth, window.innerHeight) * 0.1;
  return (
    <div className="eye-message is-ready">
      <h2 role="status">{t('eyeControl.ready.title')}</h2>
      <p>{t(poor ? 'eyeControl.ready.poor' : 'eyeControl.ready.good', { px: off })}</p>
      <p>{t(brow ? 'eyeControl.ready.howBrow' : 'eyeControl.ready.howLook')} {t('eyeControl.ready.rest')}</p>
      <div className="eye-row is-far">
        <button type="button" className="eye-big is-main" data-eye-key="begin" onClick={press('begin')}>{t(brow ? 'eyeControl.ready.beginBrow' : 'eyeControl.ready.beginLook')}</button>
        <button type="button" className="eye-big" data-eye-key="teach" onClick={press('teach')}>{t('eyeControl.ready.again')}</button>
      </div>
    </div>
  );
}

const BarButton = ({ id, icon, label, press, margin }) => (
  <button type="button" className="eye-bar__btn" data-eye-key={id} data-eye-margin={margin} onClick={press(id)}>
    <Icon name={icon} size={32} />
    <span>{label}</span>
  </button>
);

function Bar({ t, state, press }) {
  return (
    <div className="eye-bar" role="toolbar" aria-label={t('eyeControl.bar.label')}>
      <span className={cx('eye-bar__state', state.lost && 'is-lost')} role="status">
        <i aria-hidden="true" />{t(state.lost ? 'eyeControl.bar.lost' : 'eyeControl.bar.on')}
      </span>
      <BarButton id="up" icon="keyboard_arrow_up" label={t('eyeControl.bar.up')} press={press} />
      <BarButton id="down" icon="keyboard_arrow_down" label={t('eyeControl.bar.down')} press={press} />
      <BarButton id="back" icon="arrow_back" label={t('eyeControl.bar.back')} press={press} />
      {state.playing != null && (
        <BarButton id="play" icon={state.playing ? 'pause' : 'play_arrow'} label={t(state.playing ? 'eyeControl.bar.pause' : 'eyeControl.bar.play')} press={press} />
      )}
      <BarButton id="menu" icon="menu" label={t('eyeControl.bar.menu')} press={press} />
      <BarButton id="rest" icon="bedtime" label={t('eyeControl.bar.rest')} press={press} />
    </div>
  );
}

// So many columns that the rows come out even, "Nothing" included.
const COLUMNS = { 1: 2, 2: 3, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4 };

// Large tiles: which of the things around that place was meant.
function Picker({ t, picker, press }) {
  const { items, kind } = picker;
  return (
    <div className="eye-pick" role="dialog" aria-modal="true" aria-label={t(kind === 'menu' ? 'eyeControl.pick.menu' : 'eyeControl.pick.title')}>
      <h2>{t(kind === 'menu' ? 'eyeControl.pick.menu' : 'eyeControl.pick.title')}</h2>
      <div className="eye-pick__grid" style={{ '--eye-cols': COLUMNS[items.length] || 3 }}>
        {items.map((it, i) => {
          const id = it.key || `tile ${i}`;
          return (
            <button key={`${i} ${it.name}`} type="button" className="eye-tile" data-eye-key={id} data-eye-margin="14" onClick={press(id)}>
              {it.picture ? <img src={it.picture} alt="" /> : it.icon && <Icon name={it.icon} size={36} />}
              <span>{it.name}</span>
            </button>
          );
        })}
        <button type="button" className="eye-tile is-close" data-eye-key="close" data-eye-margin="14" onClick={press('close')}>
          <Icon name="close" size={36} />
          <span>{t('eyeControl.pick.nothing')}</span>
        </button>
      </div>
    </div>
  );
}
