import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, Button } from '../v2/ui';
import { Icon } from '../v2/Icon';
import PodcastArt from './PodcastArt';
import { useShowPreview, feedKey } from '../../lib/podcasts';
import { fmtDuration, useDateFormat } from '../../lib/podcastFormat';
import './ShowPreviewModal.scss';

const EPISODES_SHOWN = 5;

/**
 * A show from a directory (search, a person search, Trends), before following
 * it: cover, who makes it, the description and the newest episodes, read by the
 * checker (/podcasts/preview). Until that answers, or when it can't, the popup
 * shows what the directory listed.
 *
 * Props: show (a directory result: url, title, author, art, episodes,
 * last_episode_at), followed (Set of feedKey), busy, onFollow(urls),
 * onOpenShow(feedId) (the full show page), onClose.
 */
export default function ShowPreviewModal({ show, followed, busy, onFollow, onOpenShow, onClose }) {
  const { t } = useTranslation();
  const fmtDate = useDateFormat();
  const [more, setMore] = useState(false);
  const { data, isLoading, isError } = useShowPreview(show?.url);
  if (!show) return null;
  const feed = data?.success ? data.feed : null;
  const episodes = data?.success ? (data.episodes || []).slice(0, EPISODES_SHOWN) : [];
  const failed = isError || (data && !data.success);
  const isFollowed = followed?.has(feedKey(show.url));
  const count = feed?.item_count || data?.total || show.episodes || 0;
  const lastAt = feed?.last_episode_at || show.last_episode_at;
  const description = feed?.description || '';
  const meta = [
    count > 0 ? t('audio.podcasts.episodes', { count }) : null,
    lastAt ? t('audio.podcasts.preview.lastEpisode', { date: fmtDate(lastAt) }) : null,
  ].filter(Boolean).join(' · ');

  const footer = (
    <>
      {feed?.id && onOpenShow && (
        <Button variant="secondary" size={44} next onClick={() => { onClose(); onOpenShow(feed.id); }}>
          {t('audio.podcasts.openShow')}
        </Button>
      )}
      {isFollowed ? (
        <span className="pod-preview-following"><Icon name="check" size={18} /> {t('audio.podcasts.following')}</span>
      ) : (
        <Button variant="cyan" size={44} icon="add" loading={busy} disabled={busy} onClick={async () => { if (await onFollow([show.url])) onClose(); }}>
          {t('audio.podcasts.follow')}
        </Button>
      )}
    </>
  );

  return (
    <Dialog open onClose={onClose} title={feed?.title || show.title} tone="cyan" width={520} footer={footer} closeLabel={t('common.actions.close')} className="pod-preview">
      <div className="pod-preview-head">
        <PodcastArt art={feed?.art || show.art} px={256} className="pod-preview-art" />
        <div className="pod-preview-info">
          <div className="pod-preview-badges">
            <span className="pod-badge">{t('audio.podcasts.chip')}</span>
            {feed?.categories?.slice(0, 2).map((c) => <span key={c} className="pod-badge">{c}</span>)}
          </div>
          {(feed?.author || show.author) && <div className="pod-preview-author">{feed?.author || show.author}</div>}
          {meta && <div className="pod-preview-meta">{meta}</div>}
        </div>
      </div>

      {isLoading && (
        <div className="pod-preview-loading" aria-busy="true">
          <div className="v2-skeleton pod-preview-skel" />
          <div className="v2-skeleton pod-preview-skel" />
          <div className="v2-skeleton pod-preview-skel is-short" />
        </div>
      )}
      {!isLoading && description && (
        <div className="pod-preview-desc-wrap">
          <p className={`pod-preview-desc${more ? ' is-open' : ''}`}>{description}</p>
          {description.length > 240 && (
            <button type="button" className="pod-preview-more" onClick={() => setMore((m) => !m)}>
              {more ? t('audio.podcasts.preview.less') : t('audio.podcasts.more')}
            </button>
          )}
        </div>
      )}
      {!isLoading && failed && <p className="pod-preview-note">{t('audio.podcasts.preview.failed')}</p>}

      {episodes.length > 0 && (
        <section className="pod-preview-episodes">
          <h3 className="pod-preview-h">{t('audio.podcasts.latest')}</h3>
          <ul>
            {episodes.map((ep) => (
              <li key={ep.id} className="pod-preview-ep">
                <span className="pod-preview-ep-title" title={ep.title}>{ep.title}</span>
                <span className="pod-preview-ep-meta">
                  {[fmtDate(ep.published_at), fmtDuration(ep.duration)].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
