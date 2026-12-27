/** The cards of the Moments pages: a stash (its covers, name, count) and a moment (its frame, note, video). */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import TimeAgo from '../TimeAgo/TimeAgo';
import { fixVideoThumbnail, fallbackImg } from '../../utils/fixThumbnails';
import { formatStamp } from '../../utils/timestamps';
import { stashPath } from '../../lib/moments';
import './MomentLists.scss';

export const momentThumb = (url) => (url ? fixVideoThumbnail({ thumbnail_url: url, thumbnail: url }) : fallbackImg);
const toFallback = (e) => { if (!e.currentTarget.src.endsWith(fallbackImg)) e.currentTarget.src = fallbackImg; };

export function StashGrid({ stashes, showOwner = false }) {
  const { t } = useTranslation();
  return (
    <ul className="stash-grid">
      {stashes.map((s) => (
        <li key={`${s.owner}/${s.key}`}>
          <Link to={stashPath(s.owner, s.key)} className="stash-card">
            <span className={`stash-card__covers is-${Math.max(1, s.covers.length)}`}>
              {(s.covers.length ? s.covers : [null]).map((c, i) => <img key={c || i} src={momentThumb(c)} alt="" loading="lazy" decoding="async" onError={toFallback} />)}
            </span>
            <span className="stash-card__name">{s.name}</span>
            <span className="stash-card__meta">
              {showOwner && <>@{s.owner} · </>}
              {t('moments.count', { count: s.count })}
              {s.followers > 0 && <> · {t('moments.followers', { count: s.followers })}</>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function MomentGrid({ items, onOpen, showStash = false }) {
  const { t } = useTranslation();
  return (
    <ul className="moment-grid">
      {items.map((m, i) => (
        <li key={`${m.author}/${m.permlink}`} className="moment-card">
          <button type="button" className="moment-card__open" onClick={() => onOpen(i)} aria-label={t('moments.play', { note: m.note || m.video.title })}>
            <span className="moment-card__frame">
              <img src={momentThumb(m.video.thumbnail)} alt="" loading="lazy" decoding="async" onError={toFallback} />
              <Icon name="play_circle" size={40} fill className="moment-card__play" />
              <span className="moment-card__time num">{formatStamp(m.start)} · {t('moments.seconds', { count: m.end - m.start })}</span>
            </span>
            <span className="moment-card__note">{m.note || m.video.title}</span>
          </button>
          <span className="moment-card__meta">
            {showStash && <><Link to={stashPath(m.author, m.stash)}>@{m.author} · {m.stash}</Link><br /></>}
            {t('moments.from', { title: m.video.title || m.source_permlink })} · <Link to={`/@${m.source_author}`}>@{m.source_author}</Link> · <TimeAgo date={m.created} />
          </span>
        </li>
      ))}
    </ul>
  );
}
