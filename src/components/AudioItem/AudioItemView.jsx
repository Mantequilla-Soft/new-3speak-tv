import { Icon } from '../v2/Icon';
import { EmptyState } from '../v2/ui';
import { lazy, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useAppStore } from '../../lib/store';
import { CHECKER_URL, FEATURE_EDITOR, PLAYLISTS_READ_URL } from '../../utils/config';
import { sourcesFor } from '../../lib/podcastDownloads';
import { storedPlaylistType } from '../../lib/playlistType';
import { toastIn } from '../../utils/toast';
import { isLoggedIn } from '../../hive-api/aioha';
import { fixVideoThumbnail, fallbackImg, wholeCover } from '../../utils/fixThumbnails';
import { fmtClock, episodeShareUrl } from '../../lib/podcastLibrary';
import { parseTimeParam } from '../GlobalAudioPlayer/playerMath';
import { fmtDuration, useDateFormat } from '../../lib/podcastFormat';
import { getUersContent } from '../../utils/hiveUtils';
import { DownloadButton } from '../Podcasts/PodcastBits';
import { PodItemSkeleton } from '../Podcasts/PodSkeletons';
import PayoutAmount from '../PayoutAmount/PayoutAmount';
import CommentVoteTooltip from '../tooltip/CommentVoteTooltip';
import BlogContent from '../playVideo/BlogContent';
import { LazyBoundary } from '../common/LazyMount';
import '../Podcasts/PodcastsTab.scss';
import EpisodeBadge from '../Episodes/EpisodeBadge';
import PremiumBadge from '../PremiumBadge/PremiumBadge';
import { episodeNumbersOf, episodeNumbersOfMeta } from '../../utils/episodeNumbers';

// Opened from a card's Tip / Save buttons only: not part of the first download.
const TipModal = lazy(() => import('../tip-reward/TipModal'));
const AddToPlaylistModal = lazy(() => import('../AddToPlaylistModal/AddToPlaylistModal'));
// Only the creator opens it, from the Edit button.
const EditAudioModal = lazy(() => import('../AudioEdit/EditAudioModal'));

/** The audio page's own link to one 3Speak audio: `/audio?play=<owner>/<id>`. */
export const audioItemPath = (item) => `/audio?play=${item.owner}/${item.permlink}`;

// The cover whole, in its own shape: the card thumbnail is a 16:9 crop.
function coverOf(item) {
  const fixed = item.thumbnail_url ? wholeCover(item.thumbnail_url) : fixVideoThumbnail({});
  return !fixed || fixed === fallbackImg || fixed === '/images/speak.jpg' ? `/img/u/${item.owner}/avatar/large` : fixed;
}

// "Video podcast": the audio editor opens straight into its video podcast on
// this episode (hooks/useEditorLauncher.js, open-audio-editor with an episode).
function openVideoPodcast(item, title) {
  const url = sourcesFor(item)[0]?.url;
  if (!url) return;
  const cover = new URL(coverOf(item), window.location.origin).href;
  window.dispatchEvent(new CustomEvent('open-audio-editor', {
    detail: { episode: { url, title: title || item.title || '', cover, durationSec: Number(item.duration) || null } },
  }));
}

async function copyLink(url, t) {
  try {
    await navigator.clipboard.writeText(url);
    toastIn('Post').success(t('audio.podcasts.share.copied'));
  } catch {
    toastIn('Post').error(t('audio.podcasts.share.failed'));
  }
}

/**
 * One 3Speak audio on the audio page (/audio?play=<owner>/<id>), laid out like
 * an outside podcast episode (components/Podcasts/EpisodeView.jsx): cover,
 * creator, title, the same actions, and its description (the Hive post) below.
 * This is where a shared player link and a click on an audio card land.
 *
 * A shared link may carry &t= (start there) and &end= (stop there, a clip): the
 * Play button then says "Play from 12:34". Never on its own: browsers block
 * sound that starts without a click.
 */
