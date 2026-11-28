import { useTranslation } from 'react-i18next';
import { Field, Segmented } from '../v2/ui';

/** For me, or a gift to an account (`to`), as one control the Pro and Style tabs share. */
export default function GiftFor({ gift, onGift, to, onTo }) {
  const { t } = useTranslation();
  return (
    <div className="shop-gift">
      <Segmented label={t('shop.gift.label')} value={gift ? 'gift' : 'me'} onChange={(v) => onGift(v === 'gift')}
        options={[{ value: 'me', label: t('shop.gift.me') }, { value: 'gift', label: t('shop.gift.someone') }]} />
      {gift && (
        <Field label={t('shop.gift.to')} placeholder="badadib" autoComplete="off" autoCapitalize="none" spellCheck={false}
          value={to} onChange={(e) => onTo(e.target.value)} />
      )}
    </div>
  );
}

/** The account a gift goes to, cleaned: lowercase, no @. */
export const giftAccount = (to) => String(to || '').trim().toLowerCase().replace(/^@/, '');
