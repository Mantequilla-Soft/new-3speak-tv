/**
 * The Scripts list the Home plan strip (PlanTodayStrip) read last, kept for a
 * few minutes so Home does not ask the checker on every visit.
 */
export const CACHE_MS = 5 * 60 * 1000;
let cache = null; // { me, at, projects }

/** The kept list for `me`, fresh or not (null when there is none for them). */
export const cachedPlan = (me) => (cache && cache.me === me ? cache : null);
export const keepPlan = (me, projects) => { cache = { me, at: Date.now(), projects }; };
export const resetPlanStripCache = () => { cache = null; };
