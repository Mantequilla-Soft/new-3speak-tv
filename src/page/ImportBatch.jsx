import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation, Trans } from "react-i18next";
import { Button, Icon } from "../components/v2/ui";
import { cx } from "../components/v2/helpers";
import CommunityModal from "../components/modal/Community_modal";
import Beneficiary_modal from "../components/modal/Beneficiary_modal";
import { SettingSheet } from "../components/embed-studio/SettingInfo";
import { createImportBatch, cancelImportBatch, fmtDuration } from "../lib/youtubeImport";
import { PickTile, ToggleTile } from "./ImportTiles";

// ⏳ A batch item the free plan's daily limits refused (server/import-batch.cjs
// records the embed / audio API's or the checker's code), or one YouTube keeps
// behind its age check, in the creator's language; null otherwise.
export function limitText(it, t) {
  if (it?.errorCode === 'daily_publish_limit') return t('publishLimits.batchRefused');
  if (it?.errorCode === 'daily_upload_limit') return `${t(`uploadLimits.reached.${it.isShort ? 'short' : 'video'}`)} ${t('uploadLimits.later')}`;
  if (it?.errorCode === 'daily_audio_limit') return `${t('uploadLimits.reached.audio')} ${t('uploadLimits.later')}`;
  if (it?.errorCode === 'audio_too_long') return t('uploadLimits.tooLongPlain', { minutes: 15 });
  if (it?.errorCode === 'age_restricted') return t('ytimport.errors.ageRestricted');
  return null;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// Picked items that land in the Shorts feed (same guess as the form's Shorts note).
const looksShort = (v) => v.type === 'shorts' || v.platform === 'tiktok' || v.platform === 'instagram';

// When the last of `count` publishes of one kind can go, from its publish quota
// for now (ms): from now when it is free, else from its next free time, then
// `limit` a day.
function lastPublishAt(count, q, now) {
  if (!count || !q || q.exempt || !(q.limit > 0)) return now;
  const first = q.allowed ? now : (q.nextFreeAt > now ? q.nextFreeAt : now + DAY_MS);
  return first + (Math.ceil(count / q.limit) - 1) * DAY_MS;
}

/**
 * ⏳ A free account's batch under the daily publish limit (server/import-batch.cjs
 * schedules each item on the next free publish time): null when no limit
 * applies (Pro, limits off or unknown, podcast episodes only), else { lastAt }
 * with the rough time the last item goes out, or null when they all go today.
 * `quotas` is { video, short }: usePublishQuota()'s answers for now.
 */
export function freeBatchPlan(videos, quotas, now = Date.now()) {
  const video = quotas?.video;
  if (!video || video.exempt) return null;
  const items = (videos || []).filter((v) => v.platform !== 'rss');
  if (!items.length) return null;
  const shorts = items.filter(looksShort).length;
  const end = Math.max(lastPublishAt(items.length - shorts, video, now), lastPublishAt(shorts, quotas.short, now));
  return { lastAt: end > now + HOUR_MS ? end : null };
}

// A day and time a few days out, in the reader's language.
export const fmtWhen = (ms, lang) => new Date(ms).toLocaleString(lang || undefined, {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
import { AudioContentFields, audioContentState, audioContentSettings, audioContentMissingText } from "./PodcastAutoImport";
import { addThreespeakToPostingAuth, waitForThreespeakPostingAuth } from "../utils/postingAuthority";
import { getCurrentProvider, Providers } from "../hive-api/aioha";
import AccountImg from "../components/HiveAvatar/AccountImg";
import ModalHeader from "../components/ModalHeader/ModalHeader";
import { usePremiumStatus } from "../hooks/usePremiumStatus";
import usePublishQuota from "../hooks/usePublishQuota";
import { proPlansPath } from "../lib/uploadQuota";
import { fetchCreatorAdPrefs } from "../lib/advertiseData";
import { readAddToBlog, writeAddToBlog } from "../utils/addToBlog";
import {
  LOCKED_FUND_ACCOUNT, LOCKED_FUND_PERCENT, LOCKED_ENCODER_ACCOUNT, LOCKED_ENCODER_PERCENT, chargesEncoder,
} from "../utils/beneficiaries";
// Styles: YoutubeImportPage.scss (.yt-batch-*), loaded by the page.

// ▶️ Batch import UI: the one-time form for up to 5 picked videos, and the status
// of the creator's batches. The server does everything else (import-batch.cjs).

const DEFAULT_COMMUNITY = 'hive-181335';
const PAYOUTS = ['default', 'powerup', 'decline'];

/**
 * The one-time form, as a two-step wizard: Content (the picked videos) and
 * Settings. Title, description, tags and thumbnail come from each video; the
 * settings apply to all of them. They are the upload wizard's settings tiles,
 * minus the ones that only make sense for one video (channel trailer,
 * supporters-only, schedule: the batch spaces its own posts).
 */
export function BatchForm({ user, videos, spacingMin, granted, onGranted, onClose, onStarted }) {
  const { t, i18n } = useTranslation();
  // ⏳ Free plan: one video a day (the daily publish limit), and the batch takes
  // the creator's free publish times meanwhile.
  const hasVideos = videos.some((v) => v.platform !== 'rss');
  const freePlan = freeBatchPlan(videos, {
    video: usePublishQuota({ kind: 'video', enabled: hasVideos }).quota,
    short: usePublishQuota({ kind: 'short', enabled: hasVideos }).quota,
  });
  // Podcast episodes: the kind of audio and where each post's content comes from.
  const audioItems = videos.filter((v) => v.platform === 'rss');
  const hasAudio = audioItems.length > 0;
  const allAudio = hasAudio && audioItems.length === videos.length;
  const [content, setContent] = useState(() => audioContentState());
  const sample = { title: audioItems[0]?.title || '', show: audioItems[0]?.channelTitle || '', episode: 12 };
  // Only podcast episodes: say "episodes", not "videos".
  // Every item a podcast episode going out as a snap: no community, no blog.
  const allSnaps = allAudio && content.target === 'snap';
  const bk = (key) => (allAudio ? `ytimport.batch.audio.${key}` : `ytimport.batch.${key}`);
  const [step, setStep] = useState(1);
  const [community, setCommunity] = useState(DEFAULT_COMMUNITY);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [payout, setPayout] = useState('default');
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [benesOpen, setBenesOpen] = useState(false);
  const [reusable, setReusable] = useState(true);
  const [nsfw, setNsfw] = useState(false);
  const [addToBlog, setAddToBlogState] = useState(readAddToBlog);
  const setAddToBlog = (on) => { setAddToBlogState(on); writeAddToBlog(on); };
  const [ads, setAds] = useState(true);
  const [rolls, setRolls] = useState(true);
  const [busy, setBusy] = useState(false);
  const [granting, setGranting] = useState(false);
  const [error, setError] = useState('');

  // Beneficiaries in the wizard's dialog, starting from the same locked rows.
  // Pro drops them like EmbedUploadContext does; the server enforces its own copy.
  const isPremium = usePremiumStatus(user)?.premium === true;
  // Audio is not encoded: an all-podcast batch has no encoder.pay row.
  const [list, setList] = useState(() => [
    { account: LOCKED_FUND_ACCOUNT, percent: LOCKED_FUND_PERCENT, locked: true, minPercent: LOCKED_FUND_PERCENT },
    ...(allAudio ? [] : [{ account: LOCKED_ENCODER_ACCOUNT, percent: LOCKED_ENCODER_PERCENT, locked: true, minPercent: LOCKED_ENCODER_PERCENT }]),
  ]);
  const [remaining, setRemaining] = useState(100 - LOCKED_FUND_PERCENT - (allAudio ? 0 : LOCKED_ENCODER_PERCENT));
  const prunedRef = useRef(false);
  useEffect(() => {
    if (!isPremium || prunedRef.current) return;
    prunedRef.current = true;
    const keepEncoder = !allAudio && chargesEncoder({ isPremium, username: user, includeEncoder: true });
    setList((prev) => prev.filter((b) => b.account !== LOCKED_FUND_ACCOUNT && (keepEncoder || b.account !== LOCKED_ENCODER_ACCOUNT)));
    setRemaining((prev) => Math.min(100, prev + (keepEncoder || allAudio ? LOCKED_FUND_PERCENT : LOCKED_FUND_PERCENT + LOCKED_ENCODER_PERCENT)));
  }, [isPremium, user, allAudio]);

  // Ads and rolls tiles only when the account carries them, as in the wizard.
  const [accountAdsOn, setAccountAdsOn] = useState(false);
  const [accountRollsOn, setAccountRollsOn] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchCreatorAdPrefs(user)
      .then((p) => {
        if (!alive) return;
        setAccountAdsOn(p?.adsEnabled === true);
        setAccountRollsOn(p?.adsEnabled === true && p?.rollsEnabled !== false);
      })
      .catch(() => { if (alive) { setAccountAdsOn(false); setAccountRollsOn(false); } });
    return () => { alive = false; };
  }, [user]);

  // Shorts land in the Shorts feed as replies: community, blog and ads skip them.
  const hasShorts = videos.some((v) => v.type === 'shorts' || v.platform === 'tiktok' || v.platform === 'instagram');

  const communityName = typeof community === 'string' ? community : community?.name || DEFAULT_COMMUNITY;
  const communityTitle = typeof community === 'string'
    ? (community === DEFAULT_COMMUNITY ? 'Threespeak' : community)
    : community?.title || community?.name;

  const grant = async () => {
    setError('');
    // HiveSigner signs in its own window, which must open on this click.
    const signWindow = getCurrentProvider() === Providers.HiveSigner ? window.open('', '_blank') : undefined;
    setGranting(true);
    try {
      await addThreespeakToPostingAuth(user, { signWindow });
      if (await waitForThreespeakPostingAuth(user, true)) onGranted();
      else setError(t('ytimport.batch.grantPending'));
    } catch (e) {
      setError(e.message);
    } finally {
      setGranting(false);
    }
  };

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      const items = videos.map((v) => (v.token ? { token: v.token } : { videoId: v.id }));
      const batch = await createImportBatch(items, {
        community: communityName,
        payout,
        // Locked rows too: someone may have raised them, and the server keeps the larger share.
        beneficiaries: list.map((b) => ({ account: b.account, percent: Number(b.percent) })),
        reusable,
        nsfw,
        reblog: addToBlog,
        ads: accountAdsOn ? ads : true,
        rolls: accountRollsOn && ads ? rolls : true,
        ...(hasAudio ? { audio: audioContentSettings(content) } : {}),
      });
      onStarted(batch);
    } catch (e) {
      if (e.code === 'no_grant') onGranted(false);
      setError(e.code === 'age_restricted' ? t('ytimport.errors.ageRestricted') : e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="yt-batch-modal" role="dialog" aria-modal="true" aria-label={t(bk('formTitle'), { count: videos.length })}>
      <div className="yt-batch-modal__overlay" onClick={busy || granting ? undefined : onClose} />
      <div className="yt-batch-modal__sheet">
        <div className="v2-dialog__grab" aria-hidden="true" />
        <ModalHeader title={t(bk('formTitle'), { count: videos.length })} onClose={busy || granting ? undefined : onClose} />
        {/* 4px step bar with the labels under it (§11 multi-step pattern). */}
        <ol className="yt-batch-steps" aria-label={t(bk('formTitle'), { count: videos.length })}>
          {[t('ytimport.batch.steps.content'), t('ytimport.batch.steps.settings')].map((label, i) => (
            <li key={label} className={cx(i + 1 <= step && 'is-on')} aria-current={i + 1 === step ? 'step' : undefined}>
              <span className="yt-batch-steps__bar" />
              <span className="yt-batch-steps__label">{label}</span>
            </li>
          ))}
        </ol>
        <div className="yt-batch-modal__body">

        {step === 1 && (
          <>
            <p className="yt-import__note">{t(bk('contentIntro'))}</p>
            <ul className="yt-batch-modal__picked">
              {videos.map((v) => (
                <li key={v.id}>
                  <span className="yt-batch-modal__thumb v2-thumb r8">{v.thumbnail && <img src={v.thumbnail} alt="" />}</span>
                  <div>
                    <span className="yt-batch-modal__picked-title">{v.title}</span>
                    <span className="yt-import__muted">
                      {[v.duration > 0 && fmtDuration(v.duration), v.type === 'shorts' && t('ytimport.batch.short')].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            {hasAudio && (
              <>
                <h3 className="yt-auto-form__section">{t('ytimport.auto.sections.content')}</h3>
                <AudioContentFields value={content} onChange={setContent} sample={sample} disabled={busy} />
              </>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <p className="yt-import__note">{t(bk('settingsIntro'))}</p>
            <div className={cx('yt-batch-modal__tiles', busy && 'is-busy')}>
              {!allSnaps && (
                <PickTile
                  className="community-tile"
                  label={t('upload.details.community.label')}
                  info={t('upload.details.community.info')}
                  hint={t('upload.details.community.hint')}
                  value={<span className="community-value"><AccountImg account={communityName} alt="" /><span>{communityTitle}</span></span>}
                  onOpen={() => setCommunityOpen(true)}
                  disabled={busy}
                />
              )}
              <PickTile
                label={t('upload.details.rewards.label')}
                info={t('upload.details.rewards.info')}
                hint={t('upload.details.rewards.hint')}
                value={t(`upload.details.rewards.${payout}`)}
                onOpen={() => setRewardsOpen(true)}
                disabled={busy}
              />
              {payout !== 'decline' && (
                <PickTile
                  label={t('upload.details.beneficiaries.label')}
                  info={t('upload.details.beneficiaries.info')}
                  hint={t('upload.details.beneficiaries.hint')}
                  value={list.length > 0
                    ? t('upload.details.beneficiaries.accounts', { count: list.length })
                    : t('upload.details.beneficiaries.none')}
                  onOpen={() => setBenesOpen(true)}
                  disabled={busy}
                />
              )}
              {!allAudio && (
                <ToggleTile label={t('upload.details.remix.label')} info={t('upload.details.remix.info')} hint={t('upload.details.remix.hint')}
                  checked={reusable} onChange={setReusable} disabled={busy} />
              )}
              <ToggleTile label={t('upload.details.nsfw.label')} info={<Trans i18nKey="upload.details.nsfw.info" components={{ code: <code /> }} />}
                hint={t('upload.details.nsfw.hint')} checked={nsfw} onChange={setNsfw} disabled={busy} />
              {!allSnaps && (
                <ToggleTile label={t('upload.details.addToBlog.label')} info={t('upload.details.addToBlog.info')} hint={t('upload.details.addToBlog.hint')}
                  checked={addToBlog} onChange={setAddToBlog} disabled={busy} />
              )}
              {accountAdsOn && (
                <ToggleTile label={t('upload.details.ads.label')} info={t('upload.details.ads.info')}
                  hint={ads ? t('upload.details.ads.hintOn') : t('upload.details.ads.hintOff')} checked={ads} onChange={setAds} disabled={busy} />
              )}
              {accountAdsOn && accountRollsOn && ads && (
                <ToggleTile label={t('upload.details.rolls.label')} info={t('upload.details.rolls.info')}
                  hint={rolls ? t('upload.details.rolls.hintOn') : t('upload.details.rolls.hintOff')} checked={rolls} onChange={setRolls} disabled={busy} />
              )}
            </div>

            {hasShorts && <p className="yt-batch-modal__small"><Icon name="view_day" size={14} />{t('ytimport.batch.shortsNote')}</p>}
            <p className="yt-batch-modal__small"><Icon name="schedule" size={14} />{t(bk('spacing'), { minutes: spacingMin })}</p>
            {freePlan && (
              <div className="yt-batch-modal__free" role="note">
                <p className="yt-batch-modal__free-title"><Icon name="hourglass_top" size={16} />{t('ytimport.batch.free.title')}</p>
                <p>{t('ytimport.batch.free.body')}</p>
                {freePlan.lastAt && <p>{t('ytimport.batch.free.ends', { date: fmtWhen(freePlan.lastAt, i18n?.language) })}</p>}
                <p>
                  {t('ytimport.batch.free.pro')}{' '}
                  <Link to={proPlansPath(user)}>{t('uploadLimits.goPro')}</Link>
                </p>
              </div>
            )}

            <SettingSheet title={t('upload.details.rewards.label')} open={rewardsOpen} onClose={() => setRewardsOpen(false)}>
              <div className="option-sheet">
                {PAYOUTS.map((p) => (
                  <button
                    type="button"
                    key={p}
                    className={`option-sheet__item${payout === p ? ' is-active' : ''}`}
                    onClick={() => { setPayout(p); setRewardsOpen(false); }}
                  >
                    <strong>{t(`upload.details.rewards.${p}`)}</strong>
                    <span>{t(`upload.details.rewards.${p}Hint`)}</span>
                  </button>
                ))}
              </div>
            </SettingSheet>

            {/* 49b: a cyan wash with the permission ask and its action inline. */}
            {!granted && (
              <div className="yt-batch-modal__grant">
                <span>{t('ytimport.batch.grantNeeded')}</span>{' '}
                <button type="button" className="yt-batch-modal__grant-btn" onClick={grant} disabled={granting} aria-busy={granting || undefined}>
                  {granting && <Icon name="progress_activity" size={14} className="v2-spin" />}
                  {granting ? t('ytimport.batch.granting') : t('ytimport.batch.grantButton')}
                </button>
              </div>
            )}
          </>
        )}

        {error && <p className="yt-import__error" role="alert">{error}</p>}
        </div>

        {/* 49b: Cancel and Next share the row; then Back and a wide Start import. */}
        <div className="yt-batch-modal__foot">
          {step === 1 ? (
            <>
              <Button variant="secondary" size={44} center className="is-half" onClick={onClose}>{t('ytimport.cancel')}</Button>
              <Button variant="primary" size={44} center className="is-half" onClick={() => {
                if (hasAudio && audioContentMissingText(content)) { setError(t('ytimport.auto.textRequired')); return; }
                setError('');
                setStep(2);
              }}>{t('common.actions.next')}</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size={44} onClick={() => setStep(1)} disabled={busy || granting}>{t('common.actions.back')}</Button>
              <Button variant="primary" size={44} center className="is-wide" onClick={start} disabled={!granted || busy || granting} loading={busy}>
                {busy ? t('ytimport.batch.starting') : t('ytimport.batch.start')}
              </Button>
            </>
          )}
        </div>
      </div>
      {communityOpen && (
        <CommunityModal isOpen={communityOpen} data={[]} close={() => setCommunityOpen(false)} setCommunity={setCommunity} selected={communityName} />
      )}
      {benesOpen && (
        <Beneficiary_modal
          isOpen={benesOpen}
          close={() => setBenesOpen(false)}
          setBeneficiaries={() => {}}
          setBeneficiaryList={() => {}}
          setList={setList}
          list={list}
          remaingPercent={remaining}
          setRemaingPercent={setRemaining}
          variant="embed"
        />
      )}
    </div>
  );
}

const RUNNING = new Set(['queued', 'downloading', 'uploading', 'scheduling']);
// One Material Symbol per row state (posted = cyan check, failed = accent).
const STATE_ICON = {
  queued: 'schedule',
  downloading: 'progress_activity',
  uploading: 'progress_activity',
  scheduling: 'progress_activity',
  scheduled: 'event',
  posted: 'check_circle',
  failed: 'error',
  publish_failed: 'error',
  cancelled: 'block',
};

/** The creator's newest batch: one row per video with its state. */
export function BatchStatus({ batch, user, onChange }) {
  const { t, i18n } = useTranslation();
  // A batch of podcast episodes only: say "episodes", not "videos".
  const audioBatch = batch.items.length > 0 && batch.items.every((it) => it.platform === 'rss');
  const statusKey = (key) => (audioBatch ? `ytimport.batch.audio.${key}` : `ytimport.batch.${key}`);
  const [stopping, setStopping] = useState(false);
  // Stopping also cancels posts that are already scheduled, so it asks first.
  const [confirming, setConfirming] = useState(false);
  const [, tick] = useState(0);
  // Keep the "publishes at" times honest while the page stays open.
  useEffect(() => {
    const iv = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(iv);
  }, []);
  if (!batch) return null;
  const stoppable = batch.items.some((it) => RUNNING.has(it.status) || it.status === 'scheduled');
  const doneCount = batch.items.filter((it) => it.status === 'posted').length;
  // ⏳ Items waiting for the free plan's next publish time (server/import-batch.cjs).
  const waitingForQuota = batch.items.some((it) => it.status === 'queued' && it.waitUntil);

  const stop = async () => {
    setStopping(true);
    try { onChange(await cancelImportBatch(batch.id)); } catch { /* the next poll shows the state */ } finally { setStopping(false); setConfirming(false); }
  };

  const label = (it) => {
    if (it.status === 'scheduled' && it.scheduledOn) {
      // Batches post a few minutes later on purpose; say how long, or the wait
      // looks like nothing is happening.
      const at = new Date(it.scheduledOn);
      const minutes = Math.ceil((at.getTime() - Date.now()) / 60000);
      if (minutes <= 0) return t('ytimport.batch.status.publishingNow');
      return t('ytimport.batch.status.scheduledIn', { time: at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), minutes });
    }
    if (it.status === 'queued' && it.waitUntil && Date.parse(it.waitUntil) > Date.now()) {
      return t('ytimport.batch.status.waitingQuota', { time: fmtWhen(Date.parse(it.waitUntil), i18n?.language) });
    }
    return t(`ytimport.batch.status.${it.status}`);
  };

  return (
    <section className="yt-batch-status" aria-live="polite">
      <div className="yt-batch-status__head">
        <span className="yt-batch-status__bar" aria-hidden="true" />
        <h3 className="yt-import__section">{t('ytimport.batch.statusTitle')}</h3>
        <span className="yt-batch-status__count num">{t('ytimport.batch.countOf', { done: doneCount, total: batch.items.length })}</span>
      </div>
      {stoppable && confirming && (
        <div className="yt-batch-status__confirm" role="alert">
          <p>{t(statusKey('stopConfirm'))}</p>
          <div className="yt-import__actions">
            <Button variant="primary" size={36} icon="stop_circle" loading={stopping} onClick={stop} disabled={stopping}>
              {t('ytimport.batch.stopYes')}
            </Button>
            <Button variant="secondary" size={36} onClick={() => setConfirming(false)} disabled={stopping}>
              {t('ytimport.batch.stopKeep')}
            </Button>
          </div>
        </div>
      )}
      {/* Everything happens on the server (import-batch.cjs), so say so: people
          otherwise keep the tab open for hours. */}
      {stoppable && (
        <p className="yt-batch-status__leave"><Icon name="check" size={16} /> {t(statusKey('canLeave'))}</p>
      )}
      {waitingForQuota && (
        <p className="yt-batch-status__quota">
          <Icon name="hourglass_top" size={16} />
          <span>{t('ytimport.batch.free.running')} <Link to={proPlansPath(user)}>{t('uploadLimits.goPro')}</Link></span>
        </p>
      )}
      <ul>
        {batch.items.map((it) => (
          <li key={it.sourceId} className={`yt-batch-status__item is-${it.status}`}>
            <span className="yt-batch-status__thumb v2-thumb r8">{it.thumbnail && <img src={it.thumbnail} alt="" />}</span>
            <div className="yt-batch-status__body">
              <span className="yt-import__title">{it.title}</span>
              <span className={cx('yt-batch-status__state', `is-${it.status}`)}>
                {STATE_ICON[it.status] && <Icon name={STATE_ICON[it.status]} size={14} className={RUNNING.has(it.status) && it.status !== 'queued' ? 'v2-spin' : ''} />}
                {label(it)}
                {it.isShort && <> · {t('ytimport.batch.short')}</>}
                {it.status === 'posted' && it.permlink && (
                  <> · <Link to={it.isShort ? `/shorts?v=${user}/${it.permlink}` : `/@${user}/${it.permlink}`}>{t('ytimport.viewPost')}</Link></>
                )}
              </span>
              {RUNNING.has(it.status) && it.status !== 'queued' && (
                <div className="v2-progress is-thin"><span className="is-cyan" style={{ width: `${it.progress}%` }} /></div>
              )}
              {it.error && (it.status === 'failed' || it.status === 'publish_failed') && <span className="yt-import__error">{limitText(it, t) || it.error}</span>}
            </div>
          </li>
        ))}
      </ul>
      {stoppable && !confirming && (
        <Button variant="danger" size={48} trailing="stop_circle" className="is-next yt-batch-status__stop" onClick={() => setConfirming(true)}>
          {t('ytimport.batch.stop')}
        </Button>
      )}
    </section>
  );
}
