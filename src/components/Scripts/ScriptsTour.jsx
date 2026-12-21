import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { TOUR_STEPS, markTourSeen } from '../../lib/scriptsTour';

// An attribute React does not manage, so a re-render keeps the ring on.
const RING_ATTR = 'data-tour-on';

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The project tour: one small card docked at the bottom (across the bottom
 * on a phone, or at the top when what it points at sits low), "Step 3 of 8"
 * with Skip, a title and one muted paragraph, then Back and Next. Each step
 * opens its tab through `onTab`, rings what it talks about in cyan and
 * scrolls it under the top bar. The page stays usable. Arrow keys step,
 * Escape closes. Without the mood board (`hasMood` false) that step is left out.
 */
export default function ScriptsTour({ hasMood = true, onTab, onClose }) {
  const { t } = useTranslation();
  const steps = hasMood ? TOUR_STEPS : TOUR_STEPS.filter((s) => s.key !== 'mood');
  const [i, setI] = useState(0);
  const [atTop, setAtTop] = useState(false);
  const ref = useRef(null);
  const step = steps[i];
  const last = i === steps.length - 1;

  const onTabRef = useRef(onTab);
  const closeRef = useRef(null);
  useEffect(() => {
    onTabRef.current = onTab;
    closeRef.current = () => { markTourSeen(); onClose?.(); };
  });
  const close = () => closeRef.current();

  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'ArrowRight') setI((n) => Math.min(steps.length - 1, n + 1));
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
      else if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [steps.length]);

  // Open the step's tab, then (once it has drawn) ring and scroll to its part.
  useEffect(() => {
    if (step.tab) onTabRef.current?.(step.tab);
    let marked = [];
    let raf2 = 0;
    let frame = 0;
    // The card moves to the top when the part it points at starts low on the screen.
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = marked[0]?.getBoundingClientRect?.();
        if (r) setAtTop(r.top > window.innerHeight * 0.5);
      });
    };
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        marked = step.ring.flatMap((sel) => [...document.querySelectorAll(sel)]);
        marked.forEach((el) => el.setAttribute(RING_ATTR, ''));
        marked[0]?.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
        place();
      });
    });
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
      marked.forEach((el) => el.removeAttribute(RING_ATTR));
    };
  }, [step]);

  return createPortal(
    <div
      ref={ref}
      className={`scripts-tour${atTop ? ' is-top' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-labelledby="scripts-tour-title"
      aria-describedby="scripts-tour-body"
      tabIndex={-1}
      data-step={step.key}
    >
      <div className="scripts-tour__head">
        <span className="scripts-tour__count">{t('scripts.tour.stepOf', { n: i + 1, total: steps.length })}</span>
        <button type="button" className="scripts-tour__skip" onClick={close}>{t('scripts.tour.skip')}</button>
      </div>
      <h3 id="scripts-tour-title">{t(`scripts.tour.${step.key}.title`)}</h3>
      <p id="scripts-tour-body">{t(`scripts.tour.${step.key}.body`)}</p>
      <div className="scripts-tour__foot">
        {i > 0 && (
          <Button variant="secondary" size={36} className="scripts-tour__btn" onClick={() => setI(i - 1)}>{t('scripts.tour.back')}</Button>
        )}
        <Button variant="cyan" size={36} className="scripts-tour__btn is-primary" onClick={() => (last ? close() : setI(i + 1))}>
          {last ? t('scripts.tour.done') : t('scripts.tour.next')}
        </Button>
      </div>
    </div>,
    document.body,
  );
}
