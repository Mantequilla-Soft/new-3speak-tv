import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import './memberships.scss';

/**
 * The member badge next to a name inside a channel (comments under its videos,
 * the members wall): the creator's badge name and colour, and how many months
 * this person has been a member. `look` = { color, badgeName, months }.
 */
export default function MemberBadge({ look, channel, className }) {
  const { t } = useTranslation();
  if (!look) return null;
  const name = look.badgeName || t('memberships.badge.default');
  const months = Math.max(0, Number(look.months) || 0);
  const label = months > 0 ? t('memberships.badge.months', { count: months }) : t('memberships.badge.newMember');
  return (
    <span
      className={['member-badge', className].filter(Boolean).join(' ')}
      style={{ '--member-color': look.color }}
      title={channel ? t('memberships.badge.title', { name, channel }) : name}
    >
      <Icon name="stars" size={12} fill />
      <span className="member-badge__name">{name}</span>
      <span className="member-badge__months">{label}</span>
    </span>
  );
}
