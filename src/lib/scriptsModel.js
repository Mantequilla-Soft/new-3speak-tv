/**
 * Scripts: plan a video from an idea to its upload (the checker's /scripts
 * routes, lib/scriptsApi.js). This file is the shape of a project and the pure
 * helpers the pages share: word counts, speaking times, chapters, the CSV of a
 * shot list and what the teleprompter reads. Same enums and limits as the
 * checker (routes/scripts.js), so the site stops typing where the server would
 * refuse.
 */

export const STAGES = ['idea', 'research', 'script', 'ready', 'filming', 'editing', 'published', 'dropped'];
export const KINDS = ['video', 'short', 'audio', 'live'];
export const COLORS = ['', 'red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'];
export const BLOCK_KINDS = ['hook', 'intro', 'section', 'cta', 'outro', 'note'];
export const SHOT_SIZES = ['', 'ews', 'ws', 'fs', 'ms', 'mcu', 'cu', 'ecu', 'insert'];
export const SHOT_ANGLES = ['', 'eye', 'high', 'low', 'overhead', 'dutch', 'pov', 'ots'];
export const SHOT_MOVES = ['', 'static', 'pan', 'tilt', 'push', 'pull', 'track', 'handheld', 'gimbal', 'drone', 'zoom'];
export const ROLES = ['view', 'comment', 'edit'];
export const PARTS = ['script', 'shots', 'frames', 'mood'];
export const MOOD_KINDS = ['image', 'color', 'note'];
export const MOOD_PROVIDERS = ['upload', 'commons'];

export const KIND_ICONS = { video: 'smart_display', short: 'crop_portrait', audio: 'graphic_eq', live: 'sensors' };
export const BLOCK_ICONS = { hook: 'bolt', intro: 'play_arrow', section: 'notes', cta: 'campaign', outro: 'flag', note: 'info' };

export const LIMITS = {
  title: 140,
  note: 10000,
  hook: 1000,
  titles: 12,
  titleText: 140,
  tags: 12,
  tag: 32,
  links: 40,
  url: 500,
  linkNote: 300,
  blocks: 400,
  blockTitle: 140,
  blockText: 20000,
  blockVisual: 5000,
  scriptChars: 300000,
  shots: 600,
  lens: 40,
  location: 120,
  shotText: 1000,
  frames: 400,
  caption: 1000,
  dialogue: 2000,
  moods: 200,
  moodNote: 1000,
  moodTitle: 200,
  moodCredit: 200,
  moodLicense: 80,
  palette: 6,
  durationMin: 0.5,
  durationMax: 120,
  wpmMin: 80,
  wpmMax: 250,
  collaborators: 10,
  comment: 2000,
};

export const DEFAULT_WPM = 150;
export const DEFAULT_DURATION = 3;
export const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const NAME_RE = /^[a-z][a-z0-9.-]{2,15}$/;
// Storyboard pictures may come from these hosts only (the checker checks too).
export const IMAGE_HOSTS = ['images.3speak.tv', 'images.hive.blog', 'files.peakd.com', 'images.ecency.com'];
// Mood board pictures may also come from Wikimedia Commons (kept where they are).
export const MOOD_IMAGE_HOSTS = [...IMAGE_HOSTS, 'upload.wikimedia.org'];

const RANK = { view: 1, comment: 2, edit: 3, owner: 4 };
/** May `role` do what `need` asks (view < comment < edit < owner)? */
export const can = (role, need) => (RANK[role] || 0) >= (RANK[need] || 99);

/** A short random id for a block, shot, frame, title idea or link. */
export function newId() {
  const a = new Uint8Array(8);
  (globalThis.crypto || {}).getRandomValues?.(a);
  let s = '';
  for (let i = 0; i < 8; i += 1) s += (a[i] || Math.floor(Math.random() * 256)).toString(36).padStart(2, '0');
  return s.slice(0, 12);
}

export const clip = (s, n) => String(s ?? '').slice(0, n);
export const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
};

