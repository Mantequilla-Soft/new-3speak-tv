import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import SimpleFold from '../components/Simple/SimpleFold';
import './Wallet.scss';
import TrxHistory from '../components/Wallet/TrxHistory';
import { useAppStore } from '../lib/store';
import { Client } from '@hiveio/dhive';
import TransferModal from '../components/Wallet/TransferModal';
import ProPlansPanel from '../components/Wallet/ProPlansPanel';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import ReceiveDialog from '../components/Wallet/ReceiveDialog';
import WalletOpModal from '../components/Wallet/WalletOpModal';
import CoinActionsMenu from '../components/Wallet/CoinActionsMenu';
import WalletPending, { pendingCount } from '../components/Wallet/WalletPending';
import PointsTile from '../components/Wallet/PointsTile';
import PointsQuests from '../components/Wallet/PointsQuests';
import PointsDoubleBanner from '../components/Wallet/PointsDouble';
import ShareEarningsTile from '../components/Wallet/ShareEarningsTile';
import HelperScoreCard from '../components/Wallet/HelperScoreCard';
import { splitPoints, usePointsAwardsConfig, usePointsInfoStatus } from '../components/Wallet/channelPoints';
import { loadWalletState } from '../lib/walletOps';
import { toastIn } from '../utils/toast';
import { ENABLE_SUBS } from '../utils/config';
import { IS_VSC_TESTNET, HIVE_TESTNET_NODES } from '../utils/vscContract';
import { getHiveClient } from '../utils/hiveNode';
import { broadcastWithAioha, KeyTypes } from '../hive-api/aioha';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../i18n';
import { Button, IconButton, Dialog, Icon, Segmented } from '../components/v2/ui';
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
  // Receive opens from a coin's tile on that coin; each opening starts the
  // window afresh (its key), closing keeps it as it is.
  const [receive, setReceive] = useState({ coin: 'HBD', n: 0 });
  const openReceive = (coin) => { setReceive((r) => ({ coin, n: r.n + 1 })); setShowReceive(true); };
  const [selectedCoin, setSelectedCoin] = useState(null);
  // A points request opened from a Receive code ({ to, amount }), else null.
  const [transferInitial, setTransferInitial] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [claiming, setClaiming] = useState(false);
  const [txns, setTxns] = useState(null);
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

  // /wallet/<user>#pro (the importer's Pro button, for one) lands on the Pro
  // plans. They sit below the balances, which load first and move them down.
  // Also when the wallet is already open (the account menu's Get 3Speak Pro).
  const { hash, key: locationKey } = useLocation();
  useEffect(() => {
    if (isLoading || hash !== '#pro') return undefined;
    const id = setTimeout(() => document.getElementById('pro')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
    return () => clearTimeout(id);
  }, [isLoading, hash, locationKey]);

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

  // Two tabs under the total (owner 2026-12-20): General (balances, points,
  // weekly quests, 3Speak Pro and the side cards) and Activity (the history and
  // the earnings chart). ?tab=activity opens Activity; General has no parameter,
  // so /wallet#pro still lands on the plans. Both stay mounted (the hidden one
  // with `hidden`), so Activity keeps its list and the chart its numbers.
  const tab = searchParams.get('tab') === 'activity' ? 'activity' : 'general';
  const setTab = (next) => setSearchParams((p) => {
    if (next === 'activity') p.set('tab', 'activity'); else p.delete('tab');
    return p;
  }, { replace: true });
  // Switch, then scroll once the tab is drawn.
  const showTab = (next, anchor) => { setTab(next); setTimeout(() => scrollTo(anchor), 50); };

  // Channel points: the balance card on the side, the movements in Activity
  // (its Points filter), which the card's button opens.
  const { info: pointsInfo, loading: pointsLoading } = usePointsInfoStatus(user);
  const [activityFilter, setActivityFilter] = useState('all');
  const showPointsHistory = () => { setActivityFilter('points'); showTab('activity', 'wallet-tabs'); };
  // Points in Send and Receive once the points server sends points between
  // accounts (its awards config says `transfer`).
  const awardsConfig = usePointsAwardsConfig(own && !!pointsInfo);
  const pointsSend = own && pointsInfo && awardsConfig?.transfer ? { balance: pointsInfo.balance, split: splitPoints(pointsInfo) } : null;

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

  // Send and Receive sit on the tiles of the coins you can send, HIVE and HBD
  // (and the channel points), on your own wallet (owner 2026-12-20; they were a
  // row of buttons beside the total). Each coin's other actions are in its menu
  // (CoinActionsMenu): the wallet operations (WalletOpModal) on your own wallet
  // only; the curator page (votes, curation rewards, found-it-early badges) on
  // every wallet.
  const walletOp = (mode, icon, extra = {}, label = t(`walletOps.actions.${mode}`)) => ({ id: mode, icon, label, onClick: () => setOp({ mode, ...extra }) });
  const curation = { id: 'curation', icon: 'how_to_vote', label: t('curation.page.open'), to: `/curation/${user}` };
  const cards = [
    { id: 'hive', sym: 'H', name: 'HIVE', value: balances.hive * usdPrices.HP, amount: amt(balances.hive), transfer: own && 'HIVE',
      actions: own ? [walletOp('powerUp', 'trending_up'), walletOp('savings', 'savings', { coin: 'HIVE', sub: 'deposit' })] : [] },
    { id: 'hbd', sym: '$', name: 'HBD', value: balances.hbd * usdPrices.HBD, amount: amt(balances.hbd), transfer: own && 'HBD',
      actions: own ? [walletOp('savings', 'savings', { coin: 'HBD', sub: 'deposit' }), walletOp('convert', 'swap_horiz', { sub: 'hbd' })] : [] },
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
        <IconButton icon="history" size={40} label={t('wallet.activity.title')} onClick={() => showTab('activity', 'wallet-tabs')} className="wallet-v2__bar-btn" />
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

          <div id="wallet-tabs" className="wallet-v2__tabs">
            <Segmented
              block={false}
              size={40}
              label={t('wallet.tabs.aria')}
              value={tab}
              onChange={setTab}
              options={[
                { value: 'general', icon: 'account_balance_wallet', label: t('wallet.tabs.general') },
                { value: 'activity', icon: 'history', label: t('wallet.activity.title') },
              ]}
            />
          </div>

          {/* General, one column (owner 2026-12-20): the coins with Earn at the end
              of their row, the weekly quests with the helper score on their right, the
              channel points, and last 3Speak Pro (own wallet) across the whole width, its
              plans beside the Free vs Pro table. On a phone: coins, Earn, quests, helper,
              points, Pro. */}
          <div className="wallet-v2__grid is-single" role="tabpanel" aria-label={t('wallet.tabs.general')} hidden={tab !== 'general'}>
            <div className="wallet-v2__main">
              <div className={cx('wallet-v2__top', own && 'has-earn')}>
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
                      {c.transfer && (
                        // stopPropagation: on a phone a tap on the row opens its menu.
                        <div className="wallet-v2__coin-acts" role="group" aria-label={c.name}>
                          <Button size={32} icon="send" onClick={(e) => { e.stopPropagation(); handleTransfer(c.transfer); }}>{t('common.actions.send')}</Button>
                          <Button size={32} icon="qr_code_2" onClick={(e) => { e.stopPropagation(); openReceive(c.transfer); }}>{t('wallet.receive.title')}</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </section>
                {/* Earn: what your share links earned, opens the Earn page. */}
                {own && <ShareEarningsTile user={user} />}
              </div>
              {pointsInfo && <PointsDoubleBanner />}
              {/* Above the points, the whole width (owner 2026-12-20): the weekly quests with
                  the helper score on their right (how much your own videos are lifted for
                  helping other creators). Both are the signed-in account's own. */}
              {own && (
                <SimpleFold label={t('wallet.points.questsPanel.title')} icon="emoji_events">
                <div className="wallet-v2__quests-row">
                  {/* Held (a skeleton) while the points are still being read, so the
                      helper score does not take the whole row for a moment. */}
                  {(pointsInfo || pointsLoading) && <div className="wallet-v2__quests"><PointsQuests user={user} pending={!pointsInfo} /></div>}
                  <HelperScoreCard user={user} />
                </div>
                </SimpleFold>
              )}
              <div className="wallet-v2__points">
                <PointsTile info={pointsInfo} own={own} onSend={pointsSend ? () => handleTransfer('POINTS') : null}
                  onReceive={pointsSend ? () => openReceive('POINTS') : null} onShowHistory={showPointsHistory}
                  defaultOpen={searchParams.get('points') === 'open'} loading={pointsLoading} />
              </div>
              {/* data-no-dither: no dither animation on the Pro panel's loading boxes and
                  avatars, they drew the eye (owner 2026-12-06). */}
              {showPro && <div id="pro" className="wallet-v2__pro" data-no-dither><ProPlansPanel /></div>}
            </div>
          </div>

          {/* Activity: the history, with the 30-day earnings it adds up beside it. */}
          <div className="wallet-v2__grid" role="tabpanel" aria-label={t('wallet.activity.title')} hidden={tab !== 'activity'}>
            <div className="wallet-v2__main">
              <TrxHistory
                user={user} onLoaded={onLoaded} points={pointsInfo} filter={activityFilter} onFilter={setActivityFilter}
                pending={ops ? <WalletPending user={user} state={ops} own={own} onChanged={refreshAll} /> : null}
                pendingCount={pendingCount(ops)} />
            </div>
            <div className="wallet-v2__right">
              <aside className="wallet-v2__side">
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

      <ReceiveDialog key={receive.n} open={showReceive} onClose={() => setShowReceive(false)} user={user} points={!!pointsSend} coin={receive.coin} />
    </div>
  );
}

export default Wallet;
