import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import { reportVideoUnavailable } from '../lib/reportUnavailable';
import { getPlayerUrl } from "../utils/playerUrl";
import { useAppStore } from "../lib/store";
import useCardSize from "./useCardSize";
import useSubtitles, { prefetchSubtitles } from "./useSubtitles";
import { heroReady } from "../lib/heroPriority";
import SubtitleOverlay from "../components/SubtitleOverlay/SubtitleOverlay";
import { useDataSaver } from "../lib/dataSaver";
import usePictureTurn from "./usePictureTurn";

// The player SDK + hls.js (~1 MB of JavaScript) load on demand: the cards draw
// with their pictures first, and the sources are only looked up after the
// Spotlight's clip anyway (heroReady), so nothing waits for this on screen.
// A failed load just means no previews on this page view.
let previewKit = null;
const loadPreviewKit = () => {
  if (!previewKit) {
    previewKit = Promise.all([import("@mantequilla-soft/3speak-player"), import("../lib/lowResPreviewPlayer")])
      .then(([sdk, lowRes]) => ({ ThreeSpeakApi: sdk.ThreeSpeakApi, createLowResPreviewPlayer: lowRes.createLowResPreviewPlayer }))
      .catch((err) => { previewKit = null; throw err; });
  }
  return previewKit;
};

// Statuses with no playable stream — never preview these.
const NON_PLAYABLE = new Set(["scheduled", "encoding", "draft", "failed", "deleted"]);
// How long an ended preview fades out (matches `.card-hover-overlay.leaving` in Cards.scss).
const FADE_OUT_MS = 300;

// Abortable clone of the SDK's ThreeSpeakApi.prefetchManifest — warms the HLS
// manifest, the LOWEST-bitrate variant playlist, and its first .ts segment (the
// heavy part) into the browser/CDN cache. Two fixes over the SDK version:
//   1. an AbortSignal is threaded through every fetch, so a card that scrolls
//      out of view cancels its in-flight segment download mid-flight;
//   2. it picks the smallest variant by BANDWIDTH, not the first one listed —
//      the embed encoder orders variants highest-first (1080p first), so the
//      SDK's "first variant" would prefetch a 1080p segment for a tiny preview.
const firstEntry = (text) => text.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#"));
const baseOf = (u) => u.substring(0, u.lastIndexOf("/") + 1);
const resolveRef = (ref, b) => (ref.startsWith("http") ? ref : b + ref);

// From a master playlist, return the URL of the lowest-BANDWIDTH variant.
function lowestVariantUrl(masterText, base) {
  const lines = masterText.split("\n").map((l) => l.trim());
  let best = null; // { bw, url }
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("#EXT-X-STREAM-INF")) continue;
    const bw = Number(/BANDWIDTH=(\d+)/.exec(lines[i])?.[1]) || Infinity;
    let j = i + 1;
    while (j < lines.length && (!lines[j] || lines[j].startsWith("#"))) j++;
    if (j < lines.length && (!best || bw < best.bw)) best = { bw, url: resolveRef(lines[j], base) };
  }
  return best?.url || null;
}

async function prefetchManifestAbortable(hlsUrl, signal, onGone) {
  const opts = { mode: "cors", credentials: "omit", signal };
  try {
    const res = await fetch(hlsUrl, opts);
    // The status was never checked here: a 404 just returned the error page as text,
    // failed the #EXT-X test, and the card went on quietly showing a video that plays
    // nothing. A hard 404 is the one signal worth acting on — report it (the checker
    // re-verifies across every gateway before it believes us).
    if (res.status === 404 || res.status === 410) {
      if (!signal.aborted && onGone) onGone(hlsUrl);
      return;
    }
    const text = await res.text();
    if (signal.aborted) return;
    if (text.includes("#EXT-X-STREAM-INF")) {
      const variantUrl = lowestVariantUrl(text, baseOf(hlsUrl));
      if (!variantUrl) return;
      const varText = await (await fetch(variantUrl, opts)).text();
      if (signal.aborted) return;
      const seg = firstEntry(varText);
      if (seg) fetch(resolveRef(seg, baseOf(variantUrl)), opts).catch(() => {});
    } else {
      const seg = firstEntry(text);
      if (seg) fetch(resolveRef(seg, baseOf(hlsUrl)), opts).catch(() => {});
    }
  } catch { /* aborted or network — ignore */ }
}

