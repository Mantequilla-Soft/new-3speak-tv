import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { useTranslation } from "react-i18next";
import { Icon } from "../v2/Icon";
import { cx } from "../v2/helpers";
import { useAppStore } from "../../lib/store";
import { fetchCommunityFeed } from "../../lib/snaps";
import { fetchPlaylistsFeed } from "../../lib/playlistsFeed";
import { useLiveStreams } from "../../hooks/useLiveStreams";
import { CHECKER_URL, FEED_URL, FEED_EXCLUDED_HOSTS, appendNsfw } from "../../utils/config";
import { withViewer } from "../../utils/userFilters";
import { getSubscriptions, bodyToPlaintext } from "../../hive-api/hiveApi";
import { getCommunity } from "../../hive-api/api";
import { formatTimeAgoCompact } from "../../i18n";
import { audioItemPath } from "../AudioItem/AudioItemView";
import { progressFraction } from "../../lib/incubation";
import useWarmupProgress from "../../hooks/useWarmupProgress";
import { goalLabel, goalAmount, goalHint } from "../Incubation/IncubationProgressPanel";
import { Progress } from "../v2/ui";
import PremiumBadge from "../PremiumBadge/PremiumBadge";
import { rankGroups, fitCount } from "./rankGroups";
import { fetchRecent, stashPath } from "../../lib/moments";
import { fixVideoThumbnail, squareCover, fallbackImg } from "../../utils/fixThumbnails";
import { mergeActivity } from "./mergeActivity";
import "./HomeActivity.scss";

// Service accounts whose audio and playlists never show in the feed (the same
// list as HomeGrouped / Audio.jsx).
const HIDDEN_OWNERS = new Set(["badadib"]);
// Enough to fill the tall list and still scroll a little (owner 2026-11-12).
const ROWS = 24;

