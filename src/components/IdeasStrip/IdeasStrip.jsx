import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';
import '../NewFromFollowing/NewFromFollowing.scss';
import './IdeasStrip.scss';

/**
 * Idea shorts as a Home strip, beside the Shorts challenge and the others
 * (HomeGrouped .home-strips): the follow strip's shape and cyan, a lightbulb
 * where they show avatars, "Ideas: get inspired by how-tos based on your
 * interests" (owner's wording 2026-12-29),
 * "Try it" to /ideas (Shorts on its Ideas tab) and "Hide". For everyone,
 * signed in or not: the Ideas feed works for both.
 *
 * No switch in Settings (owner 2026-12-29), only Hide, and Hide is for good in
 * this browser: it introduces a feature, so there is nothing new to come back for.
 */
export const IDEAS_STRIP_HIDDEN_KEY = '3speak-ideas-strip-hidden';

const readHidden = () => {
  try { return localStorage.getItem(IDEAS_STRIP_HIDDEN_KEY) === '1'; } catch { return false; }
};

export default function IdeasStrip() {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(readHidden);
  if (hidden) return null;

  const hide = () => {
    try { localStorage.setItem(IDEAS_STRIP_HIDDEN_KEY, '1'); } catch { /* blocked: this visit only */ }
    setHidden(true);
  };

  return (
    <section className="new-from-following ideas-strip" aria-label={t('shorts.ideas.strip.aria')}>
      <div className="nff-head">
        <span className="ideas-strip__icon" aria-hidden="true"><Icon name="lightbulb" size={20} /></span>
        <p className="nff-summary">
          <Trans i18nKey="shorts.ideas.strip.text" components={{ b: <b /> }} />
        </p>
        <button
          type="button"
          className="nff-seen"
          onClick={hide}
          title={t('shorts.ideas.strip.hideTitle')}
          aria-label={t('shorts.ideas.strip.hideTitle')}
        >
          <Icon name="visibility_off" size={18} />
          <span className="nff-seen-label">{t('shorts.ideas.strip.hide')}</span>
        </button>
        <Link to="/ideas" className="nff-toggle ideas-strip__action">{t('shorts.ideas.strip.action')}</Link>
      </div>
    </section>
  );
}
