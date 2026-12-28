/**
 * Moments (lib/moments.js), parts of videos people saved:
 *
 *   /moments                what is new everywhere, in the stashes you follow, and your own
 *   /moments/:user          an account's stashes, and what others saved from its videos
 *   /moments/:user/:stash   one stash; `?m=<permlink>` has the swipe player open on
 *                           that moment (so Back closes it, and it can be shared)
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Dialog, EmptyState, Segmented } from '../components/v2/ui';
import SEOHead from '../components/SEOHead';
import AccountMoments from '../components/Moments/AccountMoments';
import MomentDeck from '../components/Moments/MomentDeck';
import { MomentGrid, StashGrid } from '../components/Moments/MomentLists';
import { MomentsFailed, MomentsLoading } from '../components/Moments/MomentStates';
import useDeck from '../components/Moments/useDeck';
import { useAppStore } from '../lib/store';
import { toastIn } from '../utils/toast';
import { fetchFollowing, fetchRecent, fetchStash, followStash, removeMoment, retryPending, stashKey, stashPath } from '../lib/moments';
import './Moments.scss';

const toast = toastIn('Video');
const STALE = 60 * 1000;

function useFollowing(user) {
  return useQuery({ queryKey: ['moments', 'following', user], queryFn: () => fetchFollowing(user), enabled: !!user, staleTime: STALE, retry: 1 });
}

function FollowStash({ owner, stash }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const queryClient = useQueryClient();
  const { data } = useFollowing(user);
  const [busy, setBusy] = useState(false);
  const following = !!data?.stashes.some((s) => s.owner === owner && s.key === stash.key);
  if (user === owner) return null;
  const toggle = async () => {
    if (!user) { toast.info(t('moments.follow.signIn')); return; }
    setBusy(true);
    try {
      await followStash({ user, owner, stash: stash.key, follow: !following });
      await queryClient.invalidateQueries({ queryKey: ['moments'] });
    } catch (err) {
      toast.error(err?.response?.data?.code === 'limit' ? t('moments.follow.limit') : t('moments.follow.failed'));
    } finally { setBusy(false); }
  };
  return (
    <Button variant={following ? 'secondary' : 'primary'} size={40} icon={following ? 'check' : 'add'} loading={busy} disabled={busy} aria-pressed={following} onClick={toggle}>
      {following ? t('common.actions.following') : t('common.actions.follow')}
    </Button>
  );
}

function StashPage({ owner, stashParam }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const queryClient = useQueryClient();
  const key = stashKey(stashParam);
  const q = useInfiniteQuery({
    queryKey: ['moments', 'stash', owner, key],
    queryFn: ({ pageParam }) => fetchStash(owner, key, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
    staleTime: STALE,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  const stash = q.data?.pages[0]?.stash || null;
  const items = useMemo(() => (q.data?.pages || []).flatMap((p) => p?.items || []), [q.data]);
  const deck = useDeck(items);
  const more = useCallback(() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  // A shared link to a moment further down: load on until it is there.
  useEffect(() => { if (deck.wanted && deck.index < 0) more(); }, [deck.wanted, deck.index, more]);

  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      const done = await removeMoment(user, removing.permlink);
      if (!done) throw new Error('not_listed');
      toast.success(t('moments.remove.done'));
      setRemoving(null);
      if (deck.index >= 0) deck.close();
      queryClient.invalidateQueries({ queryKey: ['moments'] });
    } catch { toast.error(t('moments.remove.failed')); } finally { setBusy(false); }
  };

  if (q.isLoading) return <MomentsLoading />;
  if (q.isError) return <MomentsFailed onRetry={() => q.refetch()} />;
  if (!stash) {
    return <EmptyState icon="bookmarks" title={t('moments.notFound')} action={<Link className="v2-btn v2-btn--secondary h40" to={`/moments/${owner}`}>{t('moments.allOf', { user: owner })}</Link>} />;
  }
  return (
    <>
      <SEOHead title={t('moments.stashBy', { stash: stash.name, user: owner })} url={`https://3speak.tv${stashPath(owner, stash.key)}`} />
      <header className="moments-head">
        <div>
          <Link className="moments-head__by" to={`/moments/${owner}`}>@{owner}</Link>
          <h1 className="v2-heading">{stash.name}</h1>
          <p>{t('moments.count', { count: stash.count })} · {t('moments.followers', { count: stash.followers })}</p>
        </div>
        <div className="moments-head__actions">
          <Button variant="secondary" size={40} icon="play_arrow" onClick={() => deck.open(0)}>{t('moments.playAll')}</Button>
          <FollowStash owner={owner} stash={stash} />
        </div>
      </header>
      <MomentGrid items={items} onOpen={deck.open} />
      {hasNextPage && <Button size={40} center loading={isFetchingNextPage} onClick={more}>{t('common.actions.showMore')}</Button>}
      {deck.index >= 0 && <MomentDeck items={items} index={deck.index} onIndex={deck.move} onClose={deck.close} onLeave={deck.leave} onNearEnd={more} onRemove={setRemoving} />}
      <Dialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t('moments.remove.title')}
        dismissible={!busy}
        zIndex={1100}
        footer={<Button variant="danger" size={44} block loading={busy} disabled={busy} onClick={remove}>{t('moments.remove.action')}</Button>}
      >
        <p>{t('moments.remove.text')}</p>
      </Dialog>
    </>
  );
}

/** The newest moment of every stash that got one lately (the home page's activity panel has the same). */
function NewMoments({ user }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['moments', 'recent', user || null], queryFn: () => fetchRecent(user), staleTime: STALE });
  const items = useMemo(() => (q.data?.stashes || []).map((s) => s.moment), [q.data]);
  const deck = useDeck(items);
  if (q.isLoading) return <MomentsLoading />;
  if (q.isError) return <MomentsFailed onRetry={() => q.refetch()} />;
  if (!items.length) return <EmptyState icon="bookmarks" title={t('moments.emptyNew')}>{t('moments.how')}</EmptyState>;
  return (
    <>
      <MomentGrid items={items} onOpen={deck.open} showStash />
      {deck.index >= 0 && <MomentDeck items={items} index={deck.index} onIndex={deck.move} onClose={deck.close} onLeave={deck.leave} />}
    </>
  );
}

