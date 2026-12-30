/**
 * Subtitles a creator writes for their own video in the upload wizard
 * (components/subtitles/SubtitleEditor.jsx, page embed-studio/EmbedSubtitles.jsx).
 *
 * They are saved after publishing as the video's subtitles in the language the
 * creator picked, marked as the SOURCE language (lib/captionEdit.js with
 * `source: true`, the checker's POST /subtitles/edit). The subtitle generator
 * then translates those lines into the other languages instead of writing its
 * own from the speech, and never replaces the creator's own.
 *
 * Everything here is plain data, so it is tested on its own
 * (tests/unit/utils/authorSubtitles.test.js). A line is { _k, start, end, text },
 * times in seconds; `_k` is an editing key only, dropped when saving.
 */
import { CONTENT_LANGUAGES, languageNamer } from './contentLanguage';

// The checker's limits (3speakchecks/routes/subtitleEdit.js): a line keeps at
// most two rows and 500 characters, a video at most 6000 lines.
export const MAX_LINES = 6000;
export const MAX_LINE_CHARS = 500;
export const MAX_ROWS = 2;
// Shorter than this is gone before anyone can read it.
export const MIN_LINE_SECONDS = 0.5;
// The longest a typed line is stretched over what was just heard.
export const MAX_AUTO_SECONDS = 8;

/**
 * Languages the generator can translate FROM: Whisper's codes that its
 * translation model (NLLB) knows (LANGUAGE_MAP in the generator's translator.py).
 */
export const SUBTITLE_LANGUAGES = [
  'af', 'am', 'ar', 'as', 'az', 'ba', 'be', 'bg', 'bn', 'bo', 'bs', 'ca', 'cs', 'cy', 'da', 'de',
  'el', 'en', 'es', 'et', 'eu', 'fa', 'fi', 'fo', 'fr', 'gl', 'gu', 'ha', 'he', 'hi', 'hr', 'ht',
  'hu', 'hy', 'id', 'is', 'it', 'ja', 'jw', 'ka', 'kk', 'km', 'kn', 'ko', 'lb', 'ln', 'lo', 'lt',
  'lv', 'mg', 'mi', 'mk', 'ml', 'mn', 'mr', 'ms', 'mt', 'my', 'ne', 'nl', 'nn', 'no', 'oc', 'pa',
  'pl', 'ps', 'pt', 'ro', 'ru', 'sa', 'sd', 'si', 'sk', 'sl', 'sn', 'so', 'sq', 'sr', 'su', 'sv',
  'sw', 'ta', 'te', 'tg', 'th', 'tk', 'tl', 'tr', 'tt', 'uk', 'ur', 'uz', 'vi', 'yi', 'yo', 'yue',
  'zh',
];
const SUBTITLE_SET = new Set(SUBTITLE_LANGUAGES);

// The site's and the Details step's codes that Whisper spells differently.
const ALIASES = { fil: 'tl', jv: 'jw', nb: 'no' };

/** A code as the generator knows it, or null when it cannot translate from it. */
export function subtitleLanguage(code) {
  const base = String(code || '').trim().toLowerCase().split(/[-_]/)[0];
  const c = ALIASES[base] || base;
  return SUBTITLE_SET.has(c) ? c : null;
}

/**
 * A subtitle language's name in the site's language, capitalised for a list
 * ("Deutsch", "Anglais"). The generator's Javanese code is `jw`, the standard one `jv`.
 */
export function subtitleLanguageName(code, uiLang) {
  const name = languageNamer(uiLang)(code === 'jw' ? 'jv' : code);
  if (!name || name === code) return name || '';
  try { return name.charAt(0).toLocaleUpperCase(uiLang) + name.slice(1); } catch { return name.charAt(0).toUpperCase() + name.slice(1); }
}

/** The common languages first (the ones the Details step offers), then the rest. */
export const COMMON_SUBTITLE_LANGUAGES = CONTENT_LANGUAGES.map(subtitleLanguage).filter(Boolean);

