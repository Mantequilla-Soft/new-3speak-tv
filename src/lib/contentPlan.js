/**
 * The content plan (/plan, page/Plan/ContentPlan.jsx): one calendar of what a
 * creator makes and posts (owner 2027-01-01).
 *
 * A planned entry IS a Scripts project with a day (`planDate`, 'YYYY-MM-DD' in
 * the creator's own calendar, and an optional `planTime`, 'HH:MM'), so nothing is
 * planned twice: a project put on a day here shows on the Scripts board, and a
 * day set on a project shows here. Around them the calendar shows what is already
 * fixed: scheduled posts, premieres, and what went out (videos and Shorts).
 *
 * The rhythm (the cadence: posts a week per kind, and the day a week starts on) is
 * the account's plan settings, kept by the checker next to Scripts
 * (GET/PUT /script-plan, lib/scriptsApi.js getPlan/putPlan).
 *
 * Everything here is pure: dates are calendar days as strings, compared as
 * strings, and a timestamp becomes a day in the viewer's own time zone.
 */
import { KINDS } from './scriptsModel';

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A kind's rhythm counts per week or per month. */
export const PERIODS = ['week', 'month'];
/** Posts a week, and a month, per kind at most (the checker refuses more). */
export const CADENCE_MAX = 21;
export const CADENCE_MAX_MONTH = 60;
export const cadenceMax = (period) => (period === 'month' ? CADENCE_MAX_MONTH : CADENCE_MAX);
export const DEFAULT_PLAN = Object.freeze({
  cadence: Object.freeze({ video: 0, short: 0, audio: 0, live: 0 }),
  period: Object.freeze({ video: 'week', short: 'week', audio: 'week', live: 'week' }),
  weekStart: 1,
});
/**
 * Set once the plan has something on it: the Home strip (components/PlanToday)
 * only asks for the plan of accounts that use it.
 */
export const PLAN_USED_KEY = '3speak_plan_used';
/** Stages of a project that is not coming up any more. */
export const DONE_STAGES = ['published', 'dropped'];

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of a Date, in local time. */
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Local midnight of a day key, or null when it is no real day (2027-02-30). */
export function parseDay(key) {
  if (!DAY_RE.test(String(key || ''))) return null;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
}

export const isPlanDate = (s) => !!parseDay(s);
export const isPlanTime = (s) => TIME_RE.test(String(s || ''));

export function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** The first day of the week the day is in (weekStart 1 = Monday, 0 = Sunday). */
export function weekStartOf(key, weekStart = 1) {
  const d = parseDay(key);
  d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7));
  return dayKey(d);
}

/** The weekday numbers (0 = Sunday) in the order the calendar shows them. */
export const weekdayOrder = (weekStart = 1) => [0, 1, 2, 3, 4, 5, 6].map((i) => (i + weekStart) % 7);

/** The weeks (7 day keys each) a month's calendar shows, whole weeks around it. */
export function monthGrid(year, month, weekStart = 1) {
  const last = dayKey(new Date(year, month + 1, 0));
  const weeks = [];
  let cur = weekStartOf(dayKey(new Date(year, month, 1)), weekStart);
  while (cur <= last) {
    const week = [];
    for (let i = 0; i < 7; i += 1) { week.push(cur); cur = addDays(cur, 1); }
    weeks.push(week);
  }
  return weeks;
}

