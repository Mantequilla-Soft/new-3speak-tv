import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CHECKER_URL } from '../../utils/config';
import { Dialog, Icon } from '../v2/ui';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { useTranslation } from 'react-i18next';
import './SubscriberTicker.scss';

const avatar = (u) => `/img/u/${u}/avatar/small`;

/**
 * Horizontal news-ticker of active 3Speak Pro subscribers. Click → popup
 * with the full list. Renders nothing until at least one subscriber loads.
 */
export default function SubscriberTicker() {
  const { t } = useTranslation();
  const [subs, setSubs] = useState([]);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    fetch(`${CHECKER_URL}/premium?limit=2000`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setSubs(Array.isArray(d.subscribers) ? d.subscribers : []); })
      .catch(() => { /* best-effort */ });
    return () => { cancelled = true; };
  }, []);

  // Duplicate the list so the marquee loops seamlessly.
  const loop = useMemo(() => [...subs, ...subs], [subs]);
  if (subs.length === 0) return null;

  const goProfile = (u) => { setOpen(false); navigate(`/@${u}`); };

  return (
    <>
      <div
        className="sub-ticker"
        onClick={() => setOpen(true)}
        title={t('profile.subscriberTicker.seeAll')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter') setOpen(true); }}
      >
        <span className="sub-ticker-label">
          <Icon name="workspace_premium" size={18} /> {t('profile.subscriberTicker.count', { count: subs.length })}
        </span>
        <div className="sub-ticker-viewport">
          <div
            className="sub-ticker-track"
            style={{ animationDuration: `${Math.max(20, subs.length * 3)}s` }}
          >
            {loop.map((s, i) => (
              <span className="sub-ticker-item" key={`${s.username}-${i}`}>
                <img src={avatar(s.username)} alt="" loading="lazy" />
                @{s.username}
                <PremiumBadge username={s.username} size={11} />
              </span>
            ))}
          </div>
        </div>
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('profile.subscriberTicker.modalTitle', { n: subs.length })}
        className="sub-modal"
        bodyClassName="sub-modal-body"
      >
        <div className="sub-modal-list">
          {subs.map((s) => (
            <button
              type="button"
              className="sub-modal-item"
              key={s.username}
              onClick={() => goProfile(s.username)}
            >
              <img src={avatar(s.username)} alt="" loading="lazy" />
              <span className="sub-modal-name">@{s.username}<PremiumBadge username={s.username} size={12} /></span>
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}
