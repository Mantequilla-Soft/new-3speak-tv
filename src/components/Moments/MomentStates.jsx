import { useTranslation } from 'react-i18next';
import { Button, EmptyState } from '../v2/ui';
import { Icon } from '../v2/Icon';

export const MomentsLoading = () => <div className="moments-loading"><Icon name="progress_activity" size={32} className="v2-spin" /></div>;

export function MomentsFailed({ onRetry }) {
  const { t } = useTranslation();
  return <EmptyState icon="cloud_off" title={t('moments.loadFailed')} action={<Button size={40} onClick={onRetry}>{t('common.actions.retry')}</Button>} />;
}
