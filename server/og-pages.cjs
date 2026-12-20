// Share cards for the pages that are not a single video: creator profiles,
// playlists / albums, audio posts, badges, live rooms and invite links, and
// (2026-12-20) someone's Hive galaxy and wallet, Shorts sounds and text posts
// on /post/. Each
// one's image is drawn by the API (og-cards.cjs). Same job as the video card in
// og-server.cjs (crawlers run no JavaScript, so without this every one of these
// links unfurled as the generic 3Speak card), same rules:
//
//   - Never fail the bot. A lookup that FAILED answers null (the caller tells
//     search engines to retry, link previews get the generic card). A thing
//     that does not exist answers MISSING: a 404 for search engines, so dead
//     URLs leave the index instead of standing in as copies of the homepage.
//   - Private and banned things look like they do not exist: a private playlist
//     or a banned creator is MISSING too, never a card that leaks a title.
//   - rel=canonical always names the 3speak.tv page (CANONICAL_ORIGIN), og:url
//     the host that was asked.
//   - Googlebot shares this route, so the body carries real text and links
//     (bio, track list, latest videos) rather than only meta tags.
//
// Built as a factory so it can reuse og-server's helpers (thumbnail fixing,
// image bounding, Hive post lookup, indexability) without a circular require.

const HIVE_API = 'https://api.hive.blog';
// Audio files are served from the audio gateway only: the hot Bunny zone 500s
// and ipfs.3speak.tv refuses browsers. See the snapie audio notes.
const AUDIO_GATEWAY = process.env.OG_AUDIO_GATEWAY || 'https://ipfs-audio.3speak.tv';
const FETCH_TIMEOUT_MS = 4000;
const ACCOUNT_RE = /^[a-z0-9][a-z0-9.-]{2,15}$/;
const PLAYLIST_ID_RE = /^[a-zA-Z0-9-]{8,64}$/;
const PERMLINK_RE = /^[a-z0-9][a-z0-9-]{0,255}$/i;
const MAX_LISTED = 20;
// The hangouts server names a room `<host>-<7 base36>`; same as og-cards.cjs.
const ROOM_RE = /^[a-z0-9][a-z0-9.-]{2,40}$/;
const OPENPODS_PAGES = new Set(['publish', 'templates']);
const INVITE_CODE_RE = /^[a-z0-9]{10}$/;
// Outside podcasts on the audio page: /audio?type=external&podcast=<feedId> and
// &episode=<feedId>:<hash> (the checker's ids, routes/podcasts.js).
const PODCAST_ID_RE = /^[0-9a-f]{24}$/;
const EPISODE_ID_RE = /^[0-9a-f]{24}:[A-Za-z0-9_-]{16}$/;
// A 3Speak audio by its own id (embed-audio permlink): /audio?play=<owner>/<id>,
// the link the player's share menu copies.
const AUDIO_PERMLINK_RE = /^[A-Za-z0-9_-]{1,64}$/;
// A Shorts sound (/sound/:id), as src/lib/sounds.js knows them.
const SOUND_ID_RE = /^(lib-[a-z0-9][a-z0-9-]{0,79}|short_[a-z][a-z0-9.-]{1,14}[a-z0-9]_[a-z0-9-]{1,255}|ext-[0-9a-f]{10})$/;
// Where live rooms are looked up (the site's VITE_HANGOUTS_API_URLS servers).
const HANGOUTS_APIS = (process.env.OG_HANGOUTS_APIS || 'https://live.3speak.tv')
  .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
// What 3Speak is, in one clause (og-lists.cjs says the same).
const ABOUT = 'the decentralized YouTube alternative where creators and viewers earn';

const AUDIO_MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', wav: 'audio/wav' };

