import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { useAppStore } from '../../lib/store';
import { useShareEarnOpen, fetchShareEarnPrefs, saveShareEarnPrefs } from '../../lib/shareBountyApi';
import { Button } from '../v2/ui';
import { cx } from '../v2/helpers';
import { Section, Row, Status } from '../SettingsModal/settingsParts';

/*
 * The two Settings cards that moved to the Earn page (/share-earn, owner
 * 2026-12-09): the referral link with what a referral earns, and the Share & earn
 * switch for the creator's own videos. Same cards, same saves.
 */

// Headed "Wallet", like the other Share & earn toasts (components/ShareBounty).
const toast = toastIn('Wallet');

// What a referral earns. Mirrors the checker's payout settings
// (AD_EARNER_REFERRAL_PCT / _DAYS and AD_REFERRAL_POOL_PCT in 3speakchecks);
// change them together.
const REFERRAL_BONUS_PCT = 10;
const REFERRAL_BONUS_MONTHS = 3;
const ADVERTISER_REFERRAL_PCT = 2;

/**
 * Share & earn on the creator's videos: anyone may put HBD on them so people earn
 * by sharing them (owner, 2026-12-01: on by default). Off, the checker sends a
 * transfer from anyone but the creator back. Pools already running stay; the
 * creator can end one from its funding sheet. Shown only while Share & earn is on.
 */
export function ShareEarnSection() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const open = useShareEarnOpen();
  const [acceptOthers, setAcceptOthers] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user || !open) return undefined;
    let alive = true;
    setLoading(true);
    fetchShareEarnPrefs(user)
      .then((r) => { if (alive) setAcceptOthers(r?.acceptOthers !== false); })
      .catch(() => { /* unreadable: show the default */ })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user, open]);

  if (!user || !open) return null;

  async function onToggle(next) {
    if (saving) return;
    const previous = acceptOthers;
    setAcceptOthers(next);
    setSaving(true);
    setError(null);
    try {
      const r = await saveShareEarnPrefs(user, next);
      setAcceptOthers(r?.acceptOthers !== false);
      toast.success(t('shareEarn.settings.saved'));
    } catch {
      setAcceptOthers(previous);
      setError(t('shareEarn.settings.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section heading="h2" title={t('shareEarn.title')}>
      <Row
        variant="well"
        title={t('shareEarn.settings.acceptOthers')}
        desc={t('shareEarn.settings.acceptOthersDesc')}
        checked={acceptOthers}
        onChange={onToggle}
        disabled={loading || saving}
      />
      <Status error={error}>{loading ? t('common.status.loading') : null}</Status>
    </Section>
  );
}

/**
 * The user's own `?ref=` link (utils/referral.js) with a copy button, and what a
 * referral earns. Only link and invite referrals are paid (the signup screens no
 * longer ask "who referred you?"), so this link is the way to be credited.
 */
export function ReferralSection() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  if (!user) return null;
  const link = `${window.location.origin}/?ref=${encodeURIComponent(user)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('settings.referrals.copied'));
    } catch {
      toast.error(t('settings.referrals.copyFailed'));
    }
  }

  // 38a: the link in a well with Copy, what a referral earns as three tiles,
  // and the fine print.
  return (
    <Section heading="h2" title={t('settings.referrals.title')}>
      <div className="settings-copy-well v2-well">
        <input
          id="settings-referral-link"
          type="text"
          readOnly
          value={link.replace(/^https?:\/\//, '')}
          aria-label={t('settings.referrals.linkLabel')}
          title={t('settings.referrals.shareTip')}
          onFocus={(e) => e.target.select()}
        />
        <Button variant="primary" size={36} onClick={copy}>
          {t('settings.referrals.copy')}
        </Button>
      </div>
      <ul className="settings-referral-tiles" aria-label={t('settings.referrals.earnTitle')}>
        {[
          { tone: 'accent', value: t('settings.referrals.bonusValue', { pct: REFERRAL_BONUS_PCT }), label: t('settings.referrals.bonusLabel') },
          { tone: 'cyan', value: t('settings.referrals.timeValue', { months: REFERRAL_BONUS_MONTHS }), label: t('settings.referrals.timeLabel') },
          { tone: 'accent', value: t('settings.referrals.adsValue', { pct: ADVERTISER_REFERRAL_PCT }), label: t('settings.referrals.adsLabel') },
        ].map(({ tone, value, label }) => (
          <li key={value + label} className={cx('settings-referral-tile', `is-${tone}`)}>
            <b className="settings-referral-tile-value">{value}</b>
            <span className="settings-referral-tile-label">{label}</span>
          </li>
        ))}
      </ul>
      <p className="settings-hint">{t('settings.referrals.earnOnTop')}</p>
    </Section>
  );
}
