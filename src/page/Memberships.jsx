import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, EmptyState, Field, SettingRow, Toggle } from '../components/v2/ui';
import { Icon } from '../components/v2/Icon';
import MountWhenOpened from '../components/common/LazyMount';
import { useAppStore } from '../lib/store';
import { isTestUser } from '../utils/config';
import NotFound from './NotFound';
import { usePremiumStatus } from '../hooks/usePremiumStatus';
import { useUserPlaylists } from '../hooks/useUserPlaylists';
import { useMembershipSettings, usePaidPlaylists, useMembersWall, useRefreshMemberships } from '../hooks/useMemberships';
import { toastIn } from '../utils/toast';
import { formatNumber } from '../i18n';
import {
  MEMBER_ASSETS,
  MEMBER_INTERVALS,
  PERK_KEYS,
  BADGE_NAME_MAX,
  SHOP_DISCOUNT_MAX,
  assetLabel,
  contractPrice,
  normalizeSettings,
  validateSettings,
  saveMembershipSettings,
  createOffer,
  closeOffer,
} from '../lib/memberships';
import MemberBadge from '../components/memberships/MemberBadge';
import { PaidPlaylistDialog } from '../components/memberships/PaidPlaylist';
import '../components/memberships/memberships.scss';
import './Memberships.scss';

const toast = toastIn('Memberships');

const PERK_ICONS = {
  chatOnly: 'forum',
  earlyAccess: 'schedule',
  polls: 'poll',
  stories: 'history_toggle_off',
  emotes: 'mood',
  newMemberAlert: 'celebration',
  wall: 'diversity_3',
};

/** The price grid as the form edits it: { hbd: { monthly: '5', ... }, ... }. */
function pricesFrom(settings) {
  const out = Object.fromEntries(MEMBER_ASSETS.map((a) => [a, {}]));
  for (const o of settings?.offers || []) {
    for (const i of o.intervals) out[o.asset][i.interval] = String(i.price);
  }
  return out;
}

/** The priced intervals of one asset, in contract order. Null when a price is invalid. */
function intervalsOf(prices, asset) {
  const list = [];
  for (const interval of MEMBER_INTERVALS) {
    const raw = String(prices[asset]?.[interval] ?? '').trim();
    if (!raw) continue;
    if (!contractPrice(asset, raw)) return null;
    list.push({ interval, price: Number(raw) });
  }
  return list;
}

const sameIntervals = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

/**
 * /memberships: the creator's Memberships studio (spec section 5). Prices per
 * plan in HBD, HIVE and/or 3SP (each asset is one Okinoko subs offer, so a
 * changed price is a new offer), the member colour and badge, the perks, the
 * points shop discount, and paid playlists. Saving signs the settings for the
 * checker (lib/memberships.js).
 *
 * Closed testing: the same test accounts as the profile menu's entry
 * (ProfileNav), so a typed-in URL is shut too, not just the menu link.
 */
export default function Memberships() {
  const user = useAppStore((s) => s.user);
  if (!isTestUser(user)) return <NotFound />;
  return <MembershipsStudio />;
}

