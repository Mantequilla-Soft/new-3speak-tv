import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Field, Icon } from '../v2/ui';
import { formatDate, formatNumber } from '../../i18n';
import { pointsApiBase, pointsAuthHeaders } from '../../utils/pointsApi';
import { parseVideoRef, useShopAction } from './useShopAction';

/**
 * The home spotlight auction (`spotlight`): next week's spot on the home page
 * goes to the top bid when the week starts. A bid must beat the top one by
 * `step`; a bid that is beaten comes back at once.
 */
export default function SpotlightPanel({ balance }) {
  const { t } = useTranslation();
  const { user, run, busy, error, setError } = useShopAction();
  const [state, setState] = useState(null);
  const [video, setVideo] = useState('');
  const [bid, setBid] = useState('');
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let gone = false;
    // Signed in, the vouch lets the server mark the top bid as `mine`.
    (user ? pointsAuthHeaders(user) : Promise.resolve(null))
      .then((auth) => fetch(`${pointsApiBase()}/points/spotlight`, auth ? { headers: auth } : undefined))
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((s) => { if (!gone) setState(s); });
    return () => { gone = true; };
  }, [rev, user]);

  if (!state) return <div className="shop-panel"><p className="v2-meta">{t('shop.loading')}</p></div>;
  const need = state.top ? state.top.bid + state.step : state.min;
  const amount = Math.floor(Number(bid)) || 0;
  const mine = state.top && state.top.user === user;

  const submit = async () => {
    const ref = parseVideoRef(video);
    if (!ref) { setError(t('shop.spotlight.badVideo')); return; }
    if (amount < need) { setError(t('shop.spotlight.tooLow', { n: formatNumber(need) })); return; }
    if (await run('spotlight', { ...ref, bid: amount }, t('shop.spotlight.done', { n: formatNumber(amount) }))) {
      setBid('');
      setRev((n) => n + 1);
    }
  };

  return (
    <div className="shop-panel">
      <div className="shop-hero">
        <Icon name="star" size={28} />
        <div>
          <b>{t('shop.spotlight.title')}</b>
          <span>{t('shop.spotlight.sub', { date: formatDate(new Date(state.endsAt), { weekday: 'long', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) })}</span>
        </div>
      </div>
      <div className="v2-well shop-spot">
        {state.top ? (
          <>
            <span>{mine ? t('shop.spotlight.topMine', { n: formatNumber(state.top.bid) }) : t('shop.spotlight.top', { n: formatNumber(state.top.bid) })}</span>
            <Link to={`/watch?v=${state.top.author}/${state.top.permlink}`}>{t('wallet.points.openVideo')}</Link>
          </>
        ) : <span>{t('shop.spotlight.noBids', { n: formatNumber(state.min) })}</span>}
      </div>
      <Field label={t('shop.spotlight.video')} hint={t('shop.spotlight.videoHint')} placeholder="https://3speak.tv/watch?v=badadib/..." value={video} onChange={(e) => setVideo(e.target.value)} />
      <Field label={t('shop.spotlight.bid')} hint={t('shop.spotlight.bidHint', { n: formatNumber(need) })} type="number" inputMode="numeric" min={need} step="1"
        value={bid} onChange={(e) => setBid(e.target.value)} />
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      <Button variant="primary" size={48} block icon="star" loading={busy === 'spotlight'} disabled={!!busy || amount > balance} onClick={submit}>
        {amount >= need ? t('shop.spotlight.bidN', { n: formatNumber(amount) }) : t('shop.spotlight.bid')}
      </Button>
    </div>
  );
}
