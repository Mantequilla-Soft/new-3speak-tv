import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Toggle } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { POINTS_ACCOUNT_RE } from '../../lib/pointsTransfer';
import { COSMETIC_KINDS, COSMETIC_LOOK } from '../../lib/cosmetics';
import { pointsApiBase } from '../../utils/pointsApi';
import GiftFor, { giftAccount } from './GiftFor';
import { useShopAction } from './useShopAction';

/** What a cosmetic looks like, small: a colour dot, the badge, a framed circle, a theme swatch. */
export function CosmeticSwatch({ id }) {
  const look = COSMETIC_LOOK[id] || {};
  if (look.emoji) return <span className="shop-swatch is-badge" aria-hidden="true">{look.emoji}</span>;
  return (
    <span aria-hidden="true" className={cx('shop-swatch', look.frame && `avatar-frame is-${look.frame}`, look.theme && `profile-theme is-${look.theme}`)}
      style={look.color ? { background: look.color } : undefined} />
  );
}

/**
 * Cosmetics for points (shop item `cosmetic`): a chat name colour, a badge, an
 * avatar frame, a profile theme. What you own you can wear, one per kind
 * (PUT /points/cosmetics); "For someone else" gives it to another account.
 */
export default function StylePanel({ shop, balance }) {
  const { t } = useTranslation();
  const catalog = shop.items.cosmetic?.items || shop.cosmetics || {};
  const { user, call, run, busy, error, setError } = useShopAction();
  const [mine, setMine] = useState(null);
  const [gift, setGift] = useState(false);
  const [to, setTo] = useState('');
  const [wearing, setWearing] = useState(null);

  useEffect(() => {
    if (!user) return undefined;
    let gone = false;
    fetch(`${pointsApiBase()}/users/${encodeURIComponent(user)}/cosmetics`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((v) => { if (!gone) setMine(v || { owned: [], equipped: {} }); });
    return () => { gone = true; };
  }, [user]);

  const owned = new Set(mine?.owned || []);
  const buy = async (id) => {
    const who = gift ? giftAccount(to) : '';
    if (gift && !POINTS_ACCOUNT_RE.test(who)) { setError(t('wallet.points.send.badName')); return; }
    const name = t(`shop.cosmetics.${id}`);
    const order = await run('cosmetic', gift ? { id, to: who } : { id }, gift ? t('shop.style.gifted', { name, user: who }) : t('shop.style.bought', { name }));
    if (order && !gift) setMine((m) => ({ ...m, owned: [...(m?.owned || []), id] }));
  };
  const wear = async (kind, id) => {
    setWearing(kind);
    setError(null);
    try {
      setMine(await call('/points/cosmetics', { method: 'PUT', body: { [kind]: id } }));
    } catch (err) {
      setError(err?.message || t('shop.failed'));
    } finally {
      setWearing(null);
    }
  };

  return (
    <div className="shop-panel">
      <GiftFor gift={gift} onGift={setGift} to={to} onTo={setTo} />
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      {COSMETIC_KINDS.map((kind) => {
        const ids = Object.keys(catalog).filter((id) => catalog[id].kind === kind);
        if (!ids.length) return null;
        return (
          <section key={kind} className="shop-group" aria-label={t(`shop.style.kinds.${kind}`)}>
            <div className="v2-eyebrow">{t(`shop.style.kinds.${kind}`)}</div>
            <p className="v2-meta">{t(`shop.style.where.${kind}`)}</p>
            <ul className="shop-list">
              {ids.map((id) => {
                const has = owned.has(id) && !gift;
                const on = mine?.equipped?.[kind] === id;
                return (
                  <li key={id}>
                    <CosmeticSwatch id={id} />
                    <span className="shop-list__name">{t(`shop.cosmetics.${id}`)}</span>
                    {has ? (
                      <label className="shop-wear">
                        <span>{t('shop.style.wear')}</span>
                        <Toggle checked={on} disabled={wearing === kind} label={t('shop.style.wearNamed', { name: t(`shop.cosmetics.${id}`) })}
                          onChange={(v) => wear(kind, v ? id : null)} />
                      </label>
                    ) : (
                      <Button size={36} variant="secondary" loading={busy === 'cosmetic'}
                        aria-label={t('shop.buyNamed', { name: t(`shop.cosmetics.${id}`), n: formatNumber(catalog[id].price) })} disabled={!!busy || balance < catalog[id].price} onClick={() => buy(id)}>
                        <span className="num">{formatNumber(catalog[id].price)}</span>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