function FollowingFeed({ user }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const q = useFollowing(user);
  // Asked for by the person, so a wallet whose session here is gone may sign in once.
  const retry = () => fetchFollowing(user, { signIn: true })
    .then((data) => queryClient.setQueryData(['moments', 'following', user], data))
    .catch(() => toast.error(t('moments.loadFailed')));
  const items = q.data?.items || [];
  const deck = useDeck(items);
  if (q.isLoading) return <MomentsLoading />;
  if (q.isError) return <MomentsFailed onRetry={retry} />;
  if (!q.data.stashes.length) return <EmptyState icon="bookmarks" title={t('moments.emptyFollowing')}>{t('moments.emptyFollowingText')}</EmptyState>;
  return (
    <>
      <MomentGrid items={items} onOpen={deck.open} showStash />
      <h2 className="v2-eyebrow">{t('moments.followedStashes')}</h2>
      <StashGrid stashes={q.data.stashes} showOwner />
      {deck.index >= 0 && <MomentDeck items={items} index={deck.index} onIndex={deck.move} onClose={deck.close} onLeave={deck.leave} />}
    </>
  );
}

const TABS = ['new', 'following', 'mine'];

function Hub() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  // Signed out there is only what is new.
  const tab = user && TABS.includes(params.get('tab')) ? params.get('tab') : 'new';
  return (
    <>
      <SEOHead title={t('moments.title')} url="https://3speak.tv/moments" />
      <header className="moments-head">
        <div>
          <h1 className="v2-heading">{t('moments.title')}</h1>
          <p>{t('moments.intro')}</p>
        </div>
      </header>
      {user && <Segmented size={36} block={false} label={t('moments.title')} value={tab} onChange={(v) => setParams(v === 'new' ? {} : { tab: v }, { replace: true })} options={TABS.map((v) => ({ value: v, label: t(`moments.tabs.${v}`) }))} />}
      {tab === 'mine' ? <AccountMoments owner={user} own /> : tab === 'following' ? <FollowingFeed user={user} /> : <NewMoments user={user} />}
    </>
  );
}

export default function Moments() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  useEffect(() => { retryPending().then((any) => { if (any) queryClient.invalidateQueries({ queryKey: ['moments'] }); }); }, [queryClient]);
  const { user: param, stash } = useParams();
  const owner = String(param || '').toLowerCase().replace(/^@/, '');
  return (
    <div className="v2-page moments-page">
      {!owner && <Hub />}
      {owner && stash && <StashPage key={`${owner}/${stash}`} owner={owner} stashParam={stash} />}
      {owner && !stash && (
        <>
          <SEOHead title={t('moments.of', { user: owner })} url={`https://3speak.tv/moments/${owner}`} />
          <header className="moments-head">
            <div>
              <Link className="moments-head__by" to={`/@${owner}`}>@{owner}</Link>
              <h1 className="v2-heading">{t('moments.title')}</h1>
            </div>
          </header>
          <AccountMoments owner={owner} />
        </>
      )}
    </div>
  );
}
