import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { StepProgress } from '../legacy-studio/StepProgress';
import EmbedUploadProgressBar from './EmbedUploadProgressBar';
import StepActions from './StepActions';
import SubtitleEditor from '../subtitles/SubtitleEditor';
import { useEmbedUpload } from '../../context/EmbedUploadContext';
import { useAppStore } from '../../lib/store';
import { linesFromCues, subtitleLanguage } from '../../utils/authorSubtitles';
import { Banner, Button } from '../v2/ui';
import '../legacy-studio/StudioPage.scss';
import './EmbedSubtitles.scss';

/**
 * The creator's own subtitles (videos and Shorts), opened from their tile on the
 * Details step like Chapters and links (EmbedTimeline.jsx). Written against the
 * local file: nothing is encoded before publishing, so the File is the only
 * thing to play. They are saved once the video is published
 * (EmbedUploadContext, lib/captionEdit.js) and the generator translates them.
 * A Short from the video editor brings its captions: they are the first lines.
 */
export default function EmbedSubtitles() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const {
    step, setStep,
    fromStories, isStory,
    completed,
    videoFile, prevVideoFile, videoDuration,
    selectedThumbnail,
    editedThumbnail,
    authorSubtitles, setAuthorSubtitleLines, setAuthorSubtitleLang,
    authorSubtitlesRestored, setAuthorSubtitlesRestored,
    editorSubtitles,
    startEarlyUpload,
  } = useEmbedUpload();

  // 🔧 Same temporary ?devstep hack as the other steps: the page renders
  // without an upload behind it, for layout work. Publishing will not work.
  const devStep = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('devstep');

  // Part of the Details step (Pick, Details, Review).
  useEffect(() => { setStep(2); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the background upload going if someone landed here first. Idempotent.
  useEffect(() => { startEarlyUpload?.(); }, [startEarlyUpload]);

  // The video editor's captions (a Short made there), when nothing is written
  // yet: the creator fixes their words here instead of typing them again, and
  // they are saved in place of the editor's (EmbedUploadContext).
  const [fromEditor, setFromEditor] = useState(false);
  useEffect(() => {
    if (authorSubtitles.lines.length || !editorSubtitles?.cues?.length) return;
    const seeded = linesFromCues(editorSubtitles.cues);
    if (!seeded.length) return;
    const lang = subtitleLanguage(editorSubtitles.language);
    if (lang) setAuthorSubtitleLang(lang);
    setAuthorSubtitleLines(seeded);
    setFromEditor(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const file = prevVideoFile || videoFile;
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!file) { setSrc(null); return undefined; }
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const duration = useMemo(() => {
    const d = Number(videoDuration);
    return Number.isFinite(d) && d > 0 ? d : 0;
  }, [videoDuration]);

  // Saved under the creator's Hive account, so not before they have one.
  if (incubationHandle) return <Navigate to="/embed-studio/details" replace />;
  if (!completed && !devStep && !selectedThumbnail) {
    return <Navigate to="/embed-studio" replace />;
  }

  // Done tidies the lines (emptied ones go) on the way back to Details.
  const done = () => {
    setAuthorSubtitleLines(authorSubtitles.lines.filter((l) => String(l.text || '').trim()));
    navigate('/embed-studio/details');
  };

  const actions = {
    back: { label: t('common.actions.back'), onClick: () => navigate('/embed-studio/details') },
    primary: [{ key: 'done', label: t('common.actions.done'), onClick: done }],
  };

  return (
    <div className="studio-main-container embed-wizard embed-subtitles-page">
      <div className="studio-page-header">
        <h1>{fromStories ? t(isStory ? 'upload.page.shareStory' : 'upload.page.shareShort') : t('upload.page.shareVideo')}</h1>
      </div>
      <StepProgress step={step} short={fromStories} actions={actions} />
      <EmbedUploadProgressBar />
      <div className="studio-page-content">
        <div className="embed-subtitles">
          <div className="wizard-head is-cyan embed-subtitles__intro">
            <h2 className="wizard-head__title">{t('upload.subtitles.title')}</h2>
            <p className="wizard-head__sub">{t('upload.subtitles.intro')}</p>
          </div>

          {authorSubtitlesRestored && (
            <Banner
              tone="info"
              className="embed-subtitles__restored"
              action={<Button size={32} onClick={() => setAuthorSubtitlesRestored(false)}>{t('common.actions.ok')}</Button>}
            >
              {t('upload.subtitles.restored')}
            </Banner>
          )}

          {fromEditor && (
            <Banner
              tone="info"
              className="embed-subtitles__restored"
              action={<Button size={32} onClick={() => setFromEditor(false)}>{t('common.actions.ok')}</Button>}
            >
              {t('upload.subtitles.fromEditor')}
            </Banner>
          )}

          <SubtitleEditor
            src={src}
            portrait={fromStories}
            poster={editedThumbnail || selectedThumbnail}
            duration={duration}
            lang={authorSubtitles.lang}
            onLangChange={setAuthorSubtitleLang}
            lines={authorSubtitles.lines}
            onLinesChange={setAuthorSubtitleLines}
            fileName={file?.name || ''}
          />
        </div>
        <StepActions placement="bottom" {...actions} />
      </div>
    </div>
  );
}
