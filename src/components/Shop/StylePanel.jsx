import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { POINTS_ACCOUNT_RE } from '../../lib/pointsTransfer';
import { COSMETIC_KINDS, COSMETIC_LOOK, notifyCosmeticsChanged } from '../../lib/cosmetics';
import { pointsApiBase } from '../../utils/pointsApi';
import { usePremiumStatus } from '../../hooks/usePremiumStatus';
import { groupPrice, shopPriceFor } from '../../lib/shopPrice';
import HiveAvatar from '../HiveAvatar/HiveAvatar';
import GiftFor, { giftAccount } from './GiftFor';
import './cosmetics.scss';
import '../HiveAvatar/AvatarBadge.scss';
import { useShopAction } from './useShopAction';

/** What a cosmetic looks like, small: a colour dot, the badge, a framed circle. */
export function CosmeticSwatch({ id }) {
  const look = COSMETIC_LOOK[id] || {};
  if (look.emoji) return <span className="shop-swatch is-badge" aria-hidden="true">{look.emoji}</span>;
  return (
    <span aria-hidden="true" className={cx('shop-swatch', look.frame && `avatar-frame is-${look.frame}`)}
      style={look.color ? { background: look.color } : undefined} />
  );
}

// Every group is a grid of tiles under one "N points each" (owner 2026-12-01).
// Animated frames are their own group (dearer) but wear in the frame slot.
const GROUPS = [
  { key: 'color', kind: 'color' },
  { key: 'badge', kind: 'badge' },
  { key: 'frame', kind: 'frame', test: (id) => !COSMETIC_LOOK[id]?.animated },
  { key: 'frameAnimated', kind: 'frame', test: (id) => !!COSMETIC_LOOK[id]?.animated },
];

/**
 * "Try it on" (owner 2026-12-01): `user` wearing `look` ({ color, emoji, frame },
 * lib/cosmetics.js) the way the profile header and the live chat draw it: a
 * frame rings the picture, the badge sits after the name, the name colour is
 * the chat's. Only in this window; nothing is
 * bought or worn.
 */
export function TryOnPreview({ user, look, onReset }) {
  const { t } = useTranslation();
  return (
    <section className="shop-tryon" aria-label={t('shop.style.tryOn.title')}>
      <div className="shop-tryon__cover" aria-hidden="true" />
      <div className="shop-tryon__body">
        {/* The tried badge on the picture's corner, as the profile shows it; the
            worn one from the site-wide roster stays off this avatar. */}
        <span className="shop-tryon__face">
          <span className={cx('shop-tryon__avatar', look.frame && `avatar-frame is-${look.frame}`)}>
            {user ? <HiveAvatar username={user} size="small" alt="" badge={false} /> : null}
          </span>
          {look.emoji ? <span className="hh-premium-badge avatar-badge is-cosmetic shop-tryon__badge" aria-hidden="true">{look.emoji}</span> : null}
        </span>
        <span className="shop-tryon__name" style={look.color ? { color: look.color } : undefined}>
          {user ? `@${user}` : t('shop.style.tryOn.you')}
        </span>
        {onReset ? (
          <Button size={32} variant="secondary" className="shop-tryon__reset" onClick={onReset}>{t('shop.style.tryOn.reset')}</Button>
        ) : null}
      </div>
      <p className="v2-meta shop-tryon__hint">{t('shop.style.tryOn.hint')}</p>
    </section>
  );
}

/**
 * Cosmetics for points (shop item `cosmetic`): a chat name colour, a badge, an
 * avatar frame. What you own you can wear, one per kind
 * (PUT /points/cosmetics); "For someone else" gives it to another account.
 * Tapping a style tries it on in the preview at the top (TryOnPreview), owned
 * or not, one per kind on top of what is worn; tapping it again takes it off.
 *
 * 3Speak Pro pays less for badges and frames (owner 2026-12-20) where the
 * catalog names a `proPrice` (lib/shopPrice.js): a Pro member sees it with the
 * regular price struck through, everyone else the regular price and "Pro: N".
 * No `proPrice` in the catalog: the prices as before.
 */