function MembershipsStudio() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const premium = usePremiumStatus(user);
  const isPro = premium?.premium === true;
  const { data: saved, isLoading } = useMembershipSettings(user);
  const { data: wall = [] } = useMembersWall(user, !!saved?.perks?.wall);
  const { data: playlists = [] } = useUserPlaylists(user);
  const { data: paid = [] } = usePaidPlaylists(user);
  const refresh = useRefreshMemberships();

  const [draft, setDraft] = useState(() => normalizeSettings(null, user));
  const [prices, setPrices] = useState(() => pricesFrom(null));
  const [step, setStep] = useState(null); // null | { asset } (creating an offer) | 'saving'
  const [error, setError] = useState(null);
  const [sellOpen, setSellOpen] = useState(null); // a playlist

  useEffect(() => {
    if (!saved) return;
    setDraft(saved);
    setPrices(pricesFrom(saved));
  }, [saved]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setPrice = (asset, interval, value) => setPrices((p) => ({ ...p, [asset]: { ...p[asset], [interval]: value } }));
  const changedAssets = useMemo(() => MEMBER_ASSETS.filter((a) => {
    const now = intervalsOf(prices, a);
    const before = (saved?.offers || []).find((o) => o.asset === a)?.intervals || [];
    return now && !sameIntervals(now, before);
  }), [prices, saved]);
  const badPrice = MEMBER_ASSETS.some((a) => intervalsOf(prices, a) === null);
  const busy = step !== null;

  if (!user) {
    return (
      <div className="mstudio">
        <EmptyState icon="stars" title={t('memberships.studio.title')}>{t('memberships.studio.loginRequired')}</EmptyState>
      </div>
    );
  }

  const save = async () => {
    if (busy || badPrice) return;
    setError(null);
    try {
      // Every asset whose prices changed becomes a new offer (one wallet
      // signature each); the old one is closed for new members, best effort.
      let offers = [...(draft.offers || [])];
      for (const asset of changedAssets) {
        const intervals = intervalsOf(prices, asset);
        const old = offers.find((o) => o.asset === asset);
        offers = offers.filter((o) => o.asset !== asset);
        if (intervals.length) {
          setStep({ asset });
          const offerId = await createOffer({
            // Stored on Magi, so English like every other data we send.
            name: `Membership of @${user}`,
            description: 'Channel membership on 3Speak',
            asset,
            intervals,
          });
          offers.push({ offerId, asset, intervals });
        }
        if (old?.offerId) await closeOffer(old.offerId).catch(() => {});
      }
      const next = { ...draft, offers };
      const problems = validateSettings(next);
      if (problems.length) { setDraft(next); setError(t(problems[0])); return; }
      setStep('saving');
      await saveMembershipSettings(user, next);
      setDraft(next);
      toast.success(t('memberships.studio.saved'));
      refresh();
    } catch (err) {
      if (!/cancel|reject|denied/i.test(err?.message || '')) setError(err?.message || t('memberships.errors.saveFailed'));
    } finally {
      setStep(null);
    }
  };

  const look = { color: draft.color, badgeName: draft.badgeName, months: 3 };
  const liveOffer = (asset) => (saved?.offers || []).find((o) => o.asset === asset);

  return (
    <div className="mstudio">
      <header className="mstudio__header">
        <h1><Icon name="stars" size={26} /> {t('memberships.studio.title')}</h1>
        <p className="mstudio__sub">{t('memberships.studio.intro')}</p>
        {saved?.enabled && wall.length > 0 && (
          <span className="mstudio__count">{t('memberships.wall.count', { count: wall.length })}</span>
        )}
      </header>

      {premium && !isPro && (
        <Banner tone="warn" action={<Button as={Link} to="/wallet" variant="secondary" size={32}>{t('memberships.studio.getPro')}</Button>}>
          {t('memberships.studio.proOnly')}
        </Banner>
      )}

      <Card className="mstudio__card">
        <SettingRow
          icon="stars"
          title={t('memberships.studio.enabled')}
          sub={t('memberships.studio.enabledSub')}
          control={<Toggle checked={draft.enabled} onChange={(v) => set({ enabled: v })} label={t('memberships.studio.enabled')} disabled={busy || isLoading} />}
        />
      </Card>

      <Card className="mstudio__card">
        <h2 className="mstudio__title"><Icon name="sell" size={18} /> {t('memberships.studio.pricesTitle')}</h2>
        <p className="mstudio__hint">{t('memberships.studio.pricesSub')}</p>
        <div className="mstudio__prices">
          {MEMBER_ASSETS.map((asset) => (
            <fieldset className="mstudio__asset-row" key={asset}>
              <legend className="mstudio__asset">
                <b>{assetLabel(asset)}</b>
                {liveOffer(asset) && !changedAssets.includes(asset) && <small>{t('memberships.studio.offerLive', { id: liveOffer(asset).offerId })}</small>}
                {changedAssets.includes(asset) && <small className="is-changed">{t('memberships.studio.offerChanged')}</small>}
              </legend>
              <div className="mstudio__price-grid">
                {MEMBER_INTERVALS.map((interval) => {
                  const v = prices[asset]?.[interval] ?? '';
                  const bad = !!String(v).trim() && !contractPrice(asset, v);
                  return (
                    <label key={interval} className="mstudio__price-cell">
                      <span>{t(`memberships.intervals.${interval}`)}</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        className={`v2-input mstudio__price${bad ? ' is-bad' : ''}`}
                        min={asset === '3sp' ? 1 : 0.001}
                        step={asset === '3sp' ? 1 : 0.001}
                        value={v}
                        placeholder={t('memberships.studio.pricePlaceholder')}
                        aria-invalid={bad || undefined}
                        disabled={busy}
                        onChange={(e) => setPrice(asset, interval, e.target.value)}
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
        {prices['3sp'] && Object.values(prices['3sp']).some((v) => String(v).trim()) && <p className="mstudio__hint">{t('memberships.studio.wholePoints')}</p>}
        <p className="mstudio__hint">{t('memberships.studio.publishHint')}</p>
      </Card>

      <Card className="mstudio__card">
        <h2 className="mstudio__title"><Icon name="palette" size={18} /> {t('memberships.studio.lookTitle')}</h2>
        <div className="mstudio__look">
          <Field label={t('memberships.studio.color')} hint={t('memberships.studio.colorHint')}>
            <div className="mstudio__color">
              <input type="color" value={draft.color} onChange={(e) => set({ color: e.target.value })} aria-label={t('memberships.studio.color')} disabled={busy} />
              <code>{draft.color}</code>
            </div>
          </Field>
          <Field
            label={t('memberships.studio.badgeName')}
            hint={t('memberships.studio.badgeNameHint', { max: BADGE_NAME_MAX })}
            value={draft.badgeName}
            maxLength={BADGE_NAME_MAX}
            placeholder={t('memberships.badge.default')}
            disabled={busy}
            onChange={(e) => set({ badgeName: e.target.value })}
          />
        </div>
        <div className="mstudio__preview">
          <span className="v2-eyebrow">{t('memberships.studio.preview')}</span>
          <span className="mstudio__preview-row">
            <b className="member-name" style={{ '--member-color': draft.color }}>badadib</b>
            <MemberBadge look={look} channel={user} />
          </span>
        </div>
      </Card>

      <Card className="mstudio__card">
        <h2 className="mstudio__title"><Icon name="redeem" size={18} /> {t('memberships.studio.perksTitle')}</h2>
        <p className="mstudio__hint">{t('memberships.studio.perksSub')}</p>
        {PERK_KEYS.map((k) => (
          <SettingRow
            key={k}
            icon={PERK_ICONS[k]}
            title={t(`memberships.perks.${k}`)}
            control={<Toggle checked={!!draft.perks[k]} onChange={(v) => set({ perks: { ...draft.perks, [k]: v } })} label={t(`memberships.perks.${k}`)} disabled={busy} />}
          />
        ))}
        <div className="mstudio__discount">
          <Field
            label={t('memberships.studio.discount')}
            hint={t('memberships.studio.discountHint', { max: SHOP_DISCOUNT_MAX })}
            type="number"
            min={0}
            max={SHOP_DISCOUNT_MAX}
            step={1}
            value={draft.shopDiscountPct}
            disabled={busy}
            onChange={(e) => set({ shopDiscountPct: Math.max(0, Math.min(SHOP_DISCOUNT_MAX, Math.round(Number(e.target.value) || 0))) })}
          />
        </div>
      </Card>

      <Card className="mstudio__card">
        <h2 className="mstudio__title"><Icon name="playlist_play" size={18} /> {t('memberships.studio.playlistsTitle')}</h2>
        <p className="mstudio__hint">{t('memberships.studio.playlistsSub')}</p>
        {playlists.length === 0 ? (
          <p className="mstudio__hint">{t('memberships.studio.noPlaylists')}</p>
        ) : (
          <ul className="mstudio__playlists">
            {playlists.filter((p) => p.access !== 'private').map((p) => {
              const sale = paid.find((x) => String(x.playlistId) === String(p.id));
              return (
                <li key={p.id}>
                  <Link to={`/playlist/${p.id}`} className="mstudio__pl-name">{p.name}</Link>
                  <span className="mstudio__pl-price">
                    {sale ? t('memberships.studio.playlistPrice', { price: formatNumber(sale.price, { maximumFractionDigits: 3 }), asset: assetLabel(sale.asset) }) : t('memberships.studio.notForSale')}
                  </span>
                  <Button variant="secondary" size={32} icon="sell" onClick={() => setSellOpen(p)} disabled={!saved?.enabled}>
                    {t('memberships.studio.setPrice')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {error && <Banner tone="warn">{error}</Banner>}
      {step && (
        <p className="mjoin__progress" role="status">
          <Icon name="progress_activity" size={16} className="v2-spin" />
          {step === 'saving' ? t('memberships.join.approve') : t('memberships.studio.publishing')}
        </p>
      )}
      <div className="mstudio__actions">
        <Button variant="primary" size={48} icon="check" onClick={save} disabled={busy || badPrice || isLoading} loading={busy}>
          {changedAssets.length ? t('memberships.studio.publishPrices') : t('memberships.studio.save')}
        </Button>
      </div>

      <MountWhenOpened when={!!sellOpen} name="paid playlist">
        <PaidPlaylistDialog
          open={!!sellOpen}
          onClose={() => setSellOpen(null)}
          owner={user}
          playlistId={sellOpen?.id}
          playlistName={sellOpen?.name}
        />
      </MountWhenOpened>
    </div>
  );
}