// Hover-to-play preview shared by any card grid (video cards, playlists, …).
// Desktop: plays the hovered card. Mobile (large mode only): auto-plays the card
// closest to the viewport centre as you scroll. Returns props to spread on the
// grid container + each card, plus the single reused <video>/Player overlay.
//
// `renderControls({ author, permlink, title, setLock })` — optional render prop for
// controls that must sit ON TOP of the preview (the ⋮ options menu). They can't be
// rendered inside the card: `.card:hover` sets a transform, making the card its own
// stacking context, so its children are always painted below this overlay. Call
// `setLock(true)` while a popup is open so leaving the card doesn't kill the preview.
export default function useHoverPreview({ renderControls } = {}) {
  // Data saver (lib/dataSaver.js) turns the previews off as well.
  const dataSaver = useDataSaver();
  // Nothing plays by itself in the simple layout.
  const previewEnabled = useAppStore((s) => s.previewEnabled !== false && s.layout !== 'simple') && !dataSaver;
  const cardSize = useCardSize();

  const canHover = useMemo(
    () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(hover: hover)").matches,
    []
  );
  const isMobile = !canHover;
  // On mobile we only auto-play in large mode (full-width cards make it sensible).
  const mobileAutoplay = previewEnabled && isMobile && cardSize === "large";
  const active = previewEnabled && (canHover || mobileAutoplay);

  const containerRef = useRef(null);
  const overlayElRef = useRef(null);
  const videoElRef = useRef(null);
  const playerRef = useRef(null);
  const hoverTimer = useRef(null);
  const draggingRef = useRef(false);
  const [hover, setHover] = useState(null); // { key, author, permlink, thumb, title, source, rect }
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [curTime, setCurTime] = useState(0);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  // Fade-out: when a preview ends, the last one stays on screen for FADE_OUT_MS
  // with `.leaving` (Cards.scss) while it fades, still playing. Set before paint,
  // so the overlay never blinks off for a frame first. `skipFadeRef` ends one
  // instantly (its card left the grid: no ghost over whatever moved there).
  const [fading, setFading] = useState(null);
  const prevHoverRef = useRef(null);
  const skipFadeRef = useRef(false);
  const fadeTimer = useRef(null);
  useLayoutEffect(() => {
    const prev = prevHoverRef.current;
    prevHoverRef.current = hover;
    clearTimeout(fadeTimer.current);
    if (hover || !prev || skipFadeRef.current) {
      skipFadeRef.current = false;
      setFading(null);
      return;
    }
    setFading(prev);
    fadeTimer.current = setTimeout(() => setFading(null), FADE_OUT_MS);
  }, [hover]);
  useEffect(() => () => clearTimeout(fadeTimer.current), []);
  const shown = hover || fading;

  // Set while an overlay control has a popup open — see onContainerLeave.
  const controlsLockRef = useRef(false);
  const setControlsLock = useCallback((locked) => {
    const wasLocked = controlsLockRef.current;
    controlsLockRef.current = locked;
    // Only a real lock→unlock transition ends the preview. Controls report
    // `false` on mount too, and clearing `hover` there would unmount them again
    // the instant they appeared (they only render while hovering).
    if (wasLocked && !locked) {
      // The pointer is usually nowhere near the card now (it was in the portalled
      // dropdown) so no mouseleave will fire — end the preview explicitly rather
      // than leaving it stuck open.
      clearTimeout(hoverTimer.current);
      setHover(null);
    }
  }, []);

  // ── Preload visible tiles (lowest-res) + track card nodes for mobile centring ──
  const apiRef = useRef(null);
  const sourcesRef = useRef(new Map());
  const inflightRef = useRef(new Map()); // key -> AbortController (in-flight preloads)
  const cardNodesRef = useRef(new Set());
  const preload = useCallback((key, author, permlink) => {
    if (!key || !author || !permlink) return;
    const sources = sourcesRef.current;
    const inflight = inflightRef.current;
    if (sources.has(key) || inflight.has(key)) return;
    const ctrl = new AbortController();
    inflight.set(key, ctrl);
    // The Spotlight's video first (lib/heroPriority.js), then the cards.
    heroReady()
      .then(() => loadPreviewKit())
      .then((kit) => {
        if (ctrl.signal.aborted) throw new Error("aborted");
        if (!apiRef.current) apiRef.current = new kit.ThreeSpeakApi(getPlayerUrl());
        return apiRef.current.fetchSource(author, permlink);
      })
      .then((src) => {
        if (ctrl.signal.aborted) return;
        sources.set(key, src);
        // Warm the manifest + first segment, cancellable via the same controller.
        // Every visible card runs this, so it doubles as the dead-video sweep: as
        // people scroll the feeds, anything whose media has gone gets reported.
        return prefetchManifestAbortable(src.url, ctrl.signal, (url) =>
          reportVideoUnavailable(author, permlink, url));
      })
      .catch(() => {})
      .finally(() => { if (inflight.get(key) === ctrl) inflight.delete(key); });
  }, []);

  // Abort an in-flight preload for a card that scrolled out of view. A no-op once
  // the source is already resolved/cached (nothing left to cancel).
  const cancelPreload = useCallback((key) => {
    const ctrl = inflightRef.current.get(key);
    if (ctrl) { try { ctrl.abort(); } catch { /* ignore */ } inflightRef.current.delete(key); }
  }, []);

  const observerRef = useRef(null);
  const observeCard = useCallback((node) => {
    if (!node) return;
    cardNodesRef.current.add(node);
    if (typeof IntersectionObserver === "undefined") return;
    // Preload the source of every DISPLAYED card (desktop + mobile) so hover /
    // mobile-autoplay start instantly — but cancel the download the moment a card
    // scrolls out of view, so a fast scroll through a long list doesn't burn
    // bandwidth on cards the user never lands on.
    if (!observerRef.current) {
      observerRef.current = new IntersectionObserver((entries) => {
        for (const e of entries) {
          const { postkey, author, permlink } = e.target.dataset;
          if (e.isIntersecting) preload(postkey, author, permlink);
          else cancelPreload(postkey);
        }
      }, { rootMargin: "300px 0px" });
    }
    observerRef.current.observe(node);
  }, [preload, cancelPreload]);
  useEffect(() => () => {
    observerRef.current?.disconnect();
    cardNodesRef.current.clear();
    inflightRef.current.forEach((c) => { try { c.abort(); } catch { /* ignore */ } });
    inflightRef.current.clear();
  }, []);

  // ── Single reused Player (only load() per active card) ──
  const ensurePlayer = useCallback((kit) => {
    if (playerRef.current) return playerRef.current;
    const el = videoElRef.current;
    if (!el) return null;
    // Shared lowest-rendition preview player (also used by the scrubber preview).
    const player = kit.createLowResPreviewPlayer(el, { loop: true });
    playerRef.current = player;
    el.addEventListener("timeupdate", () => {
      if (!el.duration) return;
      if (!draggingRef.current) setProgress(el.currentTime / el.duration);
      setCurTime(el.currentTime);
    });
    // Reveal as soon as the first frame is decoded (snappier than waiting for 'playing').
    el.addEventListener("loadeddata", () => setReady(true));
    el.addEventListener("playing", () => setReady(true));
    return player;
  }, []);

  useEffect(() => {
    if (!hover) {
      const player = playerRef.current;
      if (!player) return undefined;
      // Keeps playing while it fades out; a new preview cancels the pause.
      const t = setTimeout(() => { try { player.pause(); } catch { /* ignore */ } }, FADE_OUT_MS);
      return () => clearTimeout(t);
    }
    setReady(false);
    setProgress(0);
    setCurTime(0);
    const start = (player) => {
      player.load(hover.source || `${hover.author}/${hover.permlink}`)
        .then(() => { if (!player.destroyed) player.play().catch(() => {}); })
        .catch(() => {});
    };
    if (playerRef.current) { start(playerRef.current); return undefined; }
    // First preview on this page: the player kit may still be loading.
    let live = true;
    loadPreviewKit()
      .then((kit) => { if (!live) return; const player = ensurePlayer(kit); if (player) start(player); })
      .catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover?.key]);

  useEffect(() => () => { try { playerRef.current?.destroy(); } catch { /* ignore */ } }, []);

  // Captions for the active video, always on since the preview is muted: the
  // viewer's saved CC language, else their device language, else English.
  // Nothing is saved as a choice.
  const { cues, subtitleStyle } = useSubtitles(shown?.author, shown?.permlink, { autoSelect: true });
  usePictureTurn({ elRef: videoElRef, attached: !!shown, author: shown?.author, permlink: shown?.permlink });

  // In the container's CONTENT coordinates, which is where the absolutely
  // positioned overlay lives. When the container is itself a scroller (the
  // profile Overview rails), the viewport offset alone moves every time the rail
  // scrolls: the preview landed beside its card, and the follow-the-card effect
  // below read each scroll as the card moving and set state forever (React #185).
  const rectOf = (node) => {
    const cont = containerRef.current;
    if (!node || !cont) return null;
    const r = node.getBoundingClientRect();
    const cr = cont.getBoundingClientRect();
    return {
      top: r.top - cr.top + cont.scrollTop,
      left: r.left - cr.left + cont.scrollLeft,
      width: r.width,
      height: r.height,
    };
  };

  // ── Mobile: auto-play the card nearest the viewport centre; keep the overlay
  //    positioned over it while scrolling. ──
  const mobileKeyRef = useRef(null);
  useEffect(() => {
    if (!mobileAutoplay) return;
    let raf = 0;
    const positionOverlay = (node) => {
      const el = overlayElRef.current;
      const rect = rectOf(node);
      if (!el || !rect) return;
      el.style.top = `${rect.top}px`;
      el.style.left = `${rect.left}px`;
      el.style.width = `${rect.width}px`;
      el.style.height = `${rect.height}px`;
    };
    const pick = () => {
      raf = 0;
      const vh = window.innerHeight;
      const mid = vh / 2;
      let best = null;
      let bestD = Infinity;
      // Only the card that straddles the viewport centre plays — so across the
      // page's separate row grids, just one video is ever active at a time.
      for (const node of cardNodesRef.current) {
        if (!node.isConnected) { cardNodesRef.current.delete(node); continue; }
        const r = node.getBoundingClientRect();
        if (r.height === 0 || r.top > mid || r.bottom < mid) continue;
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestD) { bestD = d; best = node; }
      }
      if (!best) { mobileKeyRef.current = null; setHover(null); return; }
      // Position over the thumbnail only, not the whole card (title/meta).
      const thumbEl = best.querySelector(".img-wrap, .video-thumbnail") || best;
      positionOverlay(thumbEl);
      const key = best.dataset.postkey;
      if (key !== mobileKeyRef.current) {
        mobileKeyRef.current = key;
        prefetchSubtitles(best.dataset.author, best.dataset.permlink);
        setReady(false);
        setHover({
          key,
          author: best.dataset.author,
          permlink: best.dataset.permlink,
          thumb: best.dataset.thumb,
          source: sourcesRef.current.get(key),
          rect: rectOf(thumbEl),
        });
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(pick); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    // Retry a few times so late-loading cards get picked up without a scroll.
    const timers = [setTimeout(pick, 300), setTimeout(pick, 900), setTimeout(pick, 1800)];
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      timers.forEach(clearTimeout);
      if (raf) cancelAnimationFrame(raf);
      mobileKeyRef.current = null;
      setHover(null);
    };
  }, [mobileAutoplay]);

  // ── Scrub bar ──
  const seekFromEvent = (clientX, bar) => {
    const rect = bar.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setProgress(frac);
    const el = videoElRef.current;
    if (el && el.duration) el.currentTime = frac * el.duration;
  };
  const onBarPointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const bar = e.currentTarget;
    draggingRef.current = true;
    seekFromEvent(e.clientX, bar);
    const move = (ev) => seekFromEvent(ev.clientX, bar);
    const up = () => {
      draggingRef.current = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ── Desktop hover tracking ──
  // The overlay's rect is a snapshot taken when the preview starts, but the grid can
  // reflow underneath it — promoted videos are PREPENDED once their own fetch lands
  // (watch-page recommendations, a cached home feed), shifting every card one slot.
  // The overlay then sat over whichever card moved into the old spot, playing the
  // wrong video there. Re-measure the hovered card after every render (the list
  // changing re-renders the grid that owns this hook) and follow it, or drop the
  // preview if the card left the grid.
  const hoverNodeRef = useRef(null);
  // No deps on purpose: runs after every render, and only sets state when the rect moved.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!hover || mobileAutoplay) return;
    const node = hoverNodeRef.current;
    if (!node || !node.isConnected) { skipFadeRef.current = true; setHover(null); return; }
    const r = rectOf(node);
    if (!r) return;
    const o = hover.rect;
    if (o && o.top === r.top && o.left === r.left && o.width === r.width && o.height === r.height) return;
    setHover((h) => (h && h.key === hover.key ? { ...h, rect: r } : h));
  });

  const onCardEnter = (e, postKey, author, permlink, thumb, title) => {
    if (!canHover) return;
    // Already previewing this card: the pointer only left it for a moment, for the
    // scrub bar or the menu, which live in the overlay and not in the card. Going
    // through the start again set `ready` back to false, which hid the clip that
    // was still playing (it never fires "playing" again), so it looked stopped.
    if (hover?.key === postKey) {
      clearTimeout(hoverTimer.current);
      return;
    }
    clearTimeout(hoverTimer.current);
    // The source is normally already preloaded (this card is displayed, so the
    // viewport observer resolved it). This is a fast-path fallback for the case
    // where it was cancelled on a quick scroll-out; if still unresolved by play
    // time, player.load falls back to the "author/permlink" string itself.
    preload(postKey, author, permlink);
    // Start on the captions now too, so they're ready when the clip starts
    // playing after the hover delay instead of arriving seconds into it.
    prefetchSubtitles(author, permlink);
    const node = e.currentTarget;
    setHover((h) => (h && h.key !== postKey ? null : h));
    hoverTimer.current = setTimeout(() => {
      const thumbEl = node.querySelector(".img-wrap, .video-thumbnail") || node;
      hoverNodeRef.current = thumbEl;
      setReady(false);
      setHover({
        key: postKey,
        author,
        permlink,
        thumb,
        title,
        source: sourcesRef.current.get(postKey),
        rect: rectOf(thumbEl),
      });
    }, 500);
  };
  // Start the preview on a card without a hover, at once. The featured card does
  // this when a click swaps its video, so the new one plays wherever the pointer
  // is; it then ends like any hover (leaving the grid, or hovering another card).
  const startPreview = (postKey, title) => {
    if (!active || !canHover) return;
    const node = [...cardNodesRef.current].find((n) => n.isConnected && n.dataset.postkey === postKey);
    if (!node) return;
    const { author, permlink, thumb } = node.dataset;
    clearTimeout(hoverTimer.current);
    preload(postKey, author, permlink);
    prefetchSubtitles(author, permlink);
    const thumbEl = node.querySelector(".img-wrap, .video-thumbnail") || node;
    hoverNodeRef.current = thumbEl;
    setReady(false);
    setHover({
      key: postKey,
      author,
      permlink,
      thumb,
      title,
      source: sourcesRef.current.get(postKey),
      rect: rectOf(thumbEl),
    });
  };

  const onContainerLeave = () => {
    if (!canHover) return;
    // While an overlay control has a popup open (the card options menu), the
    // pointer legitimately leaves the card — its dropdown is portalled to <body>.
    // Tearing the preview down here would unmount the menu mid-interaction.
    if (controlsLockRef.current) return;
    clearTimeout(hoverTimer.current);
    setHover(null);
  };

  const getCardProps = (key, author, permlink, thumb, status, title) => {
    if (!active || NON_PLAYABLE.has(status)) return {};
    return {
      ref: observeCard,
      "data-postkey": key,
      "data-author": author,
      "data-permlink": permlink,
      "data-thumb": thumb,
      onMouseEnter: canHover ? (e) => onCardEnter(e, key, author, permlink, thumb, title) : undefined,
    };
  };

  const overlay = !active ? null : (
    <div
      className={`card-hover-overlay${shown ? " active" : ""}${ready ? " ready" : ""}${!hover && fading ? " leaving" : ""}`}
      ref={overlayElRef}
      // Desktop positions via state; mobile positions imperatively while scrolling.
      style={shown && !mobileAutoplay ? { top: shown.rect.top, left: shown.rect.left, width: shown.rect.width, height: shown.rect.height } : undefined}
      // Only decorative when it carries no interactive controls.
      aria-hidden={renderControls ? undefined : "true"}
    >
      <video ref={videoElRef} className="card-hover-video" muted playsInline disablePictureInPicture />
      {shown?.thumb && <img className="card-hover-poster" src={shown.thumb} alt="" />}
      {ready && cues?.length > 0 && (
        <SubtitleOverlay currentTime={curTime} cues={cues} style={{ ...(subtitleStyle || {}), fontSize: "small" }} />
      )}

      {/* Card controls (e.g. the ⋮ options menu) must live INSIDE the overlay.
          `.card:hover` applies a transform, which makes the card its own stacking
          context — so anything rendered in the card gets painted underneath this
          overlay no matter how high its z-index. Rendering here is the only way
          they stay visible once a preview starts. */}
      {!mobileAutoplay && hover && renderControls && (
        <div className="card-hover-controls">
          {renderControls({
            author: hover.author,
            permlink: hover.permlink,
            title: hover.title,
            setLock: setControlsLock,
          })}
        </div>
      )}

      {/* Scrub bar on desktop hover only — seeking stalls the tiny mobile autoplay. */}
      {!mobileAutoplay && (
        <div
          className="card-hover-bar"
          onPointerDown={onBarPointerDown}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
        >
          <div className="card-hover-bar-fill" style={{ width: `${progress * 100}%` }} />
          <div className="card-hover-bar-handle" style={{ left: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );

  return {
    canHover,
    containerProps: { ref: containerRef, onMouseLeave: onContainerLeave },
    getCardProps,
    overlay,
    startPreview,
  };
}
