import { forwardRef } from 'react';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { useAvatarUrl } from '../../utils/avatarCache';
import { useWornFrame } from '../../hooks/useCosmetics';
import './HiveAvatar.scss';
import '../Shop/cosmetics.scss';

/**
 * Hive profile avatar with a 3Speak Pro badge overlaid at the
 * top-right when the user is premium. Wraps the underlying `<img>` in
 * a positioned `<span>` so the badge can be absolutely placed.
 *
 * Props mirror the most common usages of the raw `<img>`:
 *  - username: Hive account (string). Required for the avatar URL +
 *    premium lookup. When empty, renders nothing.
 *  - size: 'small' | 'medium' | 'large'. Default 'small'. Maps to
 *    Hive's avatar size segment.
 *  - className: applied to the WRAPPER span (most existing call sites
 *    style the wrapper, not the img).
 *  - imgClassName: applied to the inner img, in case the caller has
 *    img-specific styles to preserve.
 *  - badgeSize: pixel size of the inline badge SVG.
 *  - frame: true rings the picture with the points shop frame the account
 *    wears (from the site-wide roster, no read per avatar). The img then sits
 *    in a `hive-avatar__face` span and the wrapper gets `hive-avatar--framed`;
 *    the caller sizes the face (the frames with effects over the picture are
 *    size containers) and makes room for the ring.
 *  - alt, onClick, onError, ref: forwarded to the img.
 */
const HiveAvatar = forwardRef(function HiveAvatar(
  {
    username,
    size = 'small',
    className,
    imgClassName,
    badgeSize = 12,
    // false: no corner mark here (the caller draws its own, e.g. outside a clip).
    badge = true,
    frame = false,
    alt,
    onClick,
    onError,
    style,
    // An explicit picture, bypassing images.hive.blog entirely. Their proxy
    // cannot fetch images.3speak.tv -- it answers 403 for a cover and serves its
    // own grey placeholder for an avatar -- so any account whose picture we host
    // ourselves has to be handed over directly or it silently shows a stranger's
    // default face.
    srcOverride,
  },
  ref,
) {
  // Hook first: it has to run on every render, including the empty-username one.
  // Serves a just-uploaded picture directly instead of the cached hive proxy
  // copy (see utils/avatarCache).
  const resolved = useAvatarUrl(username, size || 'small');
  const url = srcOverride || resolved;
  const worn = useWornFrame(frame ? username : null);
  if (!username) return null;
  const img = (
    <img
      ref={ref}
      src={url}
      alt={alt ?? username}
      className={imgClassName}
      onError={onError || ((e) => {
        // images.hive.blog answers an UNKNOWN account with a 500, not a
        // placeholder, so anyone who has no Hive account yet renders as a
        // broken image here. Fall back to the 3Speak mark.
        //
        // The data flag stops a loop if the fallback itself ever fails to
        // load: without it onError would fire again on the new src forever.
        if (e.currentTarget.dataset.fellBack) return;
        e.currentTarget.dataset.fellBack = '1';
        e.currentTarget.src = '/pwa-192x192.png';
      })}
    />
  );
  return (
    <span
      className={`hive-avatar${worn ? ' hive-avatar--framed' : ''}${className ? ` ${className}` : ''}`}
      onClick={onClick}
      style={style}
    >
      {worn ? <span className={`hive-avatar__face avatar-frame is-${worn}`}>{img}</span> : img}
      {badge && (
        <PremiumBadge
          username={username}
          size={badgeSize}
          className="hive-avatar__badge"
          focusable={alt !== ''} // a picture beside its own name is decoration: no extra Tab stop
        />
      )}
    </span>
  );
});

export default HiveAvatar;
