import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Banner, Button, Field, Segmented, StatTile } from '../v2/ui';
import { Icon } from '../v2/Icon';
import DialogShell, { SheetContext } from '../modal/DialogShell';
import usePostThumb from '../modal/usePostThumb';
import { transferWithAioha, broadcastWithAioha, isLoggedIn } from '../../hive-api/aioha';
import { useAppStore } from '../../lib/store';
import {
  useVideoBounty, videoBountyKey, claimShareBounty, loadShareBounties, endSharePool, funderNames,
  fundingCurrencies, fundPoolWithPoints,
} from '../../lib/shareBountyApi';
import { pointsWaitText, walletSigner } from '../../lib/pointsSpend';
import { notifyPointsChanged } from '../../utils/pointsApi';
import { usePointsInfo } from '../Wallet/channelPoints';
import FundedBy from './FundedBy';
import { moneyText, potsText } from './poolMoney';
import { formatNumber, formatTimeAgo } from '../../i18n';
import { toastIn } from '../../utils/toast';
import './ShareBounty.scss';

// Funding is money: its toasts are headed "Wallet".
const toast = toastIn('Wallet');

// When to ask the checker for the transfer after it was signed (ms after the
// previous ask). Account history can lag a few seconds behind the broadcast; the
// checker also finds the transfer by itself within a few minutes.
const CLAIM_DELAYS = [2500, 4000, 6000];

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const hbd = (n) => formatNumber(Number(n) || 0, { maximumFractionDigits: 3 });
const isActive = (b) => !!b && (b.status ? b.status === 'active' : true) && (!b.endsAt || new Date(b.endsAt).getTime() > Date.now());

// The sheet's words per currency (shareEarn.fund.*). HBD keeps the keys it always had.
const WORDS = {
  HBD: { amount: 'amount', min: 'min', send: 'send', topUp: 'topUp', topUpTitle: 'topUpTitle', rule3: 'rule3', intro: 'intro', introOther: 'introOther' },
  HIVE: { amount: 'amountHive', min: 'minHive', send: 'sendHive', topUp: 'topUpHive', topUpTitle: 'topUpTitleHive', rule3: 'rule3Hive', intro: 'introHive', introOther: 'introOtherHive' },
  POINTS: { amount: 'amountPoints', min: 'minPoints', send: 'sendPoints', topUp: 'topUpPoints', topUpTitle: 'topUpTitlePoints', rule3: 'rule3Points', intro: 'introPoints', introOther: 'introOtherPoints' },
};

/**
 * "Share & earn" funding on a video: an HBD or HIVE transfer to 3Speak's account
 * with the exact memo the checker gives for this video, then a claim so the pool
 * shows up at once; or 3Speak Points, spent on the points server like Promote
 * with points (owner 2026-12-20: pools take all three, "Pay with" picks one, and
 * only what the checker offers shows). With a pool already running it shows its status and who funded it, and
 * the same form adds to it (the memo is the same).
 *
 * Anyone can fund any video (owner, 2026-12-01), unless its creator refuses pools
 * from others (the checker's `acceptsOthers`). On their own video the creator can
 * end a pool someone else funded: it settles from that moment like any other.
 *
 * The rules (days, fee, minimum) come from the checker's video endpoint, so the
 * sheet never promises anything the server does not apply.
 */
