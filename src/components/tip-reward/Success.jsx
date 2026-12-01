import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { useTranslation } from 'react-i18next';
import { Avatar, Button, Eyebrow } from '../v2/ui';
import AvatarBadge from '../HiveAvatar/AvatarBadge';
import './Success.scss';

// The confetti takes the theme's own accent and cyan (read from the tokens),
// so it never brings colors of its own.
function themeColors() {
  try {
    const css = getComputedStyle(document.documentElement);
    const list = ['--accent', '--cyan', '--on-media'].map((v) => css.getPropertyValue(v).trim()).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
    return list.length ? list : undefined;
  } catch {
    return undefined;
  }
}

// `monthly`: the tip was the first of a monthly support (lib/recurringTip.js).
// The thank-you (design 19f, middle): an accent wash from the top, the creator
// in an accent ring, "Tip sent", the amount and name as a display line, one
// sentence, and Done at the bottom.
const Success = ({ amount, currency, recipient, monthly = false, onClose }) => {
  const { t } = useTranslation();
  useEffect(() => {
    const duration = 3000;
    const end = Date.now() + duration;
    const colors = themeColors();

    const frame = () => {
      confetti({
        particleCount: 2,
        angle: 60,
        spread: 55,
        origin: { x: 0 },
        colors
      });

      confetti({
        particleCount: 2,
        angle: 120,
        spread: 55,
        origin: { x: 1 },
        colors
      });

      if (Date.now() < end) {
        requestAnimationFrame(frame);
      }
    };

    frame();
  }, []);

  return (
    <div className="tip-success v2-success is-accent">
      {recipient && (
        <span className="avatar-badge-host tip-success__avatar">
          <Avatar src={`/img/u/${recipient}/avatar/small`} name={recipient} size={72} ring="accent" />
          <AvatarBadge username={recipient} size={12} />
        </span>
      )}
      <Eyebrow tone="accent">{t('engagement.tip.sentEyebrow')}</Eyebrow>
      <h1 className="tip-success__title">
        {recipient ? t('engagement.tip.sentTo', { amount: `${amount} ${currency}`, recipient }) : `${amount} ${currency}`}
      </h1>
      <p className="tip-success__msg">
        {t('engagement.tip.successMessage', { amount, currency })}
      </p>
      {monthly && <p className="tip-success__msg">{t('engagement.tip.monthly.successNote')}</p>}
      <Button variant="inverse" size={48} block trailing="check" onClick={onClose} className="dlg-main tip-success__btn">
        {t('common.actions.done')}
      </Button>
    </div>
  );
};

export default Success;