const hiveDate = (d) => (d && !/Z$|[+-]\d{2}:\d{2}$/.test(String(d)) ? `${d}Z` : d);
const ageOf = (d) => (d ? formatTimeAgoCompact(hiveDate(d)) : "");
const timeOf = (d) => new Date(hiveDate(d) || 0).getTime() || 0;
const clock = (sec) => {
  const n = Math.floor(Number(sec) || 0);
  if (!n) return null;
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = String(n % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

// The community stream: written snaps, new audio and changed playlists, newest
// first (the same three sources the feed interleaves on narrower screens).
function useCommunityActivity(user) {
  const showNsfw = useAppStore((s) => s.showNsfw);
  const snapsQ = useQuery({
    queryKey: ["home-activity-snaps", user || null],
    queryFn: () => fetchCommunityFeed({ scope: "all", currentuser: user, page: 1, limit: ROWS, maxAgeHours: 72 }).then((d) => d?.snaps || []),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const audioQ = useQuery({
    queryKey: ["home-activity-audio", user || null, showNsfw],
    queryFn: () => axios.get(appendNsfw(withViewer(`${CHECKER_URL}/audio?from=3&page=1&limit=${ROWS}`, user), showNsfw))
      .then((r) => r.data?.audio || []),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const playlistsQ = useQuery({
    queryKey: ["home-activity-playlists", user || null],
    queryFn: () => fetchPlaylistsFeed({ scope: "all", currentuser: user, page: 1, limit: ROWS, maxAgeHours: 24 }).then((d) => d?.playlists || []),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const audio = useMemo(() => (audioQ.data || []).filter((a) => a.owner !== user && !HIDDEN_OWNERS.has(a.owner)), [audioQ.data, user]);
  const rows = useMemo(() => {
    const out = [
      ...(snapsQ.data || []).filter((s) => s.owner !== user).map((s) => ({ kind: "snap", key: `s-${s.owner}/${s.permlink}`, who: s.owner, at: s.created, data: s })),
      ...audio.map((a) => ({ kind: "audio", key: `a-${a._id}`, who: a.owner, at: a.created || a.createdAt || a.created_at, data: a })),
      ...(playlistsQ.data || []).filter((p) => p.owner !== user && !HIDDEN_OWNERS.has(p.owner)).map((p) => ({ kind: "playlist", key: `p-${p.id}`, who: p.owner, at: p.updated_at, data: p })),
    ];
    return out.sort((a, b) => timeOf(b.at) - timeOf(a.at)).slice(0, ROWS);
  }, [snapsQ.data, audio, playlistsQ.data, user]);
  return {
    rows,
    audio,
    loading: snapsQ.isLoading && audioQ.isLoading && playlistsQ.isLoading,
    settled: !snapsQ.isLoading && !audioQ.isLoading && !playlistsQ.isLoading,
  };
}

// New moments (one row per stash, lib/moments.js) and quote cards.
function useMomentsActivity(user) {
  const showNsfw = useAppStore((s) => s.showNsfw);
  const q = useQuery({
    queryKey: ["moments", "recent", user || null, showNsfw],
    queryFn: () => fetchRecent(user),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  return useMemo(() => ({
    settled: !q.isLoading,
    moments: (q.data?.stashes || []).map((s) => ({ kind: "moment", key: `m-${s.owner}/${s.key}`, who: s.owner, at: s.moment.created, data: s })),
    quotes: (q.data?.quotes || []).map((x) => ({ kind: "quote", key: `q-${x.author}/${x.permlink}`, who: x.author, at: x.created, data: x })),
  }), [q.data, q.isLoading]);
}

// While nobody is live, the Live tab lists the newest stream recording of each
// creator (owner 2026-11-20), from the checker's /feeds/stream-vods. The All tab
// has the ones of the last days.
function useRecentStreamVods(user, enabled) {
  const showNsfw = useAppStore((s) => s.showNsfw);
  return useQuery({
    queryKey: ["home-activity-stream-vods", user || null, showNsfw],
    enabled,
    staleTime: 5 * 60 * 1000,
    retry: 1,
    queryFn: () => axios.get(appendNsfw(withViewer(`${FEED_URL}/feeds/stream-vods?limit=${ROWS}&hidewatched=0`, user), showNsfw))
      .then((r) => (r.data?.videos || []).filter((v) => !FEED_EXCLUDED_HOSTS.has(String(v.author || "").toLowerCase()))),
  });
}

// Groups: active ones you joined first, then the busiest this week (see
// rankGroups), from the checker's community activity with Hive's titles.
function useGroupActivity(user, enabled) {
  return useQuery({
    queryKey: ["home-activity-groups", user || null],
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const { data } = await axios.get(`${FEED_URL}/feeds/communities/activity`);
      const activity = data?.communities || {};
      const titles = new Map();
      if (user) {
        const subs = await getSubscriptions(user).catch(() => []);
        (subs || []).forEach((r) => titles.set(r[0], r[1]));
      }
      const names = rankGroups(activity, titles);
      const missing = names.filter((n) => !titles.has(n));
      const found = await Promise.all(missing.map((n) => getCommunity(n).catch(() => null)));
      found.forEach((c, i) => { if (c?.title) titles.set(missing[i], c.title); });
      return names.map((name) => ({
        name,
        title: titles.get(name) || name,
        week: activity[name]?.week || 0,
        latest: activity[name]?.latest?.[0] || null,
      }));
    },
  });
}

// For the All tab: the groups with the newest videos of the last days, by when
// that video came. A handful, so their titles are a handful of Hive reads.
const GROUP_NEWS = 6;
function useGroupNews(enabled) {
  return useQuery({
    queryKey: ["home-activity-group-news"],
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: 1,
    queryFn: async () => {
      const { data } = await axios.get(`${FEED_URL}/feeds/communities/activity`);
      const newest = Object.entries(data?.communities || {})
        .map(([name, a]) => ({ name, week: a?.week || 0, latest: a?.latest?.[0] || null }))
        .filter((g) => g.latest?.created)
        .sort((a, b) => timeOf(b.latest.created) - timeOf(a.latest.created))
        .slice(0, GROUP_NEWS);
      const titles = await Promise.all(newest.map((g) => getCommunity(g.name).catch(() => null)));
      return newest.map((g, i) => ({ ...g, title: titles[i]?.title || g.name }));
    },
  });
}

// A warm-up account's goals (owner 2026-11-12: make them more prominent): the
// count, the same bar as the nav ring, then each goal with where it stands.
// The full panel, with its actions, is on their profile (/profile).
function WarmupGoals({ progress }) {
  const { t } = useTranslation();
  if (!progress) return null;
  if (progress.needsTrack) {
    return (
      <div className="home-activity__warmup">
        <p className="home-activity__warmup-note">{t("incubation.progress.needsTrack")}</p>
        <Link to="/profile" className="home-activity__warmup-cta">{t("incubation.progress.choosePath")}</Link>
      </div>
    );
  }
  const tasks = progress.tasks || [];
  const done = tasks.filter((task) => task.done).length;
  const filled = progressFraction(tasks);
  return (
    <div className="home-activity__warmup">
      <div className="home-activity__warmup-head">
        <b>{t("incubation.progress.title")}</b>
        <span className="num">{t("incubation.progress.doneCount", { done, total: tasks.length })}</span>
      </div>
      <Progress value={Math.min(100, filled * 100)} label={t("incubation.progress.overallAria")} />
      <ul className="home-activity__goals">
        {tasks.map((task) => (
          <li key={task.type}>
            <Link to="/profile" className={cx("home-activity__goal", task.done && "is-done")}>
              <Icon name={task.done ? "check_circle" : task.type === "time" ? "schedule" : "radio_button_unchecked"} size={20} fill={task.done} className="home-activity__goal-icon" />
              <span className="home-activity__goal-text">
                <span className="home-activity__goal-top">
                  <b>{goalLabel(task, t)}</b>
                  <span className="num">{goalAmount(task, t)}</span>
                </span>
                <span className="home-activity__goal-hint">{task.done ? t("incubation.progress.goalDone") : goalHint(task, progress.minCommentChars, t)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="home-activity__warmup-note">
        {done >= tasks.length && tasks.length ? t("incubation.progress.reviewDone") : t("incubation.progress.reviewPending")}
      </p>
    </div>
  );
}

// `icon`: a small badge on the avatar corner, only where it says something the
// line does not (live now). The kind badges on community / group rows are gone
// (owner 2026-11-12: "remove the little cyan content indicators").
// `account`: the person's account name, for their mark after the name (left
// out on community rows).
function Row({ to, avatar, icon, who, account, verb, age, body, children }) {
  return (
    <div className="home-activity__row">
      <Link to={to} className="home-activity__avatar" tabIndex={-1} aria-hidden="true">
        <img src={avatar} alt="" loading="lazy" />
        {icon && <span className="home-activity__kind"><Icon name={icon} size={13} /></span>}
      </Link>
      <div className="home-activity__text">
        <div className="home-activity__line">
          <b>{who}</b>{account && <PremiumBadge username={account} size={11} />} {verb}{age ? ` · ${age}` : ""}
        </div>
        <Link to={to} className="home-activity__body">{body}</Link>
        {children}
      </div>
    </div>
  );
}

// Rows while a tab's list loads: the avatar and two text lines, as empty
// boxes that utils/ditherSkeleton.js animates.
function RowSkeletons({ count = 5 }) {
  const { t } = useTranslation();
  return (
    <div className="home-activity__skels" aria-busy="true" aria-label={t("common.status.loading")}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="home-activity__row">
          <div className="home-activity__skel-avatar" />
          <div className="home-activity__text">
            <div className="v2-skeleton is-line home-activity__skel-who" />
            <div className="v2-skeleton is-line home-activity__skel-body" />
          </div>
        </div>
      ))}
    </div>
  );
}

// An audio row's inline player (20a): play, the waveform, the length.
function InlineAudio({ item, queue }) {
  const { t } = useTranslation();
  const audioCurrent = useAppStore((s) => s.audioCurrent);
  const audioIsPlaying = useAppStore((s) => s.audioIsPlaying);
  const audioPlay = useAppStore((s) => s.audioPlay);
  const audioToggle = useAppStore((s) => s.audioRequestPlayPauseToggle);
  const playing = audioCurrent?._id === item._id && audioIsPlaying;
  const onPlay = () => {
    if (audioCurrent?._id === item._id && audioToggle) { audioToggle(); return; }
    audioPlay(item, queue);
  };
  const peaks = useMemo(() => {
    const w = Array.isArray(item.waveform?.[0]) ? item.waveform[0] : item.waveform;
    if (!Array.isArray(w) || !w.length) return null;
    const n = 48;
    const step = w.length / n;
    const out = [];
    for (let i = 0; i < n; i++) {
      let max = 0;
      for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) max = Math.max(max, Math.abs(Number(w[j]) || 0));
      out.push(max);
    }
    const top = Math.max(...out) || 1;
    return out.map((v) => Math.max(.15, v / top));
  }, [item.waveform]);
  return (
    <div className="home-activity__audio">
      <button type="button" className="home-activity__play" onClick={onPlay} aria-label={playing ? t("common.actions.pause") : t("common.actions.play")}>
        <Icon name={playing ? "pause" : "play_arrow"} size={18} fill />
      </button>
      <span className={cx("home-activity__wave", !peaks && "is-flat")} aria-hidden="true">
        {peaks && peaks.map((p, i) => <i key={i} style={{ height: `${Math.round(p * 100)}%` }} />)}
      </span>
      {clock(item.duration) && <span className="home-activity__len num">{clock(item.duration)}</span>}
    </div>
  );
}

// A moment's part of the video: its picture with the second it starts at, and the title.
function MomentPart({ moment }) {
  const { video } = moment;
  return (
    <Link to={stashPath(moment.author, moment.stash, moment.permlink)} className="home-activity__part" tabIndex={-1}>
      <span className="home-activity__part-pic">
        <img src={video.thumbnail ? fixVideoThumbnail({ thumbnail_url: video.thumbnail, thumbnail: video.thumbnail }) : fallbackImg} alt="" loading="lazy" onError={(e) => { if (!e.currentTarget.src.endsWith(fallbackImg)) e.currentTarget.src = fallbackImg; }} />
        <span className="num">{clock(moment.start) || "0:00"}</span>
      </span>
      <span className="home-activity__part-title">{video.title}</span>
    </Link>
  );
}

// One row of the All, Community, Moments and Quotes lists, by its kind.
function ActivityRow({ row: r, queue }) {
  const { t } = useTranslation();
  const avatar = `/img/u/${r.kind === "group" ? r.data.name : r.who}/avatar/small`;
  const person = { avatar, who: r.who, account: r.who, age: ageOf(r.at) };
  switch (r.kind) {
    case "audio":
      return (
        <Row {...person} to={audioItemPath(r.data)} verb={t("feeds.activity.verbs.audio")} body={r.data.title || r.data.originalFilename}>
          <InlineAudio item={r.data} queue={queue} />
        </Row>
      );
    case "playlist":
      return <Row {...person} to={`/playlist/${r.data.id}`} verb={t("feeds.activity.verbs.playlist")} body={r.data.name} />;
    case "live":
      return (
        <Row {...person} to={r.data._openpodRoom ? `/openpods/${r.data.roomName}` : `/watch/${r.data.roomName}`} icon="sensors" verb={t("feeds.activity.verbs.live")} body={r.data.title}>
          <span className="home-activity__watching">{t("cards.watchingNow", { count: r.data.views || 0 })}</span>
        </Row>
      );
    case "vod":
      return (
        <Row {...person} to={`/watch?v=${r.data.author}/${r.data.permlink}`} verb={t("feeds.activity.verbs.streamed")} body={r.data.title}>
          {clock(r.data.duration) && <span className="home-activity__len home-activity__vod-len num">{clock(r.data.duration)}</span>}
        </Row>
      );
    case "group":
      return <Row avatar={avatar} who={r.data.title} to={`/community/${r.data.name}`} verb={t("feeds.activity.verbs.group", { count: r.data.week })} age={ageOf(r.at)} body={r.data.latest?.title || ""} />;
    case "moment":
      return (
        <Row {...person} to={stashPath(r.who, r.data.key, r.data.moment.permlink)} verb={t("feeds.activity.verbs.moment", { stash: r.data.name })} body={r.data.moment.note}>
          <MomentPart moment={r.data.moment} />
        </Row>
      );
    case "quote": {
      const to = `/post/${r.data.author}/${r.data.permlink}`;
      return (
        <Row {...person} to={to} verb={t("feeds.activity.verbs.quote", { user: r.data.source_author })} body={r.data.words}>
          <Link to={to} className="home-activity__quote"><img src={squareCover(r.data.image, 320)} alt={r.data.line} loading="lazy" /></Link>
        </Row>
      );
    }
    default:
      return <Row {...person} to={`/@${r.who}?tab=community`} verb={t("feeds.activity.verbs.snap")} body={bodyToPlaintext(r.data.body || "")} />;
  }
}

// The All tab waits this long for its slowest source, so rows do not jump in
// between the ones being read; what comes later is sorted in.
const SETTLE_MS = 2500;

/**
 * The activity panel beside the Home feed (20a): All | Community | Live | Groups |
 * Moments | Quotes in a segmented track over a fixed-height list that scrolls
 * inside, so switching tabs never changes the panel's size. All (owner 2026-12-27)
 * is the others merged, newest first, who is live now on top. Moments and Quotes
 * are there once there are some. Shown from 1280px up (HomeGrouped).
 */
export default function HomeActivity() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  // Warm-up accounts (a handle, no Hive account yet) get their goals as the
  // first tab, open by default.
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const isWarmup = !!incubationHandle && !user;
  // Warm-up is the open tab for them until they pick another one; derived, not
  // set later, so it is open from the very first frame the session is known.
  const [picked, setPicked] = useState(null);
  const tab = picked && (picked !== "warmup" || isWarmup) ? picked : (isWarmup ? "warmup" : "all");
  const setTab = setPicked;
  const warmup = useWarmupProgress(isWarmup);
  const community = useCommunityActivity(user);
  const live = useLiveStreams();
  // Only asked once the Groups tab is opened: a handful of Hive reads.
  const groups = useGroupActivity(user, tab === "groups");
  const vods = useRecentStreamVods(user, tab === "all" || (tab === "live" && !live.length));
  const recent = useMomentsActivity(user);
  const groupNews = useGroupNews(tab === "all");

  const liveRows = useMemo(() => live.map((s) => ({ kind: "live", key: `l-${s.roomName}`, who: s.author, at: s.created_at, data: s })), [live]);
  const vodRows = useMemo(() => (vods.data || []).map((v) => ({ kind: "vod", key: `v-${v.author}/${v.permlink}`, who: v.author, at: v.created, data: v })), [vods.data]);
  const all = useMemo(() => mergeActivity({
    live: liveRows,
    community: community.rows,
    moments: recent.moments,
    quotes: recent.quotes,
    vods: vodRows,
    groups: (groupNews.data || []).map((g) => ({ kind: "group", key: `g-${g.name}`, who: g.name, at: g.latest.created, data: g })),
  }), [liveRows, community.rows, recent, vodRows, groupNews.data]);
  const [waited, setWaited] = useState(false);
  useEffect(() => { const id = setTimeout(() => setWaited(true), SETTLE_MS); return () => clearTimeout(id); }, []);
  const [allReady, setAllReady] = useState(false);
  if (!allReady && (waited || (community.settled && recent.settled && !live.loading && !vods.isLoading && !groupNews.isLoading))) setAllReady(true);

  // Groups: up to 16 are fetched, but only the rows that fit whole are shown,
  // no scrolling and no half row at the bottom (owner 2026-11-22). Measured
  // after layout and again whenever the list changes size.
  const listRef = useRef(null);
  const fitGroups = tab === "groups" && groups.data?.length > 0;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!fitGroups || !el) return undefined;
    const rows = () => [...el.children].filter((c) => c.classList.contains("home-activity__row"));
    const measure = () => {
      const all = rows();
      all.forEach((r) => { r.hidden = false; });
      const top = el.getBoundingClientRect().top - el.scrollTop;
      const n = fitCount(all.map((r) => r.getBoundingClientRect().bottom - top), el.clientHeight);
      all.forEach((r, i) => { r.hidden = i >= n; });
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    document.fonts?.ready?.then(measure).catch(() => {});
    return () => {
      ro?.disconnect();
      rows().forEach((r) => { r.hidden = false; });
    };
  }, [fitGroups, groups.data]);

  // The open tab stays in view when the track is too narrow for all of them.
  const tabsRef = useRef(null);
  useEffect(() => { tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ inline: "nearest", block: "nearest" }); }, [tab]);

  const tabs = [
    ...(isWarmup ? [{ key: "warmup", label: t("feeds.activity.warmup") }] : []),
    { key: "all", label: t("feeds.activity.all") },
    { key: "community", label: t("feeds.activity.community") },
    // Someone is live: a red count beside the label (owner 2026-11-12).
    { key: "live", label: t("nav.tabs.live"), count: live.length },
    { key: "groups", label: t("nav.bottom.groups") },
    ...(recent.moments.length || tab === "moments" ? [{ key: "moments", label: t("moments.title") }] : []),
    ...(recent.quotes.length || tab === "quotes" ? [{ key: "quotes", label: t("feeds.activity.quotes") }] : []),
  ];
  const seeAll = tab === "live" ? "/live" : tab === "groups" ? "/groups" : tab === "moments" ? "/moments" : tab === "warmup" ? "/profile" : null;

  const rowsOf = (rows) => rows.map((r) => <ActivityRow key={r.key} row={r} queue={community.audio} />);
  const empty = <p className="home-activity__empty">{t("feeds.activity.emptyCommunity")}</p>;
  let list;
  if (tab === "warmup") {
    list = <WarmupGoals progress={warmup} />;
  } else if (tab === "all") {
    list = !allReady ? <RowSkeletons /> : all.length ? rowsOf(all) : empty;
  } else if (tab === "community") {
    list = community.rows.length ? rowsOf(community.rows) : community.loading ? <RowSkeletons /> : empty;
  } else if (tab === "moments" || tab === "quotes") {
    list = recent[tab].length ? rowsOf(recent[tab]) : empty;
  } else if (tab === "live" && live.loading && !live.length) {
    list = <RowSkeletons />;
  } else if (tab === "live") {
    list = live.length ? rowsOf(liveRows) : (
      <>
        <p className="home-activity__empty">{t("feeds.activity.emptyLive")}</p>
        {vods.data?.length > 0 && <h3 className="home-activity__subhead">{t("feeds.activity.recentStreams")}</h3>}
        {rowsOf(vodRows)}
      </>
    );
  } else {
    list = groups.data?.length ? groups.data.map((g) => (
      <Row key={g.name} to={`/community/${g.name}`} avatar={`/img/u/${g.name}/avatar/small`}
        who={g.title} verb={t("feeds.activity.verbs.group", { count: g.week })} body={g.latest?.title || ""} />
    )) : groups.isLoading ? <RowSkeletons /> : <p className="home-activity__empty">{t("feeds.activity.emptyGroups")}</p>;
  }

  return (
    <section className="home-activity" aria-label={t("feeds.activity.aria")}>
      <div ref={tabsRef} className="home-activity__tabs" role="tablist" aria-label={t("feeds.activity.aria")}>
        {tabs.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={tab === x.key}
            className={cx("home-activity__tab", tab === x.key && "is-on")} onClick={() => setTab(x.key)}>
            {x.label}
            {x.count > 0 && " "}
            {x.count > 0 && <span className="home-activity__count">{x.count > 99 ? "99+" : x.count}</span>}
          </button>
        ))}
      </div>
      <div ref={listRef} className={cx("home-activity__list", fitGroups && "is-fit")} role="tabpanel">{list}</div>
      {seeAll ? (
        <Link to={seeAll} className="home-activity__all">
          <span>{t("common.actions.seeAll")}</span>
          <Icon name="arrow_forward" size={18} />
        </Link>
      ) : <div className="home-activity__all is-blank" aria-hidden="true" />}
    </section>
  );
}
