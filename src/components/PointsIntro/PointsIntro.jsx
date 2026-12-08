import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Icon } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { useAppStore } from '../../lib/store';
import { usePointsInfo } from '../Wallet/channelPoints';
import { offerToast, withdrawOffer } from '../../utils/offerToast';
import './PointsIntro.scss';

// Pages it never covers (same as the other popups): a landing page for people
// from outside 3Speak, and the stream recorder's page.
const SILENT_ROUTES = ['/advertise', '/egress-stream', '/tip'];
const isSilentRoute = (pathname) => {
  const p = String(pathname || '').toLowerCase();
  return SILENT_ROUTES.some((r) => p === r || p.startsWith(`${r}/`));
};
const isAutomated = () => typeof navigator !== 'undefined'
  && (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent || ''));

/** Seen once per account in this browser. */
export const seenKey = (user) => `3speak_points_intro_v1:${String(user || '').toLowerCase()}`;
const readSeen = (user) => { try { return localStorage.getItem(seenKey(user)) === '1'; } catch { return true; } };
const markSeen = (user) => { try { localStorage.setItem(seenKey(user), '1'); } catch { /* private mode */ } };

/** Another popup is open (the update notes, an announcement, a sign-in): wait for it. */
const otherDialogOpen = () => typeof document !== 'undefined'
  && !!document.querySelector('[role="dialog"]:not(.points-intro), .v2-dialog:not(.points-intro)');

const TOAST_ID = 'points-intro';

const WAIT_MS = 2500;
const RETRY_MS = 3000;

const TILES = [
  { id: 'earn', icon: 'savings' },
  { id: 'spend', icon: 'shopping_bag' },
  { id: 'send', icon: 'send' },
];

/**
 * A one-time introduction to 3Speak Points for a signed-in account: what they
 * are, the balance, and the three things to do with them (earn, spend, send).
 * "Open my points" goes to the wallet with the points tile open. Offered once
 * per account in this browser as a toast (owner 2026-12-08: information is no
 * popup of its own); clicking the toast opens the introduction, and closing the
 * toast or letting it run out counts as seen. Only when the live server has
 * points for them, never while a popup is open and never on the silent
 * pages. Alongside "We shipped an update" it stacks under it (owner 2026-12-08:
 * offers that arrive together are all visible). `?pointsintro=1` opens the
 * introduction straight away (for a look on preview).
 */
export default function PointsIntro() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const user = useAppStore((s) => s.user);
  const authenticated = useAppStore((s) => s.authenticated);
  const info = usePointsInfo(authenticated && user ? user : null);
  const [open, setOpen] = useState(false);
  const offeredRef = useRef(false);
  const forced = new URLSearchParams(search).get('pointsintro') === '1';

  useEffect(() => {
    if (!info || !user || open || (offeredRef.current && !forced)) return undefined;
    if (!forced && (isSilentRoute(pathname) || isAutomated() || readSeen(user))) return undefined;
    let timer;
    const offer = () => {
      offeredRef.current = true;
      offerToast('Wallet', {
        id: TOAST_ID,
        title: t('shop.intro.title'),
        // The balance, and what they are for.
        description: [`${t('shop.intro.balance')} ${formatNumber(info.balance)}`, ...TILES.map((x) => t(`shop.intro.${x.id}.title`))].join(' · '),
        icon: 'toll',
        label: t('common.actions.view'),
        onOpen: () => setOpen(true),
        onGone: () => markSeen(user),
      });
    };
    const tryOpen = () => {
      if (!forced && otherDialogOpen()) { timer = setTimeout(tryOpen, RETRY_MS); return; }
      if (forced) setOpen(true); else offer();
    };
    timer = setTimeout(tryOpen, forced ? 300 : WAIT_MS);
    return () => clearTimeout(timer);
  }, [info, user, pathname, forced, open, t]);

  // Signed out or another account: the offer leaves the bell.
  useEffect(() => () => withdrawOffer(TOAST_ID), [user]);

  if (!open || !info) return null;
  const close = () => { markSeen(user); setOpen(false); };
  const go = () => { close(); navigate(`/wallet/${encodeURIComponent(user)}?points=open`); };

  return (
    <Dialog open onClose={close} title={t('shop.intro.title')} closeLabel={t('common.actions.close')} width={480}
      className="points-intro"
      footer={(
        <div className="points-intro__actions">
          <Button variant="primary" size={48} block icon="toll" onClick={go}>{t('shop.intro.open')}</Button>
          <Button variant="ghost" size={40} block center onClick={close}>{t('shop.intro.later')}</Button>
        </div>
      )}>
      <div className="points-intro__hero">
        <span className="points-intro__coin" aria-hidden="true"><Icon name="toll" size={40} /></span>
        <p>{t('shop.intro.lead')}</p>
        <span className="points-intro__balance">
          {t('shop.intro.balance')} <b className="num">{formatNumber(info.balance)}</b>
        </span>
      </div>
      <ul className="points-intro__tiles">
        {TILES.map((tile) => (
          <li key={tile.id}>
            <span className="points-intro__icon"><Icon name={tile.icon} size={22} /></span>
            <div>
              <b>{t(`shop.intro.${tile.id}.title`)}</b>
              <span>{t(`shop.intro.${tile.id}.text`)}</span>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
