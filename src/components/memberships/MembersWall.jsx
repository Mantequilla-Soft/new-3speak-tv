import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../v2/ui';
import { Icon } from '../v2/Icon';
import AccountImg from '../HiveAvatar/AccountImg';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { formatDate } from '../../i18n';
import { useMembersWall, useMembershipSettings } from '../../hooks/useMemberships';
import MemberBadge from './MemberBadge';
import JoinMembershipButton from './JoinMembershipButton';
import './memberships.scss';

/**
 * The members wall on a channel's profile (perk `wall`): every member with
 * their badge and months. Shown only when the creator switched the wall on.
 */
export default function MembersWall({ channel }) {
  const { t } = useTranslation();
  const { data: settings } = useMembershipSettings(channel);
  const { data: members = [], isLoading } = useMembersWall(channel, !!settings?.perks?.wall);
  if (!settings?.perks?.wall) return null;
  const look = (m) => ({ color: settings.color, badgeName: settings.badgeName, months: m.months });
  return (
    <section className="members-wall">
      <h3 className="members-wall__head">
        <Icon name="diversity_3" size={20} />
        <span>{t('memberships.wall.title', { channel })}</span>
        {members.length > 0 && <span className="members-wall__count">{t('memberships.wall.count', { count: members.length })}</span>}
      </h3>
      {!isLoading && members.length === 0 ? (
        <EmptyState icon="diversity_3" title={t('memberships.wall.empty')} action={<JoinMembershipButton channel={channel} variant="primary" />} />
      ) : (
        <ul className="members-wall__grid">
          {members.map((m) => (
            <li key={m.member}>
              <Link to={`/@${m.member}`} className="members-wall__item">
                <AccountImg account={m.member} alt="" loading="lazy" />
                <span className="members-wall__who">
                  <b className="member-name" style={{ '--member-color': settings.color }}>{m.member}<PremiumBadge username={m.member} size={11} /></b>
                  <MemberBadge look={look(m)} channel={channel} />
                  {m.since && <span>{t('memberships.wall.since', { date: formatDate(m.since) })}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
