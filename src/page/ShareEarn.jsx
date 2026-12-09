import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, EmptyState, StatTile } from '../components/v2/ui';
import { Icon } from '../components/v2/Icon';
import { useAppStore } from '../lib/store';
import { useShareBounties, useSharerEarnings, useShareEarnOpen } from '../lib/shareBountyApi';
import { fetchMyInviteLinks } from '../lib/referralLinks';
import { ReferralSection, ShareEarnSection } from '../components/Earn/EarnSections';
import InviteLinksPanel from './Invite/InviteLinks';
import { shareLink } from '../utils/shareBounty';
import { fixVideoThumbnail, fallbackImg } from '../utils/fixThumbnails';
import { formatNumber, formatTimeAgo } from '../i18n';
import { copyShareLink } from '../components/ShareBounty/copyShareLink';
import './ShareEarn.scss';
import FundedBy from '../components/ShareBounty/FundedBy';

// Why the invite links could not be read, in words (401: the session ran out).
const inviteLoadError = (e, t) => (e?.status === 401 ? t('auth.invite.sessionExpired') : t('auth.invite.loadFailed'));
const hbd = (n) => formatNumber(Number(n) || 0, { maximumFractionDigits: 3 });
const watchPath = (b) => `${b.short ? '/shorts' : '/watch'}?v=${b.author}/${b.permlink}`;

function Thumb({ b }) {
  return (
    <span className={`share-earn__thumb${b.short ? ' is-short' : ''}`}>
      <img
        src={b.thumbnail ? fixVideoThumbnail({ thumbnail_url: b.thumbnail }) : fallbackImg}
        alt=""
        loading="lazy"
        onError={(e) => { e.currentTarget.src = fallbackImg; }}
      />
    </span>
  );
}

/** Loading rows: the list's own shapes, empty (the dither driver animates them). */
function RowsSkeleton({ count = 4 }) {
  const { t } = useTranslation();
  return (
    <ul className="share-earn__list share-earn__list--skeleton" aria-busy="true" aria-label={t('common.status.loading')}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="share-earn__row">
          <span className="share-earn__thumb share-earn__skel" />
          <span className="share-earn__text">
            <span className="share-earn__skel share-earn__skel--title" />
            <span className="share-earn__skel share-earn__skel--line" />
          </span>
        </li>
      ))}
    </ul>
  );
}

function BountyRow({ b, me, openLoginModal }) {
  const { t } = useTranslation();
  const link = me ? shareLink(b.short ? 'short' : 'watch', b.author, b.permlink, me) : null;
  return (
    <li className="share-earn__row">
      <Link className="share-earn__main" to={watchPath(b)}>
        <Thumb b={b} />
        <span className="share-earn__text">
          <b>{b.title || b.permlink}</b>
          <span className="share-earn__meta">@{b.author}</span>
          <span className="share-earn__facts">
            <span className="share-earn__pool money">{t('shareEarn.list.pool', { amount: hbd(b.funded) })}</span>
            {b.endsAt && <span>{t('shareEarn.list.ends', { when: formatTimeAgo(b.endsAt) })}</span>}
            <span className="num">{t('shareEarn.list.views', { n: formatNumber(Number(b.views) || 0) })}</span>
          </span>
          <FundedBy bounty={b} className="share-earn__funders" />
        </span>
      </Link>
      {link ? (
        <Button variant="primary" size={40} icon="content_copy" className="share-earn__copy" onClick={() => copyShareLink(link)}>
          {t('shareEarn.list.copy')}
        </Button>
      ) : (
        <Button variant="secondary" size={40} icon="login" className="share-earn__copy" onClick={() => openLoginModal?.('login')}>
          {t('shareEarn.list.signIn')}
        </Button>
      )}
    </li>
  );
}

