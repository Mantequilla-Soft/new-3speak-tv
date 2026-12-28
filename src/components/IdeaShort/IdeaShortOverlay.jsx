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
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { Dialog, Menu, MenuRow } from '../v2/ui';
import { ALL_TOPICS, getTagEmoji, isKnownTag } from '../../utils/tagsV2';
import { IDEA_TOPICS } from '../../lib/ideaShorts';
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

// Idea topics in the site's own order (utils/tagsV2), with their emoji.
const TOPIC_ROWS = ALL_TOPICS.filter((tp) => IDEA_TOPICS.includes(tp.slug));
const emojiIcon = (emoji) => <span className="ideaTopicEmoji" aria-hidden="true">{emoji}</span>;
// Taps and swipes on the chip or its list are not the video's.
const stop = (e) => e.stopPropagation();
const STOP_PROPS = { onClick: stop, onTouchStart: stop, onTouchMove: stop, onTouchEnd: stop, onMouseDown: stop };

/**
 * The interest an idea short was made for, on the right under the player's top
 * buttons (owner 2026-12-28): the first of its interests that is in `prefer`
 * (the topic picked, or the viewer's interests), else its first known one. The name is the site's own
 * for that interest, in the viewer's language. A tap lists the idea topics (all
 * ideas, the viewer's interests when they picked some, then each topic) to
 * narrow the Ideas tab with `onPick(topic | 'mine' | null)`; `active` marks the
 * one in use. A menu under the chip, or a bottom sheet with `sheet` (phones).
 */
export function IdeaInterestChip({ interests, prefer = [], active, mine = false, onPick = null, sheet = false }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open || sheet) return undefined;
    const outside = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', esc); };
  }, [open, sheet]);
  const known = (Array.isArray(interests) ? interests : []).filter((s) => isKnownTag(s));
  const slug = known.find((s) => prefer.includes(s)) || known[0];
  if (!slug) return null;
  const emoji = getTagEmoji(slug);
  const label = t(`tags.labels.${slug}`, { defaultValue: slug });
  if (!onPick) {
    return (
      <div className="ideaInterestChip">
        <span className="ideaInterestChip__btn">
          {emoji && <span className="ideaInterestChip__emoji" aria-hidden="true">{emoji}</span>}
          <span className="ideaInterestChip__label">{label}</span>
        </span>
      </div>
    );
  }

  const pick = (value) => { setOpen(false); onPick(value); };
  const rows = [
    { value: null, icon: 'lightbulb', label: t('shorts.ideas.allTopics') },
    ...(mine ? [{ value: 'mine', icon: 'interests', label: t('shorts.feed.myInterests') }] : []),
    ...TOPIC_ROWS.map((tp) => ({ value: tp.slug, icon: emojiIcon(tp.emoji), label: t(tp.labelKey) })),
  ];
  const list = rows.map((r) => (
    <MenuRow key={r.value || 'all'} icon={r.icon} on={active !== undefined && r.value === active} onClick={() => pick(r.value)}>
      {r.label}
    </MenuRow>
  ));
  return (
    <div className="ideaInterestChip" ref={ref} {...STOP_PROPS}>
      <button
        type="button"
        className="ideaInterestChip__btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('shorts.ideas.pickTopic')}
      >
        {emoji && <span className="ideaInterestChip__emoji" aria-hidden="true">{emoji}</span>}
        <span className="ideaInterestChip__label">{label}</span>
        <Icon name="expand_more" size={16} />
      </button>
      {open && !sheet && (
        // data-own-wheel: the shorts page leaves the wheel to it (no swipe).
        <Menu className="ideaTopicMenu" aria-label={t('shorts.ideas.pickTopic')} data-own-wheel="">{list}</Menu>
      )}
      {sheet && (
        <Dialog open={open} onClose={() => setOpen(false)} title={t('shorts.ideas.pickTopic')} closeLabel={t('common.actions.close')} className="ideaTopicSheet">
          <div className="ideaTopicList" role="menu" aria-label={t('shorts.ideas.pickTopic')} {...STOP_PROPS}>{list}</div>
        </Dialog>
      )}
    </div>
  );
}