/** { year, month } moved by n months. */
export function shiftMonth({ year, month }, n) {
  const d = new Date(year, month + n, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** A timestamp as { day, time } on the viewer's clock, or null. */
export function localSlot(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return { day: dayKey(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

const kindOf = (k) => (KINDS.includes(k) ? k : 'video');

/* ---------- Entries: everything on the calendar, in one shape ----------
 *
 * { key, type, day, time, kind, title, href, id?, stage?, color?, role? }
 *   type  plan (a Scripts project with a day), scheduled, premiere, published
 */

/** A Scripts project on its day; null without a day or once dropped. */
export function planEntry(p) {
  if (!p || !isPlanDate(p.planDate) || p.stage === 'dropped') return null;
  return {
    key: `plan:${p.id}`,
    type: 'plan',
    day: p.planDate,
    time: isPlanTime(p.planTime) ? p.planTime : '',
    kind: kindOf(p.kind),
    title: String(p.title || ''),
    href: `/scripts/${p.id}`,
    id: p.id,
    stage: p.stage || 'idea',
    color: p.color || '',
    role: p.role || 'owner',
  };
}

/** A post waiting in the scheduler (utils/scheduledPosts.js). */
export function scheduledEntry(doc) {
  const at = localSlot(doc?.scheduledOn);
  if (!at) return null;
  return {
    key: `scheduled:${doc.id || doc.permlink}`,
    type: 'scheduled',
    ...at,
    kind: doc.kind === 'short' ? 'short' : 'video',
    title: String(doc.title || ''),
    href: '/draft?show=scheduled',
  };
}

/** One of the creator's upcoming premieres (lib/premieres.js). */
export function premiereEntry(p) {
  const at = localSlot(p?.startAt);
  if (!at || !p.owner || !p.permlink) return null;
  return {
    key: `premiere:${p.owner}/${p.permlink}`,
    type: 'premiere',
    ...at,
    kind: 'video',
    title: String(p.title || ''),
    href: `/watch?v=${p.owner}/${p.permlink}`,
  };
}

/** A video that went out (the checker's /api/my-videos, status published). */
export function publishedVideoEntry(v) {
  const at = localSlot(v?.publish_data || v?.created_at);
  if (!at || !v.permlink) return null;
  const owner = v.owner || v.author;
  return {
    key: `published:${owner}/${v.permlink}`,
    type: 'published',
    ...at,
    kind: v.isOpenpodStream ? 'live' : 'video',
    title: String(v.title || ''),
    href: `/watch?v=${owner}/${v.permlink}`,
  };
}

/** A Short that went out (the checker's user shorts list). */
export function publishedShortEntry(s) {
  const at = localSlot(s?.createdAt || s?.created_at);
  if (!at || !s.permlink || !s.owner) return null;
  return {
    key: `published:${s.owner}/${s.permlink}`,
    type: 'published',
    ...at,
    kind: 'short',
    title: String(s.hive_title || s.embed_title || s.title || ''),
    href: `/shorts?v=${s.owner}/${s.permlink}`,
  };
}

const TYPE_ORDER = { published: 0, premiere: 1, scheduled: 2, plan: 3 };

/** Entries by day; in a day the ones without a time first, then by time. */
export function byDay(entries) {
  const days = new Map();
  for (const e of entries) {
    if (!e) continue;
    if (!days.has(e.day)) days.set(e.day, []);
    days.get(e.day).push(e);
  }
  for (const list of days.values()) {
    list.sort((a, b) => (a.time === b.time ? 0 : !a.time ? -1 : !b.time ? 1 : a.time < b.time ? -1 : 1)
      || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]
      || a.title.localeCompare(b.title));
  }
  return days;
}

/* ---------- The rhythm ---------- */

/** Plan settings as the page uses them, whatever the server (or nothing) said. */
export function normalisePlan(p) {
  const cadence = {};
  const period = {};
  for (const k of KINDS) {
    period[k] = PERIODS.includes(p?.period?.[k]) ? p.period[k] : 'week';
    const n = Math.round(Number(p?.cadence?.[k]));
    cadence[k] = Number.isFinite(n) ? Math.min(cadenceMax(period[k]), Math.max(0, n)) : 0;
  }
  return { cadence, period, weekStart: p?.weekStart === 0 ? 0 : 1 };
}

export const hasRhythm = (cadence) => KINDS.some((k) => (cadence?.[k] || 0) > 0);
const periodOf = (period, k) => (period?.[k] === 'month' ? 'month' : 'week');
/** Whether any kind has a goal counted per `which` ('week' or 'month'). */
export const hasPeriod = (cadence, period, which) => KINDS.some((k) => (cadence?.[k] || 0) > 0 && periodOf(period, k) === which);

/**
 * Posts per kind from day `from` to day `to` (both included): what went out,
 * what is scheduled or premiering, and planned projects not published yet. A
 * published project is left out, since its video counts already.
 */
export function countsBetween(entries, from, to) {
  const n = { video: 0, short: 0, audio: 0, live: 0 };
  for (const e of entries) {
    if (!e || e.day < from || e.day > to) continue;
    if (e.type === 'plan' && e.stage === 'published') continue;
    // Someone else's project shared with you goes out on their channel, not yours.
    if (e.type === 'plan' && e.role && e.role !== 'owner') continue;
    n[e.kind] = (n[e.kind] || 0) + 1;
  }
  return n;
}

/** Posts per kind in the week starting `weekKey`. */
export const weekCounts = (entries, weekKey) => countsBetween(entries, weekKey, addDays(weekKey, 6));

/** Posts per kind in a month (month 0-11). */
export function monthCounts(entries, year, month) {
  return countsBetween(entries, dayKey(new Date(year, month, 1)), dayKey(new Date(year, month + 1, 0)));
}

/**
 * What a week (which 'week') or a month (which 'month') still needs for the
 * rhythm: [{ kind, have, goal, missing }] for the kinds with a goal counted that
 * way. Without `period` every kind counts per week.
 */
export function rhythmOf(counts, cadence, period, which = 'week') {
  return KINDS.filter((k) => (cadence?.[k] || 0) > 0 && periodOf(period, k) === which).map((k) => {
    const goal = cadence[k];
    const have = counts?.[k] || 0;
    return { kind: k, have, goal, missing: Math.max(0, goal - have) };
  });
}

/* ---------- Lists ---------- */

/** Projects with no day yet that are still coming up, newest first. */
export function unplanned(projects) {
  return (projects || [])
    .filter((p) => !isPlanDate(p.planDate) && !DONE_STAGES.includes(p.stage))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

/** Projects planned for today and the ones left behind (an earlier day, not published). */
export function dueNow(projects, today) {
  const open = (projects || []).filter((p) => isPlanDate(p.planDate) && !DONE_STAGES.includes(p.stage));
  return {
    today: open.filter((p) => p.planDate === today),
    overdue: open.filter((p) => p.planDate < today),
  };
}

/* ---------- Calendar file (.ics) ---------- */

const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDay = (key) => key.replace(/-/g, '');
const icsStamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Lines of at most 75 characters, the rest on lines that start with a space (RFC 5545).
function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(` ${line.slice(i, i + 74)}`);
  return parts.join('\r\n');
}

/**
 * The plan as a calendar file: planned projects, scheduled posts and premieres
 * (what went out is left out). A day without a time is an all-day event; a time
 * is the creator's own clock time (no time zone), as they planned it.
 */
export function planIcs(entries, { origin = 'https://3speak.tv', now = new Date(), name = '3Speak' } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//3Speak//Content plan//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(name)}`];
  for (const e of entries) {
    if (!e || e.type === 'published') continue;
    lines.push('BEGIN:VEVENT', `UID:${e.key.replace(/[^A-Za-z0-9:/._-]/g, '')}@3speak.tv`, `DTSTAMP:${icsStamp(now)}`);
    if (e.time) {
      lines.push(`DTSTART:${icsDay(e.day)}T${e.time.replace(':', '')}00`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDay(e.day)}`, `DTEND;VALUE=DATE:${icsDay(addDays(e.day, 1))}`);
    }
    lines.push(`SUMMARY:${icsText(e.title || '3Speak')}`, `URL:${origin}${e.href}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
