import PremiumBadge from '../PremiumBadge/PremiumBadge';
import './AvatarBadge.scss';

/**
 * The small mark on a person's avatar corner, for avatars that are a bare <img>
 * (HiveAvatar draws its own): the badge the account wears from the points shop,
 * else the 3Speak Pro mark, else nothing (components/PremiumBadge decides).
 * Owner 2026-12-01: "add the badge as a little icon like we have it for Pro
 * users; with Pro and a badge, show the badge."
 *
 * The parent must be position: relative (wrap the <img> in
 * <span className="avatar-badge-host"> when it is not). Where a name sits next
 * to the avatar, put <PremiumBadge> after the name instead, like AuthorBadge.
 */
// `focusable` false inside decorative, aria-hidden parts (no tab stop there).
export default function AvatarBadge({ username, size = 10, focusable = true }) {
  return <PremiumBadge username={username} size={size} className="avatar-badge" focusable={focusable} />;
}