/**
 * The language a new set of subtitles starts in: the spoken language picked on
 * Details when the generator knows it, else the site language, else English.
 */
export function defaultSubtitleLanguage(contentLanguage, siteLanguage) {
  return subtitleLanguage(contentLanguage) || subtitleLanguage(siteLanguage) || 'en';
}

// ── lines ──────────────────────────────────────────────────────────────────

let keySeq = 0;
export const newLineKey = () => `s${Date.now().toString(36)}${(keySeq += 1)}`;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Times are kept to the tenth of a second: what anyone can set by hand. */
export const roundTime = (sec) => Math.round(Math.max(0, Number(sec) || 0) * 10) / 10;

export const byStart = (a, b) => a.start - b.start || a.end - b.end;

/** At most two rows, trimmed, and the checker's length. */
export function cleanLineText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .slice(0, MAX_ROWS)
    .join('\n')
    .slice(0, MAX_LINE_CHARS);
}

/** About how long a line of this length needs to be on screen to be read. */
export function readingSeconds(text) {
  const chars = String(text || '').replace(/\s+/g, ' ').trim().length;
  return clamp(0.9 + chars * 0.065, 1.2, 7);
}

/** The line on screen at `time` (the first when two overlap), or -1. */
export function lineIndexAt(lines, time) {
  if (!Array.isArray(lines)) return -1;
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (time >= l.start && time < l.end) return i;
  }
  return -1;
}

/**
 * Where a line typed now goes.
 *
 *   heardFrom  the playhead when playback last started (or the last line was
 *              added, or the creator jumped): what played since is what they
 *              have just heard and are typing.
 *   at         the playhead when they started typing it.
 *
 * Something played since: the line covers it, ending at `at` and reaching back
 * no further than its text needs (a long pause before the words is left out).
 * Nothing played (stopped at a spot and typed): it starts at `at`.
 */
export function placeLine({ text, heardFrom, at, duration = 0 }) {
  const need = readingSeconds(text);
  const now = Math.max(0, Number(at) || 0);
  const from = Number.isFinite(Number(heardFrom)) ? Number(heardFrom) : now;
  const heard = now - from;
  let start;
  let end;
  if (heard >= 0.6) {
    const reach = clamp(heard, 1, Math.min(MAX_AUTO_SECONDS, Math.max(2.5, need * 1.5)));
    start = now - reach;
    end = now;
  } else {
    start = now;
    end = now + need;
  }
  const limit = Number(duration) > 0 ? Number(duration) : Infinity;
  start = clamp(start, 0, Math.max(0, limit - MIN_LINE_SECONDS));
  end = clamp(end, start + MIN_LINE_SECONDS, limit);
  return { start: roundTime(start), end: roundTime(Math.max(end, start + MIN_LINE_SECONDS)) };
}

/**
 * The list with `line` added in its place. Lines never overlap: the one before
 * ends where the new one starts (or the new one starts after it, when it would
 * be left too short), and the new one ends before the next.
 */
export function insertLine(lines, line) {
  const list = [...(lines || [])].sort(byStart);
  let { start, end } = line;
  const out = [];
  for (const l of list) {
    if (l.start <= start && l.end > start) {
      if (start - l.start >= MIN_LINE_SECONDS) out.push({ ...l, end: start });
      else { start = l.end; out.push(l); }
    } else out.push(l);
  }
  const next = out.find((l) => l.start >= start);
  if (next && end > next.start) end = next.start;
  if (end - start < MIN_LINE_SECONDS) end = start + MIN_LINE_SECONDS;
  const fresh = { ...line, start: roundTime(start), end: roundTime(end) };
  return { lines: [...out, fresh].sort(byStart), line: fresh };
}

/**
 * How far a line may move or stretch: from the end of the one before to the
 * start of the one after (the whole video when it has no neighbours).
 */
export function roomFor(lines, key, duration = 0) {
  const list = [...(lines || [])].sort(byStart);
  const i = list.findIndex((l) => l._k === key);
  const lo = i > 0 ? list[i - 1].end : 0;
  const last = Number(duration) > 0 ? Number(duration) : Infinity;
  const hi = i >= 0 && i + 1 < list.length ? list[i + 1].start : last;
  return { lo, hi: Math.max(lo, hi) };
}

