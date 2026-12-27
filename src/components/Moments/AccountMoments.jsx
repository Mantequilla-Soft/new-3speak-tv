/**
 * What Moments has of one account: the stashes it made, and the moments other
 * people saved from its videos (with the swipe player). The Moments tab of a
 * profile, and /moments/:user.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, EmptyState } from '../v2/ui';
import { fetchSavedFrom } from '../../lib/moments';
import MomentDeck from './MomentDeck';
import { MomentGrid, StashGrid } from './MomentLists';
import { MomentsFailed, MomentsLoading } from './MomentStates';
import useAccountMoments from './useAccountMoments';
import useDeck from './useDeck';
import './AccountMoments.scss';

function SavedFrom({ owner }) {
  const { t } = useTranslation();
  const { data, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ['moments', 'saved', owner],
    queryFn: ({ pageParam }) => fetchSavedFrom(owner, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last?.hasMore ? last.page + 1 : undefined),
    staleTime: 60 * 1000,
  });
  const items = useMemo(() => (data?.pages || []).flatMap((p) => p.items), [data]);
  const deck = useDeck(items);
  const more = useCallback(() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  useEffect(() => { if (deck.wanted && deck.index < 0) more(); }, [deck.wanted, deck.index, more]);
  if (!items.length) return null;
  return (
    <section className="account-moments__part">
      <h2 className="v2-eyebrow">{t('moments.savedFrom', { user: owner })}</h2>
      <MomentGrid items={items} onOpen={deck.open} showStash />
      {hasNextPage && <Button size={40} center loading={isFetchingNextPage} onClick={more}>{t('common.actions.showMore')}</Button>}
      {deck.index >= 0 && <MomentDeck items={items} index={deck.index} onIndex={deck.move} onClose={deck.close} onLeave={deck.leave} onNearEnd={more} />}
    </section>
  );
}

export default function AccountMoments({ owner, own = false }) {
  const { t } = useTranslation();
  const q = useAccountMoments(owner);
  if (q.isLoading) return <MomentsLoading />;
  if (q.isError) return <MomentsFailed onRetry={() => q.refetch()} />;
  const { stashes, saved } = q.data;
  if (!stashes.length && !saved) {
    return <EmptyState icon="bookmarks" title={own ? t('moments.emptyOwn') : t('moments.empty', { user: owner })}>{t('moments.how')}</EmptyState>;
  }
  return (
    <div className="account-moments">
      {stashes.length > 0 && (
        <section className="account-moments__part">
          <h2 className="v2-eyebrow">{t('moments.stashes')}</h2>
          <StashGrid stashes={stashes} />
        </section>
      )}
      {saved > 0 && <SavedFrom owner={owner} />}
    </div>
  );
}
