import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { isLoggedIn } from '../../hive-api/aioha';
import { getUersContent } from '../../utils/hiveUtils';
import { toastIn } from '../../utils/toast';
import { fixVideoThumbnail } from '../../utils/fixThumbnails';
import { DockTile, Icon } from '../v2/ui';
import { compactNumber } from '../playVideo/WatchPanels';
import CommentVoteTooltip from '../tooltip/CommentVoteTooltip';

const toast = toastIn('Video');

/**
 * Vote on a live stream the host announced on Hive (WatchStream). The stream's
 * post is `host/<roomName>`; with it, viewers vote as on the watch page: the
 * same vote dialog (weight slider, estimate, topic tag), the same sign-in
 * gate, the vote count on the tile. Without a Hive post (an unannounced
 * stream, or one kept on 3Speak only) nothing is drawn.
 *
 * variant: 'dock' (desktop tile dock) or 'rail' (the phone's action rail).
 * post: the stream's Hive post as fetchVideoDetails returns it, or null.
 */
export default function StreamVoteButton({ variant = 'dock', author, permlink, post }) {
  const { t } = useTranslation();
  const { user, authenticated } = useAppStore();
  const onHive = !!(post && !post._incubation && author && permlink);

  const [showTooltip, setShowTooltip] = useState(false);
  const [weight, setWeight] = useState(100);
  const [voteValue, setVoteValue] = useState('0.000');
  const [accountData, setAccountData] = useState(null);
  const [votes, setVotes] = useState(() => post?.stats?.num_votes || 0);
  const [voted, setVoted] = useState(false);

  // The count and whether this viewer already voted, from the post's votes.
  useEffect(() => {
    if (!onHive) return undefined;
    let alive = true;
    getUersContent(author, permlink).then((data) => {
      if (!alive || !data?.active_votes) return;
      setVotes(data.active_votes.length);
      setVoted(!!user && data.active_votes.some((v) => v.voter === user));
    });
    return () => { alive = false; };
  }, [onHive, author, permlink, user]);

  if (!onHive) return null;

  const loggedInOnChain = authenticated && isLoggedIn();
  const isOwner = !!user && user === author;
  const onVote = () => {
    if (!loggedInOnChain) { toast.info(t('watch.actions.signInToVote')); return; }
    if (isOwner) return;
    setShowTooltip((v) => !v);
  };
  const label = votes > 0 ? compactNumber(votes) : t('watch.actions.vote');

  return (
    <>
      {variant === 'rail' ? (
        <div
          className={`actionItem actionItem--vote${isOwner ? ' disabled' : ''}`}
          onClick={onVote}
          role="button"
          aria-label={t('watch.actions.voteVideo')}
          aria-pressed={voted}
          aria-disabled={isOwner || undefined}
        >
          <div className={`actionButton${voted ? ' liked' : ''}`}><Icon name="arrow_upward" size={24} fill={voted} /></div>
          <span className="actionLabel">{label}</span>
        </div>
      ) : (
        <DockTile
          icon="arrow_upward"
          label={label}
          active={voted}
          fill
          disabled={isOwner}
          title={loggedInOnChain ? t('watch.actions.voteVideo') : t('watch.actions.signInToVote')}
          aria-label={t('watch.actions.voteVideo')}
          onClick={onVote}
        />
      )}
      {/* A portal: beside the tile, so a click in its backdrop never reaches it. */}
      {loggedInOnChain && !isOwner && (
        <CommentVoteTooltip
          showTooltip={showTooltip}
          setShowTooltip={setShowTooltip}
          author={author}
          permlink={permlink}
          weight={weight}
          setWeight={setWeight}
          voteValue={voteValue}
          setVoteValue={setVoteValue}
          accountData={accountData}
          setAccountData={setAccountData}
          compact
          enableViewerTag
          post={{
            title: post.title,
            thumbnail: fixVideoThumbnail(post),
            payout: post.stats?.total_hive_reward ?? 0,
            votes,
          }}
          postCreatedAt={post.created_at}
          onVoteSuccess={(_a, _p, isNewVote) => {
            setVoted(true);
            if (isNewVote) setVotes((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
