import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, Segmented } from '../v2/ui';
import { formatNumber } from '../../i18n';
import ProPanel from './ProPanel';
import StylePanel from './StylePanel';
import CreatorPanel from './CreatorPanel';
import StreakPanel from './StreakPanel';
import SpotlightPanel from './SpotlightPanel';
import RequestPanel from './RequestPanel';
import './Shop.scss';

/** Which shop items each tab sells: a tab shows while one of them is on. */
const TABS = {
  pro: ['proday'],
  style: ['cosmetic'],
  creator: ['publishslot', 'audiolong', 'minutes'],
  streak: ['streakfreeze', 'storyfreeze'],
  spotlight: ['spotlight'],
  request: ['request'],
};
const PANELS = { pro: ProPanel, style: StylePanel, creator: CreatorPanel, streak: StreakPanel, spotlight: SpotlightPanel, request: RequestPanel };

/**
 * The points shop window: Pro days, cosmetics, creator extras, streak freezes,
 * the home spotlight auction and video requests, for the signed-in account.
 * `shop` is the catalog (hangouts GET /points/shop), `balance` the points on
 * hand, `tab` the one to open on (the wallet's spend list picks it),
 * `prefill` fills a tab in (`{ creator }` for a request from a profile).
 */
export default function ShopDialog({ open, onClose, tab = 'pro', shop, balance = 0, prefill }) {
  const { t } = useTranslation();
  const items = shop?.items || {};
  const tabs = Object.keys(TABS).filter((k) => TABS[k].some((id) => items[id]?.enabled));
  const [cur, setCur] = useState(tab);
  useEffect(() => { if (open) setCur(tab); }, [open, tab]);
  const active = tabs.includes(cur) ? cur : tabs[0];
  const Panel = PANELS[active];

  return (
    <Dialog open={open} onClose={onClose} title={t('shop.title')} sub={t('shop.balance', { n: formatNumber(balance) })}
      closeLabel={t('common.actions.close')} width={720} className="shop-dlg">
      {tabs.length > 1 && (
        <Segmented scroll label={t('shop.title')} value={active} onChange={setCur}
          options={tabs.map((k) => ({ value: k, label: t(`shop.tabs.${k}`) }))} />
      )}
      <div className="shop-dlg__body">
        {!shop ? <p className="v2-meta" role="status">{t('shop.loading')}</p>
          : Panel ? <Panel shop={shop} balance={balance} prefill={prefill} /> : <p className="v2-meta">{t('shop.nothing')}</p>}
      </div>
    </Dialog>
  );
}
