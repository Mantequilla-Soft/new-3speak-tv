import { pressable } from '../../lib/pressable';
import { useRef, useState, useEffect, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Icon } from "../v2/Icon";
import { SHORTS_STORIES_URL, storiesEnabledFor } from "../../utils/config";
import { useAppStore } from "../../lib/store";
import HiveAvatar from "../HiveAvatar/HiveAvatar";
import { useStoryCreators, storyViewerPath, storyTimeLeft, useStoryClock, STREAK_MIN } from "../../lib/stories";
import { creatorCardQueries } from "../../lib/creatorCard";
import StoryCreatorCard from "./StoryCreatorCard";
import "./ShortsStories.scss";
import { useTranslation } from "react-i18next";

const fetchShortsStories = async (username) => {
  const params = {};
  if (username) {
    // currentuser drives the always-on dismissals; hidewatched is the preference.
    params.currentuser = username;
    params.hidewatched = useAppStore.getState().hideWatched ? '1' : '0';
  }
  if (useAppStore.getState().showNsfw) params.nsfw = 'true';
  // The row only lists creators, so the checker applies "Hide AI-generated".
  if (useAppStore.getState().hideAi) params.hideai = '1';
  const res = await axios.get(SHORTS_STORIES_URL, { params });
  return res.data;
};

/**
 * Custom hook to access shorts stories data.
 * Use this from external components (e.g. Short.jsx) to get the creator list
 * without rendering the stories bar.
 */
