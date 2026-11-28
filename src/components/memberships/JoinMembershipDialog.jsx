import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import DialogShell from '../modal/DialogShell';
import { Banner, Button, ChoiceCard, Segmented } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { useAppStore } from '../../lib/store';
import { useHangoutOptional } from '../../context/HangoutContext';
import { formatDate, formatNumber } from '../../i18n';
import { toastIn } from '../../utils/toast';
import { callSubsContract, pollTxStatus } from '../../utils/vscContract';
import { KeyTypes } from '@aioha/aioha';
import {
  MEMBER_ASSETS,
  MEMBER_INTERVALS,
  assetLabel,
  offersMemberships,
  payOfferNative,
  joinWithPoints,
  payFailText,
} from '../../lib/memberships';
import { useMembershipSettings, useMembershipCheck, useRefreshMemberships } from '../../hooks/useMemberships';
import MemberBadge from './MemberBadge';
import './memberships.scss';

const toast = toastIn('Memberships');

const fmtPrice = (n) => formatNumber(n, { maximumFractionDigits: 3 });

/** The perks a channel's settings promise, in the order members read them. */
export function perkLines(t, settings) {
  const p = settings?.perks || {};
  return [
    ['palette', t('memberships.perks.color')],
    ['military_tech', t('memberships.perks.memberBadge')],
    ['lock_open', t('memberships.perks.videos')],
    p.earlyAccess && ['schedule', t('memberships.perks.earlyAccess')],
    p.chatOnly && ['forum', t('memberships.perks.chatOnly')],
    p.polls && ['poll', t('memberships.perks.polls')],
    p.stories && ['history_toggle_off', t('memberships.perks.stories')],
    p.emotes && ['mood', t('memberships.perks.emotes')],
    p.newMemberAlert && ['celebration', t('memberships.perks.newMemberAlert')],
    p.wall && ['diversity_3', t('memberships.perks.wall')],
    settings?.shopDiscountPct > 0 && ['percent', t('memberships.perks.discount', { pct: settings.shopDiscountPct })],
  ].filter(Boolean);
}

/**
 * Join a channel (spec section 5): pick HBD, HIVE or 3SP and a plan, pay.
 * HBD/HIVE go through the subs contract like 3Speak Pro (one wallet signature,
 * with the Magi top-up in it); 3SP goes through the points server, which
 * answers 409 token_required until the token pays for memberships.
 * A member sees their status and can add time (or cancel when the checker
 * says which offer they are on).
 */
