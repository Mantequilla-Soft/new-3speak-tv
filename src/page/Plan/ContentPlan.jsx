import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { Banner, Button, EmptyState, Field, Icon, IconButton, Segmented, StatusPill } from '../../components/v2/ui';
import DialogShell from '../../components/modal/DialogShell';
import { useAppStore } from '../../lib/store';
import useLayoutMediaQuery from '../../hooks/useLayoutMediaQuery';
import { createScript, getPlan, listScripts, patchScript, putPlan, scriptsAccount } from '../../lib/scriptsApi';
import { KINDS, KIND_ICONS, LIMITS, STAGES } from '../../lib/scriptsModel';
import { kindName, stageName } from '../../components/Scripts/labels';
import {
  DEFAULT_PLAN, PLAN_USED_KEY, byDay, cadenceMax, dayKey, hasPeriod, hasRhythm, isPlanDate, isPlanTime, monthGrid, normalisePlan,
  parseDay, planEntry, planIcs, premiereEntry, publishedShortEntry, publishedVideoEntry, rhythmOf, scheduledEntry,
  monthCounts, shiftMonth, unplanned, weekCounts, weekStartOf, weekdayOrder,
} from '../../lib/contentPlan';
import { fetchScheduledPosts } from '../../utils/scheduledPosts';
import { fetchUpcomingPremieres } from '../../lib/premieres';
import { fetchUserShortsList } from '../../hive-api/hiveApi';
import { CHECKER_URL } from '../../utils/config';
import { formatDate, getLanguage } from '../../i18n';
import { toastIn } from '../../utils/toast';
import '../Scripts/Scripts.scss';
import './ContentPlan.scss';

const toast = toastIn('Plan');
const VIEW_KEY = '3speak_plan_view';
const PHONE = '(max-width: 767px)';
const DAY_SHOWN = 3; // entries a month cell lists before "+N more"

const readView = () => {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'month' || v === 'agenda' ? v : '';
  } catch { return ''; }
};
const markUsed = () => { try { localStorage.setItem(PLAN_USED_KEY, '1'); } catch { /* private mode */ } };

const TYPE_ICONS = { scheduled: 'schedule', premiere: 'live_tv', published: 'check_circle' };
const iconOf = (e) => (e.type === 'plan' ? KIND_ICONS[e.kind] || 'smart_display' : TYPE_ICONS[e.type]);
const canEdit = (e) => e.type === 'plan' && (e.role === 'owner' || e.role === 'edit');

/** A clock time in the reader's own style ("18:00", "6:00 PM"). */
function clock(day, time) {
  const d = parseDay(day);
  if (!d || !isPlanTime(time)) return '';
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m);
  try { return d.toLocaleTimeString(getLanguage(), { hour: 'numeric', minute: '2-digit' }); } catch { return time; }
}