export default function AudioItemView({ owner, id, onBack }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fmtDate = useDateFormat();
  const [params] = useSearchParams();
  // Seconds, "1:23" or "1h2m3s", like the player's own links.
  const deep = useMemo(() => {
    const from = parseTimeParam(params.get('t'));
    const to = parseTimeParam(params.get('end'));
    return { t: from, end: to != null && to > (from || 0) ? to : null };
  }, [params]);
  const authenticated = useAppStore((s) => s.authenticated);
  const user = useAppStore((s) => s.user);
  const loggedIn = authenticated && isLoggedIn();
  const audioCurrent = useAppStore((s) => s.audioCurrent);
  const audioIsPlaying = useAppStore((s) => s.audioIsPlaying);
  const audioPlay = useAppStore((s) => s.audioPlay);
  const audioPlayAt = useAppStore((s) => s.audioPlayAt);
  const audioAddToQueue = useAppStore((s) => s.audioAddToQueue);
  const audioRequestToggle = useAppStore((s) => s.audioRequestToggle);
  const [deepUsed, setDeepUsed] = useState(false);
  const [tipping, setTipping] = useState(false);
  const [listing, setListing] = useState(false);
  const [editing, setEditing] = useState(false);
  // The body as just saved, shown until the chain read catches up: only on the
  // audio it was saved for, not on the next one this page shows.
  const [saved, setSaved] = useState({ key: '', body: '' });
  const savedBody = saved.key === `${owner}/${id}` ? saved.body : '';
  const queryClient = useQueryClient();
  const [voting, setVoting] = useState(false);
  const [votedNow, setVotedNow] = useState(false);
  const [weight, setWeight] = useState(100);
  const [voteValue, setVoteValue] = useState(0);
  const [accountData, setAccountData] = useState(null);

  const { data: item, isLoading, error } = useQuery({
    queryKey: ['audio-item', owner, id],
    queryFn: async () => {
      const { data } = await axios.get(`${CHECKER_URL}/audio?owner=${encodeURIComponent(owner)}&permlink=${encodeURIComponent(id)}&limit=1`);
      return (data?.audio || []).find((a) => a.owner === owner && a.permlink === id) || null;
    },
    staleTime: 5 * 60 * 1000,
  });
  // A warm-up account's audio (checker: warmup) has no Hive post until they
  // graduate: no votes, tips or comments yet, and its own description.
  const postPermlink = item?.warmup ? '' : String(item?.post_permlink || '').split('/').pop();
  // The Hive post behind the audio: its votes, payout and comments.
  const { data: post } = useQuery({
    queryKey: ['audio-item-post', owner, postPermlink],
    enabled: !!postPermlink,
    queryFn: () => getUersContent(owner, postPermlink),
    staleTime: 60 * 1000,
  });
  // The playlist the track is in (same query key as PlaylistView, so the cache
  // is shared): a music playlist's tracks say "Play track", not "Play episode".
  const { data: playlist } = useQuery({
    queryKey: ['playlist', item?.playlist_id],
    enabled: !!item?.playlist_id,
    queryFn: async () => (await axios.get(`${PLAYLISTS_READ_URL}/playlists/${item.playlist_id}`)).data,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  // The post's title over the audio row's, which can still be the upload's
  // file name ("recording 4702").
  const title = String(post?.title || '').trim() || item?.title;
  const inQueue = useAppStore((s) => !!item && s.audioQueue.some((i) => i._id === item._id));
  const isCurrent = !!item && audioCurrent?._id === item._id;
  // Whole seconds only, so the share button does not re-render the page at every tick.
  const currentSec = useAppStore((s) => (item && s.audioCurrent?._id === item._id ? Math.floor(s.audioCurrentTime || 0) : 0));

  const back = (
    <button type="button" className="pod-back" onClick={onBack}>
      <Icon name="arrow_back" size={18} /> {t('audio.item.back')}
    </button>
  );
  if (isLoading) return <PodItemSkeleton />;
  if (error || !item || (item.status && item.status !== 'published')) {
    return <div className="pod-show">{back}<EmptyState className="pod-missing" icon="music_off" title={t('audio.item.missing')} /></div>;
  }

  const playing = isCurrent && audioIsPlaying;
  const deepOpen = deep.t != null && !deepUsed && !isCurrent;
  const deepLabel = deep.end != null
    ? t('audio.podcasts.deepLink.playClip', { from: fmtClock(deep.t), to: fmtClock(deep.end) })
    : t('audio.podcasts.deepLink.playFrom', { time: fmtClock(deep.t) });
  const play = () => {
    if (isCurrent) { audioRequestToggle(); return; }
    if (deepOpen) { setDeepUsed(true); audioPlayAt(item, deep.t, deep.end); return; }
    audioPlay(item, [item]);
  };
  const shareAt = isCurrent && currentSec > 0 ? currentSec : 0;
  const link = (from) => episodeShareUrl(window.location.origin, audioItemPath(item), from);
  // The playlist's saved kind wins; with none saved, the track's own category.
  const listKind = storedPlaylistType(playlist).kind;
  const isTrack = listKind ? listKind === 'music' : item.category === 'song';
  const genre = item.category === 'song' && item.genre ? item.genre : '';
  // Season / episode: the post's own (newest), else what the checker copied onto the row
  const fromPost = episodeNumbersOfMeta(post?.json_metadata);
  const numbers = fromPost.season != null || fromPost.episode != null ? fromPost : episodeNumbersOf(item);
  const votes = post?.active_votes || [];
  const voted = votedNow || (!!user && votes.some((v) => v.voter === user));
  const voteCount = votes.length + (votedNow && !votes.some((v) => v.voter === user) ? 1 : 0);
  const payout = post
    ? (parseFloat(post.pending_payout_value || 0) > 0
      ? parseFloat(post.pending_payout_value)
      : parseFloat(post.total_payout_value || 0) + parseFloat(post.curator_payout_value || 0))
    : 0;

  return (
    <div className="pod-show pod-episode audio-item">
      {back}

      <header className="pod-show-head">
        <img className="pod-show-cover" src={coverOf(item)} alt="" onError={(e) => { e.currentTarget.src = fallbackImg; }} />
        <div className="pod-show-info">
          <button type="button" className="pod-show-kicker pod-episode-show" onClick={() => navigate(`/@${item.owner}?tab=audio`)}>
            <img className="audio-item-avatar" src={`/img/u/${item.owner}/avatar/small`} alt="" /> @{item.owner}
            <PremiumBadge username={item.owner} size={11} />
          </button>
          <h2 className="pod-show-title">{title || t('audio.untitled')}</h2>
          <div className="pod-show-meta">
            {item.createdAt && <span>{fmtDate(item.createdAt)}</span>}
            <EpisodeBadge {...numbers} />
            {item.duration > 0 && <span className="pod-chip">{fmtDuration(item.duration)}</span>}
            {genre && <span className="pod-chip">{genre}</span>}
            {item.plays > 0 && <span>{t('audio.tile.plays', { count: item.plays })}</span>}
            {post && <PayoutAmount amount={payout} size={13} />}
          </div>
          {item.playlist_id && item.playlist_name && (
            <button type="button" className="pod-show-kicker pod-episode-show" onClick={() => navigate(`/playlist/${item.playlist_id}`)}>
              <Icon name="album" size={14} /> {t('audio.item.album', { name: item.playlist_name })}
            </button>
          )}
          <div className="pod-show-actions">
            <button type="button" className={`pod-btn ${deepOpen ? 'pod-btn--primary' : 'pod-btn--solid'}`} onClick={play}>
              {playing ? <Icon name="pause" size={18} fill /> : <Icon name="play_arrow" size={18} fill />}
              {playing ? t('audio.podcasts.pause') : deepOpen ? deepLabel : t(isTrack ? 'audio.podcasts.playTrack' : 'audio.podcasts.play')}
            </button>
            <button
              type="button"
              className={`pod-btn${inQueue ? ' pod-btn--on' : ''}`}
              onClick={() => { if (!inQueue) audioAddToQueue(item); }}
              disabled={inQueue}
            >
              {inQueue ? <Icon name="playlist_add_check" size={18} /> : <Icon name="playlist_add" size={18} />}
              {inQueue ? t('audio.podcasts.inQueue') : t('audio.podcasts.addToQueue')}
            </button>
            {postPermlink && (
              <button
                type="button"
                className={`pod-btn${voted ? ' pod-btn--on' : ''}`}
                onClick={() => {
                  if (!loggedIn) { toastIn('Post').error(t('audio.post.signInToVote')); return; }
                  setVoting((v) => !v);
                }}
              >
                <Icon name="thumb_up" size={16} /> {voted ? t('audio.post.voted') : t('audio.post.vote')}
                {voteCount > 0 && <span className="pod-btn-count">{voteCount}</span>}
              </button>
            )}
            <DownloadButton track={item} variant="button" />
            <button type="button" className="pod-btn" onClick={() => copyLink(link(shareAt), t)}>
              {shareAt ? <Icon name="ios_share" size={16} /> : <Icon name="link" size={16} />}
              {shareAt ? t('audio.podcasts.share.copyAt', { time: fmtClock(shareAt) }) : t('audio.podcasts.share.copy')}
            </button>
            {/* Signed out, the tip window opens on Lightning: no Hive account needed. */}
            {postPermlink && user !== item.owner && (
              <button type="button" className="pod-btn" onClick={() => setTipping(true)}>
                <Icon name="volunteer_activism" size={16} /> {t('audio.post.tip')}
              </button>
            )}
            {/* The creator gets Edit in the Tip spot, as on the watch page and
                the audio post page: for the signed-in owner, whether or not a
                wallet session is up yet (saving asks for it). */}
            {postPermlink && authenticated && user === item.owner && (
              <button type="button" className="pod-btn" onClick={() => setEditing(true)} title={t('audio.edit.editTitle')}>
                <Icon name="edit" size={16} /> {t('common.actions.edit')}
              </button>
            )}
            {/* The creator turns the episode into a video (cover, waveform, captions) */}
            {FEATURE_EDITOR && authenticated && user === item.owner && !item.external && item.audio_cid && (
              <button type="button" className="pod-btn" onClick={() => openVideoPodcast(item, title)} title={t('audio.item.videoPodcastTitle')}>
                <Icon name="smart_display" size={16} /> {t('audio.item.videoPodcast')}
              </button>
            )}
            {loggedIn && (
              <button type="button" className="pod-btn" onClick={() => setListing(true)}>
                <Icon name="playlist_play" size={16} /> {t('audio.player.playlist')}
              </button>
            )}
            {postPermlink && (
              <button type="button" className="pod-btn" onClick={() => navigate(`/audio/${item.owner}/${postPermlink}`)}>
                <Icon name="forum" size={16} /> {t('audio.item.comments')}
                {post?.children > 0 && <span className="pod-btn-count">{post.children}</span>}
              </button>
            )}
          </div>
        </div>
      </header>

      <section className="pod-section">
        <h2 className="pod-section-title">{t('audio.item.description')}</h2>
        {postPermlink
          ? <div className="pod-notes"><BlogContent author={item.owner} permlink={postPermlink} description={savedBody || undefined} alwaysExpanded hideAudioPlayers /></div>
          : <div className="pod-notes"><p className={item.description ? undefined : 'pod-empty'}>{item.description || t('audio.item.noDescription')}</p></div>}
      </section>

      {voting && (
        <CommentVoteTooltip
          author={item.owner}
          permlink={postPermlink}
          showTooltip={voting}
          setShowTooltip={setVoting}
          weight={weight} setWeight={setWeight}
          voteValue={voteValue} setVoteValue={setVoteValue}
          accountData={accountData} setAccountData={setAccountData}
          compact
          onVoteSuccess={() => { setVoting(false); setVotedNow(true); }}
        />
      )}
      {tipping && (
        <LazyBoundary name="tip"><TipModal
          recipient={item.owner}
          permlink={postPermlink}
          memoLink={`https://3speak.tv/audio/${item.owner}/${postPermlink}`}
          isOpen
          onClose={() => setTipping(false)}
        /></LazyBoundary>
      )}
      {editing && (
        <LazyBoundary name="edit audio"><EditAudioModal
          isOpen
          onClose={() => setEditing(false)}
          author={item.owner}
          permlink={postPermlink}
          rowTitle={item.title || ''}
          onSaved={(changes) => {
            // Show the edit at once; the chain and the audio row catch up behind it.
            setSaved({ key: `${owner}/${id}`, body: changes.body });
            queryClient.setQueryData(['audio-item-post', owner, postPermlink], (p) => (p
              ? { ...p, title: changes.title, body: changes.body, json_metadata: changes.json_metadata } : p));
            queryClient.setQueryData(['audio-item', owner, id], (a) => (a ? {
              ...a,
              ...(changes.title ? { title: changes.title } : {}),
              ...(changes.cover ? { thumbnail_url: changes.cover } : {}),
            } : a));
          }}
        /></LazyBoundary>
      )}
      {listing && (
        <LazyBoundary name="add to playlist"><AddToPlaylistModal
          isOpen
          onClose={() => setListing(false)}
          author={item.owner}
          permlink={postPermlink || item.permlink}
          videoTitle={title}
          audioCategory={item.category || ''}
        /></LazyBoundary>
      )}
    </div>
  );
}
