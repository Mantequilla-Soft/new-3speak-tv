import { useTranslation } from 'react-i18next';
import { useOffers, openOffer } from '../../lib/offers';
import TimelineRow from './TimelineRow';
import { Icon } from '../v2/Icon';
import './StoryNotifications.scss';
import './OfferNotifications.scss';

/**
 * What 3Speak offered as toasts on this visit (lib/offers.js, utils/offerToast.js):
 * "We shipped an update", the points intro, the witness vote check and the like.
 * On top of the bell's All tab, so offers that arrived together can be opened
 * one after the other. A row opens its popup and leaves the list.
 */
export default function OfferNotifications({ onOpen }) {
  const { t } = useTranslation();
  const offers = useOffers((s) => s.offers);
  const seen = useOffers((s) => s.seen);
  if (!offers.length) return null;

  return (
    <section className="story-notifs-section podcast-notifs-section offer-notifs-section story-notifs-section--dropdown">
      <div className="story-notifs-head">{t('nav.notifications.offers.heading')}</div>
      <ul className="story-notifs story-notifs--dropdown" aria-label={t('nav.notifications.offers.heading')}>
        {offers.map((o) => (
          <TimelineRow
            key={o.id}
            kind="offer"
            unseen={!seen.has(o.id)}
            onOpen={() => { onOpen?.(); openOffer(o.id); }}
            media={<span className="offer-notif-icon" aria-hidden="true"><Icon name={o.icon} size={22} /></span>}
            msg={<b>{o.title}</b>}
            meta={o.description}
          />
        ))}
      </ul>
    </section>
  );
}
