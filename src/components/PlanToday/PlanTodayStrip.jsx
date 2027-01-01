import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import { useAppStore } from '../../lib/store';
import { useReminderOn } from '../../lib/homeReminders';
import { listScripts, scriptsAccount } from '../../lib/scriptsApi';
import { PLAN_USED_KEY, dayKey, dueNow, parseDay } from '../../lib/contentPlan';
import { formatDate } from '../../i18n';
import { CACHE_MS, cachedPlan, keepPlan } from './planStripCache';
import '../NewFromFollowing/NewFromFollowing.scss';
import './PlanTodayStrip.scss';

/**
 * "On your plan today" on Home (HomeGrouped .home-strips): what the content plan
 * (/plan, lib/contentPlan.js) has for today, or else the oldest planned day that
 * went by without the project being published. Signed in, and only for accounts
 * that have put something on the plan on this device (PLAN_USED_KEY), so nobody
 * else pays for the Scripts list on every Home visit. The list is kept for five
 * minutes. "Hide" keeps it away for the rest of the day; the switch in Settings
 * (lib/homeReminders.js 'plan') for good.
 */
const HIDDEN_KEY = '3speak_plan_strip_hidden'; // the day it was hidden on

const used = () => { try { return localStorage.getItem(PLAN_USED_KEY) === '1'; } catch { return false; } };
const hiddenToday = (today) => { try { return localStorage.getItem(HIDDEN_KEY) === today; } catch { return false; } };

function PlanTodayCard() {
  const { t } = useTranslation();
  const me = useAppStore((s) => (s.authenticated ? scriptsAccount(s.user, s.incubationHandle) : null));
  const today = dayKey(new Date());
  const [loaded, setLoaded] = useState({ for: null, list: null });
  const [hidden, setHidden] = useState(() => hiddenToday(today));
  const active = !!me && used() && !hidden;
  const projects = loaded.for === me ? loaded.list : cachedPlan(me)?.projects || null;

  useEffect(() => {
    if (!active) return undefined;
    const kept = cachedPlan(me);
    if (kept && Date.now() - kept.at < CACHE_MS) return undefined;
    let live = true;
    listScripts(me).then((r) => {
      const list = [...(r?.mine || []), ...(r?.shared || []).filter((p) => p.role === 'edit')];
      keepPlan(me, list);
      if (live) setLoaded({ for: me, list });
    }).catch(() => {});
    return () => { live = false; };
  }, [active, me]);

  if (!active || !projects) return null;
  const { today: now, overdue } = dueNow(projects, today);
  if (!now.length && !overdue.length) return null;
  const first = now[0] || overdue.slice().sort((a, b) => a.planDate.localeCompare(b.planDate))[0];
  const title = first.title || t('scripts.untitled');

  const hide = () => {
    try { localStorage.setItem(HIDDEN_KEY, today); } catch { /* this visit only */ }
    setHidden(true);
  };

  return (
    <section className="new-from-following plan-strip" aria-label={t('plan.strip.aria')}>
      <div className="nff-head">
        <span className="plan-strip__icon" aria-hidden="true"><Icon name="calendar_month" size={20} /></span>
        <p className="nff-summary">
          {now.length === 1 && <Trans i18nKey="plan.strip.today" values={{ title }} components={{ b: <b /> }} />}
          {now.length > 1 && <Trans i18nKey="plan.strip.todayMore" values={{ title, n: now.length - 1 }} components={{ b: <b /> }} />}
          {!now.length && (
            <Trans i18nKey="plan.strip.overdue" values={{ title, date: formatDate(parseDay(first.planDate), { day: 'numeric', month: 'long' }) }} components={{ b: <b /> }} />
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
