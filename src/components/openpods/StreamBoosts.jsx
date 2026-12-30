import { useTranslation } from 'react-i18next';
import { BoostOverlay, ReadAloudAlerts, useReadAloud } from '@snapie/hangouts-react';
import { useShopLabels } from './shopLabels';
import './StreamBoosts.scss';

// The shop sells no read-aloud message while the host has them switched off.
const NO_SETTINGS = {};

/**
 * What viewers paid for, over a live stream:
 *  - messages bought to be read aloud: shown, and spoken here, in each viewer's
 *    browser, at their level for the stream. What the streamer's own device
 *    speaks is not in the stream. Not for the `host` on their own page: their
 *    dock or studio already reads it to them.
 *  - boosts, only for a stream straight from OBS (`headless`): a browser studio
 *    draws them into its picture, and they would show twice.
 * Render it inside <StandaloneWatch>, in the positioned box the video fills.
 */
export default function StreamBoosts({ headless = false, host, viewer, volume = 1, muted = false }) {
  const { t, i18n } = useTranslation();
  const labels = useShopLabels();
  const isHost = !!viewer && viewer === host;
  const events = useReadAloud(NO_SETTINGS, {
    volume,
    muted: muted || isHost,
    speechTemplate: t('liveShop.readAloudSpeech'),
    speechLang: i18n.resolvedLanguage || i18n.language,
  });
  return (
    <>
      {headless && <BoostOverlay />}
      <ReadAloudAlerts events={events} labels={labels} className="stream-readaloud" />
    </>
  );
}