export default function FundShareModal({ open, onClose, author, permlink, title, claimDelays = CLAIM_DELAYS }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const post = usePostThumb(author, permlink, open);
  const info = useVideoBounty(author, permlink, open);
  const [typed, setTyped] = useState(null);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState(null);
  const [pending, setPending] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [picked, setPicked] = useState('HBD');
  const user = useAppStore((st) => st.user);
  const me = String(user || '').toLowerCase();
  // The points balance, only while points are picked.
  const pointsInfo = usePointsInfo(open && picked === 'POINTS' && me ? me : null);
  const isOwner = !!me && me === String(author || '').toLowerCase().replace(/^@/, '');

  // Every open starts clean (state derived from a prop, adjusted during render).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setTyped(null); setFresh(null); setPending(false); setConfirmEnd(false); setPicked('HBD'); }
  }

  if (!open) return null;

  const data = info.data;
  // What the checker takes, each with its minimum (1 HBD since 2026-12-01); the
  // sheet starts at the minimum of the picked one.
  const currencies = fundingCurrencies(data);
  const currency = currencies.find((c) => c.symbol === picked) || currencies[0];
  const symbol = currency.symbol;
  const isPoints = symbol === 'POINTS';
  const words = WORDS[symbol];
  const minOpen = currency.minOpen;
  const days = Number(data?.days) || 7;
  const feePct = Number(data?.feePct) >= 0 && data?.feePct != null ? Number(data.feePct) : 10;
  const account = data?.account || '';
  const memo = data?.memo || '';
  const bounty = isActive(fresh) ? fresh : isActive(data?.bounty) ? data.bounty : null;
  const value = typed ?? String(minOpen);
  const amount = Number(value);
  const tooLow = !(Number.isFinite(amount) && amount >= minOpen) || (isPoints && !Number.isInteger(amount));
  const balance = isPoints && typeof pointsInfo?.balance === 'number' ? pointsInfo.balance : null;
  const notEnough = isPoints && balance != null && !tooLow && amount > balance;
  // The amount in words, "1.5 HIVE" or "1,000 points".
  const amountIn = (n) => (isPoints ? moneyText(t, n, 'POINTS') : hbd(n));
  const minText = isPoints ? t('shareEarn.fund.minPoints', { amount: moneyText(t, minOpen, 'POINTS') }) : t(`shareEarn.fund.${words.min}`, { min: hbd(minOpen) });
  // Never fund while the checker has Share & earn switched off: nothing would
  // pick the transfer up.
  const switchedOn = data?.enabled === true;
  // Someone else's video whose creator refuses pools from others: nothing to send.
  const refused = !isOwner && data && data.acceptsOthers === false;
  // A transfer needs the account and the memo; points go through the points server.
  const ready = !!((isPoints || (account && memo)) && switchedOn) && !info.isLoading && !refused;
  // The creator can end a pool that holds someone else's money.
  const canEnd = isOwner && !!bounty && funderNames(bounty).some((n) => n !== me);
  const loadFailed = info.isError || (!info.isLoading && data && !(account && memo && switchedOn));

  // The pool on the cards, the watch page and /share-earn.
  const refreshPool = () => {
    loadShareBounties({ force: true });
    queryClient.invalidateQueries({ queryKey: videoBountyKey(author, permlink) });
  };

  // Points: burned on the points server, which books them into the pool. It knows
  // who asks from the session vouch; a 428 asks the wallet to sign the burn, a 202
  // is followed until done (lib/pointsSpend).
  const fundWithPoints = async () => {
    if (!me) { toast.error(t('shareEarn.fund.signIn')); return; }
    if (!ready || tooLow || notEnough || busy) return;
    setBusy(true);
    try {
      const outcome = await fundPoolWithPoints({
        user: me, author, permlink, amount, sign: walletSigner((ops) => broadcastWithAioha(ops, 'posting')),
      });
      if (!outcome.ok) {
        if (outcome.code === 'sign' && /cancel|reject|denied/i.test(outcome.message || '')) return;
        const byCode = {
          insufficient: pointsWaitText(outcome) || t('ads.promote.notEnoughPoints'),
          below_the_minimum: minText,
          creator_declined: t('shareEarn.fund.refused'),
          not_open_to_pools: t('shareEarn.fund.refused'),
          timeout: t('ads.promote.pointsTimeout'),
          session: t('ads.promote.pointsSignInFailed'),
        };
        toast.error(byCode[outcome.code] || outcome.message || t('shareEarn.fund.failed'));
        return;
      }
      notifyPointsChanged();
      setTyped(null);
      setPending(false);
      toast.success(isOwner ? t('shareEarn.fund.live') : t('shareEarn.fund.liveOther'));
      refreshPool();
    } catch (err) {
      toast.error(err?.message || t('shareEarn.fund.failed'));
    } finally {
      setBusy(false);
    }
  };

  const fund = async () => {
    if (isPoints) { await fundWithPoints(); return; }
    if (!isLoggedIn()) { toast.error(t('shareEarn.fund.signIn')); return; }
    if (!ready || tooLow || busy) return;
    setBusy(true);
    try {
      const res = await transferWithAioha(account, Number(amount.toFixed(3)), symbol, memo);
      if (res && res.success === false) throw new Error(res.error || t('shareEarn.fund.failed'));
    } catch (err) {
      const msg = err?.message || t('shareEarn.fund.failed');
      if (!/cancel|reject|denied/i.test(msg)) toast.error(msg);
      setBusy(false);
      return;
    }

    toast.message(t('shareEarn.fund.checking'));
    let found = null;
    for (const wait of claimDelays) {
      await sleep(wait);
      try {
        const r = await claimShareBounty(author, permlink);
        if (r?.found && r.bounty) { found = r.bounty; break; }
      } catch { /* ask again; the checker also finds it by itself */ }
    }
    if (found) {
      setFresh(found);
      setPending(false);
      setTyped(null);
      toast.success(isOwner ? t('shareEarn.fund.live') : t('shareEarn.fund.liveOther'));
    } else {
      setPending(true);
      toast.info(t('shareEarn.fund.pending'));
    }
    refreshPool();
    setBusy(false);
  };

  const endPool = async () => {
    if (ending) return;
    setEnding(true);
    try {
      await endSharePool(user, permlink);
      toast.success(t('shareEarn.fund.ended'));
      setConfirmEnd(false);
      refreshPool();
      onClose?.();
    } catch {
      toast.error(t('shareEarn.fund.endFailed'));
    } finally {
      setEnding(false);
    }
  };

  const buttonText = busy
    ? t('common.status.processing')
    : notEnough
      ? t('ads.promote.notEnoughPoints')
      : bounty
        ? (tooLow ? t(`shareEarn.fund.${words.topUpTitle}`) : t(`shareEarn.fund.${words.topUp}`, { amount: amountIn(amount) }))
        : (tooLow ? t('shareEarn.fund.title') : t(`shareEarn.fund.${words.send}`, { amount: amountIn(amount) }));
  const signNote = isPoints
    ? t('ads.promote.pointsNote')
    : account ? t(symbol === 'HIVE' ? 'shareEarn.fund.signNoteHive' : 'shareEarn.fund.signNote', { account }) : null;
  const pick = (next) => {
    if (busy || next === symbol) return;
    setPicked(next);
    setTyped(null);
  };

  return (
    <DialogShell
      open
      onClose={onClose}
      busy={busy || ending}
      side
      tone="accent"
      title={t('shareEarn.fund.title')}
      width={420}
      className="fund-share"
      footer={(
        <>
          {signNote && <div className="dlg-note">{signNote}</div>}
          <Button
            variant="primary"
            size={48}
            block
            className="dlg-main"
            trailing="payments"
            onClick={fund}
            disabled={busy || ending || !ready || tooLow || notEnough}
            loading={busy}
          >
            {buttonText}
          </Button>
        </>
      )}
    >
      <SheetContext thumb={post.thumbnail} title={post.title || title || permlink} meta={author ? `@${author}` : undefined} />

      {info.isLoading ? (
        <div aria-busy="true" aria-label={t('common.status.loading')}>
          <span className="fund-share__skel" />
        </div>
      ) : refused ? (
        <Banner tone="info" icon="block" title={t('shareEarn.fund.refused')} />
      ) : loadFailed ? (
        <Banner tone="warn" title={t('shareEarn.fund.loadFailed')}
          action={<Button variant="secondary" size={32} onClick={() => info.refetch()}>{t('common.actions.retry')}</Button>} />
      ) : (
        <>
          {bounty ? (
            <>
              <Banner tone="info" icon="check_circle" title={t('shareEarn.fund.active')}>
                {bounty.endsAt && t('shareEarn.list.ends', { when: formatTimeAgo(bounty.endsAt) })}
              </Banner>
              <div className="fund-share__stats">
                <StatTile label={t('shareEarn.fund.funded')} value={potsText(t, bounty)} money />
                <StatTile label={t('shareEarn.fund.views')} value={formatNumber(Number(bounty.views) || 0)} />
                <StatTile label={t('shareEarn.fund.sharers')} value={formatNumber(Number(bounty.sharers) || 0)} />
                <StatTile label={t('shareEarn.fund.ends')} value={bounty.endsAt ? formatTimeAgo(bounty.endsAt) : '–'} />
              </div>
              <FundedBy bounty={bounty} className="fund-share__funders" />
              {canEnd && (confirmEnd ? (
                <Banner tone="warn" icon="stop_circle" title={t('shareEarn.fund.endTitle')}
                  action={(
                    <span className="fund-share__end-actions">
                      <Button variant="secondary" size={32} onClick={() => setConfirmEnd(false)} disabled={ending}>{t('common.actions.cancel')}</Button>
                      <Button variant="danger" size={32} onClick={endPool} loading={ending} disabled={ending}>{t('shareEarn.fund.end')}</Button>
                    </span>
                  )}>
                  {t('shareEarn.fund.endBody')}
                </Banner>
              ) : (
                <Button variant="secondary" size={36} icon="stop_circle" className="fund-share__end" onClick={() => setConfirmEnd(true)} disabled={busy}>
                  {t('shareEarn.fund.end')}
                </Button>
              ))}
            </>
          ) : (
            <p className="fund-share__intro">{isOwner ? t(`shareEarn.fund.${words.intro}`) : t(`shareEarn.fund.${words.introOther}`, { author })}</p>
          )}

          {pending && <Banner tone="info" icon="schedule" title={t('shareEarn.fund.pending')} />}

          <div className="fund-share__form">
            {currencies.length > 1 && (
              <div className="fund-share__pay">
                <span className="v2-eyebrow">{t('ads.promote.payWith')}</span>
                <Segmented
                  block={false}
                  size={32}
                  value={symbol}
                  onChange={pick}
                  label={t('ads.promote.payWith')}
                  options={currencies.map((c) => ({ value: c.symbol, label: c.symbol === 'POINTS' ? t('ads.promote.pointsOption') : c.symbol }))}
                />
              </div>
            )}
            <Field
              label={bounty ? t(`shareEarn.fund.${words.topUpTitle}`) : t(`shareEarn.fund.${words.amount}`)}
              className="fund-share__amount"
              type="number"
              inputMode={isPoints ? 'numeric' : 'decimal'}
              min={minOpen}
              step={isPoints ? '1' : '0.001'}
              value={value}
              disabled={busy}
              onChange={(e) => setTyped(e.target.value)}
              error={tooLow ? minText : notEnough ? t('ads.promote.notEnoughPoints') : null}
              hint={tooLow || notEnough ? null : balance != null ? `${minText} · ${t('shareEarn.fund.balance', { amount: moneyText(t, balance, 'POINTS') })}` : minText}
            />
            <ul className="fund-share__rules">
              <li><Icon name="schedule" size={18} />{t('shareEarn.fund.rule1', { days })}</li>
              <li><Icon name="payments" size={18} />{t('shareEarn.fund.rule2', { fee: formatNumber(feePct, { maximumFractionDigits: 1 }) })}</li>
              <li><Icon name="redeem" size={18} />{t(`shareEarn.fund.${words.rule3}`)}</li>
              <li><Icon name="person" size={18} />{t('shareEarn.fund.rule4')}</li>
            </ul>
          </div>
        </>
      )}
    </DialogShell>
  );
}