export const newBlock = (kind = 'section') => ({ id: newId(), kind, title: '', text: '', visual: '' });
export const newShot = (blockId = '') => ({ id: newId(), blockId, size: '', angle: '', move: '', lens: '', location: '', desc: '', notes: '', done: false });
export const newFrame = (fields = {}) => ({ id: newId(), shotId: '', blockId: '', image: '', caption: '', dialogue: '', duration: DEFAULT_DURATION, ...fields });
const NO_SOURCE = { provider: 'upload', title: '', credit: '', license: '', licenseUrl: '', page: '' };
/** A mood board item: a picture, a colour or a note. */
export const newMood = (kind = 'note', fields = {}) => ({
  id: newId(), kind, image: '', thumb: '', w: 0, h: 0, color: '', palette: [], note: '',
  ...fields,
  source: { ...NO_SOURCE, ...(fields.source || {}) },
});

/** "\"Rain\" by Ann, CC BY 4.0: https://..." lines for a video description; uploads are the creator's own. */
export function moodCredits(items, line) {
  const out = [];
  const seen = new Set();
  for (const it of items || []) {
    const s = it.kind === 'image' ? it.source || {} : null;
    if (!s || s.provider === 'upload' || !s.page || seen.has(s.page)) continue;
    seen.add(s.page);
    out.push(line({ title: s.title || '', credit: s.credit || '', license: s.license || '', page: s.page }));
  }
  return out;
}

/** Picture size as the checker keeps it: whole numbers, 20000 px at most a side, same shape. */
export function moodDims(w, h) {
  const W = Number(w) > 0 ? Number(w) : 0;
  const H = Number(h) > 0 ? Number(h) : 0;
  if (!W || !H) return [0, 0];
  const k = Math.min(1, 20000 / Math.max(W, H));
  return [Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))];
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/**
 * Every colour on the board: picked colours first, then the pictures' accents
 * (a picture's palette is two main tones, then accents), then their tones.
 * Near-black and near twins once; picked colours always stay.
 */
export function moodPalette(items, max = 12) {
  const out = [];
  const add = (c, picked) => {
    const v = String(c || '').toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(v) || out.includes(v)) return;
    const rgb = rgbOf(v);
    if (!picked && (Math.max(...rgb) < 40 || out.some((o) => Math.hypot(...rgbOf(o).map((x, i) => x - rgb[i])) < 40))) return;
    out.push(v);
  };
  const images = (items || []).filter((it) => it.kind === 'image');
  for (const it of items || []) if (it.kind === 'color') add(it.color, true);
  for (const it of images) (it.palette || []).slice(2).forEach((c) => add(c));
  for (const it of images) (it.palette || []).slice(0, 2).forEach((c) => add(c));
  return out.slice(0, max);
}

/** The usual shape of a creator video: a hook, an intro, three parts, the ask, the end. */
export const templateBlocks = () => ['hook', 'intro', 'section', 'section', 'section', 'cta', 'outro'].map(newBlock);

