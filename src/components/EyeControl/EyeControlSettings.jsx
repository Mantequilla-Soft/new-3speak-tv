import { useTranslation } from 'react-i18next';
import { useEyeControl, eyeControlPossible, LOOK_TIMES } from '../../lib/eyeControl/store';
import { toastIn } from '../../utils/toast';
import { Banner, Button, Icon, Segmented, StatusPill } from '../v2/ui';
import { Row, Section } from '../SettingsModal/settingsParts';
import './EyeControlSettings.scss';

const toast = toastIn('Settings');

// What happens with the camera, in full and always visible: nobody should have
// to switch it on first, or open a link, to find out.
const FACTS = [
  ['lock', 'privacyPicture'],
  ['save', 'privacySaved'],
  ['videocam', 'privacyOn'],
  ['download', 'privacyLoad'],
];

/** The Eye control card of Settings, General. `onClose` closes Settings, so the training has the window. */
export default function EyeControlSettings({ onClose }) {
  const { t, i18n } = useTranslation();
  const { on, options, training, start, stop, setOptions, deleteTraining } = useEyeControl();
  const possible = eyeControlPossible();
  const begin = (wish) => { onClose?.(); start(wish); };
  const forget = () => { deleteTraining(); toast.success(t('eyeControl.settings.deleted')); };

  return (
    <Section
      tone="cyan"
      title={t('eyeControl.title')}
      aside={<StatusPill tone="cyan">{t('eyeControl.experimental')}</StatusPill>}
      className="settings-eyes"
    >
      <p className="settings-note">{t('eyeControl.settings.desc')}</p>
      {!possible ? (
        <Banner tone="info" icon="videocam_off">{t('eyeControl.settings.unsupported')}</Banner>
      ) : (
        <Row
          tone="cyan"
          title={t('eyeControl.settings.use')}
          desc={t('eyeControl.settings.useDesc')}
          checked={on}
          onChange={(v) => (v ? begin() : stop())}
        />
      )}

      <div className="settings-eyes__facts v2-well">
        <b>{t('eyeControl.settings.privacyTitle')}</b>
        <ul>
          {FACTS.map(([icon, k]) => (
            <li key={k}><Icon name={icon} size={18} /><span>{t(`eyeControl.settings.${k}`)}</span></li>
          ))}
        </ul>
      </div>

      {possible && (
        <>
          <div className="settings-eyes__choice">
            <b>{t('eyeControl.settings.press')}</b>
            <Segmented
              label={t('eyeControl.settings.press')}
              value={options.press}
              onChange={(press) => setOptions({ press })}
              options={[{ value: 'look', label: t('eyeControl.settings.pressLook') }, { value: 'brow', label: t('eyeControl.settings.pressBrow') }]}
            />
          </div>
          {options.press === 'look' && (
            <div className="settings-eyes__choice">
              <b>{t('eyeControl.settings.time')}</b>
              <Segmented
                label={t('eyeControl.settings.time')}
                value={options.ms}
                onChange={(ms) => setOptions({ ms })}
                options={LOOK_TIMES.map((ms) => ({ value: ms, label: t('eyeControl.settings.seconds', { n: new Intl.NumberFormat(i18n.language).format(ms / 1000) }) }))}
              />
            </div>
          )}
          {training && (
            <>
              <Row
                tone="cyan"
                title={t('eyeControl.settings.autoStart')}
                desc={t('eyeControl.settings.autoStartDesc')}
                checked={options.autoStart}
                onChange={(autoStart) => setOptions({ autoStart })}
              />
              <p className="settings-note">
                {t('eyeControl.settings.trained', { date: new Date(training.at).toLocaleDateString(i18n.language), px: training.error })}
              </p>
              <div className="settings-eyes__row">
                <Button size={36} icon="school" onClick={() => begin('teach')}>{t('eyeControl.settings.teachAgain')}</Button>
                <Button size={36} variant="danger" icon="delete" onClick={forget}>{t('eyeControl.settings.delete')}</Button>
              </div>
            </>
          )}
        </>
      )}
      <p className="settings-hint">{t('eyeControl.settings.limits')}</p>
    </Section>
  );
}