export default function StylePanel({ shop, balance }) {
  const { t } = useTranslation();
  const catalog = shop.items.cosmetic?.items || shop.cosmetics || {};
  const { user, call, run, busy, error, setError } = useShopAction();
  const isPro = usePremiumStatus(user || null)?.premium === true;
  const [mine, setMine] = useState(null);
  const [gift, setGift] = useState(false);
  const [to, setTo] = useState('');
  const [wearing, setWearing] = useState(null);
  // What is tried on, per kind: an id, or null to try that kind off. A kind not
  // in here shows what is worn.
  const [trying, setTrying] = useState({});

  useEffect(() => {
    if (!user) return undefined;
    let gone = false;
    fetch(`${pointsApiBase()}/users/${encodeURIComponent(user)}/cosmetics`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((v) => { if (!gone) setMine(v || { owned: [], equipped: {} }); });
    return () => { gone = true; };
  }, [user]);

  const owned = new Set(mine?.owned || []);
  const shownOf = (kind) => (kind in trying ? trying[kind] : mine?.equipped?.[kind] || null);
  const look = {};
  for (const kind of COSMETIC_KINDS) Object.assign(look, COSMETIC_LOOK[shownOf(kind)] || {});
  const tryOn = (kind, id) => setTrying((cur) => ({ ...cur, [kind]: shownOf(kind) === id ? null : id }));
  const tried = Object.keys(trying).length > 0;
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
      notifyCosmeticsChanged(user);
    } catch (err) {
      setError(err?.message || t('shop.failed'));
    } finally {
      setWearing(null);
    }
  };

  // One button at the end of a group for what was picked in it (owner
  // 2026-12-01): Buy it, Wear it when owned, or Take off what is worn when it
  // was tapped off. Nothing while nothing in the group was picked.
  const GroupAction = ({ kind, ids }) => {
    const picked = kind in trying ? trying[kind] : undefined;
    const worn = mine?.equipped?.[kind] || null;
    if (picked && ids.includes(picked)) {
      const name = t(`shop.cosmetics.${picked}`);
      if (owned.has(picked) && !gift) {
        if (worn === picked) return null;
        return (
          <div className="shop-group__action">
            <Button variant="primary" size={44} block center loading={wearing === kind}
              disabled={wearing === kind} onClick={() => wear(kind, picked)}>
              {t('shop.style.wearNamed', { name })}
            </Button>
          </div>
        );
      }
      // What this buyer pays: the Pro price for a Pro member, where there is one.
      const price = shopPriceFor(catalog[picked], isPro);
      const short = balance < price.pay;
      return (
        <div className="shop-group__action">
          <Button variant="primary" size={44} block center loading={busy === 'cosmetic'} disabled={!!busy || short} onClick={() => buy(picked)}>
            {t('shop.buyNamed', { name, n: formatNumber(price.pay) })}
            {price.discounted && <s className="shop-price__was num" aria-hidden="true">{formatNumber(price.regular)}</s>}
          </Button>
          {short && <p className="v2-meta">{t('shop.style.needMore', { n: formatNumber(price.pay - balance) })}</p>}
        </div>
      );
    }
    if (picked === null && worn && ids.includes(worn) && !gift) {
      return (
        <div className="shop-group__action">
          <Button variant="secondary" size={44} block center loading={wearing === kind}
            disabled={wearing === kind} onClick={() => wear(kind, null)}>
            {t('shop.style.takeOffNamed', { name: t(`shop.cosmetics.${worn}`) })}
          </Button>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="shop-panel">
      <TryOnPreview user={user} look={look} onReset={tried ? () => setTrying({}) : null} />
      <GiftFor gift={gift} onGift={setGift} to={to} onTo={setTo} />
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      {GROUPS.map(({ key, kind, test }) => {
        const ids = Object.keys(catalog).filter((id) => catalog[id].kind === kind && COSMETIC_LOOK[id] && (!test || test(id)));
        if (!ids.length) return null;
        // One price for the group: Pro members see theirs with the regular one
        // struck through, everyone else the regular one and "Pro: N".
        const each = groupPrice(ids.map((id) => catalog[id]));
        return (
          <section key={key} className="shop-group" aria-label={t(`shop.style.kinds.${key}`)}>
            <div className="shop-group__head">
              <div className="v2-eyebrow">{t(`shop.style.kinds.${key}`)}</div>
              {each != null && (
                each.pro != null && isPro ? (
                  <span className="shop-group__each num is-pro">
                    <s className="shop-price__was" aria-hidden="true">{formatNumber(each.regular)}</s>
                    {t('shop.style.each', { n: formatNumber(each.pro) })}
                  </span>
                ) : (
                  <span className="shop-group__each num">
                    {t('shop.style.each', { n: formatNumber(each.regular) })}
                    {each.pro != null && <span className="shop-price__pro">{t('shop.style.proPrice', { n: formatNumber(each.pro) })}</span>}
                  </span>
                )
              )}
            </div>
            <p className="v2-meta"><Trans i18nKey={`shop.style.where.${key}`} components={{ b: <b /> }} /></p>
            <ul className="shop-grid">
              {ids.map((id) => {
                const has = owned.has(id) && !gift;
                const on = mine?.equipped?.[kind] === id;
                const name = t(`shop.cosmetics.${id}`);
                return (
                  <li key={id} className="shop-grid__cell">
                    <button type="button" className={cx('shop-tryon-pick', 'is-tile', shownOf(kind) === id && 'is-shown')}
                      aria-pressed={shownOf(kind) === id}
                      aria-label={t('shop.style.tryOn.tryNamed', { name })}
                      onClick={() => tryOn(kind, id)}>
                      <CosmeticSwatch id={id} />
                      <span className="shop-list__name">{name}</span>
                      {has && <span className={cx('shop-grid__owned', on && 'is-on')}>{on ? t('shop.style.wearing') : t('shop.style.owned')}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <GroupAction kind={kind} ids={ids} />
          </section>
        );
      })}
    </div>
  );
}
