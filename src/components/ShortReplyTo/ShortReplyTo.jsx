/**
 * On a Short that is a reply (a video reaction): what it answers, from
 * hiveApi.replyTargetOf. A comment shows as a quote over the video (who wrote
 * it and its first 100 characters) that opens that comment; a Short or a video
 * only as a link pill to it, since the picture speaks for itself.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import '../AudiogramEpisodeLink/AudiogramEpisodeLink.scss';
import './ShortReplyTo.scss';

export default function ShortReplyTo({ replyTo }) {
  const { t } = useTranslation();
  if (!replyTo?.author || !replyTo.href) return null;
  const { author, href, kind } = replyTo;
  const stop = (e) => e.stopPropagation();

  if (kind === 'short' || kind === 'video') {
    const what = kind === 'short' ? t('shorts.replyTo.short') : (replyTo.title || t('shorts.replyTo.video'));
    return (
      <Link
        to={href}
        className="audiogramEpisodeLink shortReplyTo shortReplyTo--link"
        onClick={stop}
        aria-label={`${t('shorts.replyTo.reactingTo')} @${author} · ${what}`}
        data-testid="short-reply-to"
      >
        <span className="audiogramEpisodeLink__cover" aria-hidden="true">
          <Icon name={kind === 'short' ? 'smart_display' : 'play_arrow'} size={16} fill={kind === 'video'} />
        </span>
        <span className="audiogramEpisodeLink__text">
          <small>{t('shorts.replyTo.reactingTo')}</small>
          <span aria-hidden="true"> · </span>
          <strong>@{author}</strong>
          <span aria-hidden="true"> · </span>
          <small>{what}</small>
        </span>
      </Link>
    );
  }

  return (
    <Link
      to={href}
      className="shortReplyTo shortReplyTo--comment"
      onClick={stop}
      aria-label={`${t('shorts.replyTo.reactingTo')} @${author}: ${replyTo.text || ''}`}
      data-testid="short-reply-to"
    >
      <span className="shortReplyTo__head">
        <Icon name="reply" size={14} />
        <HiveAvatar username={author} size={null} alt="" imgClassName="shortReplyTo__avatar" />
        <strong>@{author}</strong>
      </span>
      {replyTo.text && <span className="shortReplyTo__text">{replyTo.text}</span>}
    </Link>
  );
}
