import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, Icon } from '../v2/ui';
import { formatDate } from '../../i18n';
import { ShopRow } from './CreatorPanel';
import { useShopAction } from './useShopAction';

const DAY = 86_400_000;
const dayLabel = (day) => formatDate(new Date(`${day}T12:00:00Z`), { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * Streak freezes: a missed day that keeps the sign-in streak (`streakfreeze`,
 * the days come from GET /points/streak) or the Story streak (`storyfreeze`,
 * the checker says whether the day needs it). Two a month each.
 */
export default function StreakPanel({ shop, balance }) {
  const { t } = useTranslation();
  const items = shop.items;
  const { user, call, run, busy, error } = useShopAction();
  const [streak, setStreak] = useState(null);
  const [rev, setRev] = useState(0);
  const [loginDay, setLoginDay] = useState(null);
  const [storyDay, setStoryDay] = useState(null);

  useEffect(() => {
    if (!user || !items.streakfreeze?.enabled) return;
    call('/points/streak').then(setStreak).catch(() => setStreak(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, rev]);

  // The Story streak: any of the last 7 days but today (the checker turns down a day that needs no freeze).
  const recent = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (i + 1) * DAY).toISOString().slice(0, 10));
  const missed = streak?.missed || [];
  const pickLogin = loginDay && missed.includes(loginDay) ? loginDay : missed[0];

  return (
    <div className="shop-panel">
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      {items.streakfreeze?.enabled && (
        <ShopRow id="streakfreeze" title={t('shop.streak.login')} price={items.streakfreeze.price} balance={balance} busy={busy} disabled={!pickLogin}
          sub={streak ? t('shop.streak.loginSub', { n: streak.run, left: streak.freezesLeft }) : t('shop.streak.loginNone')}
          onBuy={() => (pickLogin ? run('streakfreeze', { day: pickLogin }, t('shop.streak.done', { day: dayLabel(pickLogin) })).then(() => setRev((n) => n + 1)) : null)}>
          {missed.length > 0 ? (
            <div className="v2-chips">
              {missed.slice(0, 7).map((d) => <Chip key={d} selected={d === pickLogin} onClick={() => setLoginDay(d)}>{dayLabel(d)}</Chip>)}
            </div>
          ) : streak && <span className="shop-ok"><Icon name="check_circle" size={16} />{t('shop.streak.noGaps')}</span>}
        </ShopRow>
      )}
      {items.storyfreeze?.enabled && (
        <ShopRow id="storyfreeze" title={t('shop.streak.story')} sub={t('shop.streak.storySub')}
          price={items.storyfreeze.price} balance={balance} busy={busy}
          onBuy={() => run('storyfreeze', { day: storyDay || recent[0] }, t('shop.streak.done', { day: dayLabel(storyDay || recent[0]) }))}>
          <div className="v2-chips">
            {recent.map((d) => <Chip key={d} selected={d === (storyDay || recent[0])} onClick={() => setStoryDay(d)}>{dayLabel(d)}</Chip>)}
          </div>
        </ShopRow>
      )}
    </div>
  );
}
