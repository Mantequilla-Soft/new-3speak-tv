import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, Field, Segmented, StatusPill } from '../v2/ui';
import { formatNumber, formatTimeAgoCompact } from '../../i18n';
import { POINTS_ACCOUNT_RE } from '../../lib/pointsTransfer';
import { giftAccount } from './GiftFor';
import { parseVideoRef, useShopAction } from './useShopAction';

const TONE = { open: 'muted', delivered: 'cyan', done: 'accent', refunded: 'muted' };

/** One request, with what its asker or creator can do now. */
function RequestRow({ r, me, act, busy }) {
  const { t } = useTranslation();
  const [link, setLink] = useState('');
  const creator = r.creator === me;
  const who = creator ? r.from : r.creator;
  const deliver = () => {
    const ref = parseVideoRef(link) || (/^[a-z0-9-]{1,255}$/.test(link.trim()) ? { author: me, permlink: link.trim() } : null);
    if (ref && ref.author === me) act(r.id, 'deliver', ref.permlink);
  };
  return (
    <li className="shop-req">
      <div className="shop-req__head">
        <Link to={`/@${who}`}>@{who}</Link>
        <span className="num">{formatNumber(r.points)}</span>
        <StatusPill tone={TONE[r.state] || 'muted'}>{t(`shop.request.state.${r.state}`)}</StatusPill>
      </div>
      <p>{r.text}</p>
      <span className="v2-meta">{formatTimeAgoCompact(new Date(r.at))}</span>
      {r.permlink && <Link to={`/watch?v=${r.creator}/${r.permlink}`}>{t('wallet.points.openVideo')}</Link>}
      {creator && r.state === 'open' && (
        <div className="shop-req__acts">
          <Field label={t('shop.request.deliverLabel')} placeholder={`https://3speak.tv/watch?v=${me}/...`} value={link} onChange={(e) => setLink(e.target.value)} />
          <Button size={36} variant="primary" disabled={!!busy || !link.trim()} onClick={deliver}>{t('shop.request.deliver')}</Button>
          <Button size={36} variant="secondary" disabled={!!busy} onClick={() => act(r.id, 'decline')}>{t('shop.request.decline')}</Button>
        </div>
      )}
      {!creator && r.state === 'open' && (
        <div className="shop-req__acts"><Button size={36} variant="secondary" disabled={!!busy} onClick={() => act(r.id, 'cancel')}>{t('shop.request.cancel')}</Button></div>
      )}
      {!creator && r.state === 'delivered' && (
        <div className="shop-req__acts">
          <Button size={36} variant="primary" disabled={!!busy} onClick={() => act(r.id, 'approve')}>{t('shop.request.approve')}</Button>
          <span className="v2-meta">{t('shop.request.autoPay', { days: 7 })}</span>
        </div>
      )}
    </li>
  );
}

/**
 * Video requests (`request`): points on a video you ask a creator for. The
 * creator delivers (a video of theirs) or turns it down; the points are theirs
 * once you approve, or a week after they deliver, and come back otherwise.
 * `prefill.creator` opens it on a creator (the Request button of a profile).
 */
export default function RequestPanel({ shop, balance, prefill }) {
  const { t } = useTranslation();
  const item = shop.items.request;
  const { user, call, run, busy, error, setError } = useShopAction();
  const [creator, setCreator] = useState(prefill?.creator || '');
  const [text, setText] = useState('');
  const [points, setPoints] = useState(String(item.min ?? 1000));
  const [role, setRole] = useState('from');
  const [list, setList] = useState(null);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    if (!user) return;
    call(`/points/requests?role=${role}`).then((b) => setList(b.requests || [])).catch(() => setList([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, role, rev]);

  const n = Math.floor(Number(points)) || 0;
  const send = async () => {
    const who = giftAccount(creator);
    if (!POINTS_ACCOUNT_RE.test(who)) { setError(t('wallet.points.send.badName')); return; }
    if (!text.trim()) { setError(t('shop.request.noText')); return; }
    if (n < (item.min ?? 1)) { setError(t('shop.request.tooFew', { n: formatNumber(item.min) })); return; }
    if (await run('request', { creator: who, text: text.trim(), amount: n }, t('shop.request.sent', { user: who }))) {
      setText('');
      setRole('from');
      setRev((v) => v + 1);
    }
  };
  const act = async (id, action, permlink) => {
    setError(null);
    try {
      await call(`/points/requests/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: permlink ? { permlink } : {}, signIn: true, spend: true });
      setRev((v) => v + 1);
    } catch (err) {
      setError(err?.message || t('shop.failed'));
    }
  };

  return (
    <div className="shop-panel">
      <p className="v2-meta">{t('shop.request.sub', { open: item.openDays ?? 14, review: item.reviewDays ?? 7 })}</p>
      <Field label={t('shop.request.creator')} placeholder="badadib" autoCapitalize="none" spellCheck={false} value={creator} onChange={(e) => setCreator(e.target.value)} />
      <Field as="textarea" label={t('shop.request.text')} maxLength={300} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <Field label={t('shop.request.points')} type="number" inputMode="numeric" min={item.min} step="1" value={points} onChange={(e) => setPoints(e.target.value)} />
      {error && <div className="v2-field__err" role="alert">{error}</div>}
      <Button variant="primary" size={48} block icon="request_quote" loading={busy === 'request'} disabled={!!busy || n > balance} onClick={send}>
        {t('shop.request.send', { n: formatNumber(n) })}
      </Button>

      <Segmented label={t('shop.request.lists')} value={role} onChange={setRole}
        options={[{ value: 'from', label: t('shop.request.mine') }, { value: 'creator', label: t('shop.request.forMe') }]} />
      {list && !list.length && <p className="v2-meta">{t('shop.request.none')}</p>}
      {list && list.length > 0 && (
        <ul className="shop-reqs">
          {list.map((r) => <RequestRow key={r.id} r={r} me={user} act={act} busy={busy} />)}
        </ul>
      )}
    </div>
  );
}
