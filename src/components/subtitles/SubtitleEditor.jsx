import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DialogShell from '../modal/DialogShell';
import { Button, Icon, Toggle } from '../v2/ui';
import { toastIn } from '../../utils/toast';
import {
  COMMON_SUBTITLE_LANGUAGES, MAX_LINES, MAX_LINE_CHARS, MAX_ROWS, SUBTITLE_LANGUAGES,
  byStart, cleanLineText, downloadSrt, subtitleLanguageName, formatLineTime, insertLine, lineIndexAt, moveLine, newLineKey,
  parseLineTime, parseSubtitleFile, placeLine, retimeLine, roundTime, writtenLineCount,
} from '../../utils/authorSubtitles';
import './SubtitleEditor.scss';

const toast = toastIn('Upload');

/*
 * The subtitle editor of the upload wizard (page embed-studio/EmbedSubtitles.jsx).
 *
 * The creator plays their own file, types what is said and presses Enter: the
 * line lands where they are in the video (utils/authorSubtitles placeLine: it
 * covers what was just heard, or starts at the playhead when nothing played).
 * The line shows on the picture right away, the way viewers will see it. Every
 * line can then be fixed in the list (text, start, end, "set to now", nudges)
 * or on the track under the video (drag a line, or either of its edges).
 *
 * The caller owns the lines ({ _k, start, end, text }) and the language.
 */

const PAUSE_PREF = '3speak_subtitles_pause_typing';
const readPausePref = () => { try { return localStorage.getItem(PAUSE_PREF) !== '0'; } catch { return true; } };
const JUMP = 5;
const NUDGE = 0.1;

// Track zoom, pixels per second.
const ZOOMS = [10, 20, 40, 80, 160];
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];

const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName) || el.getAttribute?.('role') === 'slider');

// ── the line on the picture ───────────────────────────────────────────────────
// Its own small component with its own clock, so following the video every
// frame never re-renders the list.
function LiveOverlay({ videoRef, lines, draft }) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return undefined;
    let raf = 0;
    const tick = () => {
      setTime(el.currentTime || 0);
      if (!el.paused) raf = requestAnimationFrame(tick);
    };
    const kick = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
    const evs = ['play', 'seeked', 'timeupdate', 'loadedmetadata'];
    evs.forEach((e) => el.addEventListener(e, kick));
    kick();
    return () => { cancelAnimationFrame(raf); evs.forEach((e) => el.removeEventListener(e, kick)); };
  }, [videoRef]);
  const i = lineIndexAt(lines, time);
  const text = draft ? draft : (i >= 0 ? lines[i].text : '');
  if (!String(text).trim()) return null;
  return (
    <div className={`sbe-overlay${draft ? ' is-draft' : ''}`} aria-hidden="true">
      <span className="sbe-overlay__text">{text}</span>
    </div>
  );
}

// ── a time typed as m:ss.s ────────────────────────────────────────────────────
function TimeEdit({ label, value, onCommit, onNudge, onNow, nowLabel }) {
  const { t } = useTranslation();
  const [text, setText] = useState(formatLineTime(value));
  useEffect(() => { setText(formatLineTime(value)); }, [value]);
  const commit = () => {
    const sec = parseLineTime(text);
    if (sec == null) { setText(formatLineTime(value)); return; }
    if (roundTime(sec) !== value) onCommit(sec);
    else setText(formatLineTime(value));
  };
  return (
    <div className="sbe-timeedit" role="group" aria-label={label}>
      <span className="sbe-timeedit__label">{label}</span>
      <button type="button" className="sbe-icon-btn" onClick={() => onNudge(-NUDGE)} aria-label={t('upload.subtitles.earlier', { what: label })} title={t('upload.subtitles.earlier', { what: label })}>
        <Icon name="remove" size={18} />
      </button>
      <input
        type="text"
        inputMode="decimal"
        className="sbe-time"
        value={text}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
      />
      <button type="button" className="sbe-icon-btn" onClick={() => onNudge(NUDGE)} aria-label={t('upload.subtitles.later', { what: label })} title={t('upload.subtitles.later', { what: label })}>
        <Icon name="add" size={18} />
      </button>
      <button type="button" className="sbe-now" onClick={onNow} title={nowLabel}>
        <Icon name="schedule" size={16} />
        <span>{t('upload.subtitles.setNow')}</span>
      </button>
    </div>
  );
}

