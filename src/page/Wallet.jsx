import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import './Wallet.scss';
import TrxHistory from '../components/Wallet/TrxHistory';
import { useAppStore } from '../lib/store';
import { Client } from '@hiveio/dhive';
import TransferModal from '../components/Wallet/TransferModal';
import ProPlansPanel from '../components/Wallet/ProPlansPanel';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ReceiveDialog from '../components/Wallet/ReceiveDialog';
import WalletOpModal from '../components/Wallet/WalletOpModal';
import CoinActionsMenu from '../components/Wallet/CoinActionsMenu';
import WalletPending, { pendingCount } from '../components/Wallet/WalletPending';
import PointsTile from '../components/Wallet/PointsTile';
import PointsQuests from '../components/Wallet/PointsQuests';
import PointsDoubleBanner from '../components/Wallet/PointsDouble';
import ShareEarningsTile from '../components/Wallet/ShareEarningsTile';
import { usePointsAwardsConfig, usePointsInfoStatus } from '../components/Wallet/channelPoints';
import { loadWalletState } from '../lib/walletOps';
import { toastIn } from '../utils/toast';
import { ENABLE_SUBS } from '../utils/config';
import { IS_VSC_TESTNET, HIVE_TESTNET_NODES } from '../utils/vscContract';
import { getHiveClient } from '../utils/hiveNode';
import { getRcStatus, estimatePostRcCost } from '../utils/rcCheck';
import { broadcastWithAioha, KeyTypes } from '../hive-api/aioha';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../i18n';
import { Button, IconButton, Dialog, Icon } from '../components/v2/ui';
import { cx } from '../components/v2/helpers';

// Every toast from this module is headed "Wallet"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Wallet');

// Mainnet → the shared session-picked node client. Testnet keeps its own.
const client = IS_VSC_TESTNET
  ? new Client(HIVE_TESTNET_NODES, { timeout: 3000, failoverThreshold: 2, consoleOnFailover: true })
  : getHiveClient();

const usd = (n) => formatNumber(n, { style: 'currency', currency: 'USD' });
const amt = (n, digits = 3) => formatNumber(n, { minimumFractionDigits: digits, maximumFractionDigits: digits });

// The earnings chart: 15 bars of two days each, the newest on the right.
const BAR_DAYS = 2;
const BAR_COUNT = 15;

