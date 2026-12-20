import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import ProLockBadge from '../ProUpsell/ProLockBadge';
import { useAppStore } from '../../lib/store';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { proPlansPath } from '../../lib/uploadQuota';
import { ENABLE_SUBS } from '../../utils/config';

/**
 * "Download CSV" for the stats (owner 2026-12-20: a 3Speak Pro perk, built in
 * the browser by lib/statsCsv.js). For the signed-in viewer:
 *   Pro      the button, `onDownload` on a tap
 *   free     the same button with the Pro badge, leading to the Pro plans
 *            (/wallet/<user>#pro), where the site sells Pro (ENABLE_SUBS)
 * Nothing while the Pro status loads (never taken for Pro), or signed out.
 */
export default function ProCsvButton({ onDownload, disabled = false, size = 36, className }) {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  const premium = usePremiumStatus(me || null)?.premium;
  const cls = ['pro-csv', className].filter(Boolean).join(' ');
  if (!me) return null;
  if (premium === true) {
    return (
      <Button className={cls} size={size} icon="download" disabled={disabled} onClick={onDownload}>
        {t('stats.csv.download')}
      </Button>
    );
  }
  if (premium === false && ENABLE_SUBS) {
    return (
      <Button
        as={Link}
        to={proPlansPath(me)}
        className={cls}
        size={size}
        icon="download"
        trailing={<ProLockBadge />}
        title={t('stats.csv.proOnly')}
      >
        {t('stats.csv.download')}
      </Button>
    );
  }
  return null;
}
