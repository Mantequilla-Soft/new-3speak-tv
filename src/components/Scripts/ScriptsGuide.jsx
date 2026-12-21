import { useTranslation } from 'react-i18next';
import { Button, Icon } from '../v2/ui';

const STEPS = [
  ['idea', 'lightbulb'],
  ['board', 'swap_horiz'],
  ['script', 'article'],
  ['shots', 'photo_camera'],
  ['look', 'view_carousel'],
  ['film', 'videocam'],
];
const GOOD = [['private', 'lock'], ['saves', 'save'], ['small', 'edit_note']];

/**
 * What Scripts is for and how it works, on /scripts: why to plan, the six
 * steps from an idea to the upload, working together, and three things good
 * to know. Signed out it is always there; signed in it opens on the first
 * visit and from "How it works" (ScriptsHome). `onDone` adds "Got it",
 * `onTour` adds "Take the tour" (the example plan with the project tour).
 */
export default function ScriptsGuide({ onDone, onTour }) {
  const { t } = useTranslation();
  return (
    <section className="scripts-guide" aria-labelledby="scripts-guide-title">
      <h2 id="scripts-guide-title" className="scripts-guide__title">{t('scripts.guide.title')}</h2>
      <p className="scripts-guide__lead">{t('scripts.guide.lead')}</p>

      <h3 className="v2-eyebrow scripts-guide__label">{t('scripts.guide.how')}</h3>
      <ol className="scripts-guide__steps">
        {STEPS.map(([k, icon]) => (
          <li key={k} className="scripts-guide__item">
            <Icon name={icon} size={22} className="scripts-guide__icon" />
            <b>{t(`scripts.guide.steps.${k}.title`)}</b>
            <p>{t(`scripts.guide.steps.${k}.body`)}</p>
          </li>
        ))}
      </ol>

      <div className="scripts-guide__more">
        <div className="scripts-guide__item">
          <Icon name="group" size={22} className="scripts-guide__icon is-cyan" />
          <b>{t('scripts.guide.together.title')}</b>
          <p>{t('scripts.guide.together.body')}</p>
        </div>
        <div className="scripts-guide__item scripts-guide__good">
          <b>{t('scripts.guide.good.title')}</b>
          <ul>
            {GOOD.map(([k, icon]) => (
              <li key={k}><Icon name={icon} size={18} />{t(`scripts.guide.good.${k}`)}</li>
            ))}
          </ul>
        </div>
      </div>

      {(onTour || onDone) && (
        <div className="scripts-guide__foot">
          {onTour && <Button variant="secondary" size={36} icon="tour" onClick={onTour}>{t('scripts.guide.tour')}</Button>}
          {onDone && <Button variant="primary" size={36} icon="check" onClick={onDone}>{t('scripts.guide.gotIt')}</Button>}
        </div>
      )}
    </section>
  );
}
