/**
 * The 3Speak Pro stats downloads (owner 2026-12-20): the channel's day by day
 * numbers for the picked range, and one video's retention and most replayed
 * curve, as CSV built in the browser from what the stats page already loaded
 * (no new requests). Quoting, the formula guard and the UTF-8 byte-order mark
 * come from lib/csvExport.js; this module only says what goes in.
 *
 * Pure: `t` is the translate function, so the header row is in the reader's
 * language. Each builder resolves { filename, text } (text without the BOM,
 * which downloadCsv adds).
 */
import { toCsv } from './csvExport';

/** A piece of a file name: lowercase letters, digits, dots and dashes only. */
export function fileSafe(s) {
  const out = String(s ?? '').toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80);
  return out || 'x';
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * The channel stats for the range: one row a day, oldest first.
 *
 * @param {object} o
 * @param {Function} o.t
 * @param {string} o.user       the channel
 * @param {number} o.days       7, 28, 90, or 0 for all time
 * @param {string} [o.content]  the content filter ('all', 'videos', 'shorts', ...)
 * @param {Array<{date, views, viewers, watchSeconds}>} o.series  the daily series
 * @param {number[]} [o.followsPerDay]  new followers a day, its last entry today;
 *   lined up with the series from the end (a column only when it covers it)
 */
export function channelStatsCsv({ t, user, days, content = 'all', series, followsPerDay = null }) {
  const rows = Array.isArray(series) ? series : [];
  const follows = Array.isArray(followsPerDay) && followsPerDay.length >= rows.length && rows.length > 0
    ? followsPerDay.slice(followsPerDay.length - rows.length)
    : null;
  const table = rows.map((r, i) => ({
    date: r.date,
    views: num(r.views),
    viewers: num(r.viewers ?? r.views),
    watchSeconds: num(r.watchSeconds),
    follows: follows ? num(follows[i]) : null,
  }));
  const columns = [
    { key: 'date', label: t('creator.export.cols.date') },
    { key: 'views', label: t('stats.metrics.views') },
    { key: 'viewers', label: t('stats.video.uniqueViewers') },
    { key: 'watchSeconds', label: t('creator.export.cols.watchSeconds') },
    ...(follows ? [{ key: 'follows', label: t('stats.csv.newFollowers') }] : []),
  ];
  const range = days > 0 ? `${days}d` : 'all';
  const filter = content && content !== 'all' ? `-${fileSafe(content)}` : '';
  return { filename: `3speak-stats-${fileSafe(user)}-${range}${filter}.csv`, text: toCsv(table, columns) };
}

/**
 * One video's curves (the /creator-stats/video answer): a row per point of
 * the retention curve, with the moment it is at and the most replayed value
 * for that moment (the replay buckets may be fewer or more: read by position).
 *
 * @param {object} o
 * @param {Function} o.t
 * @param {string} o.permlink
 * @param {{ duration, retention: number[], replay?: { normalized: number[] } }} o.data
 */
export function videoStatsCsv({ t, permlink, data }) {
  const retention = Array.isArray(data?.retention) ? data.retention : [];
  const replay = Array.isArray(data?.replay?.normalized) ? data.replay.normalized : [];
  const duration = num(data?.duration);
  const n = retention.length;
  const rows = retention.map((pct, i) => {
    const at = n > 0 ? i / n : 0;
    return {
      position: Math.round(at * 1000) / 10,
      seconds: Math.round(at * duration * 10) / 10,
      retention: num(pct),
      replay: replay.length ? num(replay[Math.min(replay.length - 1, Math.floor(at * replay.length))]) : '',
    };
  });
  const columns = [
    { key: 'position', label: t('stats.csv.position') },
    { key: 'seconds', label: t('stats.csv.seconds') },
    { key: 'retention', label: t('stats.csv.retention') },
    { key: 'replay', label: t('stats.csv.replay') },
  ];
  return { filename: `3speak-video-stats-${fileSafe(permlink)}.csv`, text: toCsv(rows, columns) };
}
