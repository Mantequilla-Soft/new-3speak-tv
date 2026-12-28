/**
 * What an idea short shows over its video instead of a creator's byline, caption
 * and action dock (lib/ideaShorts.js): that AI wrote it from Wikipedia and checked
 * it against the article, the article itself (the exact version it was made from,
 * CC BY-SA), and a way into the Ideas tab. Two short lines at the foot: the cards
 * in the video carry the title and the text, so nothing here may cover them.
 *
 * Clicks stop here: the video below toggles play on a tap. `captions` (the
 * idea's subtitles, when it has any) sit right above the strip, whatever its height.
 */
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { getTagEmoji, isKnownTag } from '../../utils/tagsV2';
import './IdeaShortOverlay.scss';

export default function IdeaShortOverlay({ video, onMoreIdeas = null, captions = null }) {
  const { t } = useTranslation();
  if (!video?._idea) return null;
  const source = video.source;
  return (
    <div className="ideaShortFoot">
      {captions && <div className="ideaShortFoot__captions">{captions}</div>}
      <div
        className="ideaShortOverlay"
        role="group"
        aria-label={video.title || t('shorts.ideas.badge')}
        onClick={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      >
        <div className="ideaShortOverlay__row">
          <span className="ideaShortOverlay__badge">
            <Icon name="lightbulb" size={14} fill />
            {t('shorts.ideas.badge')}
          </span>
          {source?.url && (
            <a
              className="ideaShortOverlay__source"
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              title={t('shorts.ideas.source', { title: source.title })}
              aria-label={t('shorts.ideas.openSource', { title: source.title })}
              onClick={(e) => e.stopPropagation()}
            >
              <Icon name="menu_book" size={14} />
              <span className="ideaShortOverlay__sourceTitle">{source.title}</span>
              {video.license && <span className="ideaShortOverlay__license">{video.license}</span>}
              <Icon name="open_in_new" size={12} />
            </a>
          )}
          {onMoreIdeas && (
            <button type="button" className="ideaShortOverlay__more" onClick={(e) => { e.stopPropagation(); onMoreIdeas(); }}>
              {t('shorts.ideas.moreIdeas')}
              <Icon name="arrow_forward" size={14} />
            </button>
          )}
        </div>
        <p className="ideaShortOverlay__note">{t('shorts.ideas.aiNote')}</p>
      </div>
    </div>
  );
}

/**
 * The interest an idea short was made for (its first known one), at the top left
 * of the player, where a regular short shows its creator (owner 2026-12-28). The
 * name is the site's own for that interest, in the viewer's language. Taps go
 * through to the video.
 */
export function IdeaInterestChip({ interests }) {
  const { t } = useTranslation();
  const slug = (Array.isArray(interests) ? interests : []).find((s) => isKnownTag(s));
  if (!slug) return null;
  const emoji = getTagEmoji(slug);
  return (
    <div className="ideaInterestChip">
      {emoji && <span className="ideaInterestChip__emoji" aria-hidden="true">{emoji}</span>}
      <span className="ideaInterestChip__label">{t(`tags.labels.${slug}`, { defaultValue: slug })}</span>
    </div>
  );
}