// ── one line in the list ──────────────────────────────────────────────────────
const LineRow = memo(function LineRow({
  line, index, isActive, isSelected, isFlash, actions, rowRef, textRef,
}) {
  const { t } = useTranslation();
  const rows = Math.min(MAX_ROWS, String(line.text || '').split('\n').length);
  return (
    <li
      ref={rowRef}
      className={`sbe-row${isActive ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}${isFlash ? ' is-flash' : ''}${String(line.text || '').trim() ? '' : ' is-empty'}`}
      onClick={(e) => { if (!e.target.closest('input,button,textarea')) actions.select(line._k, { play: false }); }}
    >
      <div className="sbe-row__main">
        <button
          type="button"
          className="sbe-row__time"
          onClick={() => actions.select(line._k, { play: true })}
          title={t('upload.subtitles.playLine')}
          aria-label={t('upload.subtitles.lineAt', { n: index + 1, start: formatLineTime(line.start), end: formatLineTime(line.end) })}
        >
          <Icon name={isActive ? 'pause' : 'play_arrow'} size={16} className="sbe-row__play" />
          <span className="num">{formatLineTime(line.start)}</span>
          <span className="sbe-row__dash">–</span>
          <span className="num">{formatLineTime(line.end)}</span>
        </button>
        <textarea
          ref={textRef}
          className="sbe-row__text"
          rows={rows}
          value={line.text}
          maxLength={MAX_LINE_CHARS}
          placeholder={t('upload.subtitles.emptyLine')}
          aria-label={t('upload.subtitles.lineText', { n: index + 1 })}
          onFocus={() => actions.select(line._k, { seek: 'idle' })}
          onChange={(e) => actions.text(line._k, e.target.value)}
          onKeyDown={(e) => actions.rowKey(e, line._k)}
        />
        <button
          type="button"
          className="sbe-icon-btn sbe-icon-btn--danger"
          onClick={() => actions.remove(line._k)}
          aria-label={t('upload.subtitles.removeLine', { n: index + 1 })}
          title={t('common.actions.remove')}
        >
          <Icon name="delete" size={18} />
        </button>
      </div>
      {isSelected && (
        <div className="sbe-row__tools">
          <TimeEdit
            label={t('upload.subtitles.starts')}
            nowLabel={t('upload.subtitles.startNowHint')}
            value={line.start}
            onCommit={(sec) => actions.retime(line._k, 'start', sec)}
            onNudge={(d) => actions.retime(line._k, 'start', line.start + d)}
            onNow={() => actions.retimeNow(line._k, 'start')}
          />
          <TimeEdit
            label={t('upload.subtitles.ends')}
            nowLabel={t('upload.subtitles.endNowHint')}
            value={line.end}
            onCommit={(sec) => actions.retime(line._k, 'end', sec)}
            onNudge={(d) => actions.retime(line._k, 'end', line.end + d)}
            onNow={() => actions.retimeNow(line._k, 'end')}
          />
        </div>
      )}
    </li>
  );
});

