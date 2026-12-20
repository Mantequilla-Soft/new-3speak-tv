// Picks which embed-upload server to use for a given upload, when more than one
// is configured (VITE_EMBED_UPLOAD_URLS). Goal: send the upload to the FASTEST
// server for this person, and to a slower one only when the fast ones are full
// (owner 2026-12-20).
//
// Why speed, not load: the uploader sends 4 MB pieces and waits for each one to
// be confirmed, so every piece costs one round trip. From Jakarta the Singapore
// host answers in ~13 ms and the Helsinki hosts in ~260 ms; a random pick among
// equally idle hosts sent most Asian uploads to Helsinki.
//
// We GET each host's /health and read OPTIONAL fields if the server exposes them:
//   - acceptingUploads (bool) — false = the host refuses new uploads (low disk): FULL
//   - freeDiskPct (0..100)    — under FULL_DISK_PCT also counts as FULL
//   - activeUploads (number)  — BUSY_AT or more counts as busy, and among equally
//                               fast hosts the fewest wins
// Speed is the time of a second /health request over the connection the first
// one opened, so DNS and the TLS handshake do not count, and a host the browser
// already had a connection to does not look nearer than it is.
// The pick NEVER blocks an upload: any failure falls back to the default host.

import { EMBED_UPLOAD_HOSTS, EMBED_UPLOAD_FALLBACK_HOSTS, EMBED_API_URL } from './config';

const PROBE_TIMEOUT_MS = 2500;
const FULL_DISK_PCT = 3; // treat a host with <3% free disk as full
// A host already receiving this many uploads is passed over for the next fastest
// one, unless every host is that busy. Sized for the smallest pipe: the Singapore
// host took ~150-180 Mbit/s in all (measured 2026-12-20), so a 4th uploader there
// would share it with three others at typical 30-50 Mbit/s uplinks. The Helsinki
// hosts take several Gbit/s, where their own twin is equally fast anyway.
const BUSY_AT = 4;
// Hosts this close to the fastest one count as equally fast, so two servers in
// the same data centre (embed2 and embed-okinoko) still share the load. Real
// differences between regions are hundreds of ms.
const SAME_SPEED_FACTOR = 1.25;
const SAME_SPEED_MS = 40;

/** Configured base hosts (no trailing slash / /uploads), or the single default. */
export function getEmbedHosts() {
  const base = (EMBED_API_URL || '').replace(/\/+$/, '');
  return EMBED_UPLOAD_HOSTS.length ? EMBED_UPLOAD_HOSTS : [base].filter(Boolean);
}

function uploadUrlFor(base) {
  return `${base.replace(/\/+$/, '')}/uploads`;
}

/** One timed GET of /health: { res, ms }, or null when it failed or timed out. */
async function timedHealth(base) {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/health`, { signal: controller.signal, cache: 'no-store' });
    return { res, ms: performance.now() - started };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function probe(base) {
  const first = await timedHealth(base);
  if (!first || !first.res.ok) return { base, ok: false };
  let body = {};
  try { body = await first.res.json(); } catch { /* health may not be JSON */ }
  const activeUploads = Number.isFinite(body.activeUploads) ? body.activeUploads : null;
  const freeDiskPct = Number.isFinite(body.freeDiskPct) ? body.freeDiskPct : null;
  const full = body.acceptingUploads === false || (freeDiskPct != null && freeDiskPct < FULL_DISK_PCT);
  if (full) return { base, ok: false, full: true };
  const second = await timedHealth(base);
  const latency = second && second.res.ok ? second.ms : first.ms;
  return { base, ok: true, latency, activeUploads, freeDiskPct };
}

// Among reachable hosts that are not full, and not busy unless all of them are:
// the fastest, together with every host about as fast (see SAME_SPEED_*). Within
// that group the fewest active uploads wins (a host that reports no load takes
// part too), then a random pick, so equally fast, equally idle hosts share the
// uploads. Returns the chosen base, or null when nothing usable answered.
function chooseFromResults(results) {
  if (!results.length) return null;
  const notBusy = results.filter((r) => r.activeUploads == null || r.activeUploads < BUSY_AT);
  const candidates = notBusy.length ? notBusy : results;
  const fastest = Math.min(...candidates.map((r) => r.latency));
  let pool = candidates.filter((r) => r.latency <= fastest * SAME_SPEED_FACTOR + SAME_SPEED_MS);
  const reporters = pool.filter((r) => r.activeUploads != null);
  if (reporters.length) {
    const min = Math.min(...reporters.map((r) => r.activeUploads));
    pool = pool.filter((r) => r.activeUploads == null || r.activeUploads === min);
  }
  return pool[Math.floor(Math.random() * pool.length)].base;
}

async function probeAndChoose(hosts) {
  if (!hosts || !hosts.length) return null;
  const results = (await Promise.all(hosts.map(probe))).filter((r) => r.ok);
  return chooseFromResults(results);
}

/**
 * Choose an embed endpoint. Returns { base, uploadUrl }.
 * Tiered: the fastest PRIMARY host that is not full (see chooseFromResults); only
 * drop to the FALLBACK tier (slow legacy hosts) when NO primary is usable. Never
 * blocks: any failure → first configured.
 */
export async function pickEmbedEndpoint() {
  const primary = getEmbedHosts();
  const fallbackHosts = EMBED_UPLOAD_FALLBACK_HOSTS || [];
  const ultimate = primary[0] || fallbackHosts[0] || (EMBED_API_URL || '').replace(/\/+$/, '');

  // Fast path: a single primary and no fallback tier → nothing to choose/probe.
  if (primary.length <= 1 && !fallbackHosts.length) {
    return { base: ultimate, uploadUrl: uploadUrlFor(ultimate) };
  }

  let chosen = await probeAndChoose(primary);          // fast tier first
  if (!chosen) chosen = await probeAndChoose(fallbackHosts); // only if no primary is up
  const base = chosen || ultimate;
  return { base, uploadUrl: uploadUrlFor(base) };
}
