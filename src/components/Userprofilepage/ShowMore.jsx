import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';

/**
 * "Show more" under a list the profile's Overview cut short (owner 2026-12-19):
 * each press shows the next batch right there (ProfileOverview,
 * ProfilePlaylistRails). `label` for one that adds something else than entries.
 */
export default function ShowMore({ onClick, loading = false, label }) {
  const { t } = useTranslation();
  return (
    <div className="pov-showmore">
      <Button variant="secondary" size={32} trailing="expand_more" loading={loading} disabled={loading} onClick={onClick}>
        {label || t('profile.overview.showMore')}
      </Button>
    </div>
  );
}