export const useShortsStories = () => {
  const { user, showNsfw, hideAi } = useAppStore();

  const { data, isLoading } = useQuery({
    queryKey: ["shorts-stories", user, showNsfw, !!hideAi],
    queryFn: () => fetchShortsStories(user),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  return {
    creators: data?.creators || [],
    currentUserHasShort: data?.currentUserHasShort || false,
    isLoading,
  };
};

/** Days in a row with a story, on the avatar's bottom-left. Nothing below STREAK_MIN. */
const StreakBadge = ({ streak }) => {
  const { t } = useTranslation();
  if (!(streak >= STREAK_MIN)) return null;
  return (
    <div className="streak-badge" title={t("shorts.stories.streakTitle", { count: streak })}>
      <Icon name="local_fire_department" size={12} fill />
      {streak}
    </div>
  );
};

// The hover card opens while the avatar is turning around (coin-spin, 0.6s): a
// short delay, so a pointer sweeping across the row doesn't flash cards. It
// closes a moment after the pointer left both the avatar and the card, fading
// out over CARD_FADE_MS (StoryCreatorCard.scss `--leaving`).
const CARD_OPEN_MS = 150;
const CARD_CLOSE_MS = 150;
const CARD_FADE_MS = 200;

/**
 * ShortsStories component — horizontal row of creator avatars.
 *
 * Props:
 * - activeCreator: string | null — username of the currently selected creator (highlighted)
 * - activeStory: boolean — the active creator is being watched as a 24h story
 * - onCreatorSelect: (username: string, { story: boolean }) => void — called when a creator avatar is clicked.
 *                    `story` is true for a 24h-story avatar (the countdown ring).
 *                    If not provided, defaults to navigating to the shorts / story viewer
 * - compact: boolean — smaller avatars for the shorts player context
 * - hiddenOnMobile: boolean — hide the entire bar on mobile (for shorts player, where swipe is used instead)
 * - tiles: boolean — the Home row (20a): a dashed "+" tile, then 64px rounded
 *          tiles in rings (accent = followed, ink = others, countdown for 24h
 *          stories), names kept for screen readers only
 */
const ShortsStories = ({ activeCreator, activeStory = false, onCreatorSelect, compact = false, hiddenOnMobile = false, tiles = false }) => {
  const { t } = useTranslation();
  const { authenticated, user } = useAppStore();
  const navigate = useNavigate();
  const scrollRef = useRef(null);
  const [showLeft, setShowLeft] = useState(false);
  const [showRight, setShowRight] = useState(false);
  const dragStartScrollLeft = useRef(null);
  const isDragging = useRef(false);
  const queryClient = useQueryClient();
  // { username, story, anchor }: the creator card on screen (mouse hover only).
  const [card, setCard] = useState(null);
  const [cardLeaving, setCardLeaving] = useState(false);
  const openTimer = useRef(null);
  const closeTimer = useRef(null);
  const fadeTimer = useRef(null);

  const { creators, currentUserHasShort, isLoading } = useShortsStories();
  // 24h stories go first, with the countdown ring. A creator with a live story shows
  // once, as a story; the shorts creators follow (they leave this row over time).
  const { storyCreators, currentUserStreak } = useStoryCreators();
  const now = useStoryClock();
  const storyUsers = new Set(storyCreators.map((c) => c.username));
  const shortCreators = creators.filter((c) => c.username !== user && !storyUsers.has(c.username));

  // Back on the card (also mid-fade): it stays, fading back in.
  const cancelCardClose = useCallback(() => {
    clearTimeout(closeTimer.current);
    clearTimeout(fadeTimer.current);
    setCardLeaving(false);
  }, []);
  const closeCardSoon = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setCardLeaving(true);
      fadeTimer.current = setTimeout(() => { setCard(null); setCardLeaving(false); }, CARD_FADE_MS);
    }, CARD_CLOSE_MS);
  }, []);
  // Clicks and scrolling close it at once.
  const closeCard = useCallback(() => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    clearTimeout(fadeTimer.current);
    setCard(null);
    setCardLeaving(false);
  }, []);
  useEffect(() => () => {
    clearTimeout(openTimer.current);
    clearTimeout(closeTimer.current);
    clearTimeout(fadeTimer.current);
  }, []);
  useEffect(() => {
    if (!card) return undefined;
    window.addEventListener("scroll", closeCard, { passive: true });
    return () => window.removeEventListener("scroll", closeCard);
  }, [card, closeCard]);

  // A mouse resting on an avatar: fetch the card's data right away, show the card
  // while the avatar turns. Touch has no hover, so it keeps the plain tap.
  const onAvatarEnter = useCallback((e, username, story = null) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(closeTimer.current);
    clearTimeout(openTimer.current);
    creatorCardQueries(username, { story: !!story }).forEach((q) => { queryClient.prefetchQuery(q); });
    const el = e.currentTarget.querySelector(".story-avatar-wrap") || e.currentTarget;
    // A card still fading out finishes fading until this one replaces it.
    openTimer.current = setTimeout(() => {
      clearTimeout(fadeTimer.current);
      setCardLeaving(false);
      setCard({ username, story, anchor: el.getBoundingClientRect() });
    }, CARD_OPEN_MS);
  }, [queryClient]);

  const checkScrollButtons = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setShowLeft(scrollLeft > 10);
      setShowRight(scrollLeft < scrollWidth - clientWidth - 10);
    }
    setCard(null);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      checkScrollButtons();
      el.addEventListener("scroll", checkScrollButtons);
      return () => el.removeEventListener("scroll", checkScrollButtons);
    }
  }, [creators, storyCreators.length, isLoading]);

  // Auto-scroll to active creator when it changes
  useEffect(() => {
    if (!activeCreator || !scrollRef.current) return;
    const container = scrollRef.current;
    const activeEl = container.querySelector(`[data-creator="${activeCreator}"]`);
    if (activeEl) {
      const containerRect = container.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      const offset = elRect.left - containerRect.left - containerRect.width / 2 + elRect.width / 2;
      container.scrollBy({ left: offset, behavior: "smooth" });
    }
  }, [activeCreator]);

  const scroll = (direction) => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({
        left: direction === "left" ? -200 : 200,
        behavior: "smooth",
      });
    }
  };

  // Track scroll-container drags so we can suppress clicks after dragging
  const onScrollPointerDown = useCallback(() => {
    dragStartScrollLeft.current = scrollRef.current?.scrollLeft ?? 0;
    isDragging.current = false;
  }, []);

  const onScrollPointerUp = useCallback(() => {
    const moved = Math.abs((scrollRef.current?.scrollLeft ?? 0) - (dragStartScrollLeft.current ?? 0));
    isDragging.current = moved > 5;
  }, []);

  const handleCreatorClick = useCallback((username, story = false) => {
    if (isDragging.current) return;
    closeCard();
    if (onCreatorSelect) {
      onCreatorSelect(username, { story });
    } else {
      navigate(story ? storyViewerPath(username) : `/shorts/stories?user=${username}`);
    }
  }, [onCreatorSelect, navigate, closeCard]);

  const handleOwnAvatarClick = useCallback(() => {
    if (isDragging.current) return;
    // Whoever can post a story gets one from here; a story can still be kept as a short.
    navigate(storiesEnabledFor(user) ? "/embed-studio?from=story" : "/embed-studio?from=stories");
  }, [navigate, user]);

  // Don't render if no data and not loading
  if (!isLoading && creators.length === 0 && storyCreators.length === 0 && !authenticated) return null;

  const wrapperClass = [
    "shorts-stories",
    compact && "shorts-stories--compact",
    tiles && "shorts-stories--tiles",
    hiddenOnMobile && "shorts-stories--hidden-mobile",
  ].filter(Boolean).join(" ");

  return (
    <div className={wrapperClass}>
      <div className="stories-scroll-wrapper">
        {showLeft && (
          <button type="button" className="stories-scroll-btn left" onClick={() => scroll("left")} aria-label={t("feeds.scrollLeft")}>
            <Icon name="chevron_left" size={20} />
          </button>
        )}

        <div
          className="stories-scroll-container"
          ref={scrollRef}
          onPointerDown={onScrollPointerDown}
          onPointerUp={onScrollPointerUp}
        >
          {isLoading ? (
            <div className="stories-skeleton-row">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="story-item skeleton-story">
                  <div className="story-avatar-wrap">
                    <div className="skeleton story-avatar-skeleton" />
                  </div>
                  <div className="skeleton story-name-skeleton" />
                </div>
              ))}
            </div>
          ) : (
            <div className="stories-row">
              {/* Current user avatar — always first */}
              {authenticated && tiles && (
                <div
                  className="story-item own-story own-story--add"
                  role="button"
                  tabIndex={0}
                  onClick={handleOwnAvatarClick}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleOwnAvatarClick(); } }}
                  aria-label={t("shorts.stories.you")}
                  title={t("shorts.stories.you")}
                >
                  <div className="story-add-tile">
                    <Icon name="add" size={24} />
                    <StreakBadge streak={currentUserStreak} />
                  </div>
                  <span className="story-username">{t("shorts.stories.you")}</span>
                </div>
              )}
              {authenticated && !tiles && (
                <div className="story-item own-story" {...pressable(handleOwnAvatarClick)}>
                  <div
                    className={`story-avatar-wrap ${
                      currentUserHasShort ? "border-foreground" : "border-primary"
                    }`}
                  >
                    <HiveAvatar
                      username={user}
                      size={null}
                      alt={user}
                      imgClassName="story-avatar"
                      frame
                      onError={(e) => {
                        e.currentTarget.src = `https://ui-avatars.com/api/?name=${user}&background=dc2626&color=ffffff&size=150`;
                      }}
                      badgeSize={12}
                    />
                    <div className="add-badge">
                      <Icon name="add" size={14} weight={700} />
                    </div>
                    <StreakBadge streak={currentUserStreak} />
                  </div>
                  <span className="story-username">{t("shorts.stories.you")}</span>
                </div>
              )}

              {/* 24h stories, unseen first (the checker sorts them). The ring is a
                  countdown of the newest story: red/white like the shorts rings,
                  drawn only for the share of its 24h still left. */}
              {storyCreators.map((creator) => {
                const isActive = activeStory && activeCreator === creator.username;
                return (
                  <div
                    key={`story-${creator.username}`}
                    data-creator={creator.username}
                    className={`story-item story-item--story${isActive ? " story-item--active" : ""}`}
                    onClick={() => handleCreatorClick(creator.username, true)}
                    onPointerEnter={(e) => onAvatarEnter(e, creator.username, creator)}
                    onPointerLeave={closeCardSoon}
                    aria-label={t("shorts.stories.storyTitle", { user: creator.username })}
                  >
                    <div
                      className={`story-avatar-wrap story-timer${creator.followed ? " story-timer--followed" : ""}${creator.unseen_count > 0 ? "" : " story-timer--seen"}`}
                      style={{ "--story-left": storyTimeLeft(creator.latest_at, creator.latest_expires_at, now) }}
                    >
                      <HiveAvatar
                        username={creator.username}
                        size={null}
                        alt={creator.username}
                        imgClassName="story-avatar"
                        frame
                        onError={(e) => {
                          e.currentTarget.src = `https://ui-avatars.com/api/?name=${creator.username}&background=dc2626&color=ffffff&size=150`;
                        }}
                        badgeSize={12}
                      />
                      {creator.unseen_count > 1 && (
                        <div className="count-badge">{creator.unseen_count}</div>
                      )}
                      <StreakBadge streak={creator.streak} />
                    </div>
                    <span className="story-username">{creator.username}</span>
                  </div>
                );
              })}

              {/* Other creators */}
              {shortCreators
                .map((creator) => {
                  const isActive = !activeStory && activeCreator === creator.username;
                  return (
                    <div
                      key={creator.username}
                      data-creator={creator.username}
                      className={`story-item${isActive ? " story-item--active" : ""}`}
                      onClick={() => handleCreatorClick(creator.username)}
                      onPointerEnter={(e) => onAvatarEnter(e, creator.username)}
                      onPointerLeave={closeCardSoon}
                    >
                      <div
                        className={`story-avatar-wrap ${
                          creator.followed ? "border-primary" : "border-foreground"
                        }`}
                      >
                        <HiveAvatar
                          username={creator.username}
                          size={null}
                          alt={creator.username}
                          imgClassName="story-avatar"
                          frame
                          onError={(e) => {
                            e.currentTarget.src = `https://ui-avatars.com/api/?name=${creator.username}&background=dc2626&color=ffffff&size=150`;
                          }}
                          badgeSize={12}
                        />
                        {creator.unseen_count > 1 && (
                          <div className="count-badge">{creator.unseen_count}</div>
                        )}
                      </div>
                      <span className="story-username">{creator.username}</span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {showRight && (
          <button type="button" className="stories-scroll-btn right" onClick={() => scroll("right")} aria-label={t("feeds.scrollRight")}>
            <Icon name="chevron_right" size={20} />
          </button>
        )}
      </div>

      {card && (
        <StoryCreatorCard
          key={card.username}
          username={card.username}
          story={card.story}
          anchor={card.anchor}
          now={now}
          leaving={cardLeaving}
          onPointerEnter={cancelCardClose}
          onPointerLeave={closeCardSoon}
        />
      )}
    </div>
  );
};

export default ShortsStories;
