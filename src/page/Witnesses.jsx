import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Avatar, Banner, Button, EmptyState, Segmented, StatusPill } from '../components/v2/ui';
import { Icon } from '../components/v2/Icon';
import { useAppStore } from '../lib/store';
import { getHiveClient } from '../utils/hiveNode';
import { broadcastWithAioha, KeyTypes } from '../hive-api/aioha';
import { formatNumber, formatTimeAgo } from '../i18n';
import { toastIn } from '../utils/toast';
import { useAvatarUrl } from '../utils/avatarCache';
import { isInactiveWitness, MAX_WITNESS_VOTES } from '../utils/witnesses';
import './Witnesses.scss';

const toast = toastIn('Witnesses');

const TABS = ['mine', 'inactive', 'active'];
// All active witnesses sit far inside the top 250 by votes (about 80 of the top 130 today).
const FETCH_LIMIT = 250;
// A signed vote the node does not show yet is kept on screen this long at most.
const PENDING_MS = 3 * 60 * 1000;
// Feed age tones: under a day is fine, under a week is late, older is stale.
const DAY = 24 * 60 * 60 * 1000;

const chainDate = (s) => (s ? new Date(/Z$/.test(s) ? s : `${s}Z`) : null);

export { isInactiveWitness, MAX_WITNESS_VOTES };

export function feedTone(date, now = Date.now()) {
  if (!date) return 'stale';
  const age = now - date.getTime();
  if (age < DAY) return 'ok';
  if (age < 7 * DAY) return 'late';
  return 'stale';
}

// A description longer than this gets More / Less; the row shows two lines.
const LONG_ABOUT = 140;
const ABOUT_MAX = 600;

const parseProfile = (raw) => {
  try { return JSON.parse(raw || '{}')?.profile || {}; } catch { return {}; }
};

/**
 * What a witness says about itself: `witness_description` (and `witness_owner`)
 * from the account's profile, as PeakD and other wallets let witnesses set it.
 * Posting metadata first; older accounts only have it in json_metadata.
 */
export function witnessProfile(account) {
  if (!account) return null;
  const posting = parseProfile(account.posting_json_metadata);
  const legacy = parseProfile(account.json_metadata);
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const about = (text(posting.witness_description) || text(legacy.witness_description)).slice(0, ABOUT_MAX);
  const owner = (text(posting.witness_owner) || text(legacy.witness_owner)).replace(/^@/, '').toLowerCase();
  return { about, owner: owner && owner !== account.name ? owner : '' };
}

// Profiles change rarely: kept for the session so a re-fetch after a vote does not ask again.
const profileCache = new Map();

/** Witness descriptions for these names, fetched in batches of 100 after the list shows. */
function useWitnessProfiles(names) {
  const [, bump] = useState(0);
  const key = names.join(',');
  useEffect(() => {
    const todo = key ? key.split(',').filter((n) => !profileCache.has(n)) : [];
    if (!todo.length) return undefined;
    let live = true;
    (async () => {
      const client = getHiveClient();
      for (let i = 0; i < todo.length; i += 100) {
        const chunk = todo.slice(i, i + 100);
        try {
          const accounts = await client.call('condenser_api', 'get_accounts', [chunk]);
          const byName = new Map((accounts || []).map((a) => [a.name, a]));
          chunk.forEach((n) => profileCache.set(n, witnessProfile(byName.get(n)) || { about: '', owner: '' }));
        } catch { /* descriptions are extra: the rows work without them */ }
        if (live) bump((n) => n + 1);
      }
    })();
    return () => { live = false; };
  }, [key]);
  return profileCache;
}

function WitnessAvatar({ name }) {
  const src = useAvatarUrl(name);
  return <Avatar className="witnesses__avatar" src={src} name={name} size={40} />;
}

/** The witness's own text: two lines, with More / Less when it is longer. */
function About({ text }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!text) return null;
  const long = text.length > LONG_ABOUT;
  return (
    <span className={`witnesses__about${open ? ' is-open' : ''}`}>
      <span className="witnesses__about-text">{text}</span>
      {long && (
        <button type="button" className="witnesses__more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('witnesses.row.less') : t('witnesses.row.more')}
        </button>
      )}
    </span>
  );
}

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

/**
 * Votes the wallet signed that the node may not show yet (owner 2026-12-02: a
 * reload a few seconds after "Remove 2 inactive votes" brought them back).
 * `pending` maps a witness to the state we signed; it wins over the node's
 * answer until the node agrees or PENDING_MS has passed.
 */
export function applyPending(votes, pending, now = Date.now()) {
  const has = new Set(votes);
  const drop = new Set();
  const add = [];
  for (const [name, p] of pending) {
    if (has.has(name) === p.approve || now > p.until) { pending.delete(name); continue; }
    if (p.approve) add.push(name); else drop.add(name);
  }
  // The node's order, minus what was unvoted, plus what was voted.
  return [...votes.filter((v) => !drop.has(v)), ...add.sort()];
}