function Earnings({ me }) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useSharerEarnings(me);
  const active = Array.isArray(data?.active) ? data.active : [];
  const paid = Array.isArray(data?.paid) ? data.paid : [];

  return (
    <section className="share-earn__section" aria-labelledby="share-earn-earnings">
      <h2 id="share-earn-earnings">{t('shareEarn.earnings.title')}</h2>
      {isLoading ? (
        <div aria-busy="true" aria-label={t('common.status.loading')}>
          <div className="share-earn__stats" aria-hidden="true">
            {[0, 1].map((i) => (
              <div className="v2-stat" key={i}>
                <span className="share-earn__skel share-earn__skel--line" />
                <span className="share-earn__skel share-earn__skel--value" />
              </div>
            ))}
          </div>
        </div>
      ) : isError ? (
        <Banner tone="warn" title={t('shareEarn.earnings.loadFailed')}
          action={<Button variant="secondary" size={32} onClick={() => refetch()}>{t('common.actions.retry')}</Button>} />
      ) : (
        <>
          <div className="share-earn__stats">
            <StatTile label={t('shareEarn.earnings.pending')} value={t('shareEarn.hbd', { amount: hbd(data?.totals?.pending) })} money />
            <StatTile label={t('shareEarn.earnings.paid')} value={t('shareEarn.hbd', { amount: hbd(data?.totals?.paid) })} money />
          </div>
          {active.length === 0 && paid.length === 0 ? (
            <p className="share-earn__note">{t('shareEarn.earnings.empty')}</p>
          ) : (
            <>
              {active.length > 0 && (
                <>
                  <h3>{t('shareEarn.earnings.active')}</h3>
                  <ul className="share-earn__list">
                    {active.map((b) => (
                      <li key={`${b.author}/${b.permlink}`} className="share-earn__row">
                        <Link className="share-earn__main" to={watchPath(b)}>
                          <Thumb b={b} />
                          <span className="share-earn__text">
                            <b>{b.title || b.permlink}</b>
                            <span className="share-earn__facts">
                              <span className="num">{t('shareEarn.earnings.myViews', { n: formatNumber(Number(b.myViews) || 0) })}</span>
                              {b.endsAt && <span>{t('shareEarn.list.ends', { when: formatTimeAgo(b.endsAt) })}</span>}
                            </span>
                          </span>
                        </Link>
                        <span className="share-earn__amount money">{t('shareEarn.earnings.estimate', { amount: hbd(b.myEstimate) })}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {paid.length > 0 && (
                <>
                  <h3>{t('shareEarn.earnings.paidList')}</h3>
                  <ul className="share-earn__list">
                    {paid.map((p) => (
                      <li key={`${p.author}/${p.permlink}/${p.paidAt}`} className="share-earn__row">
                        <Link className="share-earn__main" to={watchPath(p)}>
                          <span className="share-earn__text">
                            <b>{p.title || p.permlink}</b>
                            <span className="share-earn__meta">
                              @{p.author}{p.paidAt && ` · ${t('shareEarn.earnings.paidAt', { when: formatTimeAgo(p.paidAt) })}`}
                            </span>
                          </span>
                        </Link>
                        <span className="share-earn__amount money">{t('shareEarn.hbd', { amount: hbd(p.amount) })}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

/**
 * /share-earn, the Earn page (owner 2026-12-09): every way to earn by bringing
 * people to 3Speak, in one place.
 *
 * - Share & earn: what it is (three steps), the videos with a pool to share
 *   right now with a "Copy my link" on each, what the account's links earned,
 *   and the switch for others funding pools on its own videos. Only while the
 *   checker has Share & earn on (or the list is still loading or failed).
 * - The account's referral link and what a referral earns (from Settings).
 * - Invite links, for referrers only (#invites, the old /invite-links).
 *
 * Everything is counted and paid by the server; this page only lists and
 * copies links.
 */
export default function ShareEarn({ openLoginModal }) {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  const { hash } = useLocation();
  const list = useShareBounties();
  const shareOpen = useShareEarnOpen();
  const days = list.meta?.days || 7;
  const loading = !list.loaded;
  // Share & earn switched off at the checker: none of its parts.
  const showShare = !list.loaded || list.error || shareOpen;

  // Invite links: only referrers have any. Everyone else never sees the section,
  // unless they came by the old /invite-links address (it says there are none).
  const [invites, setInvites] = useState({ for: null, data: null, error: '' });
  useEffect(() => {
    if (!me) return undefined;
    let alive = true;
    fetchMyInviteLinks()
      .then((d) => { if (alive) setInvites({ for: me, data: d || { links: [] }, error: '' }); })
      .catch((e) => { if (alive) setInvites({ for: me, data: null, error: inviteLoadError(e, t) }); });
    return () => { alive = false; };
  }, [me, t]);
  const mine = invites.for === me ? invites : { data: null, error: '' };
  const inviteCount = (mine.data?.links || []).length;
  const askedForInvites = hash === '#invites';
  const showInvites = !!me && (inviteCount > 0 || askedForInvites);

  // #invites / #referral: scroll there once the section is on the page.
  useEffect(() => {
    const id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return;
    document.getElementById(id)?.scrollIntoView?.({ block: 'start' });
  }, [hash, showInvites, showShare]);

  const steps = [
    { icon: 'savings', title: t('shareEarn.how.step1Title'), body: t('shareEarn.how.step1', { days }) },
    { icon: 'share', title: t('shareEarn.how.step2Title'), body: t('shareEarn.how.step2') },
    { icon: 'payments', title: t('shareEarn.how.step3Title'), body: t('shareEarn.how.step3') },
  ];

  return (
    <div className="share-earn">
      <header className="share-earn__head">
        <span className="share-earn__bar" aria-hidden="true" />
        <div>
          <h1>{t('shareEarn.earn.title')}</h1>
          <p>{t('shareEarn.earn.sub')}</p>
        </div>
      </header>

      {!me && (
        <Banner tone="info" icon="login" title={t('shareEarn.signedOut.title')} className="share-earn__signin"
          action={<Button variant="primary" size={36} onClick={() => openLoginModal?.('login')}>{t('shareEarn.signedOut.action')}</Button>}>
          {t('shareEarn.signedOut.body')}
        </Banner>
      )}

      {showShare && (
        <div className="share-earn__part" id="share">
          <h2 className="share-earn__part-title">{t('shareEarn.title')}</h2>
          <p className="share-earn__part-sub">{t('shareEarn.sub')}</p>
          <section className="share-earn__how" aria-label={t('shareEarn.how.title')}>
            {steps.map((s, i) => (
              <div key={s.icon} className="share-earn__step">
                <span className="share-earn__step-n num" aria-hidden="true">{i + 1}</span>
                <Icon name={s.icon} size={24} className="share-earn__step-icon" />
                <b>{s.title}</b>
                <p>{s.body}</p>
              </div>
            ))}
          </section>

          <section className="share-earn__section" aria-labelledby="share-earn-list">
            <h2 id="share-earn-list">{t('shareEarn.list.title')}</h2>
            {loading ? (
              <RowsSkeleton />
            ) : list.error && list.bounties.length === 0 ? (
              <Banner tone="warn" title={t('shareEarn.list.loadFailed')}
                action={<Button variant="secondary" size={32} onClick={() => list.refresh()}>{t('common.actions.retry')}</Button>} />
            ) : list.bounties.length === 0 ? (
              <EmptyState icon="share" title={t('shareEarn.list.empty')}>{t('shareEarn.list.emptySub')}</EmptyState>
            ) : (
              <ul className="share-earn__list">
                {list.bounties.map((b) => (
                  <BountyRow key={`${b.author}/${b.permlink}`} b={b} me={me} openLoginModal={openLoginModal} />
                ))}
              </ul>
            )}
          </section>

          {me && <Earnings me={me} />}
        </div>
      )}

      {/* The cards that came from Settings: the referral link, and the switch
          for Share & earn on your own videos (only while it is on). */}
      {me && (
        <div className="share-earn__cards" id="referral">
          <ReferralSection />
          <ShareEarnSection />
        </div>
      )}

      {showInvites && (
        <section className="share-earn__section" id="invites" aria-labelledby="share-earn-invites">
          <h2 id="share-earn-invites">{t('auth.invite.title')}</h2>
          <p className="share-earn__note">{t('auth.invite.subtitle')}</p>
          <InviteLinksPanel data={mine.data} error={mine.error} />
        </section>
      )}
    </div>
  );
}
