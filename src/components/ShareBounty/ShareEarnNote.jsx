import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { formatTimeAgo } from '../../i18n';
import { potsText } from './poolMoney';
import FundedBy from './FundedBy';
import './ShareBounty.scss';

/**
 * The line in the share sheet of a video with a Share & earn pool: how much is
 * in it and when it ends, and that the link counts views for you (signed in) or
 * how to get one (signed out), and who funded it. Links to /share-earn
 * (`onNavigate`: close the sheet).
 */
export default function ShareEarnNote({ bounty, signedIn, onNavigate }) {
  const { t } = useTranslation();
  if (!bounty) return null;
  const vars = {
    amount: potsText(t, bounty),
    when: bounty.endsAt ? formatTimeAgo(bounty.endsAt) : '',
  };
  return (
    <p className="share-earn-note">
      <Icon name="payments" size={18} className="share-earn-note__icon" />
      <span>
        {signedIn ? t('shareEarn.watch.noteOf', vars) : t('shareEarn.watch.noteSignedOutOf', vars)}{' '}
        <Link to="/share-earn" className="share-earn-note__link" onClick={onNavigate}>{t('shareEarn.watch.howLink')}</Link>
        <FundedBy bounty={bounty} className="share-earn-note__funders" />
      </span>
    </p>
  );
}
