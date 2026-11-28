import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { StepProgress } from '../legacy-studio/StepProgress';
import EmbedUploadProgressBar from './EmbedUploadProgressBar';
import StepActions from './StepActions';
import TimelineEditor, { chapterIssues, withTimelineKeys } from '../timeline/TimelineEditor';
import { useEmbedUpload } from '../../context/EmbedUploadContext';
import { descriptionChapterSync } from '../../utils/videoTimeline';
import { Banner, Button } from '../v2/ui';
import { toastIn } from '../../utils/toast';
import '../legacy-studio/StudioPage.scss';
import './EmbedTimeline.scss';

const toast = toastIn('Upload');

/**
 * Upload step 4 of 5 (long-form only): chapters and link toasters, edited
 * against the local file. Nothing is encoded yet (that waits for publish), so the
 * only playable source is the File itself; a prefilled upload (Hangouts
 * recording) has none and gets manual time entry instead.
 */
export default function EmbedTimeline() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    step, setStep,
    title, description,
    fromStories,
    completed,
    videoFile, prevVideoFile, videoDuration,
    selectedThumbnail,
    editedThumbnail,
    chapters, setChapters,
    timelineLinks, setTimelineLinks,
    timelineSeeded, setTimelineSeeded,
    startEarlyUpload,
  } = useEmbedUpload();

  // 🔧 Same temporary ?devstep hack as the other steps: lets the page render
  // without an upload behind it, for layout work. Publishing will not work.
  const devStep = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('devstep');

  useEffect(() => { setStep(4); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The background upload starts on Details; keep it going if someone landed
  // here first (a reload, the back button). Idempotent.
  useEffect(() => { startEarlyUpload?.(); }, [startEarlyUpload]);

  // Every visit: a chapter list typed or pasted into the description becomes
  // the chapters here. `timelineSeeded` holds the key of the description list
  // last taken (or turned down), so the same list is applied once and clearing
  // or editing it here sticks; a CHANGED list (back to Details, Next again)
  // replaces chapters still as taken, and asks first over hand-edited ones.
  const [entrySync] = useState(() => descriptionChapterSync(description, chapters, timelineSeeded));
  const [descOffer, setDescOffer] = useState(entrySync.action === 'ask' ? entrySync : null);
  useEffect(() => {
    if (entrySync.action !== 'apply') return;
    setChapters(withTimelineKeys(entrySync.chapters));
    setTimelineSeeded(entrySync.key);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const answerDescOffer = (use) => {
    if (use) setChapters(withTimelineKeys(descOffer.chapters));
    setTimelineSeeded(descOffer.key);
    setDescOffer(null);
  };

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

  if (fromStories) return <Navigate to="/embed-studio/preview" replace />;
  if (!completed && !devStep && (!selectedThumbnail || !description || !title)) {
    return <Navigate to="/embed-studio" replace />;
  }

  const goPreview = () => {
    navigate('/embed-studio/preview');
    setStep(5);
  };

  const next = () => {
    if (chapterIssues(chapters, duration).length) {
      toast.error(t('upload.timeline.fixChapters'));
      return;
    }
    goPreview();
  };

  // Rendered above and below the editor from this one object.
  const actions = {
    back: { label: t('common.actions.back'), onClick: () => navigate('/embed-studio/details') },
    // Skip = "no timeline", so it is offered only while there is none; once
    // something was added, Next checks it on the way out.
    secondary: [
      !chapters.length && !timelineLinks.length && { key: 'skip', label: t('common.actions.skip'), onClick: goPreview },
    ],
    primary: [{ key: 'next', label: t('common.actions.next'), onClick: next }],
  };

  return (
    <div className="studio-main-container embed-wizard embed-timeline-page">
      <div className="studio-page-header">
        <h1>{t('upload.page.shareVideo')}</h1>
      </div>
      <StepProgress step={step} short={false} actions={actions} />
      <EmbedUploadProgressBar />
      <div className="studio-page-content">
        <div className="embed-timeline">
          <div className="wizard-head is-cyan embed-timeline__intro">
            <h2 className="wizard-head__title">{t('upload.timeline.title')}</h2>
            <p className="wizard-head__sub">{t('upload.timeline.intro')}</p>
          </div>

          {descOffer && (
            <Banner
              tone="info"
              className="embed-timeline__desc-offer"
              action={(
                <div className="embed-timeline__desc-offer-actions">
                  <Button size={32} onClick={() => answerDescOffer(false)}>{t('upload.timeline.descChaptersKeep')}</Button>
                  <Button size={32} variant="primary" onClick={() => answerDescOffer(true)}>{t('upload.timeline.descChaptersUse')}</Button>
                </div>
              )}
            >
              {t('upload.timeline.descChaptersChanged')}
            </Banner>
          )}

          <TimelineEditor
            src={src}
            poster={editedThumbnail || selectedThumbnail}
            duration={duration}
            chapters={chapters}
            links={timelineLinks}
            onChaptersChange={setChapters}
            onLinksChange={setTimelineLinks}
          />
        </div>
        <StepActions placement="bottom" {...actions} />
      </div>
    </div>
  );
}
