// When Home invites people to their yearly recap ("Your year on 3Speak").
//
// The recap itself (/recap) is always there for a signed-in creator; this only
// decides when the Home card for it shows: from December 20 to the end of
// January, UTC. Shipped ahead of time, the card turns up by itself on the 20th.
// preview.3speak.tv shows it early, so it can be looked at before then.

export const RECAP_YEAR = 2026;
export const RECAP_SEASON = {
  from: Date.UTC(2026, 11, 20), // Dec 20, 2026
  until: Date.UTC(2027, 1, 1), // up to the end of Jan 31, 2027
};

const EARLY_HOSTS = new Set(['preview.3speak.tv']);

export function recapSeasonOpen(now = Date.now(), host = typeof window !== 'undefined' ? window.location.hostname : '') {
  if (now >= RECAP_SEASON.until) return false;
  return now >= RECAP_SEASON.from || EARLY_HOSTS.has(host);
}

// "Hide" on the Home card lasts for that recap year: next year's shows again.
const HIDE_KEY = '3speak-recap-card-hidden';

export function recapCardHidden() {
  try {
    return localStorage.getItem(HIDE_KEY) === String(RECAP_YEAR);
  } catch {
    return false;
  }
}

export function hideRecapCard() {
  try {
    localStorage.setItem(HIDE_KEY, String(RECAP_YEAR));
  } catch {
    // Private mode: hidden for this visit only (the card's own state).
  }
}
