import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { fetchIdea } from '../../lib/ideaShorts';
import { removeIdeaFromPlaylist } from '../../lib/playlistIdeas';
import { toastIn } from '../../utils/toast';
import { IconButton } from '../v2/ui';
import { Icon } from '../v2/Icon';
import './PlaylistIdeas.scss';

// Every toast from this module is headed "Playlist"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Playlist');

/**
 * The idea shorts saved in a playlist (lib/playlistIdeas.js), newest first, as
 * upright tiles that open the idea in the shorts player. Each idea comes from
 * the checker by its id; one that is no longer live shows to the owner only,
 * so they can take it out. The owner removes an idea with the cross.
 */
export default function PlaylistIdeas({ playlistId, ideaIds, isOwner }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // Taken out here: gone at once, before the indexer has seen it.
  const [removed, setRemoved] = useState([]);
  const [busy, setBusy] = useState(null);
  const ids = [...ideaIds].reverse().filter((id) => !removed.includes(id));
  const ideas = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['idea', id],
      queryFn: () => fetchIdea(id),
      staleTime: 10 * 60 * 1000,
    })),
  });

  if (!ids.length) return null;

  const remove = async (id) => {
    setBusy(id);
    try {
      await removeIdeaFromPlaylist(playlistId, id);
      setRemoved((r) => [...r, id]);
      toast.success(t('playlists.ideas.removed'));
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
        queryClient.invalidateQueries({ queryKey: ['myPlaylists'] });
      }, 2000);
    } catch (err) {
      toast.error(t('playlists.ideas.removeFailed', { error: err.message || '' }));
    } finally {
      setBusy(null);
    }
  };

  const tiles = ids.map((id, i) => {
    const q = ideas[i];
    const idea = q?.data;
    if (!idea && (q?.isPending || !isOwner)) {
      return q?.isPending ? <div key={id} className="pl-idea is-skeleton" aria-hidden="true"><span className="pl-idea__thumb" /></div> : null;
    }
    const thumb = idea?.thumbnailUrl || idea?.posterUrl;
    const body = (
      <>
        <span className="pl-idea__thumb">
          {thumb ? <img src={thumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
          <Icon name="lightbulb" size={32} className="pl-idea__icon" />
        </span>
        <span className="pl-idea__title">{idea ? idea.title : t('playlists.ideas.gone')}</span>
      </>
    );
    return (
      <div key={id} className={`pl-idea${idea ? '' : ' is-gone'}`}>
        {idea ? <Link to={`/shorts?idea=${encodeURIComponent(id)}`} className="pl-idea__link">{body}</Link> : <div className="pl-idea__link">{body}</div>}
        {isOwner && (
          <IconButton
            icon="close"
            label={t('playlists.view.removeFromPlaylist')}
            size={32}
            round
            className="pl-idea__remove"
            onClick={() => remove(id)}
            disabled={busy !== null}
          />
        )}
      </div>
    );
  });

  return (
    <section className="pl-ideas" aria-label={t('shorts.feed.ideas')}>
      <h2 className="pl-ideas__head">
        <Icon name="lightbulb" size={20} />
        {t('shorts.feed.ideas')}
        <span className="pl-ideas__count">{ids.length}</span>
      </h2>
      <div className="pl-ideas__grid">{tiles}</div>
    </section>
  );
}