const dayName = (key, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => formatDate(parseDay(key), opts);

/** Everything already fixed around the plan: scheduled posts, premieres, what went out. */
async function loadFixed(owner) {
  const safe = (p) => p.catch(() => []);
  const [scheduled, premieres, videos, shorts] = await Promise.all([
    safe(fetchScheduledPosts(owner)),
    safe(fetchUpcomingPremieres({ owner, limit: 50 }).then((r) => r.premieres)),
    safe(axios.get(`${CHECKER_URL}/api/my-videos`, { params: { username: owner, limit: 100, status: 'published' }, timeout: 15000 })
      .then((r) => r.data?.data?.videos || [])),
    safe(fetchUserShortsList(owner, 1, 60).then((r) => r?.shorts || [])),
  ]);
  return [
    ...scheduled.map(scheduledEntry),
    ...premieres.filter((p) => p.owner === owner).map(premiereEntry),
    ...videos.map(publishedVideoEntry),
    ...shorts.map((s) => publishedShortEntry({ ...s, owner: s.owner || owner })),
  ].filter(Boolean);
}

/** One thing on a day: a planned project opens its sheet, anything else its page. */
function EntryChip({ e, onOpen, compact = false }) {
  const { t } = useTranslation();
  const time = clock(e.day, e.time);
  const label = `${t(`plan.types.${e.type}`)}: ${e.title || t('scripts.untitled')}${time ? `, ${time}` : ''}`;
  const body = (
    <>
      <Icon name={iconOf(e)} size={14} className="plan-chip__icon" />
      {time && !compact && <span className="plan-chip__time num">{time}</span>}
      <span className="plan-chip__title">{e.title || t('scripts.untitled')}</span>
    </>
  );
  const cls = `plan-chip is-${e.type}${e.type === 'plan' && e.stage === 'published' ? ' is-done' : ''}${e.color === 'red' ? ' is-accent' : ''}`;
  if (e.type !== 'plan') {
    return <Link to={e.href} className={cls} title={label} aria-label={label}>{body}</Link>;
  }
  const drag = canEdit(e);
  return (
    <button
      type="button"
      className={cls}
      title={label}
      aria-label={label}
      draggable={drag}
      onDragStart={drag ? (ev) => { ev.dataTransfer.setData('text/x-plan', e.id); ev.dataTransfer.effectAllowed = 'move'; } : undefined}
      onClick={() => onOpen(e)}
    >
      {body}
    </button>
  );
}

/**
 * What a week (under its row, this week and later ones) or a month (under the
 * grid, this month and later ones) still needs for the kinds counted that way.
 */
function PeriodRhythm({ counts, cadence, period, which = 'week', label }) {
  const { t } = useTranslation();
  const rows = rhythmOf(counts, cadence, period, which);
  const open = rows.filter((r) => r.missing > 0);
  if (!rows.length) return null;
  return (
    <div className={`plan-week__rhythm${which === 'month' ? ' is-month' : ''}${open.length ? '' : ' is-met'}`}>
      {which === 'month' && <span className="plan-week__rhythm-label">{label}</span>}
      {open.length ? (
        <>
          {which === 'week' && <span className="plan-week__rhythm-label">{t('plan.rhythm.stillOpen')}</span>}
          {open.map((r) => (
            <span key={r.kind} className="plan-week__need">
              <Icon name={KIND_ICONS[r.kind]} size={13} />{t('plan.rhythm.missing', { kind: kindName(t, r.kind), n: r.missing })}
            </span>
          ))}
        </>
      ) : (
        <span className="plan-week__need"><Icon name="check" size={13} />{t('plan.rhythm.met')}</span>
      )}
    </div>
  );
}

/** One group of the rhythm bar: this week's or this month's chips. */
function RhythmGroup({ label, rows, which }) {
  const { t } = useTranslation();
  if (!rows.length) return null;
  return (
    <div className="plan-rhythm__group">
      <span className="plan-rhythm__label">{label}</span>
      <div className="plan-rhythm__chips">
        {rows.map((r) => (
          <span key={r.kind} className={`plan-rhythm__chip${r.missing ? '' : ' is-met'}`}
            aria-label={t(which === 'month' ? 'plan.rhythm.progressLabelMonth' : 'plan.rhythm.progressLabel', { kind: kindName(t, r.kind), have: r.have, goal: r.goal })}>
            <Icon name={r.missing ? KIND_ICONS[r.kind] : 'check'} size={15} />
            {kindName(t, r.kind)} <b className="num">{t('plan.rhythm.progress', { have: r.have, goal: r.goal })}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

/** The rhythm on top: this week's and this month's chips per kind with a goal, or the way to set one. */
function RhythmBar({ weekCounts: week, monthCounts: month, cadence, period, onEdit }) {
  const { t } = useTranslation();
  if (!hasRhythm(cadence)) {
    return (
      <div className="plan-rhythm is-empty">
        <Icon name="event_repeat" size={20} className="plan-rhythm__icon" />
        <span className="plan-rhythm__text">{t('plan.rhythm.none')}</span>
        <Button variant="secondary" size={32} onClick={onEdit}>{t('plan.rhythm.set')}</Button>
      </div>
    );
  }
  return (
    <div className="plan-rhythm">
      <RhythmGroup label={t('plan.rhythm.thisWeek')} rows={rhythmOf(week, cadence, period, 'week')} which="week" />
      <RhythmGroup label={t('plan.rhythm.thisMonth')} rows={rhythmOf(month, cadence, period, 'month')} which="month" />
      <Button variant="ghost" size={32} icon="tune" onClick={onEdit}>{t('plan.rhythm.edit')}</Button>
    </div>
  );
}

// The sheets below start from what they were opened with (the page mounts each
// one only while it is open, keyed by what it shows).
function RhythmSheet({ plan, onSave, onClose }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(plan);
  const [busy, setBusy] = useState(false);
  const periodOf = (k) => (draft.period?.[k] === 'month' ? 'month' : 'week');
  const step = (k, d) => setDraft((p) => ({
    ...p, cadence: { ...p.cadence, [k]: Math.min(cadenceMax(p.period?.[k]), Math.max(0, (p.cadence[k] || 0) + d)) },
  }));
  // A month holds more posts than a week: switching back to a week keeps the count within a week's.
  const setPeriod = (k, v) => setDraft((p) => ({
    ...p,
    period: { ...p.period, [k]: v },
    cadence: { ...p.cadence, [k]: Math.min(cadenceMax(v), p.cadence[k] || 0) },
  }));
  const save = async () => {
    setBusy(true);
    try { await onSave(draft); } finally { setBusy(false); }
  };
  return (
    <DialogShell open onClose={onClose} busy={busy} title={t('plan.rhythm.title')} sub={t('plan.rhythm.sub')} width={440}
      footer={<Button variant="primary" block loading={busy} onClick={save}>{t('plan.rhythm.save')}</Button>}>
      <div className="plan-rhythm-form">
        {KINDS.map((k) => (
          <div key={k} className="plan-stepper">
            <Icon name={KIND_ICONS[k]} size={20} />
            <div className="plan-stepper__what">
              <span className="plan-stepper__label">{t(`plan.rhythm.${periodOf(k) === 'month' ? 'perMonth' : 'perWeek'}.${k}`)}</span>
              <Segmented
                block={false}
                size={28}
                value={periodOf(k)}
                onChange={(v) => setPeriod(k, v)}
                label={t('plan.rhythm.periodLabel', { kind: kindName(t, k) })}
                options={[{ value: 'week', label: t('plan.rhythm.period.week') }, { value: 'month', label: t('plan.rhythm.period.month') }]}
              />
            </div>
            <IconButton icon="remove" size={32} label={t('plan.rhythm.less', { kind: kindName(t, k) })} disabled={!draft.cadence[k]} onClick={() => step(k, -1)} />
            <b className="plan-stepper__n num" aria-live="polite">{draft.cadence[k] || 0}</b>
            <IconButton icon="add" size={32} label={t('plan.rhythm.more', { kind: kindName(t, k) })} disabled={draft.cadence[k] >= cadenceMax(periodOf(k))} onClick={() => step(k, 1)} />
          </div>
        ))}
        <div className="plan-rhythm-form__week">
          <span className="v2-eyebrow">{t('plan.rhythm.weekStart')}</span>
          <Segmented
            block={false}
            value={String(draft.weekStart)}
            onChange={(v) => setDraft((p) => ({ ...p, weekStart: Number(v) }))}
            label={t('plan.rhythm.weekStart')}
            options={[{ value: '1', label: t('plan.rhythm.monday') }, { value: '0', label: t('plan.rhythm.sunday') }]}
          />
        </div>
      </div>
    </DialogShell>
  );
}

/** A planned project: change its title, type, stage, day and time, or take it off the plan. */
function EntrySheet({ entry, onSave, onUnplan, onClose }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => ({ title: entry.title, kind: entry.kind, stage: entry.stage, planDate: entry.day || '', planTime: entry.time || '' }));
  const [busy, setBusy] = useState(false);
  const editable = canEdit(entry);
  const set = (k) => (ev) => setDraft((d) => ({ ...d, [k]: ev.target.value }));
  const titleOk = draft.title.trim().length > 0;
  const dayOk = !draft.planDate || isPlanDate(draft.planDate);
  const run = (fn) => async () => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };
  const save = run(() => onSave(entry, {
    title: draft.title.trim(), kind: draft.kind, stage: draft.stage,
    planDate: draft.planDate, planTime: draft.planDate ? draft.planTime : '',
  }));
  return (
    <DialogShell open onClose={onClose} busy={busy} title={entry.day ? dayName(entry.day) : t('plan.tray.title')} sub={entry.title || t('scripts.untitled')} width={460}
      footer={editable ? (
        <div className="plan-sheet__foot">
          {entry.day && <Button variant="ghost" size={40} icon="event_busy" disabled={busy} onClick={run(() => onUnplan(entry))}>{t('plan.entry.remove')}</Button>}
          <Button variant="primary" size={40} loading={busy} disabled={!titleOk || !dayOk || !draft.planDate} onClick={save}>{t('plan.entry.save')}</Button>
        </div>
      ) : null}>
      <div className="plan-sheet">
        {!editable && <Banner tone="info" icon="visibility">{t('plan.entry.readOnly')}</Banner>}
        <Field label={t('plan.entry.title')} value={draft.title} maxLength={LIMITS.title} disabled={!editable} onChange={set('title')}
          error={editable && !titleOk ? t('plan.entry.titleNeeded') : undefined} />
        <div className="plan-sheet__row">
          <Field label={t('plan.entry.kind')}>
            <select className="v2-input is-select" value={draft.kind} disabled={!editable} onChange={set('kind')} aria-label={t('plan.entry.kind')}>
              {KINDS.map((k) => <option key={k} value={k}>{kindName(t, k)}</option>)}
            </select>
          </Field>
          <Field label={t('plan.entry.stage')}>
            <select className="v2-input is-select" value={draft.stage} disabled={!editable} onChange={set('stage')} aria-label={t('plan.entry.stage')}>
              {STAGES.map((s) => <option key={s} value={s}>{stageName(t, s)}</option>)}
            </select>
          </Field>
        </div>
        <div className="plan-sheet__row">
          <Field label={t('plan.entry.date')} type="date" value={draft.planDate} disabled={!editable} onChange={set('planDate')} required />
          <Field label={t('plan.entry.time')} optional optionalLabel={t('plan.entry.optional')} type="time" value={draft.planTime}
            disabled={!editable || !draft.planDate} onChange={set('planTime')} />
        </div>
        <Link to={entry.href} className="plan-sheet__open" onClick={onClose}>
          <Icon name="edit_note" size={18} /><span>{t('plan.entry.open')}</span><Icon name="arrow_forward" size={18} />
        </Link>
      </div>
    </DialogShell>
  );
}

/** Plan something new: a Scripts project (stage idea) on a day. */
function AddSheet({ day, onCreate, onClose }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => ({ title: '', kind: 'video', planDate: day, planTime: '' }));
  const [busy, setBusy] = useState(false);
  const ok = draft.title.trim() && isPlanDate(draft.planDate);
  const submit = async (ev) => {
    ev.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    try { await onCreate({ ...draft, title: draft.title.trim() }); } finally { setBusy(false); }
  };
  return (
    <DialogShell open onClose={onClose} busy={busy} title={t('plan.adding.title')} sub={dayName(draft.planDate || day)} width={460}>
      <form className="plan-sheet" onSubmit={submit}>
        <Field label={t('plan.entry.title')} value={draft.title} maxLength={LIMITS.title} autoFocus placeholder={t('plan.adding.placeholder')}
          onChange={(ev) => setDraft((d) => ({ ...d, title: ev.target.value }))} />
        <div className="v2-field">
          <span className="v2-eyebrow">{t('plan.entry.kind')}</span>
          <Segmented
            value={draft.kind}
            onChange={(kind) => setDraft((d) => ({ ...d, kind }))}
            label={t('plan.entry.kind')}
            options={KINDS.map((k) => ({ value: k, label: kindName(t, k), icon: KIND_ICONS[k] }))}
          />
        </div>
        <div className="plan-sheet__row">
          <Field label={t('plan.entry.date')} type="date" value={draft.planDate} required onChange={(ev) => setDraft((d) => ({ ...d, planDate: ev.target.value }))} />
          <Field label={t('plan.entry.time')} optional optionalLabel={t('plan.entry.optional')} type="time" value={draft.planTime}
            onChange={(ev) => setDraft((d) => ({ ...d, planTime: ev.target.value }))} />
        </div>
        <p className="plan-sheet__note">{t('plan.adding.note')}</p>
        <Button type="submit" variant="primary" block icon="event" loading={busy} disabled={!ok}>{t('plan.adding.create')}</Button>
      </form>
    </DialogShell>
  );
}

/** All of one day, from a month cell's "+N more". */
function DaySheet({ day, entries, onOpen, onAdd, onClose }) {
  const { t } = useTranslation();
  if (!day) return null;
  return (
    <DialogShell open onClose={onClose} title={dayName(day)} width={440}>
      <div className="plan-day-list">
        {(entries || []).map((e) => <EntryChip key={e.key} e={e} onOpen={(x) => { onClose(); onOpen(x); }} />)}
        <Button variant="secondary" size={36} icon="add" onClick={() => { onClose(); onAdd(day); }}>{t('plan.add')}</Button>
      </div>
    </DialogShell>
  );
}

function SignedOut({ openLoginModal }) {
  const { t } = useTranslation();
  return (
    <Banner tone="info" icon="login" title={t('plan.signedOut.title')} className="scripts-home__signin"
      action={<Button variant="primary" size={36} onClick={() => openLoginModal?.('login')}>{t('plan.signedOut.action')}</Button>}>
      {t('plan.signedOut.body')}
    </Banner>
  );
}

/**
 * /plan, the content plan: a month (or, on phones, an agenda) of what the creator
 * plans, has scheduled, premieres and put out, the week's posting rhythm, and
 * the ideas from Scripts that have no day yet. See lib/contentPlan.js.
 */
export default function ContentPlan({ openLoginModal }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useAppStore((s) => scriptsAccount(s.user, s.incubationHandle));
  const hiveUser = useAppStore((s) => s.user);
  const phone = useLayoutMediaQuery(PHONE);
  const today = dayKey(new Date());
  const [cursor, setCursor] = useState(() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() }; });
  const [storedView, setStoredView] = useState(readView);
  const view = storedView || (phone ? 'agenda' : 'month');
  const [data, setData] = useState({ for: null, mine: [], shared: [], error: null, loaded: false });
  const [plan, setPlan] = useState({ for: null, ...DEFAULT_PLAN });
  const [fixed, setFixed] = useState({ for: null, entries: [] });
  const [editing, setEditing] = useState(null);
  const [addingDay, setAddingDay] = useState('');
  const [dayOpen, setDayOpen] = useState('');
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [overDay, setOverDay] = useState('');

  const setView = (v) => {
    setStoredView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ }
  };

  const load = useCallback(async ({ interactive = false } = {}) => {
    if (!me) return false;
    try {
      const r = await listScripts(me, { interactive });
      setData({ for: me, mine: r?.mine || [], shared: r?.shared || [], error: null, loaded: true });
      return true;
    } catch (e) {
      setData((d) => ({ ...d, for: me, error: e, loaded: true }));
      return false;
    }
  }, [me]);
  useEffect(() => { load(); }, [load]);

  // The rhythm; a checker without /script-plan (or no answer) leaves the defaults.
  useEffect(() => {
    if (!me) return undefined;
    let live = true;
    getPlan(me).then((r) => { if (live) setPlan({ for: me, ...normalisePlan(r?.plan) }); }).catch(() => {});
    return () => { live = false; };
  }, [me]);

  // What is already fixed: only a Hive account has posts, premieres and a scheduler.
  useEffect(() => {
    if (!hiveUser) return undefined;
    let live = true;
    loadFixed(hiveUser).then((entries) => { if (live) setFixed({ for: hiveUser, entries }); });
    return () => { live = false; };
  }, [hiveUser]);

  const confirmIdentity = async () => { if (!(await load({ interactive: true }))) openLoginModal?.('login'); };

  const mine = useMemo(() => (data.for === me ? data.mine : []), [data, me]);
  const shared = useMemo(() => (data.for === me ? data.shared : []), [data, me]);
  const projects = useMemo(() => [...mine, ...shared], [mine, shared]);
  const planned = useMemo(() => projects.map(planEntry).filter(Boolean), [projects]);
  const entries = useMemo(() => [...planned, ...(fixed.for === hiveUser ? fixed.entries : [])], [planned, fixed, hiveUser]);
  const days = useMemo(() => byDay(entries), [entries]);
  const tray = useMemo(() => unplanned(projects).filter((p) => p.role !== 'view' && p.role !== 'comment'), [projects]);
  const { cadence, period, weekStart } = plan.for === me ? plan : DEFAULT_PLAN;
  const rhythm = useMemo(() => ({ cadence, period, weekStart }), [cadence, period, weekStart]);
  const weeks = useMemo(() => monthGrid(cursor.year, cursor.month, weekStart), [cursor, weekStart]);
  const thisWeek = weekStartOf(today, weekStart);
  const thisWeekCounts = useMemo(() => weekCounts(entries, thisWeek), [entries, thisWeek]);
  const todayYear = Number(today.slice(0, 4));
  const todayMonth = Number(today.slice(5, 7)) - 1;
  const thisMonthCounts = useMemo(() => monthCounts(entries, todayYear, todayMonth), [entries, todayYear, todayMonth]);
  // The month on screen, when it is this one or a later one and some kind counts per month.
  const monthRhythm = hasPeriod(cadence, period, 'month') && dayKey(new Date(cursor.year, cursor.month + 1, 0)) >= today ? (
    <PeriodRhythm counts={monthCounts(entries, cursor.year, cursor.month)} cadence={cadence} period={period} which="month"
      label={t('plan.rhythm.stillOpenIn', { month: formatDate(new Date(cursor.year, cursor.month, 1), { month: 'long' }) })} />
  ) : null;
  const monthLabel = formatDate(new Date(cursor.year, cursor.month, 1), { month: 'long', year: 'numeric' });
  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;

  useEffect(() => { if (planned.length) markUsed(); }, [planned.length]);

  // A project's new fields, here right away and put back when the save fails.
  const putProject = (id, fields) => setData((d) => ({
    ...d,
    mine: d.mine.map((p) => (p.id === id ? { ...p, ...fields } : p)),
    shared: d.shared.map((p) => (p.id === id ? { ...p, ...fields } : p)),
  }));
  const projectOf = (id) => projects.find((p) => p.id === id);

  const patch = async (id, fields, errorKey = 'plan.errors.save') => {
    const before = projectOf(id);
    if (!before) return false;
    const undo = Object.fromEntries(Object.keys(fields).map((k) => [k, before[k] ?? '']));
    putProject(id, { ...fields, updatedAt: new Date().toISOString() });
    try {
      await patchScript(me, id, fields);
      return true;
    } catch {
      putProject(id, undo);
      toast.error(t(errorKey));
      return false;
    }
  };

  const moveTo = (id, day) => {
    const p = projectOf(id);
    if (!p || p.planDate === day || p.role === 'view' || p.role === 'comment') return;
    patch(id, { planDate: day, ...(p.planDate ? {} : { planTime: '' }) }, 'plan.errors.move');
  };

  const onDrop = (day) => (ev) => {
    ev.preventDefault();
    setOverDay('');
    const id = ev.dataTransfer.getData('text/x-plan');
    if (id) moveTo(id, day);
  };
  const dropProps = (day) => ({
    onDragOver: (ev) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (overDay !== day) setOverDay(day); },
    onDragLeave: (ev) => { if (!ev.currentTarget.contains(ev.relatedTarget)) setOverDay(''); },
    onDrop: onDrop(day),
  });

  const saveEntry = async (entry, fields) => {
    const p = projectOf(entry.id);
    const changed = Object.fromEntries(Object.entries(fields).filter(([k, v]) => (p?.[k] ?? '') !== v));
    if (Object.keys(changed).length && !(await patch(entry.id, changed))) return;
    setEditing(null);
    toast.success(t('plan.entry.saved'));
  };
  const unplan = async (entry) => {
    if (!(await patch(entry.id, { planDate: '', planTime: '' }))) return;
    setEditing(null);
    toast.success(t('plan.entry.removed'));
  };

  const create = async (draft) => {
    try {
      const p = await createScript(me, { title: draft.title, stage: 'idea', kind: draft.kind, planDate: draft.planDate, planTime: draft.planTime || '' });
      const summary = {
        id: p.id, owner: p.owner || me, role: 'owner', title: p.title, stage: p.stage || 'idea', kind: p.kind || draft.kind,
        color: p.color || '', tags: [], updatedAt: p.updatedAt, createdAt: p.createdAt,
        planDate: p.planDate ?? draft.planDate, planTime: p.planTime ?? (draft.planTime || ''),
      };
      setData((d) => ({ ...d, mine: [summary, ...d.mine] }));
      setAddingDay('');
      toast.success(t('plan.adding.created'), { action: { label: t('plan.entry.open'), onClick: () => navigate(`/scripts/${p.id}`) } });
    } catch (err) {
      toast.error(err?.code === 'limit' ? t('scripts.errors.limitProjects', { n: err.limit || 500 }) : t('plan.errors.save'));
    }
  };

  const saveRhythm = async (draft) => {
    const next = normalisePlan(draft);
    try {
      const r = await putPlan(me, next);
      setPlan({ for: me, ...normalisePlan(r?.plan || next) });
      setRhythmOpen(false);
      toast.success(t('plan.rhythm.saved'));
    } catch {
      toast.error(t('plan.errors.rhythm'));
    }
  };

  const exportIcs = () => {
    const text = planIcs(entries, { origin: window.location.origin, name: t('plan.title') });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '3speak-content-plan.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(t('plan.exportDone'));
  };

  const openAdd = (day) => setAddingDay(isPlanDate(day) ? day : today);
  const goToday = () => { const d = new Date(); setCursor({ year: d.getFullYear(), month: d.getMonth() }); };
  const loading = !!me && (!data.loaded || data.for !== me);
  const sessionLost = data.error?.code === 'session';
  const agendaDays = [...days.keys()].filter((d) => d.startsWith(monthPrefix)).sort();

  const monthView = (
    <div className="plan-month" role="grid" aria-label={monthLabel}>
      <div className="plan-month__head" role="row">
        {weekdayOrder(weekStart).map((wd) => (
          <span key={wd} role="columnheader">{formatDate(new Date(2027, 1, 7 + wd), { weekday: 'short' })}</span>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} className="plan-week" role="row">
          <div className="plan-week__days">
            {week.map((day) => {
              const list = days.get(day) || [];
              const outside = !day.startsWith(monthPrefix);
              const more = list.length - DAY_SHOWN;
              return (
                <div
                  key={day}
                  role="gridcell"
                  className={`plan-day${outside ? ' is-outside' : ''}${day === today ? ' is-today' : ''}${day < today ? ' is-past' : ''}${overDay === day ? ' is-over' : ''}`}
                  aria-label={dayName(day)}
                  {...dropProps(day)}
                >
                  <div className="plan-day__head">
                    <span className="plan-day__n num">{parseDay(day).getDate()}</span>
                    <IconButton icon="add" size={24} variant="ghost" className="plan-day__add" label={t('plan.addOn', { date: dayName(day) })} onClick={() => openAdd(day)} />
                  </div>
                  <div className="plan-day__list">
                    {list.slice(0, more > 0 ? DAY_SHOWN - 1 : DAY_SHOWN).map((e) => <EntryChip key={e.key} e={e} onOpen={setEditing} compact />)}
                    {more > 0 && (
                      <button type="button" className="plan-day__more" onClick={() => setDayOpen(day)}>{t('plan.more', { n: more + 1 })}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {hasPeriod(cadence, period, 'week') && week[6] >= today && <PeriodRhythm counts={weekCounts(entries, week[0])} cadence={cadence} period={period} />}
        </div>
      ))}
      {monthRhythm && <div className="plan-month__rhythm">{monthRhythm}</div>}
    </div>
  );

  const agendaView = agendaDays.length === 0 ? (
    <EmptyState icon="calendar_month" title={t('plan.emptyTitle')} action={<Button variant="secondary" size={36} icon="add" onClick={() => openAdd(today.startsWith(monthPrefix) ? today : `${monthPrefix}-01`)}>{t('plan.add')}</Button>}>
      {t('plan.empty')}
    </EmptyState>
  ) : (
    <div className="plan-agenda">
      {monthRhythm && <div className="plan-agenda__rhythm">{monthRhythm}</div>}
      {agendaDays.map((day) => (
        <section key={day} className={`plan-agenda__day${day === today ? ' is-today' : ''}${day < today ? ' is-past' : ''}`} aria-label={dayName(day)} {...dropProps(day)}>
          <header className="plan-agenda__head">
            <b>{dayName(day)}</b>
            {day === today && <StatusPill tone="cyan" caps={false}>{t('plan.today')}</StatusPill>}
            <IconButton icon="add" size={28} variant="ghost" label={t('plan.addOn', { date: dayName(day) })} onClick={() => openAdd(day)} />
          </header>
          <div className="plan-agenda__list">
            {days.get(day).map((e) => (
              <div key={e.key} className="plan-agenda__row">
                <EntryChip e={e} onOpen={setEditing} />
                <span className="plan-agenda__what">
                  {t(`plan.types.${e.type}`)}{e.type === 'plan' ? ` · ${stageName(t, e.stage)}` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  const trayView = (
    <aside className="plan-tray" aria-labelledby="plan-tray-title">
      <h2 id="plan-tray-title">{t('plan.tray.title')}</h2>
      <p className="plan-tray__sub">{t(phone ? 'plan.tray.subPhone' : 'plan.tray.sub')}</p>
      {tray.length === 0 ? (
        <p className="plan-tray__empty">{t('plan.tray.empty')}</p>
      ) : (
        <ul className="plan-tray__list">
          {tray.slice(0, 60).map((p) => (
            <li key={p.id}>
              <div
                className="plan-tray__item"
                draggable={!phone}
                onDragStart={(ev) => { ev.dataTransfer.setData('text/x-plan', p.id); ev.dataTransfer.effectAllowed = 'move'; }}
              >
                <Icon name={KIND_ICONS[p.kind] || 'smart_display'} size={16} className="plan-tray__kind" />
                <span className="plan-tray__title">{p.title || t('scripts.untitled')}</span>
                <span className="plan-tray__stage">{stageName(t, p.stage)}</span>
                <Button variant="secondary" size={28} icon="event" onClick={() => setEditing({ ...planEntry({ ...p, planDate: today }), day: '', time: '' })}>
                  {t('plan.tray.pick')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link to="/scripts" className="plan-tray__scripts"><Icon name="edit_note" size={16} />{t('plan.tray.toScripts')}</Link>
    </aside>
  );

  return (
    <div className="scripts-home plan-home">
      <header className="scripts-head">
        <span className="scripts-head__bar" aria-hidden="true" />
        <div className="scripts-head__text">
          <h1>{t('plan.title')}</h1>
          <p>{t('plan.sub')}</p>
        </div>
        {me && (
          <Button variant="primary" size={36} icon="add" className="scripts-head__help" onClick={() => openAdd(today)}>{t('plan.add')}</Button>
        )}
      </header>

      {!me ? <SignedOut openLoginModal={openLoginModal} /> : (
        <>
          {sessionLost ? (
            <Banner tone="warn" icon="login" title={t('plan.errors.session')}
              action={<Button variant="secondary" size={32} onClick={confirmIdentity}>{t('scripts.signedOut.confirm')}</Button>} />
          ) : data.error ? (
            <Banner tone="warn" title={t('plan.errors.load')}
              action={<Button variant="secondary" size={32} onClick={() => load()}>{t('common.actions.retry')}</Button>} />
          ) : null}

          <RhythmBar weekCounts={thisWeekCounts} monthCounts={thisMonthCounts} cadence={cadence} period={period} onEdit={() => setRhythmOpen(true)} />

          <div className="plan-tools">
            <div className="plan-nav">
              <IconButton icon="chevron_left" size={36} label={t('plan.prev')} onClick={() => setCursor((c) => shiftMonth(c, -1))} />
              <h2 className="plan-nav__month" aria-live="polite">{monthLabel}</h2>
              <IconButton icon="chevron_right" size={36} label={t('plan.next')} onClick={() => setCursor((c) => shiftMonth(c, 1))} />
              <Button variant="secondary" size={36} onClick={goToday}>{t('plan.today')}</Button>
            </div>
            <Segmented
              block={false}
              value={view}
              onChange={setView}
              label={t('plan.viewLabel')}
              options={[
                { value: 'month', label: t('plan.month'), icon: 'calendar_month' },
                { value: 'agenda', label: t('plan.agenda'), icon: 'view_agenda' },
              ]}
            />
            <Button variant="ghost" size={36} icon="download" onClick={exportIcs} disabled={!entries.some((e) => e.type !== 'published')}>{t('plan.export')}</Button>
          </div>

          <div className={`plan-body${view === 'month' && !phone ? ' has-tray' : ''}`}>
            <div className="plan-main" aria-busy={loading}>
              {view === 'month' ? monthView : agendaView}
            </div>
            {trayView}
          </div>
        </>
      )}

      {editing && <EntrySheet key={editing.key} entry={editing} onSave={saveEntry} onUnplan={unplan} onClose={() => setEditing(null)} />}
      {addingDay && <AddSheet key={addingDay} day={addingDay} onCreate={create} onClose={() => setAddingDay('')} />}
      <DaySheet day={dayOpen} entries={days.get(dayOpen)} onOpen={setEditing} onAdd={openAdd} onClose={() => setDayOpen('')} />
      {rhythmOpen && <RhythmSheet plan={rhythm} onSave={saveRhythm} onClose={() => setRhythmOpen(false)} />}
    </div>
  );
}

