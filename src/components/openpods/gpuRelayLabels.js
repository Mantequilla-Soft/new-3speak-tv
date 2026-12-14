import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { GPU_RELAY_LABEL_KEYS } from '@snapie/hangouts-react';

/**
 * The GPU relay's text for the SDK (StandaloneStudio / HangoutsRoom
 * `gpuRelayLabels`, the line in the studio's OBS dialog): the same
 * live.gpuRelay strings GpuRelayBox shows on the templates page and in the dock.
 */
export function useGpuRelayLabels() {
  const { t } = useTranslation();
  return useMemo(
    () => Object.fromEntries(GPU_RELAY_LABEL_KEYS.map((k) => [k, t(`live.gpuRelay.${k}`)])),
    [t],
  );
}
