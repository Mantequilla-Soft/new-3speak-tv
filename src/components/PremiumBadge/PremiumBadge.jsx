import { useTranslation } from 'react-i18next';
import { usePremiumBadge } from '../../hooks/usePremiumStatus';
import { useWornBadge } from '../../hooks/useCosmetics';
import { Icon } from '../v2/Icon';
import './PremiumBadge.scss';

/**
 * Tiny "3Speak Pro" indicator, or the badge the account wears from the points
 * shop in its place (a worn badge wins over Pro): the workspace_premium symbol, in
 * `currentColor` so it blends with whatever container it's dropped into.
 * Returns null when the user has no premium flag — safe to drop next to
 * any avatar without per-call gating.
 *
 * Props:
 *   username — Hive account to check. When unset, renders nothing.
 *   size     — pixel size of the inline SVG (default 14).
 *   title    — tooltip shown on hover.
 *   className — extra class for layout tweaks at the callsite.
 */
export default function PremiumBadge({ username, size = 14, title = '3Speak Pro', className, focusable = true }) {
  const { t } = useTranslation();
  const pro = usePremiumBadge(username);
  // A badge from the points shop takes the Pro mark's place (owner 2026-12-01):
  // the same spot on every avatar, and it wins over Pro.
  const worn = useWornBadge(username);
  if (worn) {
    const name = t(`shop.cosmetics.${worn.id}`);
    return (
      <span
        className={`hh-premium-badge is-cosmetic${className ? ` ${className}` : ''}`}
        data-tooltip={name}
        aria-label={name}
        role="img"
        tabIndex={focusable ? 0 : undefined}
        style={{ fontSize: Math.round(size * 1.05) }}
      >
        {worn.emoji}
      </span>
    );
  }
  if (!pro) return null;

  return (
    <span
      className={`hh-premium-badge${className ? ` ${className}` : ''}`}
      // `data-tooltip` powers the custom CSS hover tooltip (fast +
      // branded). aria-label keeps screen readers covered. No `title`
      // attribute — it'd double up with the native OS tooltip and
      // flash 500ms after ours appears.
      data-tooltip={title}
      aria-label={title}
      role="img"
      tabIndex={focusable ? 0 : undefined}
    >
      {/* 30c: the Pro mark is Material Symbols' workspace_premium, filled. */}
      <Icon name="workspace_premium" size={size} fill />
    </span>
  );
}
