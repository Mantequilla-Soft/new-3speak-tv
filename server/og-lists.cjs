// Feed, topic and community pages for crawlers: /trend, /new, /shorts,
// /t/:tag, /topic/:slug, /groups (and /communities), /community/:id and
// /leaderboard.
//
// The SPA draws these from the checker in the browser, so a reader that runs
// no JavaScript (Bingbot mostly, AI crawlers, link previews) saw an empty
// shell with the homepage's title, and Googlebot had to render a 2 MB app to
// find the first link. Here each one is the same list the page shows, as plain
// links with a real title, description and canonical. Same rules as
// og-pages.cjs:
//
//   - The data is the page's own: the same checker feed and Hive call the
//     SPA makes, so what a crawler reads is what a visitor sees.
//   - A lookup that FAILED answers null (search engines are told to retry). A
//     thing that does not exist answers MISSING (a 404 for search engines):
//     an unknown community, a tag with no videos at all.
//   - rel=canonical always names the 3speak.tv page, og:url the host asked.
//   - NSFW videos are left out of every list, as the feeds leave them out.
//
// nginx must send these paths here for bot User-Agents (outside git): see the
// SEO handoff for the `location` blocks.

const HIVE_API = 'https://api.hive.blog';
const FETCH_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const LIST_LIMIT = 40;
// A tag with fewer videos than this is a thin page: kept out of the index,
// its links still followed.
const MIN_TAG_VIDEOS = 3;
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
// The video index's topics: /topic/:slug.
const INDEX_TOPICS = require('./index-topics.cjs');
// Their English names, as the app shows them (src/locales/en/tags.json).
const TOPIC_NAMES = (() => {
  try {
    return require('../src/locales/en/tags.json').labels || {};
  } catch (_) {
    return {};
  }
})();
const topicName = (slug) => TOPIC_NAMES[slug]
  || slug.split('-').map((w, i) => (i ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
const COMMUNITY_RE = /^hive-\d{1,10}$/;

module.exports = function createLists(h) {
  const {
    CANONICAL_ORIGIN, CHECKER_URL, FALLBACK_THUMBNAIL, escapeHtml, fixThumbnail, boundImage,
    isMissingError, breadcrumbLd, ldScript, isAdultByTitle, cardUrl, TRANSLATE_API_URL,
  } = h;

  const MISSING = Symbol('missing');

  // One entry per key; serve stale on a failed refresh. Bounded, since every
  // tag is a key of its own.
  const cache = new Map();
  async function cached(key, load) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;
    try {
      const value = await load();
      if (cache.size > 2000) cache.clear();
      cache.set(key, { value, at: Date.now() });
      return value;
    } catch (err) {
      if (hit) return hit.value;
      throw err;
    }
  }

  /** Checker JSON; a 404 is { missing: true }, any other failure throws. */
  async function checker(path) {
    const res = await fetch(`${CHECKER_URL}${path}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === 404) return { missing: true };
    if (!res.ok) throw new Error(`${res.status} ${path}`);
    return res.json();
  }

  async function hive(method, params) {
    const res = await fetch(HIVE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`hive ${res.status}`);
    const data = await res.json();
    if (data.error) {
      if (isMissingError(data.error)) return { missing: true };
      throw new Error(`hive ${data.error.message}`);
    }
    return { result: data.result };
  }

  const clip = (text, n) => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 3).trim()}...` : t;
  };

  // A short's caption: hive_title is empty on most of them, so the first line
  // of the post that is not the player link.
  function shortTitle(s) {
    if (s.hive_title && String(s.hive_title).trim()) return clip(s.hive_title, 100);
    for (const line of String(s.hive_body || '').split('\n')) {
      const text = line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/[#*_>`~|▶-]+/g, ' ')
        .trim();
      if (text.length >= 3) return clip(text, 100);
    }
    return '';
  }

  const clock = (sec) => {
    const total = Math.round(Number(sec) || 0);
    if (total <= 0) return '';
    const hh = Math.floor(total / 3600);
    const mm = Math.floor((total % 3600) / 60);
    const ss = String(total % 60).padStart(2, '0');
    return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
  };

  /** Feed videos as list items, NSFW left out. */
  function videoItems(videos) {
    return (Array.isArray(videos) ? videos : [])
      .filter((v) => v && (v.owner || v.author) && v.permlink && v.title && !v.isNsfwContent && !isAdultByTitle(v.title))
      .map((v) => {
        const author = v.author || v.owner;
        return {
          path: `/@${author}/${v.permlink}`,
          name: clip(v.title, 120),
          author,
          extra: clock(v.duration || (v.spkvideo && v.spkvideo.duration)),
          image: (v.images && (v.images.thumbnail || v.images.poster)) || v.thumbnail || null,
        };
      });
  }

  function shortItems(shorts) {
    return (Array.isArray(shorts) ? shorts : [])
      .filter((s) => s && s.owner && s.permlink && !s.isNsfwContent)
      .map((s) => ({
        path: `/shorts?v=${s.owner}/${s.permlink}`,
        name: shortTitle(s) || `Short by @${s.hive_author || s.owner}`,
        author: s.hive_author || s.owner,
        extra: clock(s.duration),
        image: s.thumbnail_url || null,
      }))
      .filter((s) => !isAdultByTitle(s.name));
  }

  // Every list page links the others, so a crawler that lands on one finds them all.
  const SECTIONS = [
    ['/trend', 'Trending videos'],
    ['/new', 'New videos'],
    ['/shorts', 'Shorts'],
    ['/groups', 'Communities'],
    ['/leaderboard', 'Top creators'],
  ];

  function buildPage({
    origin, path, title, h1, description, intro, items, itemsHeading, noindex = false, crumbs,
    extraLd = [], extraBody = '', ogTitle, card,
  }) {
    const canonical = `${CANONICAL_ORIGIN}${path}`;
    // A page with a share image of its own (card = { url, alt }: a feed, a tag,
    // a community); otherwise the first video's thumbnail.
    const firstImage = items.map((i) => i.image).find(Boolean);
    const image = card ? card.url : firstImage ? boundImage(fixThumbnail(firstImage)) : FALLBACK_THUMBNAIL;
    const cardTitle = ogTitle || title;
    const imageMeta = card
      ? `\n  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(card.alt)}" />`
      : '';
    const abs = (p) => `${origin}${p}`;

    const ld = [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonical,
        isPartOf: { '@type': 'WebSite', name: '3Speak', url: `${CANONICAL_ORIGIN}/` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: items.length,
          itemListElement: items.map((i, n) => ({
            '@type': 'ListItem', position: n + 1, url: `${CANONICAL_ORIGIN}${i.path}`, name: i.name,
          })),
        },
      },
      breadcrumbLd([['3Speak', `${CANONICAL_ORIGIN}/`], ...(crumbs || [[h1, canonical]])]),
      ...extraLd,
    ];

    const list = items.length
      ? `\n  <section>\n    <h2>${escapeHtml(itemsHeading)}</h2>\n    <ol>\n${items
        .map((i) => `      <li><a href="${escapeHtml(abs(i.path))}">${escapeHtml(i.name)}</a>${
          i.author ? ` by <a href="${escapeHtml(abs(`/@${i.author}`))}">@${escapeHtml(i.author)}</a>` : ''}${
          i.extra ? ` · ${escapeHtml(i.extra)}` : ''}</li>`)
        .join('\n')}\n    </ol>\n  </section>`
      : '';
    const nav = SECTIONS
      .filter(([p]) => p !== path)
      .map(([p, label]) => `<a href="${escapeHtml(abs(p))}">${escapeHtml(label)}</a>`)
      .join(' · ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} - 3Speak</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow'}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="3Speak" />
  <meta property="og:title" content="${escapeHtml(cardTitle)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(image)}" />${imageMeta}
  <meta property="og:url" content="${escapeHtml(abs(path))}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@3speaktv" />
  <meta name="twitter:title" content="${escapeHtml(cardTitle)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(image)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  ${ldScript(ld)}
</head>
<body>
  <h1>${escapeHtml(h1)}</h1>
  <p>${escapeHtml(intro || description)}</p>${extraBody}${list}
  <p>More on <a href="${escapeHtml(abs('/'))}">3Speak</a>: ${nav}</p>
  <footer>
    <p><a href="https://hive.io" target="_blank" rel="noopener">Powered by Hive</a></p>
  </footer>
</body>
</html>`;
  }

  // A feed's share image: a fixed card (public/og/<name>.jpg, a tilted wall of
  // 3Speak thumbnails under the page's name), not the first video's
  // thumbnail, which changed by the hour and said nothing about the page.
  const feedCard = (origin, name, alt) => ({ url: `${origin}/og/${name}.jpg`, alt });

  // Shared tail of every description: what 3Speak is, in one clause.
  const ABOUT = 'the decentralized YouTube alternative where creators and viewers earn';

  // ─── The pages ─────────────────────────────────────────────────────────────

  async function trendPage(origin) {
    const data = await cached('trend', () => checker(`/feeds/trendingSorted?limit=${LIST_LIMIT}`));
    const items = videoItems(data.videos);
    return buildPage({
      origin, path: '/trend', card: feedCard(origin, 'trend', 'Trending on 3Speak'), title: 'Trending videos', h1: 'Trending videos on 3Speak',
      description: `Trending videos on 3Speak, ${ABOUT}.`,
      items, itemsHeading: 'Trending now',
    });
  }

  async function newPage(origin) {
    const data = await cached('new', () => checker(`/feeds/new?limit=${LIST_LIMIT}`));
    const items = videoItems(data.videos);
    return buildPage({
      origin, path: '/new', card: feedCard(origin, 'new', 'New on 3Speak'), title: 'New videos', h1: 'New videos on 3Speak',
      description: `The newest videos on 3Speak, ${ABOUT}.`,
      items, itemsHeading: 'Just uploaded',
    });
  }

  async function shortsPage(origin) {
    const data = await cached('shorts', () => checker(`/shortssorted?limit=${LIST_LIMIT}`));
    const items = shortItems(data.shorts);
    return buildPage({
      origin, path: '/shorts', card: feedCard(origin, 'shorts', 'Shorts on 3Speak'), title: 'Shorts', h1: 'Shorts on 3Speak',
      description: `Short vertical videos on 3Speak, ${ABOUT}.`,
      items, itemsHeading: 'Shorts',
    });
  }

  async function tagPage(origin, tag) {
    const data = await cached(`tag:${tag}`, () => checker(`/videos/tag/${encodeURIComponent(tag)}?page=1&limit=${LIST_LIMIT}&type=videos`));
    if (data.missing) return MISSING;
    const total = Number(data.total) || 0;
    const items = videoItems(data.videos);
    if (!total && !items.length) return MISSING;
    const count = total > items.length ? `${total.toLocaleString('en-US')} videos` : null;
    return buildPage({
      origin,
      path: `/t/${tag}`,
      title: `#${tag} videos`,
      h1: `#${tag}`,
      description: `${count ? `${count} tagged` : 'Videos tagged'} #${tag} on 3Speak, ${ABOUT}.`,
      items,
      itemsHeading: `Videos tagged #${tag}`,
      noindex: Math.max(total, items.length) < MIN_TAG_VIDEOS,
      // The tag's share image (og-cards.cjs): #tag, drawn on its first fetch.
      ogTitle: `#${tag} on 3speak.tv`,
      card: { url: cardUrl(origin, 'tag', tag), alt: `#${tag} on 3Speak` },
    });
  }

  /** The video index's search, newest first in one topic (the page's own call). */
  async function indexTopic(slug) {
    const base = String(TRANSLATE_API_URL || 'https://translate.3speak.tv').replace(/\/+$/, '');
    const qs = new URLSearchParams({ topic: slug, sort: 'newest', limit: String(LIST_LIMIT) });
    const res = await fetch(`${base}/subtitles/search?${qs}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`index ${res.status}`);
    const data = await res.json();
    // About a quarter of the hits carry no hive_permlink (an upload whose post
    // has a permlink of its own), and the watch page cannot open a video by its
    // upload id. The checker's record names the post; a hit it cannot name, or
    // one it marks NSFW, deleted or a short, is left out.
    const hits = Array.isArray(data.hits) ? data.hits : [];
    await Promise.all(hits.map(async (x) => {
      if (!x || !x.author || !x.permlink) return;
      try {
        const d = await checker(`/videodetails/${encodeURIComponent(x.author)}/${encodeURIComponent(x.permlink)}`);
        if (d.missing) { if (!x.hive_permlink) x._drop = true; return; }
        if (d.isNsfwContent === true || d.status === 'deleted' || d.short === true) x._drop = true;
        if (!x.hive_permlink) {
          if (typeof d.hive_permlink === 'string' && d.hive_permlink) x.hive_permlink = d.hive_permlink;
          else if (d.steemPosted !== true) x._drop = true;
        }
      } catch (_) {
        if (!x.hive_permlink) x._drop = true;
      }
    }));
    return { ...data, hits: hits.filter((x) => x && !x._drop) };
  }

  // /topic/:slug (page/TopicBrowse.jsx): the newest videos in one of the video
  // index's topics, each with its one-line summary, which is most of what the
  // page is for. Every topic links the others.
  async function topicPage(origin, slug) {
    const data = await cached(`topic:${slug}`, () => indexTopic(slug));
    const name = topicName(slug);
    const items = (Array.isArray(data.hits) ? data.hits : [])
      .filter((x) => x && x.author && x.permlink && !isAdultByTitle(x.display_title || x.title || ''))
      .map((x) => ({
        path: `/@${x.author}/${x.hive_permlink || x.permlink}`,
        name: clip(x.display_title || x.title || x.permlink, 120),
        author: x.author,
        extra: clip(x.summary_short_en || '', 220),
      }));
    const others = INDEX_TOPICS
      .filter((s) => s !== slug)
      .map((s) => `<a href="${escapeHtml(`${origin}/topic/${s}`)}">${escapeHtml(topicName(s))}</a>`)
      .join(' · ');
    return buildPage({
      origin,
      path: `/topic/${slug}`,
      // The topic's share image (og-cards.cjs): its name and glyph.
      ogTitle: `${name} on 3speak.tv`,
      card: { url: cardUrl(origin, 'topic', slug), alt: `${name} videos on 3Speak` },
      title: `${name} videos`,
      h1: `${name} videos`,
      description: `The newest ${name} videos on 3Speak, each with a short summary. 3Speak is ${ABOUT}.`,
      items,
      itemsHeading: `New ${name} videos`,
      noindex: items.length < MIN_TAG_VIDEOS,
      crumbs: [['Explore', `${CANONICAL_ORIGIN}/explore`], [name, `${CANONICAL_ORIGIN}/topic/${slug}`]],
      extraBody: `\n  <p>More topics: ${others}</p>`,
    });
  }

  async function groupsPage(origin) {
    const { result } = await cached('groups', () => hive('bridge.list_communities', { last: '', limit: 100, observer: '' }));
    const items = (Array.isArray(result) ? result : [])
      .filter((c) => c && COMMUNITY_RE.test(c.name) && c.title && !c.is_nsfw)
      .map((c) => ({
        path: `/community/${c.name}`,
        name: clip(c.title, 80),
        extra: Number(c.subscribers) > 0 ? `${Number(c.subscribers).toLocaleString('en-US')} members` : '',
      }));
    return buildPage({
      origin, path: '/groups', card: feedCard(origin, 'communities', 'Communities on 3Speak'), title: 'Communities', h1: 'Communities on 3Speak',
      description: `Communities on 3Speak built around shared topics and languages. 3Speak is ${ABOUT}.`,
      items, itemsHeading: 'Communities',
    });
  }

  async function communityPage(origin, id) {
    const info = await cached(`community:${id}`, () => hive('bridge.get_community', { name: id, observer: '' }));
    if (info.missing || !info.result) return MISSING;
    const c = info.result;
    const feed = await cached(`community-new:${id}`, () => checker(`/feeds/community/${encodeURIComponent(id)}/new?page=1&limit=${LIST_LIMIT}`))
      .catch(() => ({ videos: [] }));
    const items = videoItems(feed.videos);
    const name = clip(c.title || id, 80);
    // The community's own words on Hive: the short "about", else its longer description.
    const about = clip(c.about || c.description, 300);
    const members = Number(c.subscribers) > 0 ? `${Number(c.subscribers).toLocaleString('en-US')} members` : null;
    const extraLd = [{
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name,
      url: `${CANONICAL_ORIGIN}/community/${id}`,
      ...(about ? { description: about } : {}),
      ...(c.lang ? { knowsLanguage: c.lang } : {}),
    }];
    return buildPage({
      origin,
      path: `/community/${id}`,
      title: `${name} community`,
      h1: name,
      description: clip(about || `The ${name} community on 3Speak.${members ? ` ${members}.` : ''}`, 200),
      intro: about || `The ${name} community on 3Speak, ${ABOUT}.`,
      // The community's share image (og-cards.cjs): its picture and name.
      ogTitle: `${name} on 3speak.tv`,
      card: { url: cardUrl(origin, 'community', id), alt: `${name} community on 3Speak` },
      items,
      itemsHeading: `New in ${name}`,
      crumbs: [['Communities', `${CANONICAL_ORIGIN}/groups`], [name, `${CANONICAL_ORIGIN}/community/${id}`]],
      extraLd,
      extraBody: members ? `\n  <p>${escapeHtml(members)}</p>` : '',
      // c.is_nsfw: the whole community is adult content.
      noindex: c.is_nsfw === true,
    });
  }

  async function leaderboardPage(origin) {
    const data = await cached('leaderboard', () => checker('/leaderboard?window=30d&limit=50'));
    const items = (Array.isArray(data.entries) ? data.entries : [])
      .filter((e) => e && e.user)
      .map((e) => {
        const uploads = Number(e.video_uploads) || 0;
        const shorts = Number(e.short_uploads) || 0;
        return {
          path: `/@${e.user}`,
          name: `@${e.user}`,
          extra: [uploads && `${uploads} ${uploads === 1 ? 'video' : 'videos'}`, shorts && `${shorts} ${shorts === 1 ? 'short' : 'shorts'}`]
            .filter(Boolean).join(', '),
        };
      });
    return buildPage({
      origin, path: '/leaderboard', card: feedCard(origin, 'leaderboard', 'Top creators on 3Speak'), title: 'Top creators', h1: 'Top creators on 3Speak',
      description: `The most active creators on 3Speak in the last 30 days, ranked by uploads. 3Speak is ${ABOUT}.`,
      items, itemsHeading: 'Most uploads in the last 30 days',
    });
  }

  /** Which list a URL is, or null. */
  function match(url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/trend') return { kind: 'trend' };
    if (p === '/new') return { kind: 'new' };
    // /shorts?v=... is one short (og-server's video card), bare /shorts the feed.
    if (p === '/shorts' && !url.searchParams.get('v')) return { kind: 'shorts' };
    if (p === '/groups' || p === '/communities') return { kind: 'groups' };
    if (p === '/leaderboard') return { kind: 'leaderboard' };
    let m = p.match(/^\/t\/([^/]+)$/);
    if (m) {
      let tag;
      try { tag = decodeURIComponent(m[1]).toLowerCase().trim(); } catch (_) { tag = ''; }
      return TAG_RE.test(tag) ? { kind: 'tag', tag } : { kind: 'missing' };
    }
    m = p.match(/^\/topic\/([^/]+)$/);
    if (m) {
      const slug = String(m[1]).toLowerCase();
      return INDEX_TOPICS.includes(slug) ? { kind: 'topic', slug } : { kind: 'missing' };
    }
    m = p.match(/^\/community\/([^/]+)$/);
    if (m) return COMMUNITY_RE.test(m[1]) ? { kind: 'community', id: m[1] } : { kind: 'missing' };
    return null;
  }

  /** Rendered HTML, MISSING, or null when a lookup failed. */
  async function render(req, list, origin) {
    switch (list.kind) {
      case 'trend': return trendPage(origin);
      case 'new': return newPage(origin);
      case 'shorts': return shortsPage(origin);
      case 'tag': return tagPage(origin, list.tag);
      case 'topic': return topicPage(origin, list.slug);
      case 'groups': return groupsPage(origin);
      case 'community': return communityPage(origin, list.id);
      case 'leaderboard': return leaderboardPage(origin);
      case 'missing': return MISSING;
      default: return null;
    }
  }

  return { match, render, MISSING };
};
