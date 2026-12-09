import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import { ENABLE_SUBS } from '../../utils/config';
import { proPlansPath, quotaRoomText } from '../../lib/uploadQuota';
import { formatPublishTime, isPublishBlocked, nextFreeText } from '../../lib/publishQuota';
import UploadQuotaNote from '../UploadQuota/UploadQuotaNote';
import PublishLimitNote from '../PublishLimit/PublishLimitNote';
import SettingInfo from './SettingInfo';
import './UploadStatusLine.scss';

/**
 * Upload step 1: one compact line for what the creator should know before
 * picking a file (simplification pass, 2026-12): what the plan allows today,
 * when the publish limit lets this go out, and the original content rule.
 * Each part keeps its full text one tap away behind an (i).
 *
 * Only a real block is loud: with today's uploads of this kind used up, the
 * line gives way to the full warning (UploadQuotaNote), since nothing can be
 * picked then anyway.
 *
 * @param {'video'|'short'} kind
 * @param {object|null} entry     useUploadQuota()'s counter for that kind
 * @param {object|null} refusal   a refusal the embed API already sent
 * @param {boolean} blocked       picking is off (used up or refused)
 * @param {object|null} publish   usePublishQuota().quota for that kind
 * @param {string|null} user      the viewer, for the Go Pro link
 */
export default function UploadStatusLine({ kind, entry, refusal = null, blocked = false, publish = null, user, className = '' }) {
  const { t, i18n } = useTranslation();
  if (blocked) {
    return <UploadQuotaNote kind={kind} entry={entry} refusal={refusal} user={user} className="upload-quota-note--studio" />;
  }
  const lang = i18n?.language;
  const publishTaken = isPublishBlocked(publish);
  let publishText = null;
  if (publishTaken) {
    const time = formatPublishTime(publish.nextFreeAt, lang);
    publishText = publish.kind === 'short'
      ? (time ? t('publishLimits.shortFrom', { time }) : t('publishLimits.later'))
      : nextFreeText(t, publish, lang);
  }
  const ruleTitle = t('upload.originalOnly.title');
  const limitTitle = t('upload.statusLine.publishLimit');

  return (
    <div className={`upload-status-line ${className}`.trim()}>
      {entry && (
        <span className="upload-status-line__item upload-quota-note">
          <Icon name="schedule" size={16} />
          <span>
            {quotaRoomText(t, kind, entry)}
            {ENABLE_SUBS && user && <>{' '}<Link to={proPlansPath(user)} className="upload-quota-note__pro">{t('uploadLimits.goPro')}</Link></>}
          </span>
        </span>
      )}
      {publishTaken && (
        <span className="upload-status-line__item is-warn upload-status-line__publish">
          <Icon name="event" size={16} />
          <span>{limitTitle}: {publishText}</span>
          <SettingInfo title={limitTitle}>
            <PublishLimitNote mode="upload" info={publish} user={user} newTab />
          </SettingInfo>
        </span>
      )}
      <span className="upload-status-line__item upload-status-line__rule">
        <Icon name="copyright" size={16} />
        <span>{ruleTitle}</span>
        <SettingInfo title={ruleTitle}>{t('upload.originalOnly.body')}</SettingInfo>
      </span>
    </div>
  );
}
