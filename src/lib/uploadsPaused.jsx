import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { UPLOADS_PAUSED } from '../utils/config';
import { useSupportBlock } from './supportBlockStore';

// Every upload paused at once (VITE_UPLOADS_PAUSED=true): when the image or audio
// servers are down, an upload would publish without its thumbnail or fail half
// way (owner 2026-11-24). Each way into an upload asks blockIfUploadsPaused()
// first; the popup says so and points to Discord for updates.
//
// 🛠️ Planned maintenance (owner 2026-12-19): the same stop as a RUNTIME switch, so
// it goes on and off without a rebuild. Ops put /maintenance.json on the live
// site ({"uploadsPaused": true}, served uncached and outside the build output so a
// deploy never flips it) and
// every way into an upload asks for it first (blockIfUploadsPausedNow, the entry
// routes, and the embed upload itself). Fails OPEN: no file, anything but that
// JSON, a network error or no answer within 2 s all mean "not paused".
// The same switch also pauses everything else the Create menu starts (owner
// 2026-12-19): going live (/openpods), Community snaps, playlists, the challenge
// (blockIfMaintenance, maintenanceRoute). What already runs is left alone.

const MAINTENANCE_URL = '/maintenance.json';
const MAINTENANCE_TIMEOUT_MS = 2000;
// One answer serves the click and the page or popup it opens a moment later.
const MAINTENANCE_FRESH_MS = 3000;

let lastAnswer = { paused: false, at: 0 };
let inflight = null;

async function fetchMaintenancePause() {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), MAINTENANCE_TIMEOUT_MS);
  try {
    const res = await Promise.race([
      fetch(`${MAINTENANCE_URL}?t=${Date.now()}`, { cache: 'no-store', signal: controller?.signal }),
      new Promise((resolve) => { setTimeout(() => resolve(null), MAINTENANCE_TIMEOUT_MS + 100); }),
    ]);
    if (!res || !res.ok) return false;
    const data = JSON.parse(await res.text());
    return data?.uploadsPaused === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Are uploads paused for maintenance right now? Never rejects; false when unsure. */
export function uploadsPausedForMaintenance() {
  if (Date.now() - lastAnswer.at < MAINTENANCE_FRESH_MS) return Promise.resolve(lastAnswer.paused);
  if (!inflight) {
    inflight = fetchMaintenancePause()
      .then((paused) => {
        lastAnswer = { paused, at: Date.now() };
        return paused;
      })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/** Test hook: forget the last answer. */
export function resetMaintenancePause() {
  lastAnswer = { paused: false, at: 0 };
  inflight = null;
}

/** True (and the popup shown) when uploads are paused: the caller stops there. */
export function blockIfUploadsPaused() {
  if (!UPLOADS_PAUSED) return false;
  useSupportBlock.getState().showSupportBlock('paused');
  return true;
}

/**
 * The maintenance switch alone, for creating things that are not uploads (a
 * stream, a snap, a playlist). Resolves true (and shows the popup) when the
 * caller must stop.
 */
export async function blockIfMaintenance() {
  if (!(await uploadsPausedForMaintenance())) return false;
  useSupportBlock.getState().showSupportBlock('maintenance');
  return true;
}

/**
 * The same, plus the runtime maintenance switch. Resolves true (and shows the
 * popup) when the caller must stop.
 */
export async function blockIfUploadsPausedNow() {
  if (blockIfUploadsPaused()) return true;
  if (!(await uploadsPausedForMaintenance())) return false;
  useSupportBlock.getState().showSupportBlock('maintenance');
  return true;
}

/** An upload page opened by its URL while uploads are paused: the popup, then Home. */
function UploadsPausedRedirect() {
  useEffect(() => { blockIfUploadsPaused(); }, []);
  return <Navigate to="/" replace />;
}

/**
 * The first page of an upload: asks the maintenance switch before it shows
 * anything (nothing on screen for the few ms that takes, at most 2 s).
 */
function MaintenanceGate({ children, check = blockIfUploadsPausedNow }) {
  const [state, setState] = useState('checking');
  useEffect(() => {
    let alive = true;
    check().then((stop) => { if (alive) setState(stop ? 'paused' : 'open'); });
    return () => { alive = false; };
  }, []);
  if (state === 'paused') return <Navigate to="/" replace />;
  return state === 'open' ? children : null;
}

/** The route element, or the redirect while uploads are paused. */
export const uploadRoute = (element) => (UPLOADS_PAUSED ? <UploadsPausedRedirect /> : element);

/**
 * For the pages an upload STARTS on (the picker, the recorder, the import): also
 * asks the maintenance switch. The later steps keep uploadRoute, so an upload that
 * was already running when the switch went on can still be finished.
 */
export const uploadEntryRoute = (element) => (UPLOADS_PAUSED ? <UploadsPausedRedirect /> : <MaintenanceGate>{element}</MaintenanceGate>);

/**
 * A page that starts something new but is not an upload (the go-live form):
 * the maintenance switch alone. A stream already running is not on this page
 * (the studio is /openpods/<room>), so it keeps running.
 */
export const maintenanceRoute = (element) => <MaintenanceGate check={blockIfMaintenance}>{element}</MaintenanceGate>;