/** Move a line keeping its length, inside its room. */
export function moveLine(lines, key, start, duration = 0) {
  const { lo, hi } = roomFor(lines, key, duration);
  return (lines || []).map((l) => {
    if (l._k !== key) return l;
    const len = l.end - l.start;
    const s = clamp(start, lo, Math.max(lo, hi - len));
    return { ...l, start: roundTime(s), end: roundTime(Math.min(hi, s + len)) };
  });
}

/** Set one edge of a line, inside its room and never shorter than the minimum. */
export function retimeLine(lines, key, edge, time, duration = 0) {
  const { lo, hi } = roomFor(lines, key, duration);
  return (lines || []).map((l) => {
    if (l._k !== key) return l;
    if (edge === 'start') {
      const s = clamp(time, lo, Math.max(lo, l.end - MIN_LINE_SECONDS));
      return { ...l, start: roundTime(s) };
    }
    const e = clamp(time, l.start + MIN_LINE_SECONDS, Math.max(l.start + MIN_LINE_SECONDS, hi));
    return { ...l, end: roundTime(e) };
  });
}

/** The lines as they are saved: text cleaned, empty ones dropped, in order, no keys. */
export function linesForSaving(lines) {
  return (lines || [])
    .map((l) => ({ start: roundTime(l.start), end: roundTime(l.end), text: cleanLineText(l.text).split('\n').map((r) => r.trim()).filter(Boolean).join('\n') }))
    .filter((l) => l.text && l.end > l.start)
    .sort(byStart)
    .slice(0, MAX_LINES);
}

/** Lines that still say something (the count the Details tile shows). */
export const writtenLineCount = (lines) => (lines || []).filter((l) => String(l.text || '').trim()).length;

// ── times as text ────────────────────────────────────────────────────────────

/** 83.4 → "1:23.4", 3723 → "1:02:03.0". */
export function formatLineTime(sec) {
  const tenths = Math.round(Math.max(0, Number(sec) || 0) * 10);
  const whole = Math.floor(tenths / 10);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const body = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  return `${body}.${tenths % 10}`;
}

/** "1:23.4", "1:23,4", "83.4", "1:02:03" → seconds, or null. */
export function parseLineTime(text) {
  const s = String(text || '').trim().replace(',', '.');
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const m = /^(?:(\d+):)?([0-5]?\d):([0-5]\d(?:\.\d+)?)$/.exec(s);
  if (!m) return null;
  return (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]);
}

// ── files ────────────────────────────────────────────────────────────────────

// 00:01:02,345 / 00:01:02.345 / 01:02.345 (WebVTT may leave out the hours)
const CUE_TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const toSec = (m) => (m[1] ? Number(m[1]) * 3600 : 0) + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;

/**
 * An .srt or .vtt file → lines. Tolerant: cue numbers and ids are optional,
 * WebVTT headers, NOTE/STYLE blocks and cue settings are skipped, tags
 * (<i>, <c.x>, <00:01.000>) are dropped.
 */
export function parseSubtitleFile(raw) {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = text.split(/\n[ \t]*\n+/);
  const out = [];
  for (const block of blocks) {
    const rows = block.split('\n').filter((r) => r.trim() !== '');
    const ti = rows.findIndex((r) => r.includes('-->'));
    if (ti === -1) continue;
    if (/^(NOTE|STYLE|REGION)\b/.test(rows[0])) continue;
    const [a, b] = rows[ti].split('-->');
    const ma = CUE_TIME.exec(a || '');
    const mb = CUE_TIME.exec(b || '');
    if (!ma || !mb) continue;
    const start = toSec(ma);
    const end = toSec(mb);
    const body = rows.slice(ti + 1)
      .map((r) => r.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim())
      .filter(Boolean);
    if (!body.length || !(end > start)) continue;
    // More than two rows in one cue: kept as two, the rest joined on the second.
    const rowsKept = body.length > MAX_ROWS ? [body[0], body.slice(1).join(' ')] : body;
    out.push({ start: roundTime(start), end: roundTime(end), text: cleanLineText(rowsKept.join('\n')) });
    if (out.length >= MAX_LINES) break;
  }
  return out.sort(byStart).map((l) => ({ ...l, _k: newLineKey() }));
}

