import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import useDictation from '../../hooks/useDictation';
import { NO_SPEECH, languageNamer, siteContentLanguage } from '../../utils/contentLanguage';
import { dictationLanguage, insertDictated, isDictationSupported } from '../../utils/dictation';
import { toastIn } from '../../utils/toast';

const toast = toastIn('Upload');
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * "Dictate": speak and the words are typed into a text box, where its cursor is.
 *
 * `inputRef` is the box, `value` / `onChange` its text, `max` the most characters
 * it takes: dictation fills it with whole words and stops there. `language` is a
 * content language (utils/contentLanguage.js). `onBusy(true)` while it records or
 * still has words to type. A ref gets { stop }.
 */
export default function DictateButton({ ref, user, value, onChange, inputRef, language, max, pieceMs, onBusy }) {
  const { t } = useTranslation();
  const spoken = language && language !== NO_SPEECH ? language : siteContentLanguage();
  // null until the speech server has said what it offers (and for good when it has
  // no Whisper); '' = not this language
  const [lang, setLang] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const fullRef = useRef(false); // told once that the box is full
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    let alive = true;
    setLang(null);
    dictationLanguage(spoken).then((l) => { if (alive) setLang(l); });
    return () => { alive = false; };
  }, [spoken]);

  const onText = (text, saidIn) => {
    const el = inputRef.current;
    const now = valueRef.current || '';
    // A box nobody has clicked in yet has its cursor at the start: go on after
    // what is there instead.
    const untouched = !el || (document.activeElement !== el && el.selectionEnd === 0);
    const from = untouched ? now.length : el.selectionStart;
    const to = untouched ? now.length : el.selectionEnd;
    const next = insertDictated(now, from, to, text, { max, lang: saidIn });
    if (next.text !== now) {
      // Into the box right away: the next piece can land before React renders, and
      // a text React finds in place leaves the cursor alone.
      valueRef.current = next.text;
      if (el) {
        el.value = next.text;
        el.setSelectionRange(next.caret, next.caret);
      }
      onChange(next.text);
    }
    if (next.full) {
      if (!fullRef.current) toast.error(t('upload.details.dictate.full', { max }));
      fullRef.current = true;
      stop();
    }
  };
  const onError = (code) => toast.error(t(`upload.details.dictate.errors.${code}`));
  const { state, start, stop } = useDictation({ user, lang, pieceMs, onText, onError });
  const recording = state === 'recording';
  const busy = state !== 'idle';

  useImperativeHandle(ref, () => ({ stop }), [stop]);

  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);
  useEffect(() => () => onBusy?.(false), [onBusy]);

  useEffect(() => {
    if (!recording) return undefined;
    setSeconds(0);
    const from = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 500);
    return () => clearInterval(id);
  }, [recording]);

  if (!isDictationSupported() || lang === null) return null;

  const click = () => {
    if (busy) { stop(); return; } // also while the browser asks for the microphone
    if (!lang) { toast.error(t('upload.details.dictate.errors.language', { language: languageNamer()(spoken) })); return; }
    fullRef.current = false;
    start();
  };

  return (
    <Button
      size={32}
      variant={recording ? 'danger' : 'secondary'}
      icon={recording ? 'stop' : 'mic'}
      className="dictate-btn"
      loading={state === 'writing' || state === 'starting'}
      disabled={state === 'writing'}
      title={t('upload.details.dictate.hint')}
      onMouseDown={(e) => e.preventDefault()} // the box keeps its cursor
      onClick={click}
    >
      {recording ? (
        <>{t('upload.details.dictate.stop')} <span className="num">{clock(seconds)}</span></>
      ) : state === 'writing' ? t('upload.details.dictate.writing') : t('upload.details.dictate.start')}
    </Button>
  );
}
