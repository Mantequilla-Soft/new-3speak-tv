import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import { useAppStore } from '../../lib/store';
import { useReminderOn } from '../../lib/homeReminders';
import { getPlan, listScripts, scriptsAccount } from '../../lib/scriptsApi';
import {
  PLAN_USED_KEY, dayKey, dueNow, hasRhythm, monthCounts, normalisePlan, parseDay, planEntry, rhythmOf, weekCounts, weekStartOf,
} from '../../lib/contentPlan';
import { loadFixed } from '../../lib/contentPlanFeed';
import { kindName } from '../Scripts/labels';
import { formatDate } from '../../i18n';
import { CACHE_MS, cachedPlan, keepPlan } from './planStripCache';
import '../NewFromFollowing/NewFromFollowing.scss';
import './PlanTodayStrip.scss';

/**
 * "On your plan today" on Home (HomeGrouped .home-strips): what the content plan
 * (/plan, lib/contentPlan.js) has for today, or else the oldest planned day that
 * went by without the project being published, or else what the posting rhythm
 * still needs this week and this month (counting what went out and what is
 * scheduled, like the plan page). Signed in, and only for accounts that use the
 * plan on this device (a project on it, or a rhythm: PLAN_USED_KEY), so nobody
 * else pays for these requests on every Home visit. What it read is kept for
 * five minutes. "Hide" keeps it away for the rest of the day; the switch in
 * Settings (lib/homeReminders.js 'plan') for good.
 */
const RHYTHM_SHOWN = 2;
const HIDDEN_KEY = '3speak_plan_strip_hidden'; // the day it was hidden on

const used = () => { try { return localStorage.getItem(PLAN_USED_KEY) === '1'; } catch { return false; } };
const hiddenToday = (today) => { try { return localStorage.getItem(HIDDEN_KEY) === today; } catch { return false; } };

function PlanTodayCard() {
  const { t } = useTranslation();
  const me = useAppStore((s) => (s.authenticated ? scriptsAccount(s.user, s.incubationHandle) : null));
  const hiveUser = useAppStore((s) => (s.authenticated ? s.user : null));
  const today = dayKey(new Date());
  const [loaded, setLoaded] = useState({ for: null, data: null });
  const [hidden, setHidden] = useState(() => hiddenToday(today));
  const active = !!me && used() && !hidden;
  const data = loaded.for === me ? loaded.data : cachedPlan(me)?.data || null;

  useEffect(() => {
    if (!active) return undefined;
    const kept = cachedPlan(me);
    if (kept && Date.now() - kept.at < CACHE_MS) return undefined;
    let live = true;
    (async () => {
      const [r, p] = await Promise.all([listScripts(me), getPlan(me).catch(() => null)]);
      const projects = [...(r?.mine || []), ...(r?.shared || []).filter((x) => x.role === 'edit')];
      const plan = normalisePlan(p?.plan);
      // Only a rhythm needs what went out and what is scheduled.
      const fixed = hasRhythm(plan.cadence) && hiveUser ? await loadFixed(hiveUser).catch(() => []) : [];
      const next = { projects, plan, fixed };
      keepPlan(me, next);
      if (live) setLoaded({ for: me, data: next });
    })().catch(() => {});
    return () => { live = false; };
  }, [active, me, hiveUser]);

  if (!active || !data) return null;
  const { projects, plan, fixed } = data;
  const { today: now, overdue } = dueNow(projects, today);
  let open = [];
  if (!now.length && !overdue.length && hasRhythm(plan.cadence)) {
    const entries = [...projects.map(planEntry).filter(Boolean), ...fixed];
    const week = weekCounts(entries, weekStartOf(today, plan.weekStart));
    const month = monthCounts(entries, Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1);
    open = [
      ...rhythmOf(week, plan.cadence, plan.period, 'week').map((r) => ({ ...r, which: 'week' })),
      ...rhythmOf(month, plan.cadence, plan.period, 'month').map((r) => ({ ...r, which: 'month' })),
    ].filter((r) => r.missing > 0);
  }
  if (!now.length && !overdue.length && !open.length) return null;
  const first = now[0] || overdue.slice().sort((a, b) => a.planDate.localeCompare(b.planDate))[0];
  const title = first ? first.title || t('scripts.untitled') : '';
  const list = open.slice(0, RHYTHM_SHOWN).map((r) => t(r.which === 'month' ? 'plan.rhythm.progressLabelMonth' : 'plan.rhythm.progressLabel', {
    kind: kindName(t, r.kind), have: r.have, goal: r.goal,
  })).join(', ');

  const hide = () => {
    try { localStorage.setItem(HIDDEN_KEY, today); } catch { /* this visit only */ }
    setHidden(true);
  };

  return (
    <section className="new-from-following plan-strip" aria-label={t('plan.strip.aria')}>
      <div className="nff-head">
        <span className="plan-strip__icon" aria-hidden="true"><Icon name={first ? 'calendar_month' : 'event_repeat'} size={20} /></span>
        <p className="nff-summary">
          {now.length === 1 && <Trans i18nKey="plan.strip.today" values={{ title }} components={{ b: <b /> }} />}
          {now.length > 1 && <Trans i18nKey="plan.strip.todayMore" values={{ title, n: now.length - 1 }} components={{ b: <b /> }} />}
          {!now.length && first && (
            <Trans i18nKey="plan.strip.overdue" values={{ title, date: formatDate(parseDay(first.planDate), { day: 'numeric', month: 'long' }) }} components={{ b: <b /> }} />
          )}
          {!first && open.length <= RHYTHM_SHOWN && <Trans i18nKey="plan.strip.rhythm" values={{ list }} components={{ b: <b /> }} />}
          {!first && open.length > RHYTHM_SHOWN && (
            <Trans i18nKey="plan.strip.rhythmMore" values={{ list, n: open.length - RHYTHM_SHOWN }} components={{ b: <b /> }} />
          )}
        </p>
        <button type="button" className="nff-seen" onClick={hide} title={t('plan.strip.hideTitle')} aria-label={t('plan.strip.hideTitle')}>
          <Icon name="visibility_off" size={18} />
          <span className="nff-seen-label">{t('plan.strip.hide')}</span>
        </button>
        <Link to="/plan" className="nff-toggle plan-strip__action">{t('plan.strip.action')}</Link>
      </div>
    </section>
  );
}

// Switched off in Settings (lib/homeReminders.js): nothing at all, and nothing fetched.
export default function PlanTodayStrip() {
  const on = useReminderOn('plan');
  return on ? <PlanTodayCard /> : null;
}