export function countWords(text) {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

/** Words that are spoken: every block's text (in two columns, the Words column). */
export const scriptWords = (blocks = []) => blocks.reduce((n, b) => n + (b.kind === 'note' ? 0 : countWords(b.text)), 0);

export const wpmOf = (script) => clampNum(script?.wpm, LIMITS.wpmMin, LIMITS.wpmMax, DEFAULT_WPM);

/** Seconds it takes to say `words` at `wpm` words a minute. */
export const speakSeconds = (words, wpm = DEFAULT_WPM) => Math.round((words / (wpm || DEFAULT_WPM)) * 60);

/** Where each block starts, in seconds from the start, at the script's pace. */
export function blockStarts(blocks = [], wpm = DEFAULT_WPM) {
  const out = {};
  let at = 0;
  for (const b of blocks) {
    out[b.id] = at;
    if (b.kind !== 'note') at += speakSeconds(countWords(b.text), wpm);
  }
  return out;
}

/** 0:00, 4:05, 1:02:03. */
export function formatClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Blocks with a title (not notes) as chapters: [{ at, title }], the first at 0:00. */
export function chaptersOf(blocks = [], wpm = DEFAULT_WPM) {
  const starts = blockStarts(blocks, wpm);
  const out = [];
  for (const b of blocks) {
    const title = String(b.title || '').trim();
    if (!title || b.kind === 'note' || b.kind === 'hook') continue;
    out.push({ at: starts[b.id], title });
  }
  if (out.length && out[0].at !== 0) out[0] = { ...out[0], at: 0 };
  // Chapters need at least two to mean anything.
  return out.length >= 2 ? out : [];
}

/** What the teleprompter shows: the spoken text of every block, in order. */
export function spokenText(script) {
  return (script?.blocks || [])
    .filter((b) => b.kind !== 'note')
    .map((b) => String(b.text || '').trim())
    .filter(Boolean)
    .join('\n\n');
}

/** The title an upload starts with: the picked title idea, else the project's title. */
export function uploadTitle(project) {
  const picked = (project?.idea?.titles || []).find((x) => x.picked && String(x.text || '').trim());
  return clip(String(picked?.text || project?.title || '').trim(), LIMITS.title);
}

/** The description an upload starts with: the hook, then the chapter lines. */
export function uploadDescription(project) {
  const parts = [];
  const hook = String(project?.idea?.hook || '').trim();
  if (hook) parts.push(hook);
  const chapters = chaptersOf(project?.script?.blocks || [], wpmOf(project?.script));
  if (chapters.length) parts.push(chapters.map((c) => `${formatClock(c.at)} ${c.title}`).join('\n'));
  return parts.join('\n\n');
}

const csvCell = (v) => {
  let s = String(v ?? '');
  // A cell starting with = + - @ would run as a formula in a spreadsheet.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/**
 * The shot list as CSV (comma separated, UTF-8 with a BOM so spreadsheet apps
 * read accents). `labels` names the columns and the size / angle / movement
 * values in the reader's language.
 */
export function shotsCsv(project, labels) {
  const blocks = project?.script?.blocks || [];
  const blockName = (id) => {
    const i = blocks.findIndex((b) => b.id === id);
    if (i < 0) return '';
    const b = blocks[i];
    return String(b.title || '').trim() || `${labels.blockKind?.(b.kind) || b.kind} ${i + 1}`;
  };
  const head = ['#', labels.done, labels.block, labels.size, labels.angle, labels.move, labels.lens, labels.location, labels.desc, labels.notes];
  const rows = (project?.shots?.items || []).map((s, i) => [
    i + 1,
    s.done ? labels.yes : '',
    blockName(s.blockId),
    s.size ? labels.sizeName(s.size) : '',
    s.angle ? labels.angleName(s.angle) : '',
    s.move ? labels.moveName(s.move) : '',
    s.lens, s.location, s.desc, s.notes,
  ]);
  return `\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** A file name from a title: lowercase words joined by dashes. */
export function fileSlug(title, fallback = 'script') {
  const s = String(title || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || fallback;
}

/** Is this an image address a storyboard frame may use? */
export function imageAllowed(url) {
  if (!url) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && IMAGE_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/** A 3speak.tv watch or Shorts link as { author, permlink }, else null. */
export function watchLinkOf(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)3speak\.tv$/.test(u.hostname)) return null;
    const v = u.searchParams.get('v') || '';
    const m = v.match(/^@?([a-z0-9.-]{3,16})\/([a-z0-9-]{1,255})$/);
    return m ? { author: m[1], permlink: m[2] } : null;
  } catch {
    return null;
  }
}

/** Normalise a typed tag: lowercase, spaces and # gone; '' when it is not a valid tag. */
export function cleanTag(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/^#+/, '').replace(/\s+/g, '-');
  return TAG_RE.test(s) ? s : '';
}

/** The part of a project that `part` names, as a fresh object (for the save body). */
export function partBody(project, part) {
  if (part === 'script') {
    const s = project.script || {};
    return { rev: s.rev || 0, format: s.format === 'av' ? 'av' : 'single', wpm: wpmOf(s), blocks: s.blocks || [] };
  }
  const p = project[part] || {};
  return { rev: p.rev || 0, items: p.items || [] };
}

/** Move the item at `from` to `to` (both indexes in `list`). */
export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** Summary numbers of a full project (the list's Summary computes the same on the server). */
export function projectStats(project) {
  const blocks = project?.script?.blocks || [];
  const shots = project?.shots?.items || [];
  const frames = project?.frames?.items || [];
  const mood = project?.mood?.items || [];
  const words = scriptWords(blocks);
  return {
    words,
    seconds: speakSeconds(words, wpmOf(project?.script)),
    blocks: blocks.length,
    shots: shots.length,
    shotsDone: shots.filter((s) => s.done).length,
    frames: frames.length,
    moods: mood.length,
    storyboardSeconds: frames.reduce((n, f) => n + clampNum(f.duration, LIMITS.durationMin, LIMITS.durationMax, DEFAULT_DURATION), 0),
  };
}
