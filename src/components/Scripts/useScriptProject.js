import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../../lib/scriptsApi';
import { PARTS, partBody } from '../../lib/scriptsModel';

/**
 * One Scripts project, edited by several people at once (no live merge: each
 * part saves whole, with the rev it was loaded at).
 *
 * - The script, the shot list and the storyboard each save 1.2 s after their
 *   last edit (PUT with `rev`); the title, stage, kind, colour and idea fields
 *   0.8 s after theirs (PATCH with the changed fields only).
 * - 409 stale: someone saved that part since we loaded it. Nothing is lost:
 *   `conflict` holds their copy until the person picks Load theirs or Keep mine.
 * - No answer (offline, a 5xx): saved again after 3, 10, 30 s, then every 30 s.
 * - Every 15 s while the tab is visible, a ping says where we are and answers
 *   the revs: a part someone else changed is loaded again when we have no
 *   unsaved edits in it; `here` lists who else has the project open.
 */

const SAVE_DELAY_MS = 1200;
const META_DELAY_MS = 800;
const PING_MS = 15000;
const RETRY_MS = [3000, 10000, 30000];
const META_FIELDS = ['title', 'stage', 'kind', 'color', 'idea', 'video', 'metaRev'];

export const SAVE = { saved: 'saved', saving: 'saving', retrying: 'retrying', failed: 'failed', conflict: 'conflict' };

function mergeIdea(prev = {}, patch = {}) {
  return { ...prev, ...patch };
}