// ── the track under the video ────────────────────────────────────────────────
function SubtitleTrack({ lines, duration, currentTime, playing, selectedKey, activeKey, actions }) {
  const { t } = useTranslation();
  const scrollRef = useRef(null);
  const laneRef = useRef(null);
  const dragRef = useRef(null);
  const [zoomIdx, setZoomIdx] = useState(2);
  const [viewW, setViewW] = useState(0);
  const [scrollX, setScrollX] = useState(0);
  const pps = ZOOMS[zoomIdx];
  const innerW = Math.max(viewW, Math.ceil(duration * pps));
  const scale = duration > 0 ? innerW / duration : pps;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    setViewW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // While playing the view turns the page when the playhead reaches its edge.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || dragRef.current) return;
    const x = currentTime * scale;
    if (x < el.scrollLeft + 8 || x > el.scrollLeft + el.clientWidth - 24) {
      el.scrollLeft = Math.max(0, x - el.clientWidth * (playing ? 0.1 : 0.4));
    }
  }, [currentTime, scale, playing]);

  // Zooming keeps the playhead where it is on screen.
  const zoomKeep = useRef(null);
  const zoom = (dir) => {
    const next = Math.min(ZOOMS.length - 1, Math.max(0, zoomIdx + dir));
    if (next === zoomIdx) return;
    const el = scrollRef.current;
    if (el) zoomKeep.current = currentTime * scale - el.scrollLeft;
    setZoomIdx(next);
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || zoomKeep.current == null) return;
    el.scrollLeft = Math.max(0, currentTime * scale - zoomKeep.current);
    zoomKeep.current = null;
    setScrollX(el.scrollLeft);
  }, [zoomIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const timeAtX = (clientX) => {
    const r = laneRef.current?.getBoundingClientRect();
    if (!r || !r.width || !(duration > 0)) return 0;
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };

  const onDown = (e) => {
    if (!(duration > 0) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.target.closest('[data-line]');
    const key = el?.dataset.line || null;
    const kind = key ? (e.target.closest('[data-edge]')?.dataset.edge || 'move') : 'seek';
    const tSec = timeAtX(e.clientX);
    const line = key ? lines.find((l) => l._k === key) : null;
    dragRef.current = { kind, key, x: e.clientX, id: e.pointerId, moved: false, offset: line ? tSec - line.start : 0 };
    try { laneRef.current.setPointerCapture(e.pointerId); } catch { /* fine without */ }
    if (kind === 'seek') actions.seek(tSec);
    e.preventDefault();
  };
  const onMove = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 4) return;
    d.moved = true;
    const box = scrollRef.current;
    if (box) {
      const r = box.getBoundingClientRect();
      if (e.clientX < r.left + 28) box.scrollLeft -= 12;
      else if (e.clientX > r.right - 28) box.scrollLeft += 12;
    }
    const tSec = timeAtX(e.clientX);
    if (d.kind === 'seek') actions.seek(tSec);
    else if (d.kind === 'move') actions.move(d.key, tSec - d.offset);
    else actions.retime(d.key, d.kind, tSec, { seek: true });
  };
  const onUp = (e) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    try { laneRef.current.releasePointerCapture(e.pointerId); } catch { /* fine */ }
    if (!d.moved && d.key) actions.select(d.key, { scroll: true });
  };

  const onBlockKey = (key) => (e) => {
    const line = lines.find((l) => l._k === key);
    if (!line) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const step = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : NUDGE);
      actions.move(key, line.start + step);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      actions.select(key, { scroll: true, focusText: true });
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      actions.remove(key);
    }
  };

  // Only what is near the view (a long video has thousands of lines).
  const from = (scrollX - viewW) / scale;
  const to = (scrollX + 2 * viewW) / scale;
  const shown = lines.filter((l) => l.end >= from && l.start <= to);
  const tickStep = TICK_STEPS.find((s) => s * scale >= 64) || 3600;
  const ticks = [];
  if (duration > 0) {
    for (let s = Math.max(0, Math.floor(from / tickStep) * tickStep); s <= Math.min(duration, to); s += tickStep) ticks.push(s);
  }

  return (
    <div className="sbe-track">
      <div className="sbe-track__bar">
        <button type="button" className="sbe-icon-btn sbe-icon-btn--tile" onClick={() => zoom(-1)} disabled={zoomIdx === 0} aria-label={t('upload.timeline.zoomOut')} title={t('upload.timeline.zoomOut')}>
          <Icon name="zoom_out" size={20} />
        </button>
        <button type="button" className="sbe-icon-btn sbe-icon-btn--tile" onClick={() => zoom(1)} disabled={zoomIdx === ZOOMS.length - 1} aria-label={t('upload.timeline.zoomIn')} title={t('upload.timeline.zoomIn')}>
          <Icon name="zoom_in" size={20} />
        </button>
        <span className="sbe-track__hint">{t('upload.subtitles.trackHint')}</span>
      </div>
      <div ref={scrollRef} className="sbe-track__scroll" onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}>
        <div style={{ width: innerW }} className="sbe-track__inner">
          <div
            ref={laneRef}
            className={`sbe-lane${playing ? ' is-playing' : ''}`}
            role="group"
            aria-label={t('upload.subtitles.trackLabel')}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            {shown.map((l) => (
              <div
                key={l._k}
                data-line={l._k}
                className={`sbe-block${l._k === selectedKey ? ' is-selected' : ''}${l._k === activeKey ? ' is-active' : ''}`}
                style={{ left: l.start * scale, width: Math.max(6, (l.end - l.start) * scale) }}
                tabIndex={0}
                role="button"
                aria-label={`${formatLineTime(l.start)} ${l.text}`}
                onKeyDown={onBlockKey(l._k)}
              >
                <span data-edge="start" className="sbe-block__edge sbe-block__edge--start" />
                <span className="sbe-block__text">{String(l.text || '').replace(/\n/g, ' ')}</span>
                <span data-edge="end" className="sbe-block__edge sbe-block__edge--end" />
              </div>
            ))}
            <div className="sbe-playhead" style={{ left: currentTime * scale }} />
          </div>
          <div className="sbe-ruler" onClick={(e) => actions.seek(timeAtX(e.clientX))}>
            {ticks.map((s) => (
              <span key={s} className="sbe-tick" style={{ left: s * scale }}>{formatLineTime(s).replace(/\.\d$/, '')}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── the editor ───────────────────────────────────────────────────────────────
export default function SubtitleEditor({
  src = null,
  poster = null,
  duration: durationHint = 0,
  lang,
  onLangChange,
  lines,
  onLinesChange,
  fileName = '',
  // A Short: the video stands upright, so the stage does too
  portrait = false,
}) {
  const { t, i18n } = useTranslation();
  const rootRef = useRef(null);
  const videoRef = useRef(null);
  const composerRef = useRef(null);
  const fileRef = useRef(null);
  const listRef = useRef(null);
  const rowRefs = useRef(new Map());
  const textRefs = useRef(new Map());
  const [mediaDuration, setMediaDuration] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedKey, setSelectedKey] = useState(null);
  const [flashKey, setFlashKey] = useState(null);
  const [draft, setDraft] = useState('');
  const [pauseTyping, setPauseTyping] = useState(readPausePref);
  const [confirm, setConfirm] = useState(null);           // { kind: 'import', lines } | { kind: 'removeAll' }
  // What was heard since the last line (utils/authorSubtitles placeLine).
  const heardFrom = useRef(0);
  const typedAt = useRef(null);
  const pausedByTyping = useRef(false);

  const hint = Number(durationHint);
  const duration = mediaDuration > 0 ? mediaDuration : (Number.isFinite(hint) && hint > 0 ? hint : 0);
  const canPlay = !!src && !mediaError;

  const sorted = useMemo(() => [...(lines || [])].sort(byStart), [lines]);
  const activeIdx = lineIndexAt(sorted, currentTime);
  const activeKey = activeIdx >= 0 ? sorted[activeIdx]._k : null;
  const count = writtenLineCount(sorted);

  // Callbacks read the newest values through refs, so the list rows stay
  // memoised while the video plays.
  const live = useRef({});
  live.current = { lines: sorted, onLinesChange, duration, selectedKey, playing, canPlay, currentTime };

  useEffect(() => { setMediaError(false); setMediaDuration(0); setCurrentTime(0); heardFrom.current = 0; }, [src]);
  useEffect(() => { try { localStorage.setItem(PAUSE_PREF, pauseTyping ? '1' : '0'); } catch { /* blocked */ } }, [pauseTyping]);
  useEffect(() => {
    if (!flashKey) return undefined;
    const id = setTimeout(() => setFlashKey(null), 1600);
    return () => clearTimeout(id);
  }, [flashKey]);

  const videoNow = () => {
    const el = videoRef.current;
    return el && live.current.canPlay ? (el.currentTime || 0) : live.current.currentTime;
  };

  // ── playback ──────────────────────────────────────────────────────────────
  const seek = useCallback((sec) => {
    const d = live.current.duration;
    const tSec = Math.max(0, d > 0 ? Math.min(sec, d) : sec);
    setCurrentTime(tSec);
    heardFrom.current = tSec;
    const el = videoRef.current;
    if (el) { try { el.currentTime = tSec; } catch { /* not seekable yet */ } }
  }, []);
  const play = () => { const el = videoRef.current; if (el && canPlay) el.play?.().catch(() => {}); };
  const pause = () => { const el = videoRef.current; if (el) el.pause?.(); };
  const togglePlay = () => { const el = videoRef.current; if (!el || !canPlay) return; if (el.paused) play(); else pause(); };
  const jump = (d) => seek(videoNow() + d);

  const readDuration = () => {
    const d = videoRef.current?.duration;
    if (Number.isFinite(d) && d > 0) setMediaDuration(d);
  };

  // Space plays and pauses, the arrows jump, wherever the focus is not in a
  // field (the composer has its own keys).
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const target = e.target;
      const inside = rootRef.current?.contains(target) || target === document.body;
      if (!inside || isTyping(target)) return;
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); jump(-JUMP); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); jump(JUMP); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── editing ───────────────────────────────────────────────────────────────
  const setLines = (next) => live.current.onLinesChange([...next].sort(byStart));

  // Inside the list only: scrolling the page would carry the video and the
  // composer away while someone is typing.
  const scrollToRow = (key, where = 'nearest') => requestAnimationFrame(() => {
    const row = rowRefs.current.get(key);
    const box = listRef.current;
    if (!row || !box) return;
    const r = row.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (where === 'nearest' && r.top >= b.top && r.bottom <= b.bottom) return;
    const top = box.scrollTop + (r.top - b.top) - (where === 'nearest' && r.bottom > b.bottom ? b.height - r.height - 8 : b.height * 0.3);
    box.scrollTo?.({ top: Math.max(0, top), behavior: 'smooth' });
  });

  const removeWithUndo = (key) => {
    const before = live.current.lines;
    const gone = before.find((l) => l._k === key);
    if (!gone) return;
    setLines(before.filter((l) => l._k !== key));
    if (live.current.selectedKey === key) setSelectedKey(null);
    if (String(gone.text || '').trim()) {
      toast(t('upload.subtitles.removed'), { action: { label: t('upload.subtitles.undo'), onClick: () => live.current.onLinesChange(before) } });
    }
  };

  const actions = useMemo(() => ({
    seek,
    select: (key, { play: andPlay = false, seek: andSeek = true, scroll = false, focusText = false } = {}) => {
      setSelectedKey(key);
      const line = live.current.lines.find((l) => l._k === key);
      // Clicking into a line's words while the video plays does not stop to jump.
      if (line && (andSeek === true || (andSeek === 'idle' && !live.current.playing))) {
        seek(line.start);
        if (andPlay) videoRef.current?.play?.().catch(() => {});
      }
      if (scroll) scrollToRow(key);
      if (focusText) requestAnimationFrame(() => textRefs.current.get(key)?.focus());
    },
    text: (key, text) => setLines(live.current.lines.map((l) => (l._k === key ? { ...l, text: cleanLineText(text) } : l))),
    retime: (key, edge, sec, { seek: andSeek = true } = {}) => {
      const next = retimeLine(live.current.lines, key, edge, sec, live.current.duration);
      setLines(next);
      const l = next.find((x) => x._k === key);
      // Show the moment that changed: the start itself, or just before the end.
      if (l && andSeek) seek(edge === 'start' ? l.start : Math.max(l.start, l.end - 0.3));
    },
    retimeNow: (key, edge) => {
      const now = videoNow();
      setLines(retimeLine(live.current.lines, key, edge, now, live.current.duration));
    },
    move: (key, start) => {
      const next = moveLine(live.current.lines, key, start, live.current.duration);
      setLines(next);
      setSelectedKey(key);
      const l = next.find((x) => x._k === key);
      if (l) seek(l.start);
    },
    remove: removeWithUndo,
    // Enter in a line goes on to the next one (proofreading top to bottom),
    // Shift+Enter is the second row, Escape goes back to the composer.
    rowKey: (e, key) => {
      if (e.key === 'Escape') { e.preventDefault(); composerRef.current?.focus(); return; }
      if (e.key !== 'Enter' || e.nativeEvent?.isComposing) return;
      const line = live.current.lines.find((l) => l._k === key);
      if (e.shiftKey) {
        if (String(line?.text || '').split('\n').length >= MAX_ROWS) e.preventDefault();
        return;
      }
      e.preventDefault();
      const list = live.current.lines;
      const i = list.findIndex((l) => l._k === key);
      const next = list[i + 1];
      if (next) {
        setSelectedKey(next._k);
        seek(next.start);
        scrollToRow(next._k);
        requestAnimationFrame(() => textRefs.current.get(next._k)?.focus());
      } else {
        composerRef.current?.focus();
      }
    },
  }), [seek, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // The list follows the video while it plays, unless a line is being edited.
  useEffect(() => {
    const editing = document.activeElement?.closest?.('.sbe-row');
    if (playing && activeKey && !editing) scrollToRow(activeKey, 'nearest');
  }, [activeKey, playing]);

  // ── the composer ──────────────────────────────────────────────────────────
  const onDraft = (value) => {
    const text = cleanLineText(value);
    if (!draft && text) {
      typedAt.current = videoNow();
      if (pauseTyping && videoRef.current && !videoRef.current.paused) {
        pausedByTyping.current = true;
        pause();
      }
    }
    if (!text) typedAt.current = null;
    setDraft(text);
  };

  const addLine = () => {
    const text = cleanLineText(draft).split('\n').map((r) => r.trim()).filter(Boolean).join('\n');
    if (!text) { togglePlay(); return; }
    if (sorted.length >= MAX_LINES) { toast.error(t('upload.subtitles.max', { max: MAX_LINES })); return; }
    const at = typedAt.current ?? videoNow();
    const placed = placeLine({ text, heardFrom: heardFrom.current, at, duration });
    const { lines: next, line } = insertLine(sorted, { ...placed, text, _k: newLineKey() });
    live.current.onLinesChange(next);
    heardFrom.current = line.end;
    typedAt.current = null;
    setDraft('');
    setFlashKey(line._k);
    scrollToRow(line._k);
    if (pausedByTyping.current) {
      pausedByTyping.current = false;
      play();
    }
  };

  const onComposerKey = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); togglePlay(); return; }
    if (e.key !== 'Enter') return;
    if (e.shiftKey) {
      if (draft.split('\n').length >= MAX_ROWS) e.preventDefault();
      return;
    }
    e.preventDefault();
    addLine();
  };

  // Where the line being typed will go, shown beside the box as it is typed.
  const planned = draft.trim()
    ? placeLine({ text: draft, heardFrom: heardFrom.current, at: typedAt.current ?? currentTime, duration })
    : null;

  // ── files ─────────────────────────────────────────────────────────────────
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error(t('upload.subtitles.fileTooBig')); return; }
    let parsed;
    try { parsed = parseSubtitleFile(await file.text()); } catch { parsed = []; }
    if (!parsed.length) { toast.error(t('upload.subtitles.fileUnreadable')); return; }
    if (count) setConfirm({ kind: 'import', lines: parsed });
    else applyImport(parsed);
  };
  const applyImport = (parsed) => {
    live.current.onLinesChange(parsed);
    setConfirm(null);
    setSelectedKey(null);
    toast.success(t('upload.subtitles.imported', { count: parsed.length }));
  };
  const clearAll = () => {
    const before = live.current.lines;
    live.current.onLinesChange([]);
    setConfirm(null);
    setSelectedKey(null);
    toast(t('upload.subtitles.cleared'), { action: { label: t('upload.subtitles.undo'), onClick: () => live.current.onLinesChange(before) } });
  };

  // ── languages ─────────────────────────────────────────────────────────────
  const uiLang = i18n.resolvedLanguage || i18n.language || 'en';
  const langGroups = useMemo(() => {
    const name = (c) => subtitleLanguageName(c, uiLang) || c;
    const common = COMMON_SUBTITLE_LANGUAGES.map((c) => ({ code: c, name: name(c) })).sort((a, b) => a.name.localeCompare(b.name));
    const commonSet = new Set(COMMON_SUBTITLE_LANGUAGES);
    const rest = SUBTITLE_LANGUAGES.filter((c) => !commonSet.has(c)).map((c) => ({ code: c, name: name(c) })).sort((a, b) => a.name.localeCompare(b.name));
    return { common, rest };
  }, [uiLang]);

  const timeNow = formatLineTime(currentTime);

  return (
    <div className="sbe" ref={rootRef}>
      <div className="sbe-head">
        <label className="sbe-lang">
          <span className="sbe-lang__label">{t('upload.subtitles.language')}</span>
          <select className="v2-input is-select h40 sbe-lang__select" value={lang} onChange={(e) => onLangChange(e.target.value)}>
            <optgroup label={t('upload.subtitles.commonLanguages')}>
              {langGroups.common.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </optgroup>
            <optgroup label={t('upload.subtitles.allLanguages')}>
              {langGroups.rest.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
            </optgroup>
          </select>
        </label>
        <p className="sbe-lang__note">
          <Icon name="translate" size={18} />
          <span>{t('upload.subtitles.translateNote')}</span>
        </p>
        <div className="sbe-head__actions">
          <Button size={36} icon="upload_file" onClick={() => fileRef.current?.click()}>{t('upload.subtitles.import')}</Button>
          <Button size={36} icon="download" disabled={!count} onClick={() => downloadSrt(sorted, `${fileName.replace(/\.[^.]+$/, '') || 'subtitles'}.${lang}`)}>{t('upload.subtitles.download')}</Button>
          <input ref={fileRef} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" hidden onChange={onFile} />
        </div>
      </div>

      <div className="sbe-body">
        <div className="sbe-left">
          <div className={`sbe-stage${portrait ? ' sbe-stage--portrait' : ''}`}>
            {canPlay ? (
              <video
                ref={videoRef}
                src={src}
                poster={poster || undefined}
                controls
                playsInline
                preload="metadata"
                controlsList="nodownload noremoteplayback"
                disablePictureInPicture
                onLoadedMetadata={readDuration}
                onDurationChange={readDuration}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                onSeeked={(e) => { const s = e.currentTarget.currentTime || 0; setCurrentTime(s); heardFrom.current = s; }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onError={() => setMediaError(true)}
              />
            ) : (
              <div className="sbe-stage__fallback">
                <Icon name="movie" size={28} />
                <p>{src ? t('upload.subtitles.previewUnavailable') : t('upload.subtitles.noPreview')}</p>
              </div>
            )}
            {canPlay && <LiveOverlay videoRef={videoRef} lines={sorted} draft={draft} />}
          </div>

          <div className="sbe-controls">
            <button type="button" className="sbe-icon-btn sbe-icon-btn--tile" onClick={() => jump(-JUMP)} disabled={!canPlay} aria-label={t('upload.subtitles.back', { seconds: JUMP })} title={t('upload.subtitles.back', { seconds: JUMP })}>
              <Icon name="replay_5" size={22} />
            </button>
            <button type="button" className="sbe-icon-btn sbe-icon-btn--play" onClick={togglePlay} disabled={!canPlay} aria-label={playing ? t('upload.subtitles.pause') : t('upload.subtitles.play')} title={playing ? t('upload.subtitles.pause') : t('upload.subtitles.play')}>
              <Icon name={playing ? 'pause' : 'play_arrow'} size={26} fill />
            </button>
            <button type="button" className="sbe-icon-btn sbe-icon-btn--tile" onClick={() => jump(JUMP)} disabled={!canPlay} aria-label={t('upload.subtitles.forward', { seconds: JUMP })} title={t('upload.subtitles.forward', { seconds: JUMP })}>
              <Icon name="forward_5" size={22} />
            </button>
            <span className="sbe-controls__time num">{timeNow}{duration > 0 ? ` / ${formatLineTime(duration)}` : ''}</span>
            <span className="sbe-controls__spacer" />
            <span className="sbe-pause">
              <Toggle checked={pauseTyping} onChange={setPauseTyping} label={t('upload.subtitles.pauseWhileTyping')} id="sbe-pause-typing" />
              <label htmlFor="sbe-pause-typing">{t('upload.subtitles.pauseWhileTyping')}</label>
            </span>
          </div>

          <div className="sbe-composer">
            <div className="sbe-composer__box">
              <textarea
                ref={composerRef}
                className="sbe-composer__input"
                rows={Math.min(MAX_ROWS, draft.split('\n').length)}
                value={draft}
                maxLength={MAX_LINE_CHARS}
                placeholder={t('upload.subtitles.composerPlaceholder')}
                aria-label={t('upload.subtitles.composerLabel')}
                onChange={(e) => onDraft(e.target.value)}
                onKeyDown={onComposerKey}
              />
              <button type="button" className="sbe-add sbe-composer__add" onClick={addLine} disabled={!draft.trim()}>
                <Icon name="add" size={20} />
                <span>{t('upload.subtitles.add')}</span>
              </button>
            </div>
            <p className="sbe-composer__meta">
              <span className="sbe-composer__when num">
                <Icon name="schedule" size={16} />
                {planned ? `${formatLineTime(planned.start)} – ${formatLineTime(planned.end)}` : t('upload.subtitles.at', { time: timeNow })}
              </span>
              <span className="sbe-composer__keys">{t('upload.subtitles.keys')}</span>
            </p>
          </div>

          {duration > 0 && (
            <SubtitleTrack
              lines={sorted}
              duration={duration}
              currentTime={currentTime}
              playing={playing}
              selectedKey={selectedKey}
              activeKey={activeKey}
              actions={actions}
            />
          )}
        </div>

        <section className="sbe-list" aria-label={t('upload.subtitles.listLabel')}>
          <header className="sbe-list__head">
            <h3>
              {t('upload.subtitles.lines')}
              <span className="sbe-count num">{count}</span>
            </h3>
            {count > 0 && (
              <button type="button" className="sbe-link-btn" onClick={() => setConfirm({ kind: 'removeAll' })}>
                {t('upload.subtitles.clearAll')}
              </button>
            )}
          </header>
          {!sorted.length ? (
            <div className="sbe-empty">
              <ol className="sbe-steps">
                <li><Icon name="play_arrow" size={18} /><span>{t('upload.subtitles.step1')}</span></li>
                <li><Icon name="edit" size={18} /><span>{t('upload.subtitles.step2')}</span></li>
                <li><Icon name="schedule" size={18} /><span>{t('upload.subtitles.step3')}</span></li>
              </ol>
              <div className="sbe-empty__actions">
                <button type="button" className="sbe-add sbe-add--sm" disabled={!canPlay} onClick={() => { play(); composerRef.current?.focus(); }}>
                  <Icon name="play_arrow" size={18} />
                  <span>{t('upload.subtitles.start')}</span>
                </button>
                <Button size={36} icon="upload_file" onClick={() => fileRef.current?.click()}>{t('upload.subtitles.import')}</Button>
              </div>
            </div>
          ) : (
            <ol className="sbe-rows" ref={listRef}>
              {sorted.map((l, i) => (
                <LineRow
                  key={l._k}
                  line={l}
                  index={i}
                  isActive={l._k === activeKey}
                  isSelected={l._k === selectedKey}
                  isFlash={l._k === flashKey}
                  actions={actions}
                  rowRef={(el) => { if (el) rowRefs.current.set(l._k, el); else rowRefs.current.delete(l._k); }}
                  textRef={(el) => { if (el) textRefs.current.set(l._k, el); else textRefs.current.delete(l._k); }}
                />
              ))}
            </ol>
          )}
        </section>
      </div>

      {confirm?.kind === 'import' && (
        <DialogShell
          open
          onClose={() => setConfirm(null)}
          title={t('upload.subtitles.importTitle')}
          width={440}
          footer={(
            <>
              <Button size={40} onClick={() => setConfirm(null)}>{t('common.actions.cancel')}</Button>
              <Button size={40} variant="primary" onClick={() => applyImport(confirm.lines)}>{t('upload.subtitles.importReplace')}</Button>
            </>
          )}
        >
          <p className="sbe-dialog-text">{t('upload.subtitles.importBody', { count: confirm.lines.length, have: count })}</p>
        </DialogShell>
      )}
      {confirm?.kind === 'removeAll' && (
        <DialogShell
          open
          onClose={() => setConfirm(null)}
          title={t('upload.subtitles.clearTitle')}
          width={440}
          footer={(
            <>
              <Button size={40} onClick={() => setConfirm(null)}>{t('common.actions.cancel')}</Button>
              <Button size={40} variant="primary" onClick={clearAll}>{t('upload.subtitles.clearConfirm')}</Button>
            </>
          )}
        >
          <p className="sbe-dialog-text">{t('upload.subtitles.clearBody', { count })}</p>
        </DialogShell>
      )}
    </div>
  );
}
