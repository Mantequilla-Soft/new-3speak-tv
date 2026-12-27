/**
 * "Save this part" (the player's button): pick a part of the video, then say what
 * becomes of it:
 *
 *   Stash       a moment (lib/moments.js): one line on why, in a named stash
 *   Quote card  the words of the part as a picture (QuoteCardModal)
 *
 * (A clip is its own entry in the Extras menu, owner 2026-12-27.) It starts with
 * the last 30 seconds. Quote card stays visible without a transcript and says why.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button, ChoiceCard, Chip, Dialog, Field } from '../v2/ui';
import { Icon } from '../v2/Icon';
import useSeekPreview from '../../hooks/useSeekPreview';
import { listSubtitleLanguages, loadSubtitleCues, pickSubtitleLang } from '../../hooks/useSubtitles';
import { formatStamp } from '../../utils/timestamps';
import { toastIn } from '../../utils/toast';
import { notifyMediaPlay } from '../../utils/mediaCoordinator';
import { blockIfMaintenance } from '../../lib/uploadsPaused';
import { MAX_QUOTE } from '../../lib/quoteCard';
import {
  MAX_NOTE, MAX_STASH, cleanNote, defaultRange, mergeStashNames, moveHandle,
  recentStashes, retryPending, saveMoment, stashKey, stashPath, trimWindow, wordsIn,
} from '../../lib/moments';
import useAccountMoments from './useAccountMoments';
import './SavePartDialog.scss';

const toast = toastIn('Video');

/** The part's transcript line as a quote card's cue, or null when nobody speaks in it. */
async function cueFor(author, permlink, range) {
  const langs = await listSubtitleLanguages(author, permlink);
  const first = pickSubtitleLang(langs, { anyAsLastResort: true });
  const ordered = [...langs.filter((l) => l.lang === first), ...langs.filter((l) => l.lang !== first)];
  for (const entry of ordered) {
    try {
      const cues = await loadSubtitleCues(author, permlink, entry);
      if (cues?.length) {
        const text = wordsIn(cues, range, MAX_QUOTE);
        return text ? { ...range, text } : null;
      }
    } catch { /* that file can't be fetched right now: the next language */ }
  }
  return null;
}

