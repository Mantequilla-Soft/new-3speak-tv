import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { Progress } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { useHelperScoreStatus } from '../../lib/helperScore';
import MeterInfo, { InfoButton } from '../nav/MeterInfo';
import './HelperScoreCard.scss';

const KINDS = ['comments', 'remixes', 'boosts', 'tags'];

/**
 * The helper score in the wallet (owner 2026-12-20): how much higher your own
 * videos rank because you help OTHER creators (checker GET /helper/:username,
 * src/lib/helperScore.js). The lift and how far it is from the cap, how many
 * creators you helped and in which ways, a way to find videos to help, and the
 * same (i) explainer as the account menu. While it loads, a skeleton of the
 * same size holds its half of the row (so the quests beside it never take the
 * whole row for a moment); nothing shows when the checker has no score for us
 * (an older checker, the score switched off).
 */
export default function HelperScoreCard({ user }) {
  const { t } = useTranslation();
  const { helper, loading } = useHelperScoreStatus(user);
  const [info, setInfo] = useState(false);
  const title = t('wallet.helper.title');
  if (!helper) return loading ? <HelperSkeleton t={t} title={title} /> : null;

  const lift = `+${formatNumber(helper.percent)}%`;
  const none = !helper.helped;
  return (
    <section className={cx('wallet-v2__card', 'helper-card', none && 'is-none')} aria-label={title}>
      <div className="wallet-v2__card-head">
        <b className="helper-card__title">
          {title}
          <InfoButton label={t('nav.profile.info.open', { name: title })} onClick={() => setInfo(true)} />
        </b>
      </div>
      <div className="wallet-v2__card-sub">{t('wallet.helper.sub')}</div>

      <div className="helper-card__body">
        <div className="helper-card__lift">
          <div className="helper-card__value">
            <strong className="num">{lift}</strong>
            <span>{t('wallet.helper.ofMax', { max: helper.maxPercent })}</span>
          </div>
          <Progress value={(helper.percent / helper.maxPercent) * 100} label={title} />
        </div>
        <dl className="helper-card__kinds">
          {KINDS.map((k) => (
            <div key={k}>
              <dt>{t(`nav.profile.info.helper.kinds.${k}`)}</dt>
              <dd className="num">{formatNumber(helper[k] || 0)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="helper-card__foot">
        <span>
          {none
            ? t('wallet.helper.empty')
            : t('nav.profile.helperCount', { days: helper.days, count: formatNumber(helper.helped) })}
        </span>
        <Link to="/new" className="helper-card__find">
          {t('wallet.helper.find')}
          <Icon name="chevron_right" size={18} />
        </Link>
      </div>

      {info && <MeterInfo kind="helper" value={lift} helper={helper} onClose={() => setInfo(false)} />}
    </section>
  );
}

// The card's own head, sub and kind names, grey lines where the numbers go.
function HelperSkeleton({ t, title }) {
  return (
    <section className="wallet-v2__card helper-card is-loading" aria-label={title} aria-busy="true">
      <div className="wallet-v2__card-head">
        <b className="helper-card__title">{title}</b>
      </div>
      <div className="wallet-v2__card-sub">{t('wallet.helper.sub')}</div>
      <div className="helper-card__body" aria-hidden="true">
        <div className="helper-card__lift">
          <div className="helper-card__value">
            <strong><span className="v2-skeleton is-line helper-card__skel is-lift" /></strong>
          </div>
          <Progress value={0} />
        </div>
        <dl className="helper-card__kinds">
          {KINDS.map((k) => (
            <div key={k}>
              <dt>{t(`nav.profile.info.helper.kinds.${k}`)}</dt>
              <dd><span className="v2-skeleton is-line helper-card__skel is-num" /></dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="helper-card__foot" aria-hidden="true">
        <span><span className="v2-skeleton is-line helper-card__skel is-foot" /></span>
      </div>
    </section>
  );
}
