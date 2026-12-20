import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, EmptyState, Icon } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatDate, formatNumber, formatTimeAgoCompact } from '../../i18n';
import { POINTS_KIND, fetchPointsHistory, pointsKindLabel, pointsPromoteRef, pointsRefLink } from './channelPoints';
import { SHOP_ICON, shopRefOf } from '../../lib/shopItems';
import Skeleton from './Skeleton';

/** The link under a movement whose ref is a post, an account, a playlist or a community. */
function RefLink({ link }) {
  const { t } = useTranslation();
  if (!link) return null;
  if (link.type === 'post') return <Link to={`/watch?v=${link.author}/${link.permlink}`}>{t('wallet.points.openVideo')}</Link>;
  if (link.type === 'user') return <Link to={`/@${link.user}`}>{t('wallet.points.openProfile')}</Link>;
  if (link.type === 'playlist') return <Link to={`/playlist/${encodeURIComponent(link.id)}`}>{t('wallet.points.openPlaylist')}</Link>;
  if (link.type === 'community') return <Link to={`/community/${link.id}`}>{t('wallet.points.openCommunity')}</Link>;
  return null;
}

/**
 * The channel points movements, as the wallet's Activity list draws them (its
 * Points filter): newest first, each linked to the custom_json that logged it
 * on Hive, "Show more" paging back.
 */
export default function PointsHistory({ user, ttlDays }) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState(null);
  const [next, setNext] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let gone = false;
    setItems(null);
    setNext(null);
    setFailed(false);
    fetchPointsHistory(user).then((h) => {
      if (gone) return;
      setItems(h.items || []);
      setNext(h.next ?? null);
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [user]);

  const more = async () => {
    setLoadingMore(true);
    try {
      const h = await fetchPointsHistory(user, next);
      setItems((cur) => [...(cur || []), ...(h.items || [])]);
      setNext(h.next ?? null);
    } catch { /* keep what is shown */ } finally {
      setLoadingMore(false);
    }
  };

  if (failed) return <div className="v2-failure" role="alert"><b>{t('wallet.history.loadFailed')}</b></div>;
  if (!items) return <Skeleton />;
  if (!items.length) return <EmptyState icon="receipt_long" title={t('wallet.activity.emptyTitle')}>{t('wallet.points.empty')}</EmptyState>;

  return (
    <>
      {items.map((it) => {
        const k = POINTS_KIND[it.kind] || POINTS_KIND.watch;
        const up = it.delta > 0;
        const at = new Date(it.at);
        // Points spent on promoting a video (or given back when that failed).
        const promo = pointsPromoteRef(it);
        // Points shop spends, their refunds and what a held order paid out.
        const shop = promo ? null : shopRefOf(it.ref);
        const thing = shop && t(`shop.history.items.${shop.item}`, { defaultValue: t('shop.title') });
        const label = promo
          ? t(it.kind === 'refund' ? 'wallet.points.history.promoteRefund' : 'wallet.points.history.promote', { user: promo.author })
          : shop ? t(it.kind === 'refund' ? 'shop.history.refund' : it.kind === 'payout' ? 'shop.history.payout' : 'shop.history.spend', { thing })
            : pointsKindLabel(t, i18n, it, ttlDays);
        const link = promo || shop ? null : pointsRefLink(it);
        const icon = promo && it.kind !== 'refund' ? 'campaign'
          : shop && it.kind === 'spend' ? (SHOP_ICON[shop.item] || 'shopping_bag')
            : (up && k.iconIn) || k.icon;
        return (
          <div key={it.id} className="trx__row">
            <span className={cx('trx__icon', up && 'is-in')}><Icon name={icon} size={24} /></span>
            <div className="trx__body">
              <b>{label}</b>
              <span>
                <time dateTime={at.toISOString()} title={formatDate(at, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}>
                  {formatTimeAgoCompact(at)}
                </time>
                {promo && (
                  <> · <Link to={`/watch?v=${promo.author}/${promo.permlink}`}>{t('wallet.points.openVideo')}</Link></>
                )}
                {link && <> · <RefLink link={link} /></>}
                {/* 3Speak Pro's bonus on this award (checker `proBonus`, 1.25 = +25%). */}
                {up && Number(it.proBonus) > 1 && (
                  <> · <span className="trx__pro">{t('wallet.points.history.proBonus', { n: Math.round((Number(it.proBonus) - 1) * 100) })}</span></>
                )}
                {it.tx && (
                  <> · <a href={`https://hivehub.dev/tx/${it.tx}`} target="_blank" rel="noopener noreferrer">{t('wallet.points.onHive')}</a></>
                )}
              </span>
            </div>
            <span className={cx('trx__amt', up && 'is-in')}>{up ? '+' : '−'}{formatNumber(Math.abs(it.delta))}</span>
          </div>
        );
      })}
      {next && (
        <Button variant="ghost" size={36} loading={loadingMore} disabled={loadingMore} onClick={more} className="trx__more">
          {t('wallet.points.more')}
        </Button>
      )}
    </>
  );
}
