/**
 * The swipe player: a stash's moments one per screen, up and down. The card on
 * screen plays its part of the ORIGINAL video (InlineVideoPlayer `range`), so the
 * watching counts for the creator, then offers the rest of it. Only that card has a
 * player; the ones around it show their picture.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, IconButton } from '../v2/ui';
import InlineVideoPlayer from '../playVideo/InlineVideoPlayer';
import CardVoteTooltip from '../tooltip/CardVoteTooltip';
import { useEscapeLayer } from '../../hooks/useDialog';
import { useAppStore } from '../../lib/store';
import { FEATURE_EDITOR } from '../../utils/config';
import { formatStamp } from '../../utils/timestamps';
import { toastIn } from '../../utils/toast';
import { clipPath, stashPath, watchFromPath } from '../../lib/moments';
import { momentThumb } from './MomentLists';
import './MomentDeck.scss';

const toast = toastIn('Video');

function DeckCard({ moment: m, active, isLast, onNext, onLeave, onRemove }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const [ended, setEnded] = useState(false);
  const [voting, setVoting] = useState(false);
  const [voteValue, setVoteValue] = useState('0.000');
  const [voted, setVoted] = useState(false);
  const playerRef = useRef(null);
  const voteRef = useRef(null);
  useEscapeLayer(voteRef, () => setVoting(false), { active: voting });
  // Swiped away: the card starts over when it comes back.
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) { setWasActive(active); setEnded(false); setVoting(false); }

  const open = (path) => { onLeave(); navigate(path); };
  const watch = () => open(watchFromPath(m));
  const share = async () => {
    const url = `https://3speak.tv${stashPath(m.author, m.stash, m.permlink)}`;
    try {
      if (navigator.share) await navigator.share({ title: m.note, url });
      else { await navigator.clipboard.writeText(url); toast.success(t('common.actions.copied')); }
    } catch { /* the share sheet was closed */ }
  };

  return (
    <article className="moment-deck__card" aria-hidden={!active}>
      <div className="moment-deck__inner">
        <div className="moment-deck__player">
          {active
            ? <InlineVideoPlayer author={m.source_author} permlink={m.source_permlink} range={m} ads={false} apiRef={playerRef} poster={momentThumb(m.video.thumbnail)} onOpenWatch={watch} onRangeEnd={() => setEnded(true)} />
            : <img src={momentThumb(m.video.thumbnail)} alt="" loading="lazy" />}
          {ended && (
            <div className="moment-deck__end">
              <Button variant="primary" size={44} icon="play_arrow" onClick={watch}>{t('moments.deck.watchFrom')}</Button>
              <div className="moment-deck__end-row">
                <Button variant="media" size={40} icon="replay" onClick={() => { setEnded(false); playerRef.current?.replay(); }}>{t('moments.deck.again')}</Button>
                {!isLast && <Button variant="media" size={40} icon="keyboard_arrow_down" onClick={onNext}>{t('common.actions.next')}</Button>}
              </div>
            </div>
          )}
        </div>

        <div className="moment-deck__text">
          <h2>{m.note || m.video.title}</h2>
          <p>
            {t('moments.from', { title: m.video.title || m.source_permlink })} · <Link to={`/@${m.source_author}`} onClick={onLeave}>@{m.source_author}</Link> · <span className="num">{formatStamp(m.start)}</span>
          </p>
          <p>
            <Link to={stashPath(m.author, m.stash)} onClick={onLeave}>{t('moments.savedBy', { user: m.author, stash: m.stash })}</Link>
          </p>
        </div>

        <div className="moment-deck__actions">
          <Button variant="secondary" size={40} icon="play_arrow" onClick={watch}>{t('moments.deck.watchFrom')}</Button>
          <span className="moment-deck__vote" ref={voteRef}>
            <Button variant="secondary" size={40} icon="arrow_upward" aria-pressed={voted} className={voted ? 'is-voted' : ''} onClick={() => (user ? setVoting((v) => !v) : toast.info(t('engagement.vote.loginRequired')))}>{t('engagement.vote.vote')}</Button>
            <CardVoteTooltip author={m.author} permlink={m.permlink} showTooltip={voting} setShowTooltip={setVoting} voteValue={voteValue} setVoteValue={setVoteValue} setVoteStatus={() => setVoted(true)} />
          </span>
          {FEATURE_EDITOR && user && <Button variant="secondary" size={40} icon="content_cut" onClick={() => open(clipPath(m))}>{t('moments.deck.toClip')}</Button>}
          <Button variant="secondary" size={40} icon="share" onClick={share}>{t('common.actions.share')}</Button>
          {onRemove && user === m.author && <Button variant="ghost" size={40} icon="bookmark_remove" onClick={() => onRemove(m)}>{t('moments.remove.action')}</Button>}
        </div>
      </div>
    </article>
  );
}

export default function MomentDeck({ items, index, onIndex, onClose, onLeave, onNearEnd = null, onRemove = null }) {
  const { t } = useTranslation();
  const rootRef = useRef(null);
  const listRef = useRef(null);
  useEscapeLayer(rootRef, onClose, { active: true });

  const scrollTo = useCallback((i, behavior = 'smooth') => {
    const el = listRef.current;
    if (!el) return;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo?.({ top: i * el.clientHeight, behavior: calm ? 'auto' : behavior });
  }, []);

  // Opens on the card that was tapped; the page behind stays put.
  useEffect(() => {
    scrollTo(index, 'auto');
    rootRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = listRef.current;
    const i = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
    if (i !== index && i >= 0 && i < items.length) onIndex(i);
  };
  useEffect(() => { if (index >= items.length - 3) onNearEnd?.(); }, [index, items.length, onNearEnd]);

  const step = (by) => {
    const i = Math.min(items.length - 1, Math.max(0, index + by));
    if (i !== index) scrollTo(i);
  };
  const onKeyDown = (e) => {
    if (e.target.closest?.('input, textarea, [role="dialog"] .vote-weight')) return;
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); step(-1); }
  };

  return createPortal(
    <div className="moment-deck" ref={rootRef} role="dialog" aria-modal="true" aria-label={t('moments.title')} data-dialog="" tabIndex={-1} onKeyDown={onKeyDown}>
      <IconButton className="moment-deck__close" icon="close" size={44} round label={t('common.actions.close')} onClick={onClose} />
      <div className="moment-deck__list" ref={listRef} onScroll={onScroll}>
        {items.map((m, i) => (
          <DeckCard key={`${m.author}/${m.permlink}`} moment={m} active={i === index} isLast={i === items.length - 1} onNext={() => step(1)} onLeave={onLeave} onRemove={onRemove} />
        ))}
      </div>
      {items.length > 1 && (
        <div className="moment-deck__steps">
          <IconButton icon="keyboard_arrow_up" size={44} round label={t('moments.deck.previous')} disabled={index === 0} onClick={() => step(-1)} />
          <IconButton icon="keyboard_arrow_down" size={44} round label={t('common.actions.next')} disabled={index === items.length - 1} onClick={() => step(1)} />
        </div>
      )}
    </div>,
    document.body,
  );
}

