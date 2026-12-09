import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveCaptions } from '@snapie/hangouts-react';
import { Dialog, Icon } from '../v2/ui';
import WatchDock, { WatchMoreMenu } from '../playVideo/WatchDock';
import StreamReportButton from './StreamReportButton';
import { useStreamClip } from './StreamClipButton';

/**
 * The live page's More menu (WatchStream): the actions a viewer needs now and
 * then (rewind, clip, captions, report, plus whatever the page adds, such as
 * the phone's crop switch and "Hide controls"), so the rail and the dock keep
 * only the main ones. The same menu as the watch page's More (WatchDock).
 *
 * variant: 'rail' (the phone's action rail: a rail item and a bottom sheet) or
 * 'dock' (the desktop dock: a More tile and a popover).
 * extraTiles: more menu tiles from the page, in WatchDock's tile shape.
 *
 * Mounted all the time (only the menu panel comes and goes), so the report
 * window and a clip being cut outlive the menu. Must sit inside <StandaloneWatch>.
 */
export default function StreamMoreMenu({ variant = 'dock', roomName, host, rewind, captionsOn, onToggleCaptions, extraTiles = [] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const clipper = useStreamClip(roomName);
  const { available: captionsAvailable } = useLiveCaptions();
  const close = () => setOpen(false);

  const tiles = [
    rewind?.available && {
      id: 'rewind',
      icon: rewind.active ? 'live_tv' : 'history',
      label: rewind.active ? t('rewind.goLive') : t('rewind.label'),
      title: t('rewind.title', { minutes: Math.max(1, Math.round(rewind.windowSec / 60)) }),
      active: rewind.active,
      onClick: rewind.active ? rewind.close : rewind.open,
    },
    clipper.available && {
      id: 'clip',
      icon: clipper.busy ? 'progress_activity' : 'content_cut',
      label: clipper.busy ? t('live.clip.clipping') : t('live.clip.label'),
      title: t('live.clip.title'),
      disabled: clipper.busy,
      // Stays open while the clip is cut (the tile shows it), then the clip
      // window takes over.
      keepOpen: true,
      onClick: (_e, done) => { clipper.clip().finally(done); },
    },
    captionsAvailable && {
      id: 'captions',
      icon: captionsOn ? 'closed_caption' : 'closed_caption_disabled',
      label: t('liveCaptions.viewer.label'),
      title: captionsOn ? t('liveCaptions.viewer.hide') : t('liveCaptions.viewer.show'),
      active: captionsOn,
      tone: 'cyan',
      onClick: onToggleCaptions,
    },
    ...extraTiles,
  ].filter(Boolean);
  const rows = [
    { id: 'report', icon: 'flag', label: t('common.actions.report'), title: t('live.report.title'), danger: true, onClick: () => setReportOpen(true) },
  ];

  return (
    <>
      {variant === 'rail' ? (
        <>
          <div className="actionItem" onClick={() => setOpen(true)} role="button" aria-haspopup="menu" aria-expanded={open} title={t('spotlight.icons.plus')}>
            <div className={`actionButton${open ? ' liked' : ''}`}><Icon name="more_horiz" size={24} /></div>
            <span className="actionLabel">{t('spotlight.icons.plus')}</span>
          </div>
          <Dialog open={open} onClose={close} title={t('spotlight.icons.plus')} closeLabel={t('common.actions.close')} className="wv2-more-sheet">
            <WatchMoreMenu tiles={tiles} rows={rows} close={close} />
          </Dialog>
        </>
      ) : (
        <WatchDock tiles={[]} moreTiles={tiles} moreRows={rows} wide className="ws-more" />
      )}
      <StreamReportButton roomName={roomName} host={host} variant="none" open={reportOpen} onOpenChange={setReportOpen} />
      {clipper.modal}
    </>
  );
}
