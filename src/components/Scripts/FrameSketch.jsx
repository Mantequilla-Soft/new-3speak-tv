import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from '../v2/ui';
import DialogShell from '../modal/DialogShell';
import {
  SKETCH_COLORS, SKETCH_SIZES, SKETCH_TOOLS, addStroke, canRedo, canUndo, clearSketch, emptySketch,
  extendStroke, hasDrawing, redo, startStroke, toPoint, undo,
} from '../../lib/sketch';
import { drawPaper, drawStroke, exportSketch, loadSketchBackground, renderStrokes } from '../../lib/sketchRender';
import { toastIn } from '../../utils/toast';

const toast = toastIn('Scripts');
const SIZE_KEYS = ['thin', 'medium', 'thick'];

// Small glyphs for the tools the icon font has none for.
const Glyph = ({ children }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const TOOL_ICONS = {
  pen: <Icon name="edit" size={20} />,
  eraser: <Glyph><path d="M8.5 19.5h11" /><path d="M5.6 15.6l8.5-8.5a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8L13.4 17.4l-2.1 2.1H8.5l-2.9-2.9a1.4 1.4 0 0 1 0-1z" /><path d="M10 11.2l4.8 4.8" /></Glyph>,
  line: <Glyph><path d="M5 19L19 5" /></Glyph>,
  arrow: <Glyph><path d="M5 19L19 5" /><path d="M10 5h9v9" /></Glyph>,
  rect: <Glyph><rect x="4.5" y="6.5" width="15" height="11" rx="1.5" /></Glyph>,
};

/**
 * Draw a storyboard frame: a sheet with paper in the frame's shape (16:9, or
 * 9:16 for a Short), a pen in three sizes, an eraser, a line, an arrow for
 * camera moves and a box, six colors, Undo and Redo (Ctrl/Cmd+Z, with Shift
 * to redo) and Clear. Mouse, finger and stylus (its pressure thickens the pen).
 * A frame that has a picture opens with it under the paper to draw on; "On the
 * picture" switches to blank paper. Save turns it into a picture for the
 * storyboard's usual upload (`onSave(file)` resolves true when it is set).
 * Closing with a drawing asks first. A bottom sheet on a phone.
 */
export default function FrameSketch({ image = '', short = false, onSave, onClose }) {
  const { t } = useTranslation();
  const [sketch, setSketch] = useState(emptySketch);
  const [tool, setTool] = useState('pen');
  const [colorIdx, setColorIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(1);
  const [bg, setBg] = useState(null);
  const [useBg, setUseBg] = useState(true);
  const [saving, setSaving] = useState(false);
  const [drawing, setDrawing] = useState(false);

  const areaRef = useRef(null);
  const paperRef = useRef(null);
  const inkRef = useRef(null);
  const cacheRef = useRef(null);
  const liveRef = useRef(null);
  const pointerRef = useRef(null);
  const frameRef = useRef(0);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const aspect = short ? 9 / 16 : 16 / 9;

  // The frame's picture, when it can be drawn on (see lib/sketchRender).
  useEffect(() => {
    let alive = true;
    if (image) loadSketchBackground(image).then((img) => { if (alive) setBg(img); });
    return () => { alive = false; };
  }, [image]);

  // Fit the paper into the space the sheet leaves, in the frame's shape.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    // Layout sizes, not getBoundingClientRect: the sheet opens with a scale
    // animation, and a ResizeObserver does not see transforms end.
    const fit = () => {
      const aw = area.clientWidth;
      const ah = area.clientHeight;
      if (!(aw > 0) || !(ah > 0)) return;
      let w = aw;
      let h = w / aspect;
      if (h > ah) { h = ah; w = h * aspect; }
      setBox((b) => (Math.abs(b.w - w) < 0.5 && Math.abs(b.h - h) < 0.5 ? b : { w: Math.floor(w), h: Math.floor(h) }));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(area);
    return () => ro.disconnect();
  }, [aspect]);

  const px = useCallback(() => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    return { W: Math.max(1, Math.round(box.w * dpr)), H: Math.max(1, Math.round(box.h * dpr)) };
  }, [box]);

  const paintInk = useCallback(() => {
    const ink = inkRef.current;
    const ctx = ink?.getContext?.('2d');
    if (!ctx) return;
    const { W, H } = px();
    ctx.clearRect(0, 0, W, H);
    if (cacheRef.current) ctx.drawImage(cacheRef.current, 0, 0);
    if (liveRef.current) drawStroke(ctx, liveRef.current, W, H);
  }, [px]);

  // Sizes: the canvases follow the paper box at the screen's pixel density.
  useEffect(() => {
    if (!box.w || !box.h) return;
    const { W, H } = px();
    for (const c of [paperRef.current, inkRef.current]) { if (c) { c.width = W; c.height = H; } }
    if (!cacheRef.current) cacheRef.current = document.createElement('canvas');
    cacheRef.current.width = W;
    cacheRef.current.height = H;
  }, [box, px]);

  // The paper: white, or the frame's picture.
  useEffect(() => {
    if (!box.w || !box.h) return;
    const { W, H } = px();
    drawPaper(paperRef.current?.getContext?.('2d'), useBg ? bg : null, W, H);
  }, [box, px, bg, useBg]);

  // The strokes so far, drawn once into the cache; the one being drawn goes on top.
  useEffect(() => {
    if (!box.w || !box.h) return;
    const { W, H } = px();
    renderStrokes(cacheRef.current?.getContext?.('2d'), sketch.present, W, H);
    paintInk();
  }, [box, px, sketch.present, paintInk]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);
  const schedule = () => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(paintInk);
  };

  const pointAt = (e, canvas) => {
    const r = canvas.getBoundingClientRect();
    return toPoint(e.clientX - r.left, e.clientY - r.top, r.width, r.height, e.pointerType === 'pen' ? e.pressure : 0.5);
  };

  const onPointerDown = (e) => {
    if (saving || pointerRef.current != null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = pointAt(e, e.currentTarget);
    if (!pt) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointerRef.current = e.pointerId;
    liveRef.current = startStroke(tool, { color: SKETCH_COLORS[colorIdx].hex, size: SKETCH_SIZES[sizeIdx] }, pt);
    setDrawing(true);
    schedule();
  };

  const onPointerMove = (e) => {
    if (pointerRef.current !== e.pointerId || !liveRef.current) return;
    const canvas = e.currentTarget;
    const events = e.nativeEvent?.getCoalescedEvents?.() || [];
    for (const ev of events.length ? events : [e]) {
      const pt = pointAt(ev, canvas);
      if (pt) liveRef.current = extendStroke(liveRef.current, pt);
    }
    schedule();
  };

  const finish = (e) => {
    if (pointerRef.current !== e.pointerId) return;
    pointerRef.current = null;
    const done = liveRef.current;
    liveRef.current = null;
    setDrawing(false);
    if (done) setSketch((s) => addStroke(s, done));
    schedule();
  };

  // Ctrl/Cmd+Z undoes, with Shift (or Ctrl+Y) it redoes.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || saving) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); setSketch((s) => (e.shiftKey ? redo(s) : undo(s))); }
      else if (k === 'y') { e.preventDefault(); setSketch(redo); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [saving]);

  const drawn = hasDrawing(sketch);

  const close = () => {
    if (saving) return;
    if (drawn && !window.confirm(t('scripts.sketch.discardConfirm'))) return;
    onClose?.();
  };

  const clear = () => {
    if (drawn && window.confirm(t('scripts.sketch.clearConfirm'))) setSketch(clearSketch);
  };

  const save = async () => {
    if (!drawn || saving) return;
    setSaving(true);
    let ok = false;
    try {
      const file = await exportSketch({ strokes: sketch.present, background: useBg ? bg : null, short });
      ok = await onSave?.(file);
    } catch {
      toast.error(t('scripts.board.uploadFailed'));
    } finally {
      setSaving(false);
    }
    if (ok) onClose?.();
  };

  const pickColor = (i) => { setColorIdx(i); if (tool === 'eraser') setTool('pen'); };
  const pickSize = (i) => { setSizeIdx(i); if (tool === 'eraser') setTool('pen'); };

  return (
    <DialogShell open onClose={close} busy={saving} title={t('scripts.sketch.title')} sub={t('scripts.sketch.sub')} width={920}
      className={`scripts-sketch${short ? ' is-short' : ''}`} bodyClassName="scripts-sketch__body"
      footer={(
        <>
          <Button variant="secondary" size={40} onClick={close} disabled={saving}>{t('scripts.sketch.cancel')}</Button>
          <Button variant="primary" size={40} icon="check" onClick={save} loading={saving} disabled={!drawn || saving}>
            {t('scripts.sketch.save')}
          </Button>
        </>
      )}>
      <div className="scripts-sketch__bar">
        <div className="scripts-sketch__group" role="group" aria-label={t('scripts.sketch.tool')}>
          {SKETCH_TOOLS.map((k) => (
            <button key={k} type="button" className={`scripts-sketch__btn${tool === k ? ' is-on' : ''}`} aria-pressed={tool === k}
              aria-label={t(`scripts.sketch.tools.${k}`)} title={t(`scripts.sketch.tools.${k}`)} onClick={() => setTool(k)}>
              {TOOL_ICONS[k]}
            </button>
          ))}
        </div>
        <div className="scripts-sketch__group" role="group" aria-label={t('scripts.sketch.size')}>
          {SKETCH_SIZES.map((s, i) => (
            <button key={SIZE_KEYS[i]} type="button" className={`scripts-sketch__btn${tool !== 'eraser' && sizeIdx === i ? ' is-on' : ''}`}
              aria-pressed={tool !== 'eraser' && sizeIdx === i} aria-label={t(`scripts.sketch.sizes.${SIZE_KEYS[i]}`)}
              title={t(`scripts.sketch.sizes.${SIZE_KEYS[i]}`)} onClick={() => pickSize(i)}>
              <span className="scripts-sketch__dot" style={{ '--d': `${4 + i * 4}px` }} />
            </button>
          ))}
        </div>
        <div className="scripts-sketch__group" role="group" aria-label={t('scripts.sketch.color')}>
          {SKETCH_COLORS.map((c, i) => (
            <button key={c.key} type="button" className={`scripts-sketch__swatch${tool !== 'eraser' && colorIdx === i ? ' is-on' : ''}`}
              style={{ '--c': c.hex }} aria-pressed={tool !== 'eraser' && colorIdx === i}
              aria-label={t(`scripts.sketch.colors.${c.key}`)} title={t(`scripts.sketch.colors.${c.key}`)} onClick={() => pickColor(i)} />
          ))}
        </div>
        <div className="scripts-sketch__group">
          <button type="button" className="scripts-sketch__btn" aria-label={t('scripts.sketch.undo')} title={t('scripts.sketch.undo')}
            disabled={!canUndo(sketch)} onClick={() => setSketch(undo)}><Icon name="undo" size={20} /></button>
          <button type="button" className="scripts-sketch__btn" aria-label={t('scripts.sketch.redo')} title={t('scripts.sketch.redo')}
            disabled={!canRedo(sketch)} onClick={() => setSketch(redo)}><Icon name="redo" size={20} /></button>
          <button type="button" className="scripts-sketch__btn" aria-label={t('scripts.sketch.clear')} title={t('scripts.sketch.clear')}
            disabled={!drawn} onClick={clear}><Icon name="delete_sweep" size={20} /></button>
        </div>
        {bg && (
          <button type="button" className={`scripts-sketch__toggle${useBg ? ' is-on' : ''}`} aria-pressed={useBg} onClick={() => setUseBg((v) => !v)}>
            <Icon name="image" size={18} />
            <span>{t('scripts.sketch.onPicture')}</span>
          </button>
        )}
      </div>

      <div className="scripts-sketch__area" ref={areaRef}>
        <div className="scripts-sketch__stage" style={box.w ? { width: `${box.w}px`, height: `${box.h}px` } : { aspectRatio: short ? '9 / 16' : '16 / 9' }}>
          <canvas ref={paperRef} className="scripts-sketch__paper" aria-hidden="true" />
          <canvas
            ref={inkRef}
            className={`scripts-sketch__ink is-${tool}`}
            role="img"
            aria-label={t('scripts.sketch.title')}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finish}
            onPointerCancel={finish}
            onContextMenu={(e) => e.preventDefault()}
          />
          {!drawn && !drawing && <span className="scripts-sketch__hint">{t('scripts.sketch.hint')}</span>}
        </div>
      </div>
    </DialogShell>
  );
}
