/**
 * Scripts -> the upload flow. "Upload this video" on a script leaves the title,
 * the description (hook and chapter lines) and the tags here; the details step
 * (components/embed-studio/EmbedDetails.jsx) takes them once, into empty fields
 * only. The timeline step then reads the chapter lines from the description as
 * it does for any description. Kept for two hours: a handoff nobody used must
 * not fill a later, unrelated upload.
 */

const KEY = '3speak_scripts_upload';
const MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function saveUploadHandoff({ title = '', description = '', tags = [], projectId = '' } = {}) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ title, description, tags, projectId, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

/** The waiting handoff, removed as it is read; null when there is none (or it is old). */
export function takeUploadHandoff(now = Date.now()) {
  let raw;
  try {
    raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const h = JSON.parse(raw);
    if (!h || typeof h !== 'object' || !(now - Number(h.at) < MAX_AGE_MS)) return null;
    return {
      title: String(h.title || ''),
      description: String(h.description || ''),
      tags: Array.isArray(h.tags) ? h.tags.map(String).filter(Boolean) : [],
      projectId: String(h.projectId || ''),
    };
  } catch {
    return null;
  }
}

/** The script the camera recorder's teleprompter starts with (router state). */
export const recordState = (script) => ({ scriptsTeleprompter: String(script || '').slice(0, 50000) });
export const scriptFromState = (state) => (typeof state?.scriptsTeleprompter === 'string' ? state.scriptsTeleprompter : '');