/**
 * Everything the page needs in one go: the top witnesses by vote, the chain's
 * head block (for "inactive"), HP per vest (to show votes in HP), and, when
 * signed in, the account's witness votes and proxy. Voted witnesses outside the
 * top 250 are fetched one by one so they still get a row.
 */
function useWitnessData(me) {
  const [state, setState] = useState({ loading: true, error: null, witnesses: [], head: 0, hpPerVest: 0, votes: [], proxy: '' });
  const pending = useRef(new Map());

  const load = useCallback(async () => {
    try {
      const client = getHiveClient();
      const [list, dgp, accounts] = await Promise.all([
        client.call('condenser_api', 'get_witnesses_by_vote', ['', FETCH_LIMIT]),
        client.call('condenser_api', 'get_dynamic_global_properties', []),
        me ? client.call('condenser_api', 'get_accounts', [[me]]) : Promise.resolve([]),
      ]);
      const account = accounts?.[0];
      const votes = applyPending(account?.witness_votes || [], pending.current);
      const known = new Set(list.map((w) => w.owner));
      const missing = votes.filter((v) => !known.has(v));
      const extra = (await Promise.all(missing.map((name) => client.call('condenser_api', 'get_witness_by_account', [name]).catch(() => null))))
        .filter(Boolean);
      const vests = parseFloat(dgp.total_vesting_shares);
      const hpPerVest = vests > 0 ? parseFloat(dgp.total_vesting_fund_hive) / vests : 0;
      setState({ loading: false, error: null, witnesses: [...list, ...extra], head: dgp.head_block_number, hpPerVest, votes, proxy: account?.proxy || '' });
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error }));
    }
  }, [me]);

  useEffect(() => { setState((s) => ({ ...s, loading: true })); load(); }, [load]);
  // Signed: show it at once and keep showing it while the node catches up.
  const signed = useCallback((names, approve) => {
    const until = Date.now() + PENDING_MS;
    names.forEach((name) => pending.current.set(name, { approve, until }));
    setState((s) => ({ ...s, votes: applyPending(s.votes, new Map(names.map((n) => [n, { approve, until }]))) }));
  }, []);
  return { ...state, reload: load, signed };
}

