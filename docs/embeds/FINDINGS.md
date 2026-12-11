# Handoff 1 (inline embeds): findings

Checked 2026-12-08 against live 3speak.tv, play.3speak.tv and the current
Discourse and PieFed sources. Short version: **most of Handoff 1 already
exists.** What is missing is small on our side, plus one change each in
PieFed and in how Discourse forums are told to allow our player.

## What already exists

| Handoff item | Status | Where |
|---|---|---|
| Crawlers get real meta tags (SPA problem) | Done. nginx sends crawler user agents to the OG sidecar, which renders per-video HTML | `server/og-server.cjs` (:4023 preview, :4024 prod), UA maps in `/etc/nginx/sites-available/3speak.tv` |
| Embed player page | Done: `https://play.3speak.tv/watch?v=<author>/<permlink>&mode=iframe` (HLS, poster, Shorts vertical). No `X-Frame-Options`, no CSP, so any site may frame it | play.3speak.tv (other box) |
| `og:title/description/image/url/type=video.other/site_name` | Done | `og-server.cjs` `renderHtml` |
| `og:video` = iframe player, `og:video:type=text/html` | Done, but only for UAs in `OG_PLAYER_BOTS` (Lemmy, Mbin, Friendica, Snort, Misskey, Mastodon, Pleroma, Akkoma, Iframely). Facebook, WhatsApp and X would read it as a broken file | `PLAYER_OG_VIDEO_BOTS` |
| `og:video` = MP4 | Done as a short MP4 **teaser** for Discord and Telegram only (inline play there) | `og-video.cjs` |
| `twitter:player` + size | Done for every crawler; `twitter:card=player` only for Discord (X needs approval) | `renderHtml` |
| `<link rel=alternate type=application/json+oembed>` | Done | `renderHtml` (when inline playback is allowed) |
| oEmbed endpoint | Done: `GET https://3speak.tv/oembed?url=...&maxwidth=&maxheight=&format=json`, `type: video`, iframe html, explicit width/height, thumbnail, author, provider; Shorts 9:16; maxwidth/maxheight honoured; listed in the oembed.com registry | `servePublicOembed` |
| Not embeddable when NSFW, muted, blacklisted or gated | Done (oEmbed 401, no player tags) | `card.inlineAllowed` |

Canonical URL in `og:url`/`rel=canonical` is the path form
`https://3speak.tv/@<author>/<permlink>`; `watch?v=` links are accepted too.

## Gaps found

1. **PieFed's crawler is not recognised.** PieFed fetches with
   `User-Agent: PieFed/<version>; +https://<host>` (pyfedi `app/utils.py`
   `get_request`). Neither the nginx map nor the sidecar lists it, so PieFed
   gets the bare SPA shell (`og:type=website`, no title, no image).
   - Fixed in the sidecar on this branch: `piefed` added to
     `LINK_PREVIEW_BOTS` and `PieFed` to the `OG_PLAYER_BOTS` default.
   - **Needs the owner (live nginx):** add `|PieFed` to the three UA regexes
     `$threespeak_social_bot` and `$threespeak_preview_bot` in
     `/etc/nginx/sites-available/3speak.tv` (the maps are global, so preview
     uses them too), `nginx -t`, reload. Not done: no live nginx changes
     without a yes.

2. **PieFed does not use `og:video` at all.** It embeds a link post inline
   only when the URL is on a hard-coded list (`is_video_hosting_site`:
   YouTube, Vimeo, Streamable, RedGifs, and any URL containing
   `videos/watch` for PeerTube) or ends in `.mp4/.webm`. 3Speak links get a
   thumbnail card, never a player. **This needs a PieFed change** and belongs
   in Handoff 4's upstream work (either add 3speak.tv to the list, or better,
   honour `og:video` with `text/html` / oEmbed `type: video` generally, which
   helps every video site).

3. **PieFed strips the query string before fetching OpenGraph**
   (`opengraph_parse`: `url.split('?')[0]`). A `3speak.tv/watch?v=a/p` link
   is fetched as `3speak.tv/watch`, which has no video. **Use the path form
   `https://3speak.tv/@author/permlink` for everything we hand to PieFed**
   (the partner API's `watch_url`, share buttons). Lemmy keeps the query.

4. **Discourse needs our player allowed, and the handoff names the wrong
   setting.** In current Discourse (`lib/oneboxer.rb`
   `allowed_iframe_origins`), `allowed_onebox_iframes` defaults to `*`, but
   `*` expands to the iframe origins of Discourse's *built-in* onebox
   engines only, and that setting cannot take free-form values
   (`allow_any: false`). The free-form list is **`allowed_iframes`**.
   Discourse's generic onebox (`allowlisted_generic_onebox.rb`) then plays
   our oEmbed iframe inline only if its `src` matches that list
   (`is_embedded?`); otherwise it shows an article card with the thumbnail.
   - Forum without our plugin: admin adds `https://play.3speak.tv/` to
     `allowed_iframes`. That is the README line for Handoff 3.
   - Forum with our plugin (Handoff 3): register a custom Onebox engine with
     `iframe_origins` `https://play.3speak.tv`; `*` then includes it with no
     admin step. Cleaner, and it also handles `watch?v=` without oEmbed.
   - The Discourse UA (`Discourse Forum Onebox v…`) already gets the oEmbed
     link and `twitter:player` from us; nothing to change on our side.
   - `is_video?` (a `<video>` tag) needs `og:video:type=video/mp4` on a full
     video. We only have the teaser MP4, so the iframe path is the right one.

5. **No full MP4 rendition** is exposed: HLS plus a short teaser MP4 (Discord
   and Telegram). Exposing a full MP4 is an owner question (storage and
   bandwidth); nothing in Handoff 1 needs it.

## Verified live today (crawler user agent -> what it got)

| Consumer (UA sent) | Tags received | Inline player expected |
|---|---|---|
| Discourse (`Discourse Forum Onebox v3.4.0`) | oEmbed link, `twitter:player`, `og:type=video.other` | Yes, once `play.3speak.tv` is in `allowed_iframes` (or with the plugin) |
| Lemmy (`Lemmy/0.19.5`) | `og:video` iframe `text/html` 640x360 | Yes (lemmy-ui embeds `og:video` html) |
| Mastodon (`Mastodon/4.3.0`) | `og:video` iframe | Yes (Mastodon also reads oEmbed) |
| Matrix Synapse | oEmbed link, `twitter:player` | Preview card; Element shows no players |
| PieFed (`PieFed/1.5`) | **nothing useful (SPA shell)** | No: see gaps 1-3 |
| oEmbed (`maxwidth=500`) | iframe 500x281, thumbnail, author | n/a |

Still to verify on real instances (needs local Discourse, Lemmy and PieFed,
and the owner's OK for the RAM they use): the actual rendering in each UI.
The table above is what we serve, read from the live responses.

## Answers to the handoff's open questions (from the code, not guesses)

- Canonical format: `https://3speak.tv/@<author>/<permlink>` (what `og:url`
  and `rel=canonical` already use). Optimise for that; keep `watch?v=`
  working.
- MP4: only a teaser exists. Full MP4 stays an owner decision.
- 3speaksharer: not found on this box or in the Mantequilla-Soft GitHub org
  (searched 2026-12-08). The OG sidecar here is what gives the canonical
  watch URL its Discord/X cards today. Owner: where does 3speaksharer live,
  and which links does it serve? Until then, nothing to merge.
