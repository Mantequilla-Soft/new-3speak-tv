/**
 * The review popup of a video reaction, opened once a take is recorded or a
 * file picked (ReactVideoModal): a short version of the Shorts wizard. The
 * take, its thumbnail (opens the wizard's thumbnail editor), the description,
 * then the post options the wizard's Details step has for a Short: rewards,
 * beneficiaries, NSFW (and "Show in 3Speak Shorts" where a wide reaction is
 * allowed). Holds no state of its own: everything is the reaction tab's, so
 * closing it loses nothing and the take can be posted from here again.
 */
import { Trans, useTranslation } from 'react-i18next';
import { Button, Dialog, Toggle } from '../v2/ui';
import { Icon } from '../v2/Icon';
import Composer from '../common/Composer/Composer';
import { REWARD_CHOICES } from './reactionOptions';
import UploadServerNote from '../UploadServerNote/UploadServerNote';
import './ReactionPostModal.scss';

const REWARD_LABELS = {
  default: 'upload.details.rewards.default',
  powerup: 'upload.details.rewards.powerup',
  decline: 'upload.details.rewards.decline',
};
const REWARD_HINTS = {
  default: 'upload.details.rewards.defaultHint',
  powerup: 'upload.details.rewards.powerupHint',
  decline: 'upload.details.rewards.declineHint',
};

export default function ReactionPostModal({
  open, onClose, previewUrl, upright,
  thumbSrc, onEditThumb,
  description, onDescription,
  reward, onReward,
  beneficiaryCount, onBeneficiaries,
  nsfw, onNsfw,
  isShort, onIsShort, shortsNote,
  needsAuth, authorizing, onAuthorize,
  uploading, uploadProgress, uploadServer, statusText,
  canPost, onPost,
}) {
  const { t } = useTranslation();
  if (!open) return null;

  const footer = (
    <>
      <Button variant="secondary" size={44} onClick={onClose} disabled={uploading}>
        {t('common.actions.back')}
      </Button>
      {!needsAuth && (
        <Button variant="primary" size={44} next onClick={onPost} disabled={!canPost} loading={uploading}>
          {uploading ? t('player.reactionUpload.uploading') : t('player.reactionUpload.postReaction')}
        </Button>
      )}
    </>
  );

  return (
    <Dialog
      open
      onClose={uploading ? undefined : onClose}
      dismissible={!uploading}
      title={t('player.reactionUpload.title')}
      width={720}
      footer={footer}
      closeLabel={t('common.actions.close')}
      className="rpm"
      bodyClassName="rpm__body"
    >
      <div className={`rpm__media${upright ? ' is-upright' : ''}`}>
        {previewUrl && <video src={previewUrl} controls playsInline className="rpm__video" />}
        <button type="button" className="rpm__thumb" onClick={onEditThumb} disabled={uploading} aria-label={`${t('upload.thumbnail.title')}: ${t('common.actions.edit')}`}>
          <span className="rpm__thumb-pic">
            {thumbSrc ? <img src={thumbSrc} alt="" /> : <Icon name="image" size={22} />}
          </span>
          <span className="rpm__thumb-text">
            <strong>{t('upload.thumbnail.title')}</strong>
            <span><Icon name="edit" size={14} /> {t('common.actions.edit')}</span>
          </span>
        </button>
      </div>

      <div className="rpm__form">
        <Composer
          value={description}
          onChange={onDescription}
          placeholder={t('player.reactionUpload.descriptionPlaceholder')}
          disabled={uploading}
        />

        <fieldset className="rpm__group" disabled={uploading}>
          <legend className="rpm__label">{t('upload.details.rewards.label')}</legend>
          <div className="rpm__choices" role="radiogroup" aria-label={t('upload.details.rewards.label')}>
            {REWARD_CHOICES.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={reward === value}
                className={`rpm__choice${reward === value ? ' is-active' : ''}`}
                onClick={() => onReward(value)}
                title={t(REWARD_HINTS[value])}
              >
                {t(REWARD_LABELS[value])}
              </button>
            ))}
          </div>
        </fieldset>

        <button type="button" className="rpm__row" onClick={onBeneficiaries} disabled={uploading}>
          <Icon name="call_split" size={18} />
          <span className="rpm__row-text">
            <strong>{t('upload.details.beneficiaries.label')}</strong>
            <span>{beneficiaryCount > 0 ? t('upload.details.beneficiaries.accounts', { count: beneficiaryCount }) : t('upload.details.beneficiaries.none')}</span>
          </span>
          <Icon name="chevron_right" size={18} />
        </button>

        <div className="rpm__row is-static">
          <Icon name="explicit" size={18} />
          <span className="rpm__row-text"><strong>{t('upload.details.nsfw.label')}</strong></span>
          <Toggle checked={!!nsfw} onChange={onNsfw} label={t('upload.details.nsfw.label')} disabled={uploading} />
        </div>

        {shortsNote ? (
          <p className="rpm__note" role="note">{shortsNote}</p>
        ) : (
          <div className="rpm__row is-static">
            <Icon name="smart_display" size={18} />
            <span className="rpm__row-text"><strong>{t('player.reactionUpload.showInShorts')}</strong></span>
            <Toggle checked={!!isShort} onChange={onIsShort} label={t('player.reactionUpload.showInShorts')} disabled={uploading} />
          </div>
        )}

        {uploading && (
          <div className="rpm__progress">
            <div className="v2-progress is-thin" role="progressbar" aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}>
              <span className="is-cyan" style={{ width: `${uploadProgress}%` }} />
            </div>
            <span className="rpm__progress-text">{statusText} {uploadProgress > 0 && uploadProgress < 100 ? `${uploadProgress}%` : ''}</span>
            <UploadServerNote url={uploadServer} />
          </div>
        )}

        {needsAuth && (
          <div className="rvt-auth-gate" role="note">
            <Trans i18nKey="player.reactionUpload.authNote" components={{ b: <strong /> }} />{' '}
            <button type="button" className="rvt-auth-link" onClick={onAuthorize} disabled={authorizing} aria-busy={authorizing || undefined}>
              {authorizing ? t('player.reactionUpload.authorizing') : t('player.reactionUpload.authorize')}
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