module.exports = function createPages(h) {
  const {
    CANONICAL_ORIGIN, CHECKER_URL, escapeHtml, fixThumbnail, boundImage, extractDescription,
    parseMeta, getIndexability, lookupHivePost, isMissingError, breadcrumbLd,
    secondsToISO8601, toIsoDate, ogVideo, cardUrl, validCardId, FALLBACK_THUMBNAIL,
  } = h;

  /** Answered by a handler for a page that does not exist (see the header). */
  const MISSING = Symbol('missing');

  async function getJson(url, init) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    return res.json();
  }

  /** { data } on success, { missing: true } on a 404, { error: true } otherwise. */
  async function getJsonState(url) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (res.status === 404) return { missing: true };
      if (!res.ok) return { error: true };
      return { data: await res.json() };
    } catch (_) {
      return { error: true };
    }
  }

  /** A Hive RPC call as { result }, { missing: true } or { error: true }. */
  async function hiveCallState(method, params) {
    const data = await getJson(HIVE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
    }).catch(() => null);
    if (!data) return { error: true };
    if (data.error) return isMissingError(data.error) ? { missing: true } : { error: true };
    return { result: data.result };
  }

  async function hiveCall(method, params) {
    return (await hiveCallState(method, params)).result || null;
  }

  const avatarOf = (account) => `https://images.hive.blog/u/${account}/avatar/large`;
  const clip = (text, n = 200) => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 3)}...` : t;
  };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // Post markdown as readable text, longer than extractDescription's 200 chars:
  // the body is for search engines, the meta description for cards.
  const plainText = (body, n) => clip(String(body || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_~`>]/g, '')
    .replace(/https?:\/\/\S+/g, ''), n);

  /** Which page a URL is, or null. */
  function match(url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    // A name no Hive account can have, an id no playlist can have: missing
    // without asking anyone.
    const decode = (v) => { try { return decodeURIComponent(v); } catch (_) { return ''; } };
    if (p === '/audio') {
      const episode = url.searchParams.get('episode');
      if (episode) return EPISODE_ID_RE.test(episode) ? { kind: 'episode', id: episode } : { kind: 'missing' };
      const podcast = url.searchParams.get('podcast');
      if (podcast) return PODCAST_ID_RE.test(podcast) ? { kind: 'podcast', id: podcast } : { kind: 'missing' };
      const play = url.searchParams.get('play');
      if (play) {
        const [owner, id] = play.replace(/^@/, '').split('/');
        return ACCOUNT_RE.test(String(owner || '').toLowerCase()) && AUDIO_PERMLINK_RE.test(String(id || ''))
          ? { kind: 'audioplay', owner: owner.toLowerCase(), id }
          : { kind: 'missing' };
      }
      // The audio page itself: its own card (og-server PAGE_CARDS).
      return null;
    }
    let m = p.match(/^\/(?:p|user)\/([^/]+)$/) || p.match(/^\/@([^/]+)(?:\/shorts)?$/);
    if (m) {
      const account = decode(m[1]).toLowerCase();
      return ACCOUNT_RE.test(account) ? { kind: 'profile', account } : { kind: 'missing' };
    }
    m = p.match(/^\/playlist\/([^/]+)$/);
    if (m) return PLAYLIST_ID_RE.test(m[1]) ? { kind: 'playlist', id: m[1] } : { kind: 'missing' };
    m = p.match(/^\/audio\/@?([^/]+)\/([^/]+)$/);
    if (m) {
      const author = decode(m[1]).toLowerCase();
      const permlink = decode(m[2]);
      return ACCOUNT_RE.test(author) && PERMLINK_RE.test(permlink)
        ? { kind: 'audio', author, permlink }
        : { kind: 'missing' };
    }
    m = p.match(/^\/(?:b|badge)\/([^/]+)$/);
    if (m) {
      const account = decode(m[1]).toLowerCase();
      return ACCOUNT_RE.test(account) ? { kind: 'badge', account } : { kind: 'missing' };
    }
    // A live room: /watch/<room> and /l/<room> (a stream), /openpods/<room>
    // (a room to join). /openpods/publish and /openpods/templates are pages.
    m = p.match(/^\/(watch|l|openpods)\/([^/]+)$/);
    if (m && !(m[1] === 'openpods' && OPENPODS_PAGES.has(m[2]))) {
      const room = decode(m[2]).toLowerCase();
      return ROOM_RE.test(room) ? { kind: 'stream', room, path: `/${m[1]}/${room}` } : { kind: 'missing' };
    }
    m = p.match(/^\/invite\/([^/]+)$/);
    if (m) {
      const code = decode(m[1]).toLowerCase();
      return INVITE_CODE_RE.test(code) ? { kind: 'invite', code } : { kind: 'missing' };
    }
    // Someone's Hive galaxy and wallet. Bare /galaxy is a page of its own (og-server PAGE_CARDS).
    m = p.match(/^\/(galaxy|wallet)\/@?([^/]+)$/);
    if (m) {
      const account = decode(m[2]).toLowerCase();
      return ACCOUNT_RE.test(account) ? { kind: 'account', page: m[1], account } : { kind: 'missing' };
    }
    m = p.match(/^\/sound\/([^/]+)$/);
    if (m) {
      const id = decode(m[1]).toLowerCase();
      return SOUND_ID_RE.test(id) ? { kind: 'sound', id } : { kind: 'missing' };
    }
    // A Hive post by its /post/ address (a text post, a snap, a reply).
    m = p.match(/^\/post\/@?([^/]+)\/([^/]+)$/);
    if (m) {
      const author = decode(m[1]).toLowerCase();
      const permlink = decode(m[2]);
      return ACCOUNT_RE.test(author) && PERMLINK_RE.test(permlink)
        ? { kind: 'post', author, permlink: permlink.toLowerCase() }
        : { kind: 'missing' };
    }
    return null;
  }

  // The page carries the card drawn by the API (og-cards.cjs), 1200x630 JPEG.
  const drawnCard = (url, alt) => ({ image: url, imageType: 'image/jpeg', imageSize: [1200, 630], imageAlt: alt });

  /** Image for the card: bounded, and a JPEG copy for WhatsApp (no WebP previews). */
  function cardImage(raw, req, origin) {
    let image = boundImage(fixThumbnail(raw));
    let imageType;
    if (/whatsapp/i.test(req.headers['user-agent'] || '')) {
      const jpeg = ogVideo.jpegThumbPath(image);
      if (jpeg) { image = origin + jpeg; imageType = 'image/jpeg'; }
    }
    return { image, imageType };
  }

  function buildHtml({
    title, ogTitle, description, image, imageType, imageSize, imageAlt, url, canonical, ogType = 'website', ogExtra = [],
    twitterCard = 'summary_large_image', video, oembedUrl, jsonLd, noindex, body,
  }) {
    const meta = (prop, content) =>
      (content === undefined || content === null || content === ''
        ? ''
        : `\n  <meta property="${prop}" content="${escapeHtml(String(content))}" />`);
    const videoAbs = video ? escapeHtml(video.url) : '';
    const videoMeta = video
      ? meta('og:video', video.url) + meta('og:video:url', video.url) + meta('og:video:secure_url', video.url)
        + meta('og:video:type', 'video/mp4') + meta('og:video:width', video.width || 1280)
        + meta('og:video:height', video.height || 720)
      : '';
    const twitter = video
      ? `<meta name="twitter:card" content="player" />
  <meta name="twitter:player:stream" content="${videoAbs}" />
  <meta name="twitter:player:stream:content_type" content="video/mp4" />
  <meta name="twitter:player:width" content="${Number(video.width) || 1280}" />
  <meta name="twitter:player:height" content="${Number(video.height) || 720}" />`
      : `<meta name="twitter:card" content="${twitterCard}" />`;
    // One object or several (the page's own entity + its BreadcrumbList).
    const ld = jsonLd
      ? `\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
      : '';
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} - 3Speak</title>
  <meta name="robots" content="${noindex ? 'noindex, follow' : 'index, follow'}" />
  <meta name="description" content="${escapeHtml(description)}" />

  <!-- Open Graph -->${meta('og:type', ogType)}${meta('og:site_name', '3Speak')}${meta('og:title', ogTitle || title)}${
    meta('og:description', description)}${meta('og:image', image)}${meta('og:image:type', imageType)}${
    imageSize ? meta('og:image:width', imageSize[0]) + meta('og:image:height', imageSize[1]) : ''}${meta('og:image:alt', imageAlt)}${
    meta('og:url', url)}${ogExtra.map(([p, c]) => meta(p, c)).join('')}${videoMeta}

  <!-- Twitter Card -->
  ${twitter}
  <meta name="twitter:site" content="@3speaktv" />
  <meta name="twitter:title" content="${escapeHtml(ogTitle || title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(image)}" />

  <link rel="canonical" href="${escapeHtml(canonical || url)}" />${
    oembedUrl ? `\n  <link rel="alternate" type="application/json+oembed" href="${escapeHtml(oembedUrl)}" />` : ''}${ld}
</head>
<body>
${body}
  <footer>
    <p><a href="https://hive.io" target="_blank" rel="noopener">Powered by Hive</a></p>
  </footer>
</body>
</html>`;
  }

  // ─── Profiles: /p/:user, /user/:user, /@user ───────────────────────────────

  async function profilePage(req, res, page, origin) {
    const { account } = page;
    const [profileState, check, counts, posts, uploads] = await Promise.all([
      hiveCallState('bridge.get_profile', { account, observer: '' }),
      getJson(`${CHECKER_URL}/check/${encodeURIComponent(account)}`).catch(() => null),
      getJson(`${CHECKER_URL}/user/${encodeURIComponent(account)}/counts`).catch(() => null),
      hiveCall('bridge.get_account_posts', { sort: 'posts', account, limit: 20, observer: '' }),
      // The channel's own video list, as its profile page shows it. The Hive
      // posts above are everything the account wrote, so a creator who also
      // blogs had their videos pushed out of a list of 20.
      getJson(`${CHECKER_URL}/api/my-videos?username=${encodeURIComponent(account)}&limit=20&offset=0&status=published&sort=newest`).catch(() => null),
    ]);
    if (profileState.missing) return MISSING;
    const profile = profileState.result;
    if (!profile || !profile.name) return null;
    // A banned creator's channel shows nothing on 3Speak, so the card does not either.
    if (check && check.banned === true) return MISSING;

    const p = (profile.metadata && profile.metadata.profile) || {};
    const displayName = clip(p.name, 60) || account;
    const title = displayName.toLowerCase() === account ? `@${account}` : `${displayName} (@${account})`;

    const videos = Number(counts && counts.videos) || 0;
    const shorts = Number(counts && counts.shorts) || 0;
    const tally = [videos && plural(videos, 'video', 'videos'), shorts && plural(shorts, 'short', 'shorts')]
      .filter(Boolean).join(', ');
    const about = clip(p.about, 160);
    // The card says what the creator says about themselves (their Hive
    // profile), the counts only when they wrote nothing.
    const description = clip(p.about, 200) || (tally ? `${tally} on 3Speak` : `@${account} on 3Speak`);
    // As on the share image: any display name but the handle itself, even one
    // that only capitalises it ('MenO' for meno).
    const shareName = displayName === account || displayName === `@${account}` ? `@${account}` : displayName;
    const ogTitle = `${shareName} on 3speak.tv`;

    const canonical = `${CANONICAL_ORIGIN}/@${account}`;
    const selfUrl = origin + req.url;
    // The channel's share image (og-cards.cjs: picture, name, @handle), drawn
    // on its first fetch and kept. Only the image: a channel trailer is not
    // put in as an inline player, so every platform shows the same card.
    const image = cardUrl(origin, 'user', account);

    // Their latest uploads, as links for search engines. A post is a video or
    // an audio by its metadata; anything else (an album's own post, text) is not
    // something to link as one.
    const channelVideos = ((uploads && uploads.data && uploads.data.videos) || [])
      .filter((v) => v && v.permlink && v.title && !v.isNsfwContent)
      .map((v) => ({ title: v.title, href: `${origin}/@${v.author || v.owner || account}/${v.permlink}` }));
    const fromPosts = (Array.isArray(posts) ? posts : [])
      .map((post) => {
        const meta = parseMeta(post.json_metadata);
        const href = meta.audio
          ? `${origin}/audio/${post.author}/${post.permlink}`
          : meta.video ? `${origin}/@${post.author}/${post.permlink}` : null;
        return href ? { title: post.title || post.permlink, href } : null;
      })
      .filter(Boolean);
    const seen = new Set();
    const latest = [...channelVideos, ...fromPosts]
      .filter((l) => !seen.has(l.href) && seen.add(l.href))
      .slice(0, 20);

    const stats = profile.stats || {};
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url: canonical,
      mainEntity: {
        '@type': 'Person',
        name: displayName,
        alternateName: `@${account}`,
        identifier: account,
        description: about || undefined,
        image: avatarOf(account),
        url: canonical,
        ...(p.website && /^https?:\/\//i.test(p.website) ? { sameAs: [p.website] } : {}),
        ...(Number(stats.followers) > 0
          ? {
            interactionStatistic: {
              '@type': 'InteractionCounter',
              interactionType: 'https://schema.org/FollowAction',
              userInteractionCount: Number(stats.followers),
            },
          }
          : {}),
      },
    };
    if (profile.created) jsonLd.dateCreated = toIsoDate(profile.created);
    const crumbs = breadcrumbLd([['3Speak', `${CANONICAL_ORIGIN}/`], [title, canonical]]);

    const list = latest.length
      ? `\n  <section>\n    <h2>Latest uploads</h2>\n    <ul>\n${latest
        .map((l) => `      <li><a href="${escapeHtml(l.href)}">${escapeHtml(l.title)}</a></li>`)
        .join('\n')}\n    </ul>\n  </section>`
      : '';
    const body = `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(about || `@${account} on 3Speak`)}</p>${tally ? `\n  <p>${escapeHtml(tally)}</p>` : ''}${list}`;

    return buildHtml({
      title,
      ogTitle,
      description,
      image,
      imageType: 'image/jpeg',
      imageSize: [1200, 630],
      imageAlt: `${shareName} on 3Speak`,
      url: selfUrl,
      canonical,
      ogType: 'profile',
      ogExtra: [['profile:username', account]],
      jsonLd: [jsonLd, crumbs],
      body,
    });
  }

  // ─── Playlists and albums: /playlist/:id ────────────────────────────────────

  async function playlistPage(req, res, page, origin) {
    // Covers, album details and item titles come from the checker: the playlists
    // API the site reads does not pass covers or album details through. 404 for
    // private playlists, Watch Later and banned owners.
    const cardState = await getJsonState(`${CHECKER_URL}/rss/playlist/${encodeURIComponent(page.id)}/card.json`);
    if (cardState.missing) return MISSING;
    const card = cardState.data;
    if (!card || !card.owner || !card.name) return null;

    const isAlbum = !!card.album;
    const items = Array.isArray(card.items) ? card.items : [];
    const n = Number(card.itemCount) || items.length;
    const noun = card.medium === 'video'
      ? plural(n, 'video', 'videos')
      : card.medium === 'music' || isAlbum ? plural(n, 'track', 'tracks') : plural(n, 'episode', 'episodes');
    const what = isAlbum ? 'An album' : card.medium === 'podcast' ? 'A podcast' : 'A playlist';
    const description = clip(extractDescription(card.description || '')) || `${what} by @${card.owner} on 3Speak · ${noun}`;

    const canonical = `${CANONICAL_ORIGIN}/playlist/${card.id}`;
    // The share image is the playlist's card (og-cards.cjs: cover and name);
    // the structured data keeps the cover itself.
    const { image } = cardImage(card.cover || avatarOf(card.owner), req, origin);
    const shared = drawnCard(cardUrl(origin, 'playlist', card.id), `${card.name} on 3Speak`);
    const itemUrl = (i) => (i.kind === 'audio'
      ? `${origin}/audio/${i.author}/${i.permlink}`
      : `${origin}/@${i.author}/${i.permlink}`);

    const ogType = isAlbum ? 'music.album' : card.medium === 'video' ? 'website' : 'music.playlist';
    const ogExtra = isAlbum
      ? [['music:musician', `${origin}/@${card.owner}`], ['music:release_date', card.album.year ? String(card.album.year) : null]]
      : [['music:creator', card.medium === 'video' ? null : `${origin}/@${card.owner}`]];
    items.slice(0, 10).forEach((i) => {
      if (i.kind === 'audio' && ogType !== 'website') ogExtra.push(['music:song', itemUrl(i)]);
    });

    const owner = { '@type': 'Person', name: `@${card.owner}`, url: `${origin}/@${card.owner}` };
    const jsonLd = isAlbum
      ? {
        '@context': 'https://schema.org',
        '@type': 'MusicAlbum',
        name: card.name,
        url: canonical,
        image,
        description: card.description ? clip(card.description, 500) : undefined,
        byArtist: owner,
        numTracks: n,
        ...(card.album.musicStyle ? { genre: card.album.musicStyle } : {}),
        ...(card.album.year ? { datePublished: String(card.album.year) } : {}),
        track: items.map((i) => ({
          '@type': 'MusicRecording',
          name: i.title,
          url: itemUrl(i),
          ...(secondsToISO8601(i.duration) ? { duration: secondsToISO8601(i.duration) } : {}),
        })),
      }
      : {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: card.name,
        url: canonical,
        image,
        author: owner,
        numberOfItems: n,
        itemListElement: items.map((i, idx) => ({ '@type': 'ListItem', position: idx + 1, url: itemUrl(i), name: i.title })),
      };

    const crumbs = breadcrumbLd([
      ['3Speak', `${CANONICAL_ORIGIN}/`],
      [`@${card.owner}`, `${CANONICAL_ORIGIN}/@${card.owner}`],
      [card.name, canonical],
    ]);

    const list = items.length
      ? `\n  <section>\n    <h2>${isAlbum ? 'Tracks' : 'In this playlist'}</h2>\n    <ol>\n${items
        .slice(0, MAX_LISTED)
        .map((i) => `      <li><a href="${escapeHtml(itemUrl(i))}">${escapeHtml(i.title || i.permlink)}</a> by @${escapeHtml(i.author)}</li>`)
        .join('\n')}\n    </ol>\n  </section>`
      : '';
    const body = `  <h1>${escapeHtml(card.name)}</h1>
  <p>${escapeHtml(what)} by <a href="${escapeHtml(`${origin}/@${card.owner}`)}">@${escapeHtml(card.owner)}</a> on 3Speak · ${escapeHtml(noun)}</p>${
    card.description ? `\n  <p>${escapeHtml(clip(card.description, 2000))}</p>` : ''}${list}`;

    return buildHtml({
      title: card.name,
      description,
      ...shared,
      url: origin + req.url,
      canonical,
      ogType,
      ogExtra,
      jsonLd: [jsonLd, crumbs],
      body,
    });
  }

  // ─── Audio posts: /audio/:author/:permlink ─────────────────────────────────

  const isSongDoc = (doc) => !!doc && doc.category === 'song';

  /** The audio doc behind a Hive post, the way the audio page finds it. */
  async function findAudioDoc(author, permlink, post) {
    const owned = await getJson(`${CHECKER_URL}/audio?owner=${encodeURIComponent(author)}&limit=100`).catch(() => null);
    const list = (owned && owned.audio) || [];
    const bare = (v) => String(v || '').split('/').pop();
    let doc = list.find((a) => bare(a.post_permlink) === permlink);
    if (doc) return doc;
    // Not reconciled yet: the post body links the player by the audio's own id.
    const m = post && String(post.body || '').match(/audio\.3speak\.tv\/play\?a=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    doc = list.find((a) => a.permlink === m[1]);
    if (doc) return doc;
    const one = await getJson(`${CHECKER_URL}/audio?owner=${encodeURIComponent(author)}&permlink=${encodeURIComponent(m[1])}&limit=1`).catch(() => null);
    return (one && one.audio && one.audio[0]) || null;
  }

  async function audioPage(req, res, page, origin) {
    const { author, permlink } = page;
    const lookup = await lookupHivePost(author, permlink);
    if (lookup.missing) return MISSING;
    const post = lookup.post;
    if (!post) return null;
    const doc = await findAudioDoc(author, permlink, post);
    const meta = parseMeta(post.json_metadata);
    if (doc && (doc.status && doc.status !== 'published')) return MISSING;

    const indexability = getIndexability(post, meta);
    // The "empty" rule is about thin video posts; a post carrying a real audio
    // file is content however short its text...
    // ...unless nothing on the page says what it is: a voice snap keeps the
    // app's stand-in title ("Audio Snap by x") and often has no caption, which
    // leaves a search engine a name and a player. Kept out, not removed.
    const placeholderTitle = /^audio( snap)? by @?[a-z0-9.-]+$/i.test(String((doc && doc.title) || post.title || '').trim());
    const caption = plainText(post.body, 2000).replace(/\s+/g, ' ').trim();
    const thin = placeholderTitle && caption.length < 30;
    const index = (indexability.index || (indexability.reason === 'empty' && !!doc)) && !thin;

    // The audio's own title first: an album track is a Hive REPLY to the album
    // post, so its post title is "RE: <album post>", not the track's name.
    const title = (doc && doc.title) || post.title || `Audio by @${author}`;
    const fromAlbum = doc && doc.playlist_name ? ` from ${doc.playlist_name}` : '';
    let description = extractDescription(post.body) || clip(doc && doc.description);
    // A track's body is often just its title again, which says nothing new.
    if (!description || description.toLowerCase() === title.toLowerCase()) {
      description = `${isSongDoc(doc) ? 'A song' : 'Audio'}${fromAlbum} by @${author} on 3Speak`;
    }
    const rawImage = (doc && (doc.thumbnail_url || doc.playlist_thumbnail))
      || (Array.isArray(meta.image) && meta.image[0])
      || avatarOf(author);
    const { image } = cardImage(rawImage, req, origin);
    const canonical = `${CANONICAL_ORIGIN}/audio/${author}/${permlink}`;
    // The share image is the post's card (og-cards.cjs: artwork and title).
    const shared = drawnCard(cardUrl(origin, 'audio', `${author}/${permlink}`), `${title} on 3Speak`);

    // The MP3 companion when there is one: WebM browser recordings play almost
    // nowhere outside a browser.
    const fmt = String((doc && doc.format) || '').toLowerCase();
    const audio = doc && doc.mp3_cid
      ? { url: `${AUDIO_GATEWAY}/ipfs/${doc.mp3_cid}`, type: 'audio/mpeg' }
      : doc && doc.audio_cid
        ? { url: `${AUDIO_GATEWAY}/ipfs/${doc.audio_cid}`, type: AUDIO_MIME[fmt] || 'audio/mpeg' }
        : null;
    const duration = Math.round(Number((doc && (doc.mp3_duration || doc.duration)) || 0)) || null;
    const isSong = isSongDoc(doc);
    const albumUrl = doc && doc.playlist_id ? `${origin}/playlist/${doc.playlist_id}` : null;

    const ogExtra = [];
    if (audio) {
      ogExtra.push(['og:audio', audio.url], ['og:audio:secure_url', audio.url], ['og:audio:type', audio.type]);
    }
    ogExtra.push(['music:duration', duration], ['music:musician', `${origin}/@${author}`], ['music:album', albumUrl]);

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': isSong ? 'MusicRecording' : 'AudioObject',
      name: title,
      description: description || title,
      url: canonical,
      thumbnailUrl: image,
      ...(toIsoDate(post.created) ? { uploadDate: toIsoDate(post.created) } : {}),
      ...(secondsToISO8601(duration) ? { duration: secondsToISO8601(duration) } : {}),
      author: { '@type': 'Person', name: `@${author}`, url: `${origin}/@${author}` },
    };
    if (audio) {
      if (isSong) {
        jsonLd.byArtist = jsonLd.author;
        jsonLd.audio = { '@type': 'AudioObject', contentUrl: audio.url, encodingFormat: audio.type };
        if (albumUrl) jsonLd.inAlbum = { '@type': 'MusicAlbum', name: doc.playlist_name || undefined, url: albumUrl };
      } else {
        jsonLd.contentUrl = audio.url;
        jsonLd.encodingFormat = audio.type;
      }
    }

    const crumbs = breadcrumbLd([
      ['3Speak', `${CANONICAL_ORIGIN}/`],
      [`@${author}`, `${CANONICAL_ORIGIN}/@${author}`],
      [title, canonical],
    ]);

    const body = `  <h1>${escapeHtml(title)}</h1>
  <p><a href="${escapeHtml(`${origin}/audio/${author}/${permlink}`)}">${escapeHtml(title)}</a> by <a href="${escapeHtml(`${origin}/@${author}`)}">@${escapeHtml(author)}</a> on 3Speak${
    albumUrl && doc.playlist_name ? `, from <a href="${escapeHtml(albumUrl)}">${escapeHtml(doc.playlist_name)}</a>` : ''}</p>
  <p>${escapeHtml(plainText(post.body, 2000) || description)}</p>`;

    return buildHtml({
      title,
      description,
      ...shared,
      url: origin + req.url,
      canonical,
      ogType: isSong ? 'music.song' : 'website',
      ogExtra,
      jsonLd: index ? [jsonLd, crumbs] : jsonLd,
      noindex: !index,
      body,
    });
  }

  // ─── Badges: /b/:account, /badge/:account ──────────────────────────────────

  async function badgePage(req, res, page, origin) {
    const { account } = page;
    // The badge page reads any account as a badge; the checker 404s only a
    // name that is not an account at all.
    const state = await getJsonState(`${CHECKER_URL}/badges/${encodeURIComponent(account)}`);
    if (state.missing) return MISSING;
    const badge = state.data;
    if (!badge || !badge.account) return null;
    const name = clip(badge.title, 80) || account;
    const holders = Number(badge.recipients) > 0 ? plural(Number(badge.recipients), 'person holds', 'people hold') : null;
    const description = clip(badge.description, 200) || `A Hive badge on 3Speak.${holders ? ` ${holders} it.` : ''}`;
    const canonical = `${CANONICAL_ORIGIN}/b/${account}`;
    const crumbs = breadcrumbLd([['3Speak', `${CANONICAL_ORIGIN}/`], ['Badges', `${CANONICAL_ORIGIN}/badges`], [name, canonical]]);
    return buildHtml({
      title: `${name} badge`,
      ogTitle: `${name} on 3speak.tv`,
      description,
      ...drawnCard(cardUrl(origin, 'badge', account), `${name} badge on 3Speak`),
      url: origin + req.url,
      canonical,
      jsonLd: crumbs,
      body: `  <h1>${escapeHtml(name)}</h1>
  <p>${escapeHtml(clip(badge.description, 2000) || description)}</p>${holders ? `\n  <p>${escapeHtml(holders)} it.</p>` : ''}`,
    });
  }

  // ─── Live rooms: /watch/:room, /l/:room, /openpods/:room ─────────────────

  /** { room } | { missing: true } (no server has it: it ended) | { error: true }. */
  async function findRoom(name) {
    let error = false;
    for (const api of HANGOUTS_APIS) {
      const state = await getJsonState(`${api}/rooms/${encodeURIComponent(name)}`);
      if (state.data) return { room: state.data };
      if (state.error) error = true;
    }
    return error ? { error: true } : { missing: true };
  }

  async function streamPage(req, res, page, origin) {
    const found = await findRoom(page.room);
    if (found.missing) return MISSING;
    const room = found.room;
    if (!room) return null;
    if (!room.host || !ACCOUNT_RE.test(room.host) || room.visibility === 'hive-internal') return MISSING;
    const post = room.post || {};
    const title = clip(post.title || room.title, 100) || `@${room.host} on 3Speak`;
    const onAir = room.mode === 'standalone';
    const description = clip(extractDescription(post.description || room.description || ''))
      || (onAir ? `@${room.host} is live on 3Speak.` : `Join @${room.host}'s room on 3Speak.`);
    return buildHtml({
      title,
      ogTitle: onAir ? `${title} (live on 3Speak)` : `${title} on 3speak.tv`,
      description,
      ...drawnCard(cardUrl(origin, 'stream', page.room), onAir ? `@${room.host} live on 3Speak` : `@${room.host}'s room on 3Speak`),
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}${page.path}`,
      // A room lasts as long as the stream: nothing for a search engine to keep.
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <p>By <a href="${escapeHtml(`${origin}/@${room.host}`)}">@${escapeHtml(room.host)}</a></p>`,
    });
  }

  // ─── Invite links: /invite/:code ───────────────────────────────────────────

  async function invitePage(req, res, page, origin) {
    // The API's own invite check (butrauth, 3Speak's invites only).
    const api = (process.env.OG_API_URL || origin).replace(/\/+$/, '');
    const state = await getJsonState(`${api}/api/referral/invite/${page.code}`);
    if (state.error) return null;
    const inv = state.data;
    if (!inv || !inv.valid || !ACCOUNT_RE.test(String(inv.referrer || ''))) return MISSING;
    const who = `@${inv.referrer}`;
    // The words of the invite popup (app.invite.title / signUpFree).
    const title = `${who} invited you to 3Speak`;
    const description = `Sign up and start on 3Speak, ${ABOUT}. Your invite is saved, so ${who} gets the credit.`;
    return buildHtml({
      title,
      ogTitle: title,
      description,
      ...drawnCard(cardUrl(origin, 'invite', inv.referrer, page.code), `${who} invites you to 3Speak`),
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}/invite/${page.code}`,
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>\n  <p>${escapeHtml(description)}</p>`,
    });
  }

  // ─── A 3Speak audio by its player link: /audio?play=<owner>/<id> ───────────
  // The same card as the audio's Hive post (/audio/:author/:permlink) when it
  // has one; an audio not on Hive (yet) gets its own artwork and title.

  async function audioPlayPage(req, res, page, origin) {
    const state = await getJsonState(`${CHECKER_URL}/audio?owner=${encodeURIComponent(page.owner)}&permlink=${encodeURIComponent(page.id)}&limit=1`);
    if (state.error) return null;
    const list = (state.data && state.data.audio) || [];
    const doc = list.find((a) => a && a.permlink === page.id && a.owner === page.owner);
    if (state.missing || !doc || (doc.status && doc.status !== 'published')) return MISSING;
    const postPermlink = String(doc.post_permlink || '').split('/').pop();
    if (postPermlink && PERMLINK_RE.test(postPermlink)) {
      return audioPage(req, res, { kind: 'audio', author: page.owner, permlink: postPermlink }, origin);
    }
    const title = doc.title || `Audio by @${page.owner}`;
    const description = clip(doc.description) || `${isSongDoc(doc) ? 'A song' : 'Audio'} by @${page.owner} on 3Speak`;
    const { image, imageType } = cardImage(doc.thumbnail_url || avatarOf(page.owner), req, origin);
    const audio = doc.mp3_cid ? `${AUDIO_GATEWAY}/ipfs/${doc.mp3_cid}` : doc.audio_cid ? `${AUDIO_GATEWAY}/ipfs/${doc.audio_cid}` : '';
    const type = doc.mp3_cid ? 'audio/mpeg' : AUDIO_MIME[String(doc.format || '').toLowerCase()] || 'audio/mpeg';
    return buildHtml({
      title: `${title} on 3speak.tv`,
      ogTitle: `${title} on 3speak.tv`,
      description,
      image,
      imageType,
      imageAlt: title,
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}/audio?play=${page.owner}/${page.id}`,
      ogExtra: audio ? [['og:audio', audio], ['og:audio:secure_url', audio], ['og:audio:type', type]] : [],
      // Not on Hive yet: nothing a search engine should keep.
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <p>By <a href="${escapeHtml(`${origin}/@${page.owner}`)}">@${escapeHtml(page.owner)}</a></p>`,
    });
  }

  // ─── Outside podcasts: /audio?type=external&podcast= / &episode= ───────────
  // Shows and episodes from other hosts that listeners follow on 3Speak. The
  // card names the show and who makes it; the picture is drawn by the API
  // (og-cards.cjs, kept 30 days). Never indexed: the show lives elsewhere.

  const podcastBy = (feed) => (feed && feed.author ? ` by ${clip(feed.author, 80)}` : '');
  const episodeNumber = (ep) => {
    const n = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    if (n(ep.episode) == null) return '';
    return n(ep.season) != null ? `Season ${n(ep.season)}, episode ${n(ep.episode)}` : `Episode ${n(ep.episode)}`;
  };

  async function podcastPage(req, res, page, origin) {
    const state = await getJsonState(`${CHECKER_URL}/podcasts/feed/${page.id}?limit=5`);
    if (state.error) return null;
    const feed = state.data && state.data.feed;
    if (state.missing || !feed || !feed.title || feed.private) return MISSING;
    const title = clip(feed.title, 120);
    const lead = `Podcast${podcastBy(feed)}.`;
    const description = clip(`${title}: ${lead}${feed.description ? ` ${feed.description}` : ''}`, 300);
    const path = `/audio?type=external&podcast=${page.id}`;
    const episodes = (state.data.episodes || []).slice(0, 5);
    return buildHtml({
      title: `${title} on 3speak.tv`,
      ogTitle: `${title} on 3speak.tv`,
      description,
      ...drawnCard(cardUrl(origin, 'podcast', page.id), `${title}${podcastBy(feed)}`),
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}${path}`,
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(lead)}</p>${feed.description ? `\n  <p>${escapeHtml(clip(feed.description, 600))}</p>` : ''}${episodes.length ? `
  <ul>${episodes.map((e) => `<li><a href="${escapeHtml(`${origin}/audio?type=external&episode=${encodeURIComponent(e.id)}`)}">${escapeHtml(clip(e.title, 140))}</a></li>`).join('')}</ul>` : ''}`,
    });
  }

  async function episodePage(req, res, page, origin) {
    const state = await getJsonState(`${CHECKER_URL}/podcasts/episode/${encodeURIComponent(page.id)}`);
    if (state.error) return null;
    const ep = state.data && state.data.episode;
    const feed = (state.data && state.data.feed) || {};
    if (state.missing || !ep || !ep.title || ep.private) return MISSING;
    const title = clip(ep.title, 140);
    const show = clip(feed.title || '', 100);
    const number = episodeNumber(ep);
    const lead = show ? `${number ? `${number} of` : 'An episode of'} ${show}${podcastBy(feed)}.` : (number ? `${number}.` : 'A podcast episode.');
    const description = clip(`${lead}${ep.summary ? ` ${ep.summary}` : ''}`, 300);
    const path = `/audio?type=external&episode=${encodeURIComponent(page.id)}`;
    // The episode's own file, for platforms that play audio in the card.
    const audio = /^https:\/\//i.test(String(ep.audio_url || '')) ? ep.audio_url : '';
    const ogExtra = audio ? [['og:audio', audio], ['og:audio:secure_url', audio], ['og:audio:type', ep.mime || 'audio/mpeg']] : [];
    return buildHtml({
      title: `${title} | ${show || 'Podcast'} on 3speak.tv`,
      ogTitle: show ? `${title} | ${show}` : title,
      description,
      ...drawnCard(cardUrl(origin, 'episode', page.id.replace(':', '_')), `${title}${show ? `, ${show}` : ''}`),
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}${path}`,
      ogExtra,
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(lead)}</p>${ep.summary ? `\n  <p>${escapeHtml(clip(ep.summary, 600))}</p>` : ''}${feed.id ? `
  <p><a href="${escapeHtml(`${origin}/audio?type=external&podcast=${feed.id}`)}">${escapeHtml(show || 'The show')}</a> on 3Speak</p>` : ''}`,
    });
  }

  // ─── Someone's Hive galaxy or wallet: /galaxy/:user, /wallet/:user ─────────

  async function accountPage(req, res, page, origin) {
    const { account } = page;
    const [profileState, check] = await Promise.all([
      hiveCallState('bridge.get_profile', { account, observer: '' }),
      getJson(`${CHECKER_URL}/check/${encodeURIComponent(account)}`).catch(() => null),
    ]);
    if (profileState.missing) return MISSING;
    const profile = profileState.result;
    if (!profile || !profile.name) return null;
    if (check && check.banned === true) return MISSING;
    const p = (profile.metadata && profile.metadata.profile) || {};
    const displayName = clip(p.name, 60) || account;
    // As on the share image (og-cards.cjs profileText).
    const shareName = displayName === account || displayName === `@${account}` ? `@${account}` : displayName;
    const galaxy = page.page === 'galaxy';
    // The page's own words (src/locales/en/galaxy.json, the wallet page).
    const title = galaxy ? `${shareName}'s Hive galaxy` : `${shareName}'s wallet`;
    const description = galaxy
      ? `Who @${account} follows on Hive, drawn as a galaxy of stars, with creators to follow next.`
      : `The Hive wallet of @${account} on 3Speak: HIVE, HBD and Hive Power.`;
    const path = `/${page.page}/${account}`;
    return buildHtml({
      title,
      ogTitle: `${title} on 3speak.tv`,
      description,
      ...drawnCard(cardUrl(origin, page.page, account), title),
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}${path}`,
      // A tool around a channel, not a page of its own for a search engine.
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <p><a href="${escapeHtml(`${origin}/@${account}`)}">@${escapeHtml(account)} on 3Speak</a></p>`,
    });
  }

  // ─── A Shorts sound: /sound/:id ──────────────────────────────────────────────

  async function soundPage(req, res, page, origin) {
    // The checker 404s a sound whose Short is not shown (hidden creator, gone).
    const state = await getJsonState(`${CHECKER_URL}/sounds/${encodeURIComponent(page.id)}?limit=1`);
    if (state.missing) return MISSING;
    const data = state.data;
    if (!data || !data.sound) return null;
    const sound = data.sound;
    const name = clip(sound.title, 100) || 'Original sound';
    const by = sound.account && ACCOUNT_RE.test(sound.account) ? `@${sound.account}` : clip(sound.artist, 60);
    const uses = Number(data.uses) || 0;
    // The sound page's own words (sounds.uses, sounds.shortsUsing).
    const description = `${by ? `A sound by ${by}. ` : ''}${uses > 0
      ? `${uses === 1 ? '1 Short uses' : `${uses} Shorts use`} it on 3Speak.`
      : 'Listen to it and see the Shorts that use it on 3Speak.'}`;
    const image = validCardId('sound', page.id)
      ? drawnCard(cardUrl(origin, 'sound', page.id), `${name}, a sound on 3Speak`)
      : { image: FALLBACK_THUMBNAIL };
    return buildHtml({
      title: `${name} (sound)`,
      ogTitle: `${name} on 3speak.tv`,
      description,
      ...image,
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}/sound/${page.id}`,
      noindex: true,
      body: `  <h1>${escapeHtml(name)}</h1>
  <p>${escapeHtml(description)}</p>${sound.account && ACCOUNT_RE.test(sound.account)
    ? `\n  <p>By <a href="${escapeHtml(`${origin}/@${sound.account}`)}">@${escapeHtml(sound.account)}</a></p>` : ''}`,
    });
  }

  // ─── A Hive post by its /post/ address: /post/:author/:permlink ─────────────

  async function postPage(req, res, page, origin) {
    const { author, permlink } = page;
    const [state, check] = await Promise.all([
      hiveCallState('bridge.get_post', { author, permlink, observer: '' }),
      getJson(`${CHECKER_URL}/check/${encodeURIComponent(author)}`).catch(() => null),
    ]);
    if (state.missing) return MISSING;
    if (state.error) return null;
    const post = state.result;
    if (!post || !post.author) return MISSING;
    // A banned creator's posts are not shown on 3Speak.
    if (check && check.banned === true) return MISSING;
    // A reply has no title of its own: its first words.
    const title = clip(post.title, 120) || clip(plainText(post.body, 120), 120) || `Post by @${author}`;
    const description = clip(extractDescription(post.body)) || `A post by @${author} on 3Speak.`;
    const id = `${author}/${permlink}`;
    const image = validCardId('post', id)
      ? drawnCard(cardUrl(origin, 'post', id), `${title} by @${author}`)
      : { image: FALLBACK_THUMBNAIL };
    return buildHtml({
      title,
      ogTitle: title,
      description,
      ...image,
      url: origin + req.url,
      canonical: `${CANONICAL_ORIGIN}/post/${author}/${permlink}`,
      ogType: 'article',
      ogExtra: [['article:author', `${CANONICAL_ORIGIN}/@${author}`]],
      // Link previews only (nginx); the post itself is Hive's to index.
      noindex: true,
      body: `  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(plainText(post.body, 600) || description)}</p>
  <p>By <a href="${escapeHtml(`${origin}/@${author}`)}">@${escapeHtml(author)}</a></p>`,
    });
  }

  const HANDLERS = {
    account: accountPage,
    sound: soundPage,
    post: postPage,
    profile: profilePage,
    playlist: playlistPage,
    audio: audioPage,
    badge: badgePage,
    stream: streamPage,
    invite: invitePage,
    podcast: podcastPage,
    episode: episodePage,
    audioplay: audioPlayPage,
    missing: async () => MISSING,
  };

  /** Rendered HTML for the page, MISSING, or null when a lookup failed. */
  async function render(req, res, page, origin) {
    return HANDLERS[page.kind](req, res, page, origin);
  }

  return { match, render, MISSING };
};