/**
 * Timed captions made elsewhere ({ start, end, text }: the shorts editor's,
 * utils/editorSubtitles.js) → lines, cleaned and sorted like an imported file's.
 */
export function linesFromCues(cues) {
  const out = [];
  for (const c of Array.isArray(cues) ? cues : []) {
    const start = roundTime(c?.start);
    const end = roundTime(c?.end);
    const text = cleanLineText(String(c?.text ?? '').trim());
    if (!text.trim() || !(end > start)) continue;
    out.push({ start, end, text });
    if (out.length >= MAX_LINES) break;
  }
  return out.sort(byStart).map((l) => ({ ...l, _k: newLineKey() }));
}

const pad2 = (n, w = 2) => String(n).padStart(w, '0');
function srtTime(sec) {
  const ms = Math.max(0, Math.round(Number(sec) * 1000));
  return `${pad2(Math.floor(ms / 3600000))}:${pad2(Math.floor((ms % 3600000) / 60000))}:${pad2(Math.floor((ms % 60000) / 1000))},${pad2(ms % 1000, 3)}`;
}

/** The lines as an .srt file (for the creator to keep a copy). */
export function linesToSrt(lines) {
  return linesForSaving(lines)
    .map((l, i) => `${i + 1}\n${srtTime(l.start)} --> ${srtTime(l.end)}\n${l.text}\n\n`)
    .join('');
}

/** Hand the lines to the browser as a download. */
export function downloadSrt(lines, name = 'subtitles') {
  const blob = new Blob([linesToSrt(lines)], { type: 'application/x-subrip;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${String(name || 'subtitles').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'subtitles'}.srt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── drafts: work kept in this browser until the video is published ───────────

const DRAFT_PREFIX = '3speak_subtitle_draft:';
const DRAFT_DAYS = 30;

/** Which video a draft belongs to: the picked file's name, size and date. */
export function draftKeyFor(file) {
  if (!file || !file.name) return null;
  return `${DRAFT_PREFIX}${file.name}|${file.size || 0}|${file.lastModified || 0}`;
}

export function loadDraft(key) {
  if (!key) return null;
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    if (!d || !Array.isArray(d.lines)) return null;
    const lines = d.lines
      .filter((l) => l && Number.isFinite(Number(l.start)) && Number.isFinite(Number(l.end)))
      .slice(0, MAX_LINES)
      .map((l) => ({ start: roundTime(l.start), end: roundTime(l.end), text: cleanLineText(l.text), _k: newLineKey() }));
    if (!lines.length) return null;
    return { lang: subtitleLanguage(d.lang) || null, lines: lines.sort(byStart) };
  } catch {
    return null;
  }
}

/** Keep (or with no lines, forget) the draft; old drafts are tidied away. */
export function saveDraft(key, { lang, lines }) {
  if (!key) return;
  try {
    const kept = linesForSaving(lines);
    if (!kept.length) { localStorage.removeItem(key); return; }
    localStorage.setItem(key, JSON.stringify({ lang, lines: kept, at: Date.now() }));
    const cutoff = Date.now() - DRAFT_DAYS * 86400000;
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(DRAFT_PREFIX) || k === key) continue;
      try {
        const at = JSON.parse(localStorage.getItem(k) || '{}')?.at || 0;
        if (at < cutoff) localStorage.removeItem(k);
      } catch { localStorage.removeItem(k); }
    }
  } catch {
    // storage full or blocked: the lines stay in this tab only
  }
}

export function clearDraft(key) {
  if (!key) return;
  try { localStorage.removeItem(key); } catch { /* blocked */ }
}
