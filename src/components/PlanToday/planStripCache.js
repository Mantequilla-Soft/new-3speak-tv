/**
 * What the Home plan strip (PlanTodayStrip) read last: the Scripts projects, the
 * rhythm and the entries already fixed. Kept for a few minutes so Home does not
 * ask again on every visit.
 */
export const CACHE_MS = 5 * 60 * 1000;
let cache = null; // { me, at, data: { projects, plan, fixed } }

/** What was kept for `me`, fresh or not (null when there is nothing for them). */
export const cachedPlan = (me) => (cache && cache.me === me ? cache : null);
export const keepPlan = (me, data) => { cache = { me, at: Date.now(), data }; };
export const resetPlanStripCache = () => { cache = null; };
