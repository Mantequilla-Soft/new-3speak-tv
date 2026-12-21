// The Scripts guide (/scripts) and the project tour (/scripts/:id): what each
// remembers in this browser, and what the tour's steps point at.

// Signed in, the guide opens by itself until "Got it" (or the tour) was used.
const GUIDE_SEEN_KEY = '3speak_scripts_guide_seen';
// The tour opens by itself once (the first project opened).
const TOUR_SEEN_KEY = '3speak_scripts_tour_seen';

const seen = (key) => {
  try { return localStorage.getItem(key) === '1'; } catch { return true; } // no storage: don't nag
};
const mark = (key) => {
  try { localStorage.setItem(key, '1'); } catch { /* private mode */ }
};
export const guideSeen = () => seen(GUIDE_SEEN_KEY);
export const markGuideSeen = () => mark(GUIDE_SEEN_KEY);
export const tourSeen = () => seen(TOUR_SEEN_KEY);
export const markTourSeen = () => mark(TOUR_SEEN_KEY);

// What each step points at (ScriptProject marks them with data-tour). The tab
// steps open their tab and ring the tab and its panel.
const TAB_RING = ['.scripts-tabs [aria-selected="true"]', '[data-tour="panel"]'];
export const TOUR_STEPS = [
  { key: 'intro', ring: ['[data-tour="intro"]'] },
  { key: 'idea', tab: 'idea', ring: TAB_RING },
  { key: 'script', tab: 'script', ring: TAB_RING },
  { key: 'shots', tab: 'shots', ring: TAB_RING },
  { key: 'storyboard', tab: 'storyboard', ring: TAB_RING },
  { key: 'mood', tab: 'mood', ring: TAB_RING },
  { key: 'share', ring: ['[data-tour="share"]'] },
  { key: 'film', ring: ['[data-tour="film"]'] },
];
