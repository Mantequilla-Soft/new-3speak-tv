/**
 * Free pictures for the Scripts mood board: Wikimedia Commons, asked straight
 * from the browser (it answers any site, no key). Every picture file there has
 * a free licence.
 *
 * A result carries what a credit needs: title, creator, licence and the page
 * it came from. Commons is sometimes too busy: one more try after 1.5 s, then
 * the error says `busy`.
 */

export const PAGE_SIZE = 30;

const COMMONS = 'https://commons.wikimedia.org/w/api.php';
// Commons serves only its standard widths (120, 250, 330, 500, 960, 1280, 1920).
const THUMB_W = 500;
const BIG_W = 960;
const RETRY_MS = 1500;
// Wikimedia asks browser apps to name themselves this way (a User-Agent can't be set).
const COMMONS_HEADERS = { 'Api-User-Agent': '3Speak Scripts mood board (https://3speak.tv)' };
const MAX = { title: 200, credit: 200, license: 80 };

export class ImageSearchError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ImageSearchError';
    this.code = code; // busy | failed
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#039': "'" };
/** HTML from Commons' file pages as plain text: tags out, entities in, one line. */
export function plainText(html, max = MAX.credit) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?[a-z0-9]+);/gi, (m, e) => {
      const k = e.toLowerCase();
      if (ENTITIES[k] !== undefined) return ENTITIES[k];
      if (/^#\d+$/.test(k)) return String.fromCodePoint(Number(k.slice(1)));
      if (/^#x[0-9a-f]+$/.test(k)) return String.fromCodePoint(parseInt(k.slice(2), 16));
      return m;
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** "Unknown author Unknown author" (Commons' templates say some names twice) -> once. */
export function once(s) {
  const w = String(s || '').split(' ');
  if (w.length % 2 === 0 && w.length > 1) {
    const half = w.length / 2;
    if (w.slice(0, half).join(' ') === w.slice(half).join(' ')) return w.slice(0, half).join(' ');
  }
  return String(s || '');
}

const https = (u) => String(u || '').replace(/^http:\/\//i, 'https://');

/**
 * A Commons file URL as we keep it: https, no tracking query (Commons adds
 * ?utm_...), on upload.wikimedia.org (Commons also hands out the same files on
 * thumb.wikimedia.org; the checker takes upload.wikimedia.org).
 */
export function commonsFileUrl(u) {
  const s = https(u).replace(/[?#].*$/, '');
  return s.replace(/^https:\/\/thumb\.wikimedia\.org\//i, 'https://upload.wikimedia.org/');
}
const WEB_IMAGE = /\.(jpe?g|png|gif|webp)$/i;

/** "File:Rain on the street (1950).jpg" -> "Rain on the street (1950)" */
const fileTitle = (t) => String(t || '').replace(/^File:/, '').replace(/\.[a-z0-9]{2,5}$/i, '');

/** The 960 px copy of a Commons thumbnail URL, or '' when it has no width in it. */
export function commonsSized(thumb, w = BIG_W) {
  const next = String(thumb || '').replace(/\/((?:lossy-|lossless-)?(?:page\d+-)?)\d+px-([^/]+)$/, `/$1${w}px-$2`);
  return next !== thumb ? next : '';
}

/** One page of a Commons `generator=search` answer -> results, sorted as Commons ranked them. */
export function parseCommons(json) {
  if (json?.error) {
    const busy = /too-busy|ratelimited|maxlag/i.test(json.error.code || '');
    throw new ImageSearchError(busy ? 'busy' : 'failed', json.error.info);
  }
  const pages = Object.values(json?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const items = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl) continue;
    const m = ii.extmetadata || {};
    const meta = (k, max) => plainText(m[k]?.value, max);
    const thumb = commonsFileUrl(ii.thumburl);
    let image = thumb;
    if (ii.width > BIG_W) image = commonsSized(thumb) || thumb;
    else if (ii.width > THUMB_W && WEB_IMAGE.test(commonsFileUrl(ii.url))) image = commonsFileUrl(ii.url);
    const licenseUrl = https(meta('LicenseUrl', 500));
    items.push({
      key: `commons:${p.pageid}`,
      provider: 'commons',
      thumb,
      image,
      w: ii.width || 0,
      h: ii.height || 0,
      title: meta('ObjectName', MAX.title) || fileTitle(p.title).slice(0, MAX.title),
      credit: once(meta('Artist') || meta('Credit')),
      license: meta('LicenseShortName', MAX.license),
      licenseUrl: /^https:\/\//.test(licenseUrl) ? licenseUrl : '',
      page: commonsFileUrl(ii.descriptionurl) || `https://commons.wikimedia.org/wiki/${encodeURIComponent(String(p.title || '').replace(/ /g, '_'))}`,
    });
  }
  const next = json?.continue?.gsroffset;
  return { items, next: Number.isFinite(next) ? next : null };
}

const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, { fetchFn, sleep, signal, headers }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res;
    try {
      res = await fetchFn(url, headers ? { signal, headers } : { signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      if (attempt === 0) { await sleep(RETRY_MS); continue; }
      throw new ImageSearchError('failed', e?.message);
    }
    if (res.status === 429 || res.status === 503) {
      if (attempt === 0) { await sleep(RETRY_MS); continue; }
      throw new ImageSearchError('busy');
    }
    if (!res.ok) throw new ImageSearchError('failed', `HTTP ${res.status}`);
    const json = await res.json();
    if (json?.error && /too-busy|ratelimited|maxlag/i.test(json.error.code || '') && attempt === 0) {
      await sleep(RETRY_MS);
      continue;
    }
    return json;
  }
  throw new ImageSearchError('busy');
}

function commonsUrl(search, offset) {
  const p = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: search,
    gsrnamespace: '6',
    gsrlimit: String(PAGE_SIZE),
    gsroffset: String(offset || 0),
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: String(THUMB_W),
    iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|ObjectName|Credit',
  });
  return `${COMMONS}?${p}`;
}

// Words only: Commons' search syntax (deepcat:, filetype: ...) stays ours.
const cleanQuery = (q) => String(q || '').replace(/[":]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

/**
 * One page of results. `cursor` is what the last page's `next` was (null for
 * the first page). -> { items, next } where next is null on the last page.
 */
export async function searchImages(q, cursor = null, { fetchFn = globalThis.fetch?.bind(globalThis), sleep = sleepDefault, signal } = {}) {
  const words = cleanQuery(q);
  if (!words) return { items: [], next: null };
  const search = `${words} filetype:bitmap filew:>499`;
  return parseCommons(await getJson(commonsUrl(search, Number(cursor) || 0), { fetchFn, sleep, signal, headers: COMMONS_HEADERS }));
}