export default function useScriptProject(user, id, { part: activePart = '', pingMs = PING_MS } = {}) {
  const [project, setProject] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [status, setStatus] = useState(SAVE.saved);
  const [saveError, setSaveError] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [here, setHere] = useState([]);
  const [commentsRev, setCommentsRev] = useState(0);

  const ref = useRef(null); // the newest project, for callbacks
  const edits = useRef({ script: 0, shots: 0, frames: 0, mood: 0, meta: 0 }); // edit counters
  const saved = useRef({ script: 0, shots: 0, frames: 0, mood: 0, meta: 0 }); // counter the server has
  const inflight = useRef({});
  const timers = useRef({});
  const tries = useRef({});
  const failed = useRef({});
  const pendingMeta = useRef(null);
  const conflictRef = useRef(null);
  const lastComments = useRef(null);
  const alive = useRef(true);
  const partRef = useRef(activePart);
  partRef.current = activePart;

  // The ref is the newest project at once (a state updater would only run at
  // the next render): Keep mine saves straight after taking their rev.
  const commit = useCallback((fn) => {
    const next = fn(ref.current);
    ref.current = next;
    setProject(next);
  }, []);

  const recompute = useCallback(() => {
    if (!alive.current) return;
    const keys = [...PARTS, 'meta'];
    if (conflictRef.current) setStatus(SAVE.conflict);
    else if (keys.some((k) => failed.current[k] === 'hard')) setStatus(SAVE.failed);
    else if (keys.some((k) => inflight.current[k])) setStatus(SAVE.saving);
    else if (keys.some((k) => failed.current[k])) setStatus(SAVE.retrying);
    else if (keys.some((k) => edits.current[k] !== saved.current[k])) setStatus(SAVE.saving);
    else setStatus(SAVE.saved);
  }, []);

  // `interactive`: the person asked (Confirm it is you), so a wallet may sign in once.
  // True when the project loaded.
  const load = useCallback(async ({ interactive = false } = {}) => {
    if (!user || !id) return false;
    try {
      const p = await api.getScript(user, id, { interactive });
      if (!alive.current) return false;
      ref.current = p;
      setProject(p);
      setLoadError(null);
      return true;
    } catch (e) {
      if (alive.current) setLoadError(e);
      return false;
    }
  }, [user, id]);

  useEffect(() => {
    alive.current = true;
    setProject(null);
    ref.current = null;
    load();
    return () => { alive.current = false; };
  }, [load]);

  // ---- saving a part ------------------------------------------------------
  const savePart = useCallback(async function savePartNow(part) {
    clearTimeout(timers.current[part]);
    if (!ref.current || inflight.current[part] || conflictRef.current?.part === part) return;
    const seq = edits.current[part];
    if (seq === saved.current[part]) return;
    inflight.current[part] = true;
    recompute();
    const body = partBody(ref.current, part);
    try {
      const r = await api.putPart(user, id, part, body);
      saved.current[part] = seq;
      tries.current[part] = 0;
      failed.current[part] = null;
      setSaveError(null);
      commit((p) => (p ? { ...p, [part]: { ...p[part], rev: r.rev, updatedAt: r.updatedAt, updatedBy: r.updatedBy } } : p));
    } catch (e) {
      if (e.code === 'stale') {
        conflictRef.current = { part, current: e.current || null };
        setConflict(conflictRef.current);
      } else if (['invalid', 'limit', 'forbidden', 'not_found'].includes(e.code)) {
        // Saving again would only be refused again.
        failed.current[part] = 'hard';
        setSaveError(e);
      } else {
        failed.current[part] = 'soft';
        const n = tries.current[part] || 0;
        tries.current[part] = n + 1;
        timers.current[part] = setTimeout(() => savePartNow(part), RETRY_MS[Math.min(n, RETRY_MS.length - 1)]);
      }
    } finally {
      inflight.current[part] = false;
      // Edits made while this save was on its way go next.
      if (alive.current && !conflictRef.current && !failed.current[part] && edits.current[part] !== saved.current[part]) {
        timers.current[part] = setTimeout(() => savePartNow(part), 300);
      }
      recompute();
    }
  }, [user, id, commit, recompute]);

  const schedule = useCallback((part, ms) => {
    clearTimeout(timers.current[part]);
    timers.current[part] = setTimeout(() => savePart(part), ms);
  }, [savePart]);

  /** Change a part: `fn(part)` returns the fields that change (e.g. { blocks }). */
  const editPart = useCallback((part, fn) => {
    commit((p) => (p ? { ...p, [part]: { ...p[part], ...fn(p[part] || {}) } } : p));
    edits.current[part] += 1;
    if (failed.current[part] === 'hard') failed.current[part] = null;
    recompute();
    schedule(part, SAVE_DELAY_MS);
  }, [commit, recompute, schedule]);

  // ---- saving the meta fields ---------------------------------------------
  const saveMeta = useCallback(async function saveMetaNow() {
    clearTimeout(timers.current.meta);
    if (inflight.current.meta || !pendingMeta.current) return;
    const patch = pendingMeta.current;
    pendingMeta.current = null;
    const seq = edits.current.meta;
    inflight.current.meta = true;
    recompute();
    try {
      const p = await api.patchScript(user, id, patch);
      saved.current.meta = seq;
      tries.current.meta = 0;
      failed.current.meta = null;
      setSaveError(null);
      commit((cur) => {
        if (!cur) return cur;
        // Newer local meta edits win over what came back; the rest is the server's.
        const clean = edits.current.meta === seq;
        const next = { ...cur, metaRev: p.metaRev, collaborators: p.collaborators || cur.collaborators, updatedAt: p.updatedAt };
        if (clean) for (const k of META_FIELDS) if (p[k] !== undefined) next[k] = p[k];
        return next;
      });
    } catch (e) {
      // Put the fields back so the next try sends them (with anything newer on top).
      pendingMeta.current = { ...patch, ...(pendingMeta.current || {}), idea: mergeIdea(patch.idea, pendingMeta.current?.idea) };
      if (!pendingMeta.current.idea || !Object.keys(pendingMeta.current.idea).length) delete pendingMeta.current.idea;
      if (['invalid', 'limit', 'forbidden', 'not_found'].includes(e.code)) {
        failed.current.meta = 'hard';
        pendingMeta.current = null;
        setSaveError(e);
      } else {
        failed.current.meta = 'soft';
        const n = tries.current.meta || 0;
        tries.current.meta = n + 1;
        timers.current.meta = setTimeout(() => saveMetaNow(), RETRY_MS[Math.min(n, RETRY_MS.length - 1)]);
      }
    } finally {
      inflight.current.meta = false;
      if (alive.current && pendingMeta.current && !failed.current.meta) timers.current.meta = setTimeout(() => saveMetaNow(), 300);
      recompute();
    }
  }, [user, id, commit, recompute]);

  /** Change meta fields: { title } / { stage } / { idea: { hook } } ... */
  const editMeta = useCallback((patch) => {
    commit((p) => {
      if (!p) return p;
      const next = { ...p, ...patch };
      if (patch.idea) next.idea = mergeIdea(p.idea, patch.idea);
      return next;
    });
    const prev = pendingMeta.current || {};
    pendingMeta.current = { ...prev, ...patch };
    if (patch.idea || prev.idea) pendingMeta.current.idea = mergeIdea(prev.idea, patch.idea);
    edits.current.meta += 1;
    if (failed.current.meta === 'hard') failed.current.meta = null;
    recompute();
    clearTimeout(timers.current.meta);
    timers.current.meta = setTimeout(() => saveMeta(), META_DELAY_MS);
  }, [commit, recompute, saveMeta]);

  /** Save everything waiting, now (leaving the page, hiding the tab). */
  const flush = useCallback(() => {
    for (const part of PARTS) if (edits.current[part] !== saved.current[part]) savePart(part);
    if (pendingMeta.current) saveMeta();
  }, [savePart, saveMeta]);

  // ---- someone else saved the same part -----------------------------------
  const loadTheirs = useCallback(() => {
    const c = conflictRef.current;
    if (!c) return;
    conflictRef.current = null;
    setConflict(null);
    saved.current[c.part] = edits.current[c.part];
    if (c.current) commit((p) => (p ? { ...p, [c.part]: { ...p[c.part], ...c.current } } : p));
    else load();
    recompute();
  }, [commit, load, recompute]);

  const keepMine = useCallback(() => {
    const c = conflictRef.current;
    if (!c) return;
    conflictRef.current = null;
    setConflict(null);
    if (c.current) commit((p) => (p ? { ...p, [c.part]: { ...p[c.part], rev: c.current.rev } } : p));
    savePart(c.part);
  }, [commit, savePart]);

  // ---- who is here, and what changed --------------------------------------
  const ping = useCallback(async () => {
    if (!ref.current || !user || !id) return;
    let r;
    try {
      // A checker without the mood board would refuse it as a part: say "idea" there.
      const part = partRef.current === 'mood' && !ref.current.mood ? 'idea' : partRef.current;
      r = await api.pingScript(user, id, part || '');
    } catch {
      return;
    }
    if (!alive.current || !r) return;
    setHere(Array.isArray(r.here) ? r.here : []);
    if (lastComments.current !== null && r.comments !== lastComments.current) setCommentsRev((n) => n + 1);
    lastComments.current = r.comments;
    const cur = ref.current;
    const cleanPart = (part) => edits.current[part] === saved.current[part] && !inflight.current[part];
    const stalePart = PARTS.some((part) => Number(r[part]) > Number(cur[part]?.rev || 0) && cleanPart(part));
    const metaClean = edits.current.meta === saved.current.meta && !inflight.current.meta && !pendingMeta.current;
    const staleMeta = Number(r.metaRev) > Number(cur.metaRev || 0) && metaClean;
    if (!stalePart && !staleMeta) return;
    let fresh;
    try {
      fresh = await api.getScript(user, id);
    } catch {
      return;
    }
    if (!alive.current) return;
    commit((p) => {
      if (!p) return fresh;
      const next = { ...p, role: fresh.role, collaborators: fresh.collaborators, updatedAt: fresh.updatedAt };
      for (const part of PARTS) {
        if (cleanPart(part) && Number(fresh[part]?.rev) >= Number(p[part]?.rev || 0)) next[part] = fresh[part];
      }
      if (edits.current.meta === saved.current.meta && !pendingMeta.current) {
        for (const k of META_FIELDS) if (fresh[k] !== undefined) next[k] = fresh[k];
      }
      return next;
    });
  }, [user, id, commit]);

  useEffect(() => {
    if (!project?.id) return undefined;
    const tick = () => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') ping(); };
    tick();
    const t = setInterval(tick, pingMs);
    return () => clearInterval(t);
    // Once per project: the ping reads the newest state through refs.
  }, [project?.id, ping, pingMs]);

  // Hidden tab or leaving: save now; a close with unsaved work asks first.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    const onUnload = (e) => {
      const keys = [...PARTS, 'meta'];
      if (keys.some((k) => edits.current[k] !== saved.current[k] || inflight.current[k])) {
        flush();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [flush]);

  // Unmount (another page): send what is waiting, and stop the timers.
  useEffect(() => () => {
    const pending = timers.current;
    for (const k of Object.keys(pending)) clearTimeout(pending[k]);
    for (const part of PARTS) if (edits.current[part] !== saved.current[part] && !inflight.current[part] && !conflictRef.current) {
      api.putPart(user, id, part, partBody(ref.current || {}, part)).catch(() => undefined);
    }
    if (pendingMeta.current) api.patchScript(user, id, pendingMeta.current).catch(() => undefined);
  }, [user, id]);

  /** Put the whole project as returned by the server (after collaborators change). */
  const setFromServer = useCallback((fields) => commit((p) => (p ? { ...p, ...fields } : p)), [commit]);

  return {
    project, loadError, reload: load,
    status, saveError, conflict, here, commentsRev,
    editPart, editMeta, flush, loadTheirs, keepMine, ping, setFromServer,
  };
}
