import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DialogShell from '../modal/DialogShell';
import { Icon } from '../v2/Icon';
import './MeterInfo.scss';

// The account menu sits at z-index 100000; its popups go above it.
const OVER_MENU = 100060;

/** The small (i) beside a figure in the account menu. */
export function InfoButton({ label, onClick }) {
  return (
    <button
      type="button"
      className="pn-info"
      aria-label={label}
      title={label}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}
    >
      <Icon name="info" size={14} />
    </button>
  );
}

/**
 * What one figure of the account menu means (owner 2026-12-19): voting power,
 * resource credits, 3Speak Points or the helper score. A bottom sheet on phones.
 *
 * @param {'vp'|'rc'|'points'|'helper'} kind
 * @param {string}   value    the figure as the menu shows it ("87.50%", "589", "+12%")
 * @param {object}   helper   the helper score (src/lib/helperScore.js), for kind 'helper'
 * @param {function} onClose
 * @param {function} onLeave  closes the whole menu (the wallet link)
 */
export default function MeterInfo({ kind, value, helper, onClose, onLeave }) {
  const { t } = useTranslation();
  if (!kind) return null;
  const title = {
    vp: t('nav.profile.votingPower'),
    rc: t('nav.profile.resourceCredits'),
    points: t('nav.profile.points'),
    helper: t('nav.profile.helper'),
  }[kind];
  const vars = helper ? { max: helper.maxPercent, days: helper.days } : {};
  // Voting power, resource credits and points all live in the wallet.
  const footer = kind !== 'helper' ? (
    <Link to="/wallet" className="v2-btn v2-btn--primary is-next" onClick={() => { onClose(); onLeave?.(); }}>
      <span className="v2-btn__label">{t('nav.profile.info.wallet')}</span>
      <Icon name="arrow_forward" size={24} />
    </Link>
  ) : null;
  return (
    <DialogShell
      onClose={onClose}
      title={title}
      sub={value != null ? t('nav.profile.info.yours', { value }) : undefined}
      width={440}
      zIndex={OVER_MENU}
      isolate
      className="meter-info"
      footer={footer}
    >
      <p>{t(`nav.profile.info.${kind}.p1`, vars)}</p>
      <p>{t(`nav.profile.info.${kind}.p2`, vars)}</p>
      <p>{t(`nav.profile.info.${kind}.p3`, vars)}</p>
      {kind === 'helper' && helper && (
        <div className="meter-info__mine">
          <strong>{t('nav.profile.helperCount', { days: helper.days, count: helper.helped })}</strong>
          <ul>
            {['comments', 'remixes', 'boosts', 'tags'].map((k) => (
              <li key={k}><span>{t(`nav.profile.info.helper.kinds.${k}`)}</span><b className="num">{helper[k] || 0}</b></li>
            ))}
          </ul>
        </div>
      )}
    </DialogShell>
  );
}
