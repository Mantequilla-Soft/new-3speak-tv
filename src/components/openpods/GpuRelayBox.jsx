import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { describeGpuRelay, fillGpuRelayLabel } from '@snapie/hangouts-react';
import { Button, Icon, StatusPill } from '../v2/ui';
import { cx } from '../v2/helpers';
import './GpuRelayBox.scss';

// Brand hues only: cyan for the server's own work (starting, ready), red for
// live and for a failure the streamer should look at.
const PILL_TONE = { busy: 'cyan', ok: 'cyan', live: 'live', warn: 'accent', muted: 'muted' };

/**
 * The streamer's GPU relay server (hangouts lib/gpuRelay.ts), on the templates
 * page and in the OBS dock: where it is (off, starting, ready, carrying the
 * stream, failed), with Start or Try again where that helps. `relay` is the
 * SDK's useGpuRelay(). Renders nothing while the relay is off, or not on for
 * this streamer. `streamLive`: their OBS stream is on air (a ready server it
 * does not go through then means OBS connected before it was ready).
 * `compact`: the dock's narrow column, without the explanation.
 */
export default function GpuRelayBox({ relay, streamLive = false, compact = false, className }) {
  const { t } = useTranslation();
  const starting = relay.status?.state === 'starting';
  const [now, setNow] = useState(() => Date.now());
  // The "starting" line counts the time so far.
  useEffect(() => {
    if (!starting) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [starting]);

  const line = describeGpuRelay(relay.status, { streamLive, now });
  if (!line) return null;
  const text = (key, vars) => fillGpuRelayLabel(t(`live.gpuRelay.${key}`), vars);
  const { state, encoder, error } = relay.status;
  const detail = [encoder, error].filter(Boolean).join(' · ');

  return (
    <section
      className={cx('gpu-relay', compact && 'is-compact', className)}
      role="status"
      data-state={state}
      title={detail || undefined}
    >
      <Icon name="memory" size={compact ? 18 : 24} className="gpu-relay__icon" />
      <div className="gpu-relay__body">
        <div className="gpu-relay__head">
          <b>{t('live.gpuRelay.title')}</b>
          <StatusPill tone={PILL_TONE[line.tone]} caps={false}>{t(`live.gpuRelay.state.${state}`)}</StatusPill>
        </div>
        <p className="gpu-relay__line">{text(line.text, line.vars)}</p>
        {line.note && <p className="gpu-relay__note">{text(line.note, line.noteVars)}</p>}
        {!compact && <p className="gpu-relay__note">{t('live.gpuRelay.about')}</p>}
      </div>
      {line.action && (
        <Button
          variant={line.action === 'retry' ? 'secondary' : 'cyan'}
          size={compact ? 32 : 36}
          onClick={() => { relay.warm(); }}
          disabled={relay.busy}
          loading={relay.busy}
        >
          {t(`live.gpuRelay.${line.action}`)}
        </Button>
      )}
    </section>
  );
}