export default function Witnesses({ openLoginModal }) {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  const data = useWitnessData(me);
  const [busy, setBusy] = useState(null); // a witness name, 'inactive' or 'proxy'
  const [query, setQuery] = useState('');
  // The three lists are tabs, kept in the address (?tab=) so a tab can be linked.
  const [params, setParams] = useSearchParams();
  const tab = me && TABS.includes(params.get('tab')) ? params.get('tab') : (me ? 'mine' : 'active');
  const setTab = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', v); return n; }, { replace: true });

  // Rows with their position among the active witnesses (by votes, 1 = top).
  const rows = useMemo(() => {
    let pos = 0;
    return data.witnesses.map((w) => {
      const inactive = isInactiveWitness(w, data.head);
      const feedAt = chainDate(w.last_hbd_exchange_update);
      return {
        name: w.owner,
        inactive,
        position: inactive ? null : ++pos,
        version: w.running_version || '',
        feedAt: feedAt && feedAt.getTime() > 0 ? feedAt : null,
        price: w.hbd_exchange_rate?.base ? parseFloat(w.hbd_exchange_rate.base) / (parseFloat(w.hbd_exchange_rate.quote) || 1) : null,
        mhp: (Number(w.votes) / 1e6) * data.hpPerVest / 1e6,
        url: safeUrl(w.url),
      };
    });
  }, [data.witnesses, data.head, data.hpPerVest]);

  const byName = useMemo(() => new Map(rows.map((r) => [r.name, r])), [rows]);
  // Descriptions for the rows anyone can see here: active witnesses and own votes.
  const profileNames = useMemo(() => [...new Set([...rows.filter((r) => !r.inactive).map((r) => r.name), ...data.votes])].sort(), [rows, data.votes]);
  const profiles = useWitnessProfiles(data.loading ? [] : profileNames);
  const voted = useMemo(() => new Set(data.votes), [data.votes]);
  const active = rows.filter((r) => !r.inactive);
  const myRows = data.votes.map((v) => byName.get(v) || { name: v, inactive: true, position: null, version: '', feedAt: null, price: null, mhp: 0 })
    .sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9));
  const inactiveVotes = myRows.filter((r) => r.inactive);
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const shown = q ? active.filter((r) => r.name.includes(q)) : active;
  const full = data.votes.length >= MAX_WITNESS_VOTES;
  const proxied = !!data.proxy;

  // The node needs a block or more before it shows a new vote; what was signed
  // stays on screen meanwhile (applyPending), these reloads only confirm it.
  const settle = () => { setTimeout(() => data.reload(), 6000); setTimeout(() => data.reload(), 30000); };

  const vote = async (name, approve) => {
    if (!me) { openLoginModal?.('login'); return; }
    setBusy(name);
    try {
      await broadcastWithAioha([['account_witness_vote', { account: me, witness: name, approve }]], KeyTypes.Active);
      data.signed([name], approve);
      toast.success(approve ? t('witnesses.toast.voted', { name }) : t('witnesses.toast.unvoted', { name }));
      settle();
    } catch (err) {
      toast.error(t('witnesses.toast.failed', { error: err?.message || '' }));
    } finally {
      setBusy(null);
    }
  };

  // One transaction, one approval, for every vote on an inactive witness.
  const removeInactive = async () => {
    const names = inactiveVotes.map((r) => r.name);
    if (!names.length) return;
    setBusy('inactive');
    try {
      await broadcastWithAioha(names.map((name) => ['account_witness_vote', { account: me, witness: name, approve: false }]), KeyTypes.Active);
      data.signed(names, false);
      toast.success(t('witnesses.toast.removedInactive', { count: names.length }));
      settle();
    } catch (err) {
      toast.error(t('witnesses.toast.failed', { error: err?.message || '' }));
    } finally {
      setBusy(null);
    }
  };

  const clearProxy = async () => {
    setBusy('proxy');
    try {
      await broadcastWithAioha([['account_witness_proxy', { account: me, proxy: '' }]], KeyTypes.Active);
      toast.success(t('witnesses.toast.proxyCleared'));
      settle();
    } catch (err) {
      toast.error(t('witnesses.toast.failed', { error: err?.message || '' }));
    } finally {
      setBusy(null);
    }
  };

  const renderRow = (r, { mine } = {}) => {
    const isVoted = voted.has(r.name);
    const tone = feedTone(r.feedAt);
    const profile = profiles.get(r.name);
    return (
      <li key={r.name} className={`witnesses__row${r.inactive ? ' is-inactive' : ''}`}>
        <span className="witnesses__pos num" aria-label={r.position ? t('witnesses.row.position', { n: r.position }) : t('witnesses.row.inactive')}>
          {r.position ? `#${r.position}` : '–'}
        </span>
        <Link to={`/@${r.name}`} className="witnesses__avatar-link" tabIndex={-1} aria-hidden="true"><WitnessAvatar name={r.name} /></Link>
        <span className="witnesses__text">
          <span className="witnesses__name">
            <Link to={`/@${r.name}`}>@{r.name}</Link>
            {r.position && r.position <= 20 && <StatusPill tone="cyan" caps={false}>{t('witnesses.row.top20')}</StatusPill>}
            {r.inactive && <StatusPill tone="live" caps={false}>{t('witnesses.row.inactive')}</StatusPill>}
            {!mine && isVoted && <StatusPill tone="accent" icon="check_circle" caps={false}>{t('witnesses.row.voted')}</StatusPill>}
          </span>
          {profile?.owner && <Link className="witnesses__owner" to={`/@${profile.owner}`}>{t('witnesses.row.runBy', { owner: profile.owner })}</Link>}
          <About text={profile?.about} />
          <span className="witnesses__facts">
            <span title={t('witnesses.row.versionHint')}><Icon name="memory" size={14} /> {r.version || '–'}</span>
            <span className={`witnesses__feed is-${tone}`} title={r.feedAt ? r.feedAt.toLocaleString() : ''}>
              <Icon name="schedule" size={14} />{' '}
              {r.feedAt ? t('witnesses.row.feed', { when: formatTimeAgo(r.feedAt) }) : t('witnesses.row.noFeed')}
              {r.price != null && r.feedAt && <> · <span className="num">{t('witnesses.row.price', { price: formatNumber(r.price, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) })}</span></>}
            </span>
            {r.mhp > 0 && <span className="num">{t('witnesses.row.votes', { mhp: formatNumber(r.mhp, { maximumFractionDigits: 1 }) })}</span>}
            {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer nofollow"><Icon name="open_in_new" size={14} /> {t('witnesses.row.post')}</a>}
          </span>
        </span>
        {isVoted ? (
          <Button className="witnesses__btn" variant="secondary" size={32} icon="person_remove" loading={busy === r.name}
            disabled={!!busy || proxied} onClick={() => vote(r.name, false)}>
            {t('witnesses.row.unvote')}
          </Button>
        ) : (
          <Button className="witnesses__btn" variant="primary" size={32} icon="how_to_vote" loading={busy === r.name}
            disabled={!!busy || proxied || (me && full)} title={me && full ? t('witnesses.row.full', { max: MAX_WITNESS_VOTES }) : undefined}
            onClick={() => vote(r.name, true)}>
            {t('witnesses.row.vote')}
          </Button>
        )}
      </li>
    );
  };

  return (
    <div className="witnesses">
      <header className="witnesses__head">
        <span className="witnesses__bar" aria-hidden="true" />
        <div>
          <h1>{t('witnesses.title')}</h1>
          <p>{t('witnesses.sub')}</p>
        </div>
      </header>

      {!me && (
        <Banner tone="info" icon="login" title={t('witnesses.signedOut.title')} className="witnesses__banner"
          action={<Button variant="primary" size={36} onClick={() => openLoginModal?.('login')}>{t('witnesses.signedOut.action')}</Button>}>
          {t('witnesses.signedOut.body')}
        </Banner>
      )}

      {data.loading && !data.witnesses.length ? (
        <RowsSkeleton />
      ) : data.error && !data.witnesses.length ? (
        <Banner tone="warn" title={t('witnesses.loadFailed')}
          action={<Button variant="secondary" size={32} onClick={() => data.reload()}>{t('common.actions.retry')}</Button>} />
      ) : (
        <>
          {me && proxied && (
            <Banner tone="info" icon="link_off" title={t('witnesses.proxy.title', { proxy: data.proxy })} className="witnesses__banner"
              action={<Button variant="secondary" size={36} loading={busy === 'proxy'} disabled={!!busy} onClick={clearProxy}>{t('witnesses.proxy.action')}</Button>}>
              {t('witnesses.proxy.body')}
            </Banner>
          )}

          {me && (
            <Segmented className="witnesses__tabs" size={40} label={t('witnesses.tabs.label')} value={tab} onChange={setTab}
              options={[
                { value: 'mine', icon: 'how_to_vote', label: t('witnesses.tabs.mine'), count: `${data.votes.length}/${MAX_WITNESS_VOTES}` },
                { value: 'inactive', icon: 'person_remove', label: t('witnesses.tabs.inactive'), count: inactiveVotes.length },
                { value: 'active', icon: 'verified', label: t('witnesses.tabs.active'), count: active.length },
              ]} />
          )}

          {tab === 'mine' && (
            <section className="witnesses__section" role="tabpanel" aria-label={t('witnesses.tabs.mine')}>
              {myRows.length === 0 ? (
                <EmptyState icon="how_to_vote" title={t('witnesses.mine.empty')}
                  action={<Button variant="primary" size={36} icon="verified" onClick={() => setTab('active')}>{t('witnesses.tabs.active')}</Button>}>
                  {t('witnesses.mine.emptyPick', { max: MAX_WITNESS_VOTES })}
                </EmptyState>
              ) : (
                <ul className="witnesses__list">{myRows.map((r) => renderRow(r, { mine: true }))}</ul>
              )}
            </section>
          )}

          {tab === 'inactive' && (
            <section className="witnesses__section" role="tabpanel" aria-label={t('witnesses.tabs.inactive')}>
              {inactiveVotes.length === 0 ? (
                <EmptyState icon="check_circle" title={t('witnesses.inactiveList.empty')} />
              ) : (
                <>
                  <div className="witnesses__toolbar">
                    <p>{t('witnesses.inactiveList.intro')}</p>
                    <Button variant="primary" size={36} icon="delete_sweep" loading={busy === 'inactive'} disabled={!!busy || proxied} onClick={removeInactive}>
                      {t('witnesses.mine.removeInactive', { count: inactiveVotes.length })}
                    </Button>
                  </div>
                  <ul className="witnesses__list">{inactiveVotes.map((r) => renderRow(r, { mine: true }))}</ul>
                </>
              )}
            </section>
          )}

          {tab === 'active' && (
            <section className="witnesses__section" role="tabpanel" aria-label={t('witnesses.tabs.active')}>
              <div className="witnesses__toolbar">
                <label className="witnesses__search">
                  <Icon name="search" size={16} />
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('witnesses.active.search')} aria-label={t('witnesses.active.search')} />
                </label>
              </div>
              {shown.length === 0 ? (
                <EmptyState icon="search" title={t('witnesses.active.noMatch')} />
              ) : (
                <ul className="witnesses__list">{shown.map((r) => renderRow(r))}</ul>
              )}
            </section>
          )}
          <p className="witnesses__note">{t('witnesses.note')}</p>
        </>
      )}
    </div>
  );
}

/** Loading rows: the list's own shapes, empty (the dither driver animates them). */
function RowsSkeleton({ count = 6 }) {
  const { t } = useTranslation();
  return (
    <ul className="witnesses__list witnesses__list--skeleton" aria-busy="true" aria-label={t('common.status.loading')}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="witnesses__row">
          <span className="witnesses__text">
            <span className="witnesses__skel witnesses__skel--title" />
            <span className="witnesses__skel witnesses__skel--line" />
          </span>
        </li>
      ))}
    </ul>
  );
}