function Wallet() {
  const { t } = useTranslation();
  const { user: currentUser } = useAppStore();
  const { user } = useParams();
  const own = !!user && currentUser === user;
  const showPro = ENABLE_SUBS && own;
  const navigate = useNavigate();
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showReceive, setShowReceive] = useState(false);
  const [selectedCoin, setSelectedCoin] = useState(null);
  // A points request opened from a Receive code ({ to, amount }), else null.
  const [transferInitial, setTransferInitial] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [claiming, setClaiming] = useState(false);
  const [txns, setTxns] = useState(null);
  const [rc, setRc] = useState(null);
  // The account whose RC read finished (with or without an answer): until then
  // the RC card shows a skeleton.
  const [rcDoneFor, setRcDoneFor] = useState(null);
  // Power, savings, conversions and delegations (lib/walletOps.js), and which
  // of their sheets is open ({ mode, coin, sub } for WalletOpModal), or null.
  const [opState, setOpState] = useState(null);
  const [op, setOp] = useState(null);
  // The coin whose action menu is open (CoinActionsMenu), or null.
  const [coinMenu, setCoinMenu] = useState(null);

  const [balances, setBalances] = useState({
    hp: 0,
    hbd: 0,
    hive: 0,
    savings_hbd: 0
  });
  // Unclaimed author and curation rewards, straight from the account object.
  const [pending, setPending] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [usdPrices, setUsdPrices] = useState({
    HP: 0.85,
    HBD: 1.00
  });

  useEffect(() => {
    if (user) fetchBalances();
    fetchPrices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Only the newest read for the wallet on screen lands: a slow one for the wallet
  // left behind (or refreshAll's late re-read of it), or an older one of the same
  // wallet, must not overwrite it.
  const opsSeq = useRef(0);
  const opsUser = useRef(user);
  useEffect(() => { opsUser.current = user; }, [user]);
  const loadOps = useCallback(async () => {
    if (!user || opsUser.current !== user) return;
    const seq = ++opsSeq.current;
    try {
      const next = await loadWalletState((api, method, params) => client.call(api, method, params), user);
      // Tagged with the account, so another wallet's state never shows here.
      if (seq === opsSeq.current && opsUser.current === user) setOpState({ ...next, user });
    } catch (err) {
      console.error('Wallet state failed:', err);
    }
  }, [user]);
  useEffect(() => { loadOps(); }, [loadOps]);
  const ops = opState?.user === user ? opState : null;
  // After a broadcast: the next block holds it, so read again a little later too.
  const refreshAll = () => {
    fetchBalances();
    loadOps();
    setTimeout(() => { fetchBalances(); loadOps(); }, 4000);
  };

  // Resource credits, for the card beside the activity. Read only.
  useEffect(() => {
    if (!user || IS_VSC_TESTNET) return undefined;
    let alive = true;
    (async () => {
      const status = await getRcStatus(user);
      if (alive && !status) setRcDoneFor(user);
      if (!alive || !status) return;
      let posts = null;
      try {
        const cost = await estimatePostRcCost();
        if (cost > 0) posts = Math.floor(status.currentMana / cost);
      } catch { /* the percentage alone is enough */ }
      if (alive) { setRc({ pct: Math.max(0, Math.min(100, status.percentage)), posts }); setRcDoneFor(user); }
    })();
    return () => { alive = false; };
  }, [user]);

  // /wallet/<user>#pro (the importer's Pro button, for one) lands on the Pro
  // plans. They sit below the balances, which load first and move them down.
  useEffect(() => {
    if (isLoading || window.location.hash !== '#pro') return undefined;
    const id = setTimeout(() => document.getElementById('pro')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    return () => clearTimeout(id);
  }, [isLoading]);

  const fetchBalances = async () => {
    try {
      setIsLoading(true);
      const [account] = await client.database.getAccounts([user]);
      const dgp = await client.database.getDynamicGlobalProperties();

      const vestsToHP = (vests) => {
        const totalVests = parseFloat(dgp.total_vesting_shares.split(' ')[0]);
        const totalHP = parseFloat(dgp.total_vesting_fund_hive.split(' ')[0]);
        return (vests * totalHP) / totalVests;
      };

      setBalances({
        hp: vestsToHP(parseFloat(account.vesting_shares.split(' ')[0])),
        hbd: parseFloat(account.hbd_balance.split(' ')[0]),
        hive: parseFloat(account.balance.split(' ')[0]),
        savings_hbd: parseFloat(account.savings_hbd_balance.split(' ')[0]),
        savings_hive: parseFloat(String(account.savings_balance || '0').split(' ')[0]) || 0
      });

      const num = (v) => parseFloat(String(v || '0').split(' ')[0]) || 0;
      setPending({
        hive: num(account.reward_hive_balance),
        hbd: num(account.reward_hbd_balance),
        hp: num(account.reward_vesting_hive),
        // the exact assets the claim op has to name
        raw: {
          reward_hive: account.reward_hive_balance,
          reward_hbd: account.reward_hbd_balance,
          reward_vests: account.reward_vesting_balance,
        },
      });

    } catch (err) {
      setError(t('wallet.errors.fetchBalances'));
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPrices = async () => {
    try {
      const marketData = await client.call('market_history_api', 'get_ticker', {});

      // Extract the latest market price
      const hivePrice = parseFloat(marketData.latest);

      setUsdPrices({
        HP: hivePrice, // HP is valued as HIVE
        HBD: 1.00 // HBD is roughly pegged to 1 USD
      });
    } catch (error) {
      console.error("Error fetching market prices:", error);
    }
  };

  const coins = [
    {
      name: 'HIVE',
      balance: balances.hive,
      usdPrice: usdPrices.HP,
    },
    {
      name: 'HBD',
      balance: balances.hbd,
      usdPrice: usdPrices.HBD,
    }
  ];

  // Any login can send: TransferModal signs through aioha (Keychain, HiveAuth,
  // HiveSigner, PeakVault, Ledger), and a Butter Auth login is asked to approve
  // with one of those wallets (ActiveAuthModal). It used to stop everyone
  // without the Keychain browser extension here, phones included (owner
  // 2026-11-12: "that is just not true").
  const handleTransfer = (coinType, initial = null) => {
    const coin = coins.find(c => c.name === coinType) || { name: coinType };
    setSelectedCoin(coin);
    setTransferInitial(initial);
    setShowTransferModal(true);
  };

  const total = balances.hive * usdPrices.HP + balances.hp * usdPrices.HP + balances.hbd * usdPrices.HBD + balances.savings_hbd * usdPrices.HBD + (balances.savings_hive || 0) * usdPrices.HP;
  const pendingUsd = pending ? pending.hbd * usdPrices.HBD + (pending.hive + pending.hp) * usdPrices.HP : 0;
  const hasPending = own && pending && (pending.hbd > 0 || pending.hive > 0 || pending.hp > 0);

  const claim = async () => {
    if (!pending?.raw || claiming) return;
    setClaiming(true);
    try {
      await broadcastWithAioha([['claim_reward_balance', { account: user, ...pending.raw }]], KeyTypes.Posting);
      toast.success(t('wallet.claim.done'));
      fetchBalances();
    } catch (err) {
      console.error('Claim failed:', err);
      toast.error(t('wallet.claim.failed', { error: err?.message || '' }));
    } finally {
      setClaiming(false);
    }
  };

  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Channel points: the balance card on the side, the movements in Activity
  // (its Points filter), which the card's button opens.
  const { info: pointsInfo, loading: pointsLoading } = usePointsInfoStatus(user);
  const [activityFilter, setActivityFilter] = useState('all');
  const showPointsHistory = () => { setActivityFilter('points'); scrollTo('wallet-activity'); };
  // Points in Send and Receive once the points server sends points between
  // accounts (its awards config says `transfer`).
  const awardsConfig = usePointsAwardsConfig(own && !!pointsInfo);
  const pointsSend = own && pointsInfo && awardsConfig?.transfer ? { balance: pointsInfo.balance } : null;

  // A points Receive code (lib/scannedRecipient pointsReceiveCode) opens here
  // as /wallet?send=points&to=…&amount=…: the Send window on Points, filled in.
  const askedPoints = searchParams.get('send') === 'points';
  useEffect(() => {
    if (!askedPoints || !pointsSend) return;
    const to = (searchParams.get('to') || '').toLowerCase();
    const n = Math.floor(Number(searchParams.get('amount')));
    handleTransfer('POINTS', { to: to === user ? '' : to, amount: n > 0 ? n : '' });
    setSearchParams((p) => { ['send', 'to', 'amount'].forEach((k) => p.delete(k)); return p; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedPoints, !!pointsSend]);

  // Earnings, 30 days: rewards claimed and HIVE/HBD received, from the
  // activity the list below already loaded.
  const bars = useMemo(() => {
    const out = Array.from({ length: BAR_COUNT }, () => 0);
    if (!txns) return out;
    const now = txns.at;
    for (const tx of txns.list) {
      if (tx.type === 'send') continue;
      const days = (now - tx.date.getTime()) / 86400000;
      const slot = BAR_COUNT - 1 - Math.floor(days / BAR_DAYS);
      if (slot < 0 || slot >= BAR_COUNT) continue;
      const value = tx.type === 'claim'
        ? tx.amount.HBD * usdPrices.HBD + (tx.amount.HIVE + tx.amount.HP) * usdPrices.HP
        : tx.amount * (tx.coin === 'HBD' ? usdPrices.HBD : usdPrices.HP);
      out[slot] += value || 0;
    }
    return out;
  }, [txns, usdPrices]);
  const barMax = Math.max(...bars);
  const earned = bars.reduce((a, b) => a + b, 0);
  const onLoaded = useCallback((list) => setTxns({ list, at: Date.now() }), []);

  // Activity is the clock in the top bar (every wallet, own or not), so it is
  // not repeated here.
  const acts = own ? [
    { id: 'send', icon: 'send', label: t('common.actions.send'), onClick: () => handleTransfer(balances.hbd > 0 ? 'HBD' : 'HIVE'), primary: true },
    { id: 'receive', icon: 'qr_code_2', label: t('wallet.receive.title'), onClick: () => setShowReceive(true) },
    ...(ENABLE_SUBS ? [{ id: 'pro', icon: 'workspace_premium', label: t('wallet.pro'), onClick: () => scrollTo('pro') }] : []),
  ] : [];

  // Each coin's own actions, in its menu (CoinActionsMenu): sending and the
  // wallet operations (WalletOpModal) on your own wallet only; the curator
  // page (votes, curation rewards, found-it-early badges) on every wallet.
  const send = (coin) => ({ id: 'send', icon: 'send', label: t('common.actions.send'), onClick: () => handleTransfer(coin) });
  const walletOp = (mode, icon, extra = {}, label = t(`walletOps.actions.${mode}`)) => ({ id: mode, icon, label, onClick: () => setOp({ mode, ...extra }) });
  const curation = { id: 'curation', icon: 'how_to_vote', label: t('curation.page.open'), to: `/curation/${user}` };
  const cards = [
    { id: 'hive', sym: 'H', name: 'HIVE', value: balances.hive * usdPrices.HP, amount: amt(balances.hive),
      actions: own ? [send('HIVE'), walletOp('powerUp', 'trending_up'), walletOp('savings', 'savings', { coin: 'HIVE', sub: 'deposit' })] : [] },
    { id: 'hbd', sym: '$', name: 'HBD', value: balances.hbd * usdPrices.HBD, amount: amt(balances.hbd),
      actions: own ? [send('HBD'), walletOp('savings', 'savings', { coin: 'HBD', sub: 'deposit' }), walletOp('convert', 'swap_horiz', { sub: 'hbd' })] : [] },
    { id: 'hp', sym: 'HP', name: t('wallet.coins.hp'), value: balances.hp * usdPrices.HP, amount: amt(balances.hp),
      actions: own ? [walletOp('powerDown', 'trending_down'), walletOp('delegate', 'group_add'), curation] : [curation] },
    { id: 'savings', icon: 'savings', name: t('wallet.coins.savings'), value: balances.savings_hbd * usdPrices.HBD + (balances.savings_hive || 0) * usdPrices.HP,
      amount: balances.savings_hive > 0 ? `${amt(balances.savings_hbd)} HBD · ${amt(balances.savings_hive)} HIVE` : amt(balances.savings_hbd),
      actions: own ? [walletOp('savings', 'savings', { coin: balances.savings_hbd > 0 || !(balances.savings_hive > 0) ? 'HBD' : 'HIVE', sub: 'withdraw' }, t('walletOps.savings.withdraw'))] : [] },
  ];

  return (
    <div className="wallet-v2">
      <header className={cx('wallet-v2__bar', own && 'is-own')}>
        <IconButton icon="arrow_back" size={40} label={t('common.actions.back')} onClick={() => navigate(-1)} className="wallet-v2__bar-btn" />
        <h1>{own ? t('wallet.header.mine') : t('wallet.header.ofUser', { user })}</h1>
        <IconButton icon="history" size={40} label={t('wallet.activity.title')} onClick={() => scrollTo('wallet-activity')} className="wallet-v2__bar-btn" />
      </header>

      {error ? (
        <div className="v2-failure wallet-v2__error" role="alert"><b>{error}</b></div>
      ) : (
        <>
          <section className="wallet-v2__hero">
            <div className="wallet-v2__hero-main">
              <div className="wallet-v2__label">{t('wallet.total')}</div>
              {isLoading
                ? <div className="v2-skeleton wallet-v2__total-skel" aria-hidden />
                : <div className="wallet-v2__total num">{usd(total)}</div>}
              {usdPrices.HP > 0 && (
                <span className="wallet-v2__rate num">{t('wallet.rate', { price: usd(usdPrices.HP) })}</span>
              )}
            </div>
            {acts.length > 0 && (
              <div className="wallet-v2__acts">
                {acts.map((a) => (
                  <button key={a.id} type="button" className={cx('wallet-v2__act', a.primary && 'is-primary')} onClick={a.onClick}>
                    <Icon name={a.icon} size={28} />
                    <span>{a.label}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {hasPending && (
            <section className="wallet-v2__claim">
              <Icon name="redeem" size={32} className="wallet-v2__claim-icon" />
              <div className="wallet-v2__claim-body">
                <b className="is-wide">{t('wallet.claim.ready', { amount: usd(pendingUsd) })}</b>
                <b className="is-narrow">{t('wallet.claim.readyShort', { amount: usd(pendingUsd) })}</b>
                <span className="num">
                  {[pending.hbd > 0 && `${amt(pending.hbd)} HBD`, pending.hive > 0 && `${amt(pending.hive)} HIVE`, pending.hp > 0 && `${amt(pending.hp)} HP`].filter(Boolean).join(' · ')}
                </span>
              </div>
              <Button variant="primary" size={56} className="wallet-v2__claim-btn" loading={claiming} disabled={claiming} onClick={claim} trailing="arrow_forward">
                {t('wallet.claim.button')}
              </Button>
            </section>
          )}

          {/* Two columns from here: the assets, their actions and Activity on the left;
              3Speak Pro (own wallet) at the top of the right column, beside the assets,
              with the side cards under it (owner 2026-12-06). On a phone it is one
              column again, ordered assets, Pro, Activity, cards. */}
          <div className={cx('wallet-v2__grid', showPro && 'has-pro')}>
            <div className="wallet-v2__main">
              <section className="wallet-v2__balances" aria-label={t('wallet.assets')}>
                {cards.map((c) => (
                  // A phone: a tap on the row opens its actions too (the button stays
                  // the way in for the keyboard and screen readers).
                  <div key={c.id} className={cx('wallet-v2__coin', c.actions.length > 0 && 'has-menu')}
                    onClick={c.actions.length > 0 ? () => { if (window.matchMedia?.('(max-width: 767px)').matches) setCoinMenu(c.id); } : undefined}>
                    <div className="wallet-v2__coin-head">
                      <span className="wallet-v2__sym">{c.icon ? <Icon name={c.icon} size={18} /> : c.sym}</span>
                      <div className="wallet-v2__coin-name">
                        <b>{c.name}</b>
                        <span className="wallet-v2__coin-amt is-narrow num">{isLoading ? <span className="v2-skeleton is-line" aria-hidden /> : c.amount}</span>
                      </div>
                      <CoinActionsMenu coin={c.name} actions={c.actions} open={coinMenu === c.id}
                        onOpenChange={(on) => setCoinMenu(on ? c.id : null)} />
                    </div>
                    <div className="wallet-v2__coin-usd">{isLoading ? <span className="v2-skeleton is-line" aria-hidden /> : usd(c.value)}</div>
                    <div className="wallet-v2__coin-amt is-wide num">{isLoading ? '' : c.amount}</div>
                  </div>
                ))}
                <PointsTile info={pointsInfo} own={own} onSend={pointsSend ? () => handleTransfer('POINTS') : null} onShowHistory={showPointsHistory}
                  defaultOpen={searchParams.get('points') === 'open'} loading={pointsLoading} />
              </section>

              <TrxHistory
                user={user} onLoaded={onLoaded} points={pointsInfo} filter={activityFilter} onFilter={setActivityFilter}
                pending={ops ? <WalletPending user={user} state={ops} own={own} onChanged={refreshAll} /> : null}
                pendingCount={pendingCount(ops)} />
            </div>
            <div className="wallet-v2__right">
              {/* data-no-dither: no dither animation on the Pro panel's loading boxes and
                  avatars, it sits right beside the balances and drew the eye (owner 2026-12-06). */}
              {showPro && <div id="pro" className="wallet-v2__pro" data-no-dither><ProPlansPanel /></div>}
              <aside className="wallet-v2__side">
                {pointsInfo && <PointsDoubleBanner />}
                {/* The weekly quests are the signed-in account's own. */}
                {own && pointsInfo && <PointsQuests user={user} />}
                <div className="wallet-v2__card">
                  <div className="wallet-v2__card-head">
                    <b>{t('wallet.earnings.title')}</b>
                    {txns && <span className="money">{usd(earned)}</span>}
                  </div>
                  <div className="wallet-v2__bars" aria-hidden>
                    {bars.map((v, i) => (
                      <div key={i} className={cx('wallet-v2__ebar', i === BAR_COUNT - 1 && 'is-now', !v && 'is-empty')}
                        style={{ height: barMax > 0 && v > 0 ? `${Math.max(8, (v / barMax) * 100)}%` : undefined }} />
                    ))}
                  </div>
                  {txns
                    ? <div className="wallet-v2__card-sub">{t('wallet.earnings.sub')}</div>
                    : <div className="wallet-v2__card-sub" aria-busy="true" aria-label={t('common.status.loading')}><span className="v2-skeleton is-line" /></div>}
                </div>
                {/* Share & earn: what your share links earned, opens /share-earn. */}
                {own && <ShareEarningsTile user={user} />}
                {!rc && user && !IS_VSC_TESTNET && rcDoneFor !== user && (
                  <div className="wallet-v2__card wallet-v2__card-skel" aria-busy="true" aria-label={t('common.status.loading')}>
                    <div className="wallet-v2__card-head">
                      <span className="v2-skeleton is-line wallet-v2__card-skel-title" />
                      <span className="v2-skeleton is-line wallet-v2__card-skel-pct" />
                    </div>
                    <div className="v2-skeleton wallet-v2__card-skel-bar" />
                    <div className="wallet-v2__card-sub"><span className="v2-skeleton is-line" /></div>
                  </div>
                )}
                {rc && (
                  <div className="wallet-v2__card">
                    <div className="wallet-v2__card-head">
                      <b>{t('wallet.rc.title')}</b>
                      <span className="wallet-v2__rc-pct num">{Math.round(rc.pct)}%</span>
                    </div>
                    <div className="wallet-v2__rc"><span style={{ width: `${rc.pct}%` }} /></div>
                    <div className="wallet-v2__card-sub">
                      {rc.posts != null ? t('wallet.rc.posts', { count: rc.posts }) : t('wallet.rc.sub')}
                    </div>
                  </div>
                )}
              </aside>
            </div>
          </div>
        </>
      )}

      {showTransferModal && selectedCoin && (
        <TransferModal
          showModal={setShowTransferModal}
          selectedCoin={selectedCoin}
          balances={balances}
          recent={(txns?.list || []).filter((tx) => tx.type === 'send').map((tx) => tx.address)}
          prices={{ HIVE: usdPrices.HP, HBD: usdPrices.HBD }}
          points={pointsSend}
          user={user}
          initial={transferInitial}
          fetchBalances={fetchBalances} />
      )}

      {op && own && (
        <WalletOpModal mode={op.mode} coin={op.coin} sub={op.sub} user={user} state={ops} onClose={() => setOp(null)} onDone={refreshAll} />
      )}

      <ReceiveDialog open={showReceive} onClose={() => setShowReceive(false)} user={user} points={!!pointsSend} />
    </div>
  );
}

export default Wallet;