export default function SavePartDialog({ onClose, user, author, permlink, currentTime, duration, videoId, canQuote, onQuote, onSaved }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [range, setRange] = useState(() => defaultRange(currentTime, duration));
  // Fixed while the dialog is open, or the handles would slide away under the finger.
  const [win] = useState(() => trimWindow(defaultRange(currentTime, duration), duration));
  const [choice, setChoice] = useState('stash');
  const [note, setNote] = useState('');
  const [stash, setStash] = useState(() => recentStashes(user)[0] || '');
  const [busy, setBusy] = useState(false);
  const { videoRef, showTime, playFrom, stopPlaying } = useSeekPreview({ videoId, trackRef: useRef(null), duration, getPlaybackHeight: undefined });

  useEffect(() => { retryPending(); }, []);

  // The picture follows the handle moved last.
  const [shown, setShown] = useState(range.start);
  useEffect(() => { showTime(shown); }, [shown, showTime]);

  // Play: the part itself, from its start to its end, at the volume the player has.
  // `at` is where it is (null = not playing), `waiting` until the picture runs.
  const [at, setAt] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const playing = at !== null;
  // Pausing sends one more time update, before the state above has settled.
  const runningRef = useRef(false);
  const stop = (frame) => {
    runningRef.current = false;
    stopPlaying();
    setAt(null);
    setWaiting(false);
    setShown(frame);
    showTime(frame);
  };
  const togglePlay = () => {
    const v = videoRef.current;
    if (playing) { stop(range.start); return; }
    if (!v) return;
    try {
      v.muted = localStorage.getItem('3speak-muted') === '1';
      const volume = parseFloat(localStorage.getItem('3speak-volume'));
      if (volume >= 0 && volume <= 1) v.volume = volume;
    } catch { v.muted = false; }
    notifyMediaPlay('inline-video');
    runningRef.current = true;
    setAt(range.start);
    setWaiting(true);
    playFrom(range.start).catch(() => stop(range.start));
  };
  const onTime = () => {
    const now = videoRef.current?.currentTime;
    // The old frame's time still shows for a beat after the seek to the start.
    if (!runningRef.current || !Number.isFinite(now) || now < range.start - 0.5 || now > range.end + 1) return;
    if (now >= range.end) stop(range.start); else setAt(now);
  };

  const { data: mine } = useAccountMoments(user);
  const names = useMemo(() => mergeStashNames(recentStashes(user), (mine?.stashes || []).map((s) => s.name)).slice(0, 8), [mine, user]);

  const move = (handle) => (e) => {
    const next = moveHandle(range, handle, e.target.value, win);
    setRange(next);
    if (playing) stop(next[handle]); else setShown(next[handle]);
  };

  const line = cleanNote(note);
  const key = stashKey(stash);
  const badName = stash.trim() !== '' && !key;

  const save = async () => {
    if (await blockIfMaintenance()) return;
    const saved = await saveMoment({ user, author, permlink, ...range, note: line, stash });
    const path = stashPath(user, saved.stash);
    toast.success(t('moments.save.saved', { stash: saved.stash }), { action: { label: t('common.actions.view'), onClick: () => navigate(path) } });
    // The lists have it once the checker does, a few seconds after Hive.
    saved.listed.then(() => queryClient.invalidateQueries({ queryKey: ['moments'] }));
    onSaved?.(saved);
    onClose();
  };

  const go = async () => {
    setBusy(true);
    try {
      if (choice === 'quote') {
        const cue = await cueFor(author, permlink, range);
        if (!cue) { toast.info(t('moments.save.noWords')); return; }
        onClose({ keepPaused: true });
        onQuote(cue);
        return;
      }
      await save();
    } catch (err) {
      console.error('[moments] save failed:', err);
      toast.error(t('moments.save.failed'));
    } finally { setBusy(false); }
  };

  const pct = (s) => ((s - win.from) / Math.max(1, win.to - win.from)) * 100;
  const label = { stash: t('moments.save.toStash'), quote: t('moments.save.toQuote') }[choice];

  return (
    <Dialog
      open
      onClose={() => onClose()}
      title={t('moments.save.title')}
      width={560}
      className="save-part"
      dismissible={!busy}
      footer={(
        <Button variant="primary" size={44} block onClick={go} loading={busy} disabled={busy || (choice === 'stash' && (!line || !key))}>
          {label}
        </Button>
      )}
    >
      <div className="save-part__frame">
        <video ref={videoRef} muted playsInline preload="none" tabIndex={-1} aria-hidden="true" onTimeUpdate={onTime} onPlaying={() => setWaiting(false)} onWaiting={() => setWaiting(runningRef.current)} />
        <button type="button" className={`save-part__play${playing ? ' is-playing' : ''}`} onClick={togglePlay} aria-label={playing ? t('common.actions.pause') : t('common.actions.play')}>
          <span><Icon name={playing && waiting ? 'progress_activity' : playing ? 'pause' : 'play_arrow'} size={32} fill className={playing && waiting ? 'v2-spin' : ''} /></span>
        </button>
        <span className="save-part__time num">{formatStamp(playing ? at : shown)}</span>
      </div>

      <div className="save-part__trim">
        <div className="save-part__track" style={{ '--from': `${pct(range.start)}%`, '--to': `${pct(range.end)}%` }}>
          {playing && <span className="save-part__at" style={{ left: `${pct(at)}%` }} />}
          <input type="range" min={win.from} max={win.to} step={1} value={range.start} onChange={move('start')} aria-label={t('moments.save.start')} aria-valuetext={formatStamp(range.start)} />
          <input type="range" min={win.from} max={win.to} step={1} value={range.end} onChange={move('end')} aria-label={t('moments.save.end')} aria-valuetext={formatStamp(range.end)} />
        </div>
        <div className="save-part__times num">
          <span>{formatStamp(range.start)}</span>
          <b>{t('moments.seconds', { count: range.end - range.start })}</b>
          <span>{formatStamp(range.end)}</span>
        </div>
      </div>

      <div className="save-part__choices" role="radiogroup" aria-label={t('moments.save.choose')}>
        <ChoiceCard icon="bookmarks" selected={choice === 'stash'} title={t('moments.save.stash')} sub={t('moments.save.stashSub')} onClick={() => setChoice('stash')} />
        <ChoiceCard icon="format_quote" selected={choice === 'quote'} disabled={!canQuote} title={t('moments.save.quote')} sub={canQuote ? t('moments.save.quoteSub') : t('moments.save.quoteOff')} onClick={() => setChoice('quote')} />
      </div>

      {choice === 'stash' && (
        <>
          <Field
            label={t('moments.save.why')}
            placeholder={t('moments.save.whyPlaceholder')}
            hint={t('moments.save.whyHint')}
            value={note}
            maxLength={MAX_NOTE}
            autoComplete="off"
            onChange={(e) => setNote(e.target.value)}
          />
          <Field
            label={t('moments.save.stashName')}
            placeholder={t('moments.save.stashPlaceholder')}
            error={badName ? t('moments.save.badName') : null}
            value={stash}
            maxLength={MAX_STASH}
            autoComplete="off"
            onChange={(e) => setStash(e.target.value)}
          />
          {names.length > 0 && (
            <div className="save-part__names">
              {names.map((s) => (
                <Chip key={stashKey(s)} selected={stashKey(s) === key} onClick={() => setStash(s)}>{s}</Chip>
              ))}
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
