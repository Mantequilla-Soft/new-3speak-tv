import { useTranslation } from 'react-i18next';
import { fundersSummary } from '../../lib/shareBountyApi';

/**
 * "Funded by @a, @b +3": who put money into a Share & earn pool, biggest first.
 * Anyone can fund any video, so this is how a viewer tells a creator's own pool
 * from one somebody else paid for. Nothing when nobody is known.
 */
export default function FundedBy({ bounty, className }) {
  const { t } = useTranslation();
  const s = fundersSummary(bounty);
  if (!s) return null;
  const names = s.names.join(', ');
  return (
    <span className={className}>
      {s.more ? t('shareEarn.fundedByMore', { names, more: s.more }) : t('shareEarn.fundedBy', { names })}
    </span>
  );
}
