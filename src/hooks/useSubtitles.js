import { useState, useEffect, useCallback } from 'react';
import { TRANSLATE_API_URL, CHECKER_URL } from '../utils/config';
import { parseSrt } from '../utils/srtParser';
import { autoCaptionLanguages } from '../utils/editorSubtitles';

const SUBTITLE_LANG_KEY = '3speak-subtitle-lang';
const SUBTITLE_STYLE_KEY = '3speak-subtitle-style';

// Straight to OUR proxy (checker /subtitle-proxy). It asks the IPFS node that
// wrote the subtitle files first and only then the gateways, server-to-server.
// The browser used to try hotipfs-3speak-1.b-cdn.net itself first, but that
// node 500s for every subtitle file it hasn't pinned (all of them, as of
// 2026-10-07) and the proxy tries it anyway, so the direct attempt only added
// seconds to every language switch. (Going to ipfs.3speak.tv directly is no
// option either: it sends `access-control-allow-origin` twice, which browsers
// reject.) A file the proxy can't find anywhere 502s after ~8s, and the
// transcript then says so instead of waiting on.
const PROXY_TIMEOUT_MS = 20000;
const timeoutSignal = (ms) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

async function fetchSrtWithFallback(cid) {
  const res = await fetch(`${CHECKER_URL}/subtitle-proxy/${cid}`, { signal: timeoutSignal(PROXY_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`subtitle-proxy responded ${res.status}`);
  return await res.text();
}

const DEFAULT_STYLE = {
  fontSize: 'medium',
  color: '#ffffff',
  bgOpacity: 0.7,
  fontFamily: 'sans-serif',
  borderWidth: 0,
  borderColor: '#000000',
};

function loadStyle() {
  try {
    const stored = localStorage.getItem(SUBTITLE_STYLE_KEY);
    if (stored) return { ...DEFAULT_STYLE, ...JSON.parse(stored) };
  } catch {}
  return DEFAULT_STYLE;
}

// Module-level caches. Both hold PROMISES, so a hover preview that warms a video
// and the hook that renders it a moment later share one request, not two.
// A failed request is dropped from the cache so the next attempt retries.
const NO_CUES = [];
const languageListCache = {}; // "author/permlink" → Promise<[{ lang, cid }]>
// Cues by the file's CID, not by video: the CID names the file itself, so one
// video's file can never be handed out for another (it was, on a Zap: the hook
// briefly paired the NEW video with the OLD video's language entry).
const subtitleCache = {}; // cid → Promise<cues[]>

/**
 * The language list for a video, or [] when it has no subtitles.
 * Shared with the transcript panel, which needs the same list but must NOT
 * drive the on-video overlay (that follows the viewer's own CC choice).
 */
export function listSubtitleLanguages(author, permlink) {
  if (!author || !permlink || author === 'unknown') return Promise.resolve([]);
  const key = `${author}/${permlink}`;
  if (!languageListCache[key]) {
    languageListCache[key] = fetch(`${TRANSLATE_API_URL}/subtitles/${author}/${permlink}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`subtitles list responded ${res.status}`);
        const data = await res.json();
        return Array.isArray(data) ? data : [];
      })
      .catch(() => {
        delete languageListCache[key];
        return [];
      });
  }
  return languageListCache[key];
}

/**
 * Parsed cues for one language entry ({ lang, cid }), memoised per video+lang.
 * Both the overlay and the transcript read through this, so a viewer who turns
 * captions on after reading the transcript pays no second fetch.
 */
export function loadSubtitleCues(author, permlink, langEntry) {
  if (!langEntry?.cid) return Promise.resolve([]);
  const cacheKey = langEntry.cid;
  if (!subtitleCache[cacheKey]) {
    subtitleCache[cacheKey] = fetchSrtWithFallback(langEntry.cid)
      .then(parseSrt)
      .catch((err) => {
        delete subtitleCache[cacheKey];
        throw err;
      });
  }
  return subtitleCache[cacheKey];
}

export const SUBTITLES_UPDATED_EVENT = '3speak:subtitles-updated';

/**
 * An author just saved corrected captions (lib/captionEdit.js). Put the new file
 * and its lines in both caches, so the transcript and the on-video captions show
 * the corrected text at once instead of the version cached before the edit, and
 * tell any mounted caption overlay to pick it up.
 */
export function publishSubtitleEdit(author, permlink, lang, cid, cues) {
  const key = `${author}/${permlink}`;
  const list = languageListCache[key];
  if (list) {
    languageListCache[key] = list.then((entries) => entries.map((e) => (e.lang === lang ? { ...e, cid } : e)));
  }
  subtitleCache[cid] = Promise.resolve(cues);
  try {
    window.dispatchEvent(new CustomEvent(SUBTITLES_UPDATED_EVENT, { detail: { author, permlink, lang, cues } }));
  } catch { /* no window (SSR) */ }
}

// The viewer's languages from the browser, which follows the device language on
// phones and usually on desktop too. "de-AT" also offers "de", since subtitle
// entries use bare codes.
function browserLanguages() {
  const raw = typeof navigator === 'undefined'
    ? []
    : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  const out = [];
  for (const tag of raw) {
    if (!tag) continue;
    const full = tag.toLowerCase();
    const base = full.split('-')[0];
    if (!out.includes(full)) out.push(full);
    if (!out.includes(base)) out.push(base);
  }
  return out;
}

/**
 * Which subtitle language to show from `available` ([{ lang, cid }]):
 * the viewer's saved CC choice, then their device language, then English.
 * Returns null when none of those exist, unless `anyAsLastResort` is set
 * (the transcript would rather show some language than nothing).
 */
export function pickSubtitleLang(available, { anyAsLastResort = false } = {}) {
  if (!available?.length) return null;
  const has = (lang) => available.some((l) => l.lang.toLowerCase() === lang);
  let stored = null;
  try { stored = localStorage.getItem(SUBTITLE_LANG_KEY); } catch { /* private mode */ }
  if (stored && has(stored.toLowerCase())) return available.find((l) => l.lang.toLowerCase() === stored.toLowerCase()).lang;
  for (const lang of [...browserLanguages(), 'en']) {
    if (has(lang)) return available.find((l) => l.lang.toLowerCase() === lang).lang;
  }
  return anyAsLastResort ? available[0].lang : null;
}

/**
 * Starts fetching the captions a preview of this video would show, so they are
 * ready by the time it plays. Fire-and-forget.
 */
export function prefetchSubtitles(author, permlink) {
  listSubtitleLanguages(author, permlink).then((list) => {
    const lang = pickSubtitleLang(autoCaptionLanguages(list));
    if (lang) loadSubtitleCues(author, permlink, list.find((l) => l.lang === lang)).catch(() => {});
  });
}

export { SUBTITLE_LANG_KEY };

/**
 * Hook for managing subtitle state on a video.
 * @param {string} author - Video author
 * @param {string} permlink - Video permlink
 * @param {object} [opts]
 * @param {boolean} [opts.autoSelect] - show captions even when the viewer never
 *   turned CC on (e.g. the muted hover preview), without saving that as a choice
 */
export default function useSubtitles(author, permlink, { autoSelect = false } = {}) {
  // The language list and the cues remember which video they belong to. On a
  // Zap (Channel Surfing) Watch stays mounted and only author/permlink change:
  // until the reset below lands, the previous video's list and cues must not be
  // read as this video's.
  const videoKey = `${author}/${permlink}`;
  const [langState, setLangState] = useState({ key: null, list: null });
  const [cueState, setCueState] = useState({ key: null, cues: [] });
  const [selectedLang, setSelectedLang] = useState(null);
  const [loading, setLoading] = useState(false);
  const availableLanguages = langState.key === videoKey ? langState.list : null;
  const cues = cueState.key === videoKey ? cueState.cues : NO_CUES;
  const setAvailableLanguages = useCallback((list) => setLangState({ key: videoKey, list }), [videoKey]);
  const setCues = useCallback((list) => setCueState({ key: videoKey, cues: list }), [videoKey]);

  // Fetch available subtitles when author/permlink changes
  useEffect(() => {
    if (!author || !permlink || author === 'unknown') {
      setAvailableLanguages(null);
      setSelectedLang(null);
      setCues([]);
      return;
    }

    let cancelled = false;
    setAvailableLanguages(null);
    setSelectedLang(null);
    setCues([]);

    listSubtitleLanguages(author, permlink).then((data) => {
      if (cancelled) return;
      if (data.length === 0) {
        setAvailableLanguages(null);
        return;
      }
      setAvailableLanguages(data);

      // Captions come on by themselves only for a viewer who turned CC on before
      // (a saved choice exists), or when `autoSelect` is set. The language is
      // their saved one, else their device language, else English.
      // setSelectedLang here does NOT persist a choice. Captions burnt into the
      // picture (`burnedIn`, the shorts editor's) never come on by themselves.
      let stored = null;
      try { stored = localStorage.getItem(SUBTITLE_LANG_KEY); } catch { /* private mode */ }
      if (autoSelect || stored) setSelectedLang(pickSubtitleLang(autoCaptionLanguages(data)));
    });

    return () => { cancelled = true; };
  }, [author, permlink, autoSelect, setAvailableLanguages, setCues]);

  // Fetch + parse SRT when selectedLang changes
  useEffect(() => {
    if (!selectedLang || !availableLanguages) {
      setCues([]);
      return;
    }

    const langEntry = availableLanguages.find(l => l.lang === selectedLang);
    if (!langEntry) {
      setCues([]);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const parsed = await loadSubtitleCues(author, permlink, langEntry);
        if (cancelled) return;
        setCues(parsed);
      } catch (err) {
        console.error('[useSubtitles] Failed to fetch SRT:', err);
        if (!cancelled) setCues([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [selectedLang, availableLanguages, author, permlink, setCues]);

  // The author corrected the captions of this video: show the new lines now.
  useEffect(() => {
    const onEdit = (e) => {
      const d = e.detail || {};
      if (d.author !== author || d.permlink !== permlink || d.lang !== selectedLang) return;
      setCues(d.cues || []);
    };
    window.addEventListener(SUBTITLES_UPDATED_EVENT, onEdit);
    return () => window.removeEventListener(SUBTITLES_UPDATED_EVENT, onEdit);
  }, [author, permlink, selectedLang, setCues]);

  // Language selection handler (persists to localStorage)
  const selectLanguage = useCallback((lang) => {
    setSelectedLang(lang);
    if (lang) {
      localStorage.setItem(SUBTITLE_LANG_KEY, lang);
    } else {
      localStorage.removeItem(SUBTITLE_LANG_KEY);
    }
  }, []);

  // Subtitle style (fontSize, color, bgOpacity)
  const [subtitleStyle, setSubtitleStyle] = useState(loadStyle);

  const updateStyle = useCallback((partial) => {
    setSubtitleStyle(prev => {
      const next = { ...prev, ...partial };
      localStorage.setItem(SUBTITLE_STYLE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return {
    availableLanguages,
    selectedLang,
    selectLanguage,
    cues,
    loading,
    subtitleStyle,
    updateStyle,
  };
}
