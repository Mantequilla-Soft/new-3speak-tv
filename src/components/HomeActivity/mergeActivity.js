// How far back the All tab goes for recordings and groups (community posts are
// asked for 72 hours too, playlists 24; moments and quotes are rare: 30 days).
const RECENT_MS = 72 * 60 * 60 * 1000;
export const ALL_ROWS = 40;

// Hive dates come without a zone and are UTC.
const timeOf = (d) => new Date(d && !/Z$|[+-]\d{2}:\d{2}$/.test(String(d)) ? `${d}Z` : d || 0).getTime() || 0;

/**
 * The activity panel's All tab: every other tab's rows ({ kind, key, who, at, data }),
 * newest first, whoever is live now on top. A quote card is a community post too:
 * it shows once, as the quote.
 */
export function mergeActivity({ live = [], community = [], moments = [], quotes = [], vods = [], groups = [] }, now = Date.now()) {
  const quoted = new Set(quotes.map((q) => `${q.who}/${q.data.permlink}`));
  const recent = (r) => now - timeOf(r.at) < RECENT_MS;
  const rest = [
    ...community.filter((r) => r.kind !== 'snap' || !quoted.has(`${r.who}/${r.data.permlink}`)),
    ...moments,
    ...quotes,
    ...vods.filter(recent),
    ...groups.filter(recent),
  ].sort((a, b) => timeOf(b.at) - timeOf(a.at));
  return [...live, ...rest].slice(0, ALL_ROWS);
}
