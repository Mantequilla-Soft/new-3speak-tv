import { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { useAvatarUrl } from '../../utils/avatarCache';
import { Link, useNavigate } from 'react-router-dom';
import { toastIn } from '../../utils/toast';
import { getFollowers, getRelationshipBetweenAccounts } from '../../hive-api/api';
import { followWithAioha, isLoggedIn } from '../../hive-api/aioha';
import { useAppStore } from '../../lib/store';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { useWornFrame } from '../../hooks/useCosmetics';
import '../Shop/cosmetics.scss';
import NotifyLevelButton from '../NotifyLevel/NotifyLevelButton';
import { useTranslation } from 'react-i18next';
import './AuthorBadge.scss';

// Every toast from this module is headed "Profile"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Profile');

// `subtitle` replaces the followers line — used by rails that describe the
// creator by something other than their follower count ("3 shorts / 2 videos").
// `followLockedReason` disables Follow and explains why. Following writes a
// custom_json naming the target account, so it cannot work when that account
// does not exist on chain yet — the caller knows that, this component does not.
// A `reputation` prop from older callers is ignored: no board shows a score.
function AuthorBadge({ author, onClick, followersCount, fetchFollowers, showFollow, isFollowing: isFollowingProp, onFollow, noLink, compact, color, tabHint, subtitle, followLockedReason = null, offChainAuthor = false }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAppStore();
  // Someone with no Hive account is still SOMEBODY: while incubating, `user` is
  // null and their handle lives here instead. Without it every self-comparison
  // below failed and they were offered a Follow button on their own content.
  const incubationHandle = useAppStore((st) => st.incubationHandle);
  const me = user || incubationHandle;
  const [localFollowers, setLocalFollowers] = useState(null);
  const [following, setFollowing] = useState(isFollowingProp ?? false);
  const [followLoading, setFollowLoading] = useState(false);

  // Sync from prop when it changes
  useEffect(() => {
    if (isFollowingProp != null) setFollowing(isFollowingProp);
  }, [isFollowingProp]);

  // Check actual follow status from blockchain when showFollow is true
  useEffect(() => {
    if (!showFollow || !author || !me || author === me || isFollowingProp != null) return;
    if (offChainAuthor) {
      // Their follow graph is not on chain, so the Hive relationship below
      // would always answer "no" and the button would keep offering Follow to
      // someone who already had.
      let alive = true;
      import('../../lib/incubation')
        .then((m) => m.fetchIncubationProfile(author, me))
        .then((d) => { if (alive) setFollowing(!!d?.viewerFollows); })
        .catch(() => { /* leave it as it is */ });
      return () => { alive = false; };
    }
    if (followLockedReason) return; // no on-chain relationship to look up
    let cancelled = false;
    getRelationshipBetweenAccounts(user, author).then((relation) => {
      if (!cancelled && relation?.follows != null) {
        setFollowing(relation.follows);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [author, user, showFollow, isFollowingProp, followLockedReason]);

  useEffect(() => {
    if (!fetchFollowers || followersCount != null || !author) return;
    let cancelled = false;
    getFollowers(author).then((data) => {
      if (!cancelled && data?.follower_count != null) {
        setLocalFollowers(data.follower_count);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [author, fetchFollowers, followersCount]);

  const displayFollowers = followersCount ?? localFollowers;

  const handleClick = (e) => {
    e.stopPropagation();
    if (onClick) {
      e.preventDefault();
      onClick(author);
    }
    if (noLink) {
      e.preventDefault();
      navigate(`/@${author}`);
    }
  };

  const handleFollow = useCallback(async (e) => {
    e.preventDefault();
    e.stopPropagation();

    // isLoggedIn() is the wallet check. An incubating viewer passes none of it
    // and still follows perfectly well, so it only gates the on-chain path.
    if (!offChainAuthor && !isLoggedIn() && !incubationHandle) {
      toast.error(t('profile.follow.loginRequired'));
      return;
    }

    if (followLoading) return;

    const willFollow = !following;
    setFollowLoading(true);
    setFollowing(willFollow);

    try {
      if (offChainAuthor) {
        // The target has no Hive account, so a custom_json naming them would be
        // broadcast at nothing. These follows live in the incubation store, and
        // the person is told when the account arrives so they can follow for
        // real.
        const { followIncubationUser } = await import('../../lib/incubation');
        await followIncubationUser(author, willFollow);
      } else {
        await followWithAioha(author, willFollow);
      }
      toast.success(willFollow ? t('profile.follow.followed', { user: author }) : t('profile.follow.unfollowed', { user: author }));
      if (onFollow) onFollow(author, willFollow);
    } catch (err) {
      setFollowing(!willFollow);
      toast.error(willFollow ? t('profile.follow.followFailed', { error: err.message }) : t('profile.follow.unfollowFailed', { error: err.message }));
    } finally {
      setFollowLoading(false);
    }
  }, [author, following, followLoading, onFollow, offChainAuthor, incubationHandle, t]);

  // A warm-up author has no Hive account, so no Hive avatar to request (it can only
  // 404): no name makes useAvatarUrl return the 3Speak mark straight away.
  const avatarUrl = useAvatarUrl(offChainAuthor ? null : author, 'small');
  // The points shop frame the author wears (lib/cosmetics.js), as on their profile.
  const frame = useWornFrame(offChainAuthor ? null : author);
  // The frames with effects over the picture (flames, glitch...) are size
  // containers (cosmetics.scss), so the wrapper cannot take its size from the
  // picture: it copies the picture's size, whichever page stylesheet sets it.
  const faceRef = useRef(null);
  useLayoutEffect(() => {
    const face = faceRef.current;
    const pic = face?.querySelector('img');
    if (!frame || !pic) return undefined;
    const fit = () => {
      face.style.width = `${pic.offsetWidth}px`;
      face.style.height = `${pic.offsetHeight}px`;
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(pic);
    return () => ro.disconnect();
  }, [frame]);

  const img = (
    <img
      // Through the avatar cache, not straight at images.hive.blog: that proxy
      // cannot read images.3speak.tv and answers with its own grey face at
      // 200, so every new user whose picture we host appeared as a stranger in
      // every comment thread. The cache resolves the real one in the
      // background and re-renders when it lands.
      src={avatarUrl}
      alt=""
      onError={(e) => {
        // images.hive.blog answers an UNKNOWN account with a 500, not a
        // placeholder, so anyone who has no Hive account yet renders as a
        // broken image here. Fall back to the 3Speak mark.
        //
        // The data flag stops a loop if the fallback itself ever fails to
        // load: without it onError would fire again on the new src forever.
        if (e.currentTarget.dataset.fellBack) return;
        e.currentTarget.dataset.fellBack = '1';
        e.currentTarget.src = '/pwa-192x192.png';
      }}
    />
  );

  const inner = (
    <>
      {frame ? <span ref={faceRef} className={`author-badge-face avatar-frame is-${frame}`}>{img}</span> : img}
      <div className="author-text">
        <span className="author-name-row">
          {/* The bare name, as every board draws it (02 creator chip and
              comments, 20a cards): no "@", no reputation score. */}
          <span className="author-name">{author}</span>
          <PremiumBadge username={author} size={11} />
        </span>
        {subtitle ? (
          <span className="followers-count">{subtitle}</span>
        ) : displayFollowers != null && (
          <span className="followers-count">{t('profile.authorBadge.followers', { count: displayFollowers })}</span>
        )}
      </div>
    </>
  );

  const showFollowBtn = showFollow && author !== me;

  return (
    <div className={`author-badge${compact ? ' compact' : ''}`}>
      {noLink ? (
        <span className="author-badge-link" onClick={handleClick}>
          {inner}
        </span>
      ) : (
        <Link to={tabHint ? `/@${author}?tab=${tabHint}` : `/@${author}`} className="author-badge-link" onClick={handleClick}>
          {inner}
        </Link>
      )}
      {showFollowBtn && (
        <button
          className={`follow-btn ${following ? 'following' : ''}`}
          onClick={followLockedReason ? (e) => { e.preventDefault(); e.stopPropagation(); } : handleFollow}
          disabled={followLoading}
          // aria-disabled rather than disabled: a disabled button fires no
          // mouse events, so the title explaining the lock would never show.
          aria-disabled={followLockedReason ? true : undefined}
          title={followLockedReason || undefined}
          style={color && following ? { color } : undefined}
        >
          {followLoading ? '...' : following ? t('common.actions.following') : t('common.actions.follow')}
        </button>
      )}
      {/* The bell (All / Highlights / Off) once followed; not in compact rows. */}
      {showFollowBtn && following && me && !compact && <NotifyLevelButton creator={author} variant="compact" />}
    </div>
  );
}

export default AuthorBadge;