export default function JoinMembershipDialog({ open, onClose, channel }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const hangout = useHangoutOptional();
  const login = hangout?.pointsLogin || hangout?.retryLogin;
  const refresh = useRefreshMemberships();
  const { data: settings, isLoading } = useMembershipSettings(open ? channel : null);
  const { data: membership } = useMembershipCheck(open ? channel : null, user);
  const isMember = membership?.member === true;

  const offers = useMemo(() => (settings?.offers || []).filter((o) => o.offerId && o.intervals.length), [settings]);
  const assets = MEMBER_ASSETS.filter((a) => offers.some((o) => o.asset === a));
  const [asset, setAsset] = useState(null);
  const [interval, setInterval] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | approve | confirming | pending | done | error
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);

  const shownAsset = assets.includes(asset) ? asset : assets[0] || null;
  const offer = offers.find((o) => o.asset === shownAsset) || null;
  const plans = offer ? MEMBER_INTERVALS.map((i) => offer.intervals.find((x) => x.interval === i)).filter(Boolean) : [];
  const plan = plans.find((p) => p.interval === interval) || plans[0] || null;

  useEffect(() => {
    if (!open) { setPhase('idle'); setError(null); }
  }, [open]);

  const busy = phase === 'approve' || phase === 'confirming';

  const pay = async () => {
    if (!user || !offer || !plan || busy) return;
    setError(null);
    setPhase('approve');
    try {
      if (shownAsset === '3sp') {
        const out = await joinWithPoints({
          login, user, channel, offerId: offer.offerId, interval: plan.interval,
          onPending: () => setPhase('pending'),
        });
        if (!out.ok) {
          const why = payFailText(out);
          setPhase(why ? 'error' : 'idle');
          setError(why);
          return;
        }
      } else {
        await payOfferNative({
          user, offerId: offer.offerId, interval: plan.interval, price: plan.price, asset: shownAsset,
          onProgress: ({ elapsed }) => { setPhase('confirming'); setSeconds(elapsed); },
        });
      }
      setPhase('done');
      toast.success(t('memberships.join.done', { channel }));
      refresh();
    } catch (err) {
      const why = payFailText({ message: err?.message });
      setPhase(why ? 'error' : 'idle');
      setError(why);
    }
  };

  const cancel = async () => {
    if (!membership?.offerId || busy) return;
    setError(null);
    setPhase('approve');
    try {
      const res = await callSubsContract('cancel_subscription', String(Number(membership.offerId)), [], KeyTypes.Active);
      const out = await pollTxStatus(res.result, 120000, ({ elapsed }) => { setPhase('confirming'); setSeconds(elapsed); });
      if (out.status !== 'success') throw new Error(out.result || t('memberships.errors.contract'));
      setPhase('idle');
      toast.success(t('memberships.join.cancelled'));
      refresh();
    } catch (err) {
      const why = payFailText({ message: err?.message });
      setPhase(why ? 'error' : 'idle');
      setError(why);
    }
  };

  const title = isMember ? t('memberships.join.memberTitle', { channel }) : t('memberships.join.title', { channel });
  const canPay = !!user && offersMemberships(settings) && !!plan && user !== channel;
  const footer = canPay && phase !== 'done' ? (
    <div className="mjoin__foot">
      {isMember && membership?.offerId && (
        <Button variant="danger" size={44} onClick={cancel} disabled={busy}>{t('memberships.join.cancel')}</Button>
      )}
      <Button variant="primary" size={44} icon="stars" onClick={pay} loading={busy} disabled={busy}>
        {isMember ? t('memberships.join.renew') : t('memberships.join.pay', { price: fmtPrice(plan.price), asset: assetLabel(shownAsset) })}
      </Button>
    </div>
  ) : null;

  return (
    <DialogShell open={open} onClose={onClose} busy={busy} title={title} sub={isMember ? null : t('memberships.join.sub')} footer={footer} width={480} tone="cyan">
      <div className="mjoin">
        {isMember && (
          <div className="mjoin__status">
            <Icon name="verified" size={24} fill />
            <div>
              <MemberBadge look={{ color: membership.color, badgeName: membership.badgeName, months: membership.months }} channel={channel} />
              {membership.since && <span> {t('memberships.join.since', { date: formatDate(membership.since) })}</span>}
              {membership.paidUntil && <span> · {t('memberships.join.paidUntil', { date: formatDate(membership.paidUntil) })}</span>}
            </div>
          </div>
        )}

        {!user && <Banner tone="info">{t('memberships.join.loginRequired')}</Banner>}
        {user && user === channel && <Banner tone="neutral">{t('memberships.join.ownChannel')}</Banner>}
        {!isLoading && !offersMemberships(settings) && <Banner tone="neutral">{t('memberships.join.noOffers')}</Banner>}

        {offersMemberships(settings) && (
          <>
            {assets.length > 1 && (
              <div>
                <div className="v2-eyebrow">{t('memberships.join.payWith')}</div>
                <Segmented
                  label={t('memberships.join.payWith')}
                  value={shownAsset}
                  onChange={(a) => { setAsset(a); setInterval(null); setError(null); }}
                  options={assets.map((a) => ({ value: a, label: assetLabel(a), disabled: busy }))}
                />
              </div>
            )}
            <div>
              <div className="v2-eyebrow">{t('memberships.join.plan')}</div>
              <div className="mjoin__plans" role="radiogroup" aria-label={t('memberships.join.plan')}>
                {plans.map((p) => (
                  <ChoiceCard
                    key={p.interval}
                    tone="cyan"
                    selected={plan?.interval === p.interval}
                    disabled={busy}
                    onClick={() => setInterval(p.interval)}
                    title={t(`memberships.intervals.${p.interval}`)}
                    sub={<span className="mjoin__price">{fmtPrice(p.price)} {assetLabel(shownAsset)}</span>}
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="v2-eyebrow">{t('memberships.perks.title')}</div>
              <ul className="mjoin__perks">
                {perkLines(t, settings).map(([icon, text]) => (
                  <li key={icon}><Icon name={icon} size={16} /><span>{text}</span></li>
                ))}
              </ul>
            </div>
            <p className="mjoin__note">{shownAsset === '3sp' ? t('memberships.join.pointsNote') : t('memberships.join.nativeNote')}</p>
          </>
        )}

        {phase === 'approve' && <div className="mjoin__progress" role="status"><Icon name="progress_activity" size={16} className="v2-spin" />{t('memberships.join.approve')}</div>}
        {phase === 'confirming' && <div className="mjoin__progress" role="status"><Icon name="progress_activity" size={16} className="v2-spin" />{t('memberships.join.confirming', { seconds })}</div>}
        {phase === 'pending' && <Banner tone="info">{t('memberships.join.pending')}</Banner>}
        {phase === 'done' && <Banner tone="info" icon="check_circle">{t('memberships.join.done', { channel })}</Banner>}
        {phase === 'error' && error && <Banner tone="warn">{error}</Banner>}
      </div>
    </DialogShell>
  );
}
