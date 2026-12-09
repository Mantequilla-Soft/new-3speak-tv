import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { useAppStore } from '../../lib/store';
import { LIGHTNING_ADDRESS_RE, checkLightningAddress, readOwnLightningAddress, saveOwnLightningAddress } from '../../lib/lightningTip';
import { parseSupportLink, readSupportLinks, saveSupportLinks, SUPPORT_LINK_MAX, SUPPORT_SITE_NAMES } from '../../lib/supportLinks';
import AddSocialLink_modal from '../modal/AddSocialLink_modal';
import { Button, Icon, IconButton } from '../v2/ui';
import { cx } from '../v2/helpers';
import { Section, Status } from '../SettingsModal/settingsParts';
import './LinksPayouts.scss';

// Every toast from this module is headed "Profile"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Profile');

/*
 * Links & payouts (owner 2026-12-09): everything a creator links to their
 * channel, in ONE place inside Edit profile. The linked profiles (what the "+"
 * tile on the profile adds), the pages people can support them on, and where
 * Lightning tips go. They used to sit in Settings > Connections. Each part is
 * saved on its own, as before; none of it waits for Edit profile's Save.
 * The signed-in account's own only: every part reads and writes `user`.
 */

/**
 * "Other ways to support you": the creator's pages on payment sites, shown in
 * their tip window (lib/supportLinks.js). Every add or remove is saved to the
 * Hive account right away.
 */
export function SupportLinksSection() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  // null = loading; 'unavailable' = no Hive account
  const [links, setLinks] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    setLinks(null);
    readSupportLinks(user)
      .then((l) => { if (alive) setLinks(l); })
      .catch(() => { if (alive) setLinks('unavailable'); });
    return () => { alive = false; };
  }, [user]);

  if (!user || links === 'unavailable') return null;

  async function save(nextLinks) {
    setBusy(true);
    setError(null);
    try {
      await saveSupportLinks(user, nextLinks.map((l) => l.url));
      setLinks(nextLinks);
      toast.success(t('settings.supportLinks.saved'));
      return true;
    } catch (err) {
      setError(t('settings.lightning.saveFailed'));
      console.warn('[links] support links not saved:', err?.message || err);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (busy || !Array.isArray(links)) return;
    const parsed = parseSupportLink(draft);
    if (!parsed) { setError(t('settings.supportLinks.badLink')); return; }
    if (links.some((l) => l.url === parsed.url)) { setError(t('settings.supportLinks.duplicate')); return; }
    if (links.length >= SUPPORT_LINK_MAX) { setError(t('settings.supportLinks.max', { max: SUPPORT_LINK_MAX })); return; }
    if (await save([...links, parsed])) setDraft('');
  }

  const loading = links === null;
  return (
    <Section tone="cyan" title={t('settings.supportLinks.title')}>
      <p className="settings-note">
        {t('settings.supportLinks.desc', { sites: SUPPORT_SITE_NAMES.join(', ') })}
      </p>
      {Array.isArray(links) && links.length > 0 && (
        <ul className="settings-support-links">
          {links.map((l) => (
            <li key={l.url} className="v2-well">
              <Icon name={SUPPORT_SITE_ICON[l.site.id] || 'link'} size={20} className="settings-support-icon" />
              <b className="settings-support-site">{l.site.label}</b>
              <a className="settings-support-url" href={l.url} target="_blank" rel="noopener noreferrer">{l.url.replace(/^https:\/\//, '')}</a>
              <IconButton
                icon="close"
                size={32}
                variant="ghost"
                round
                onClick={() => save(links.filter((x) => x.url !== l.url))}
                disabled={busy}
                label={t('settings.supportLinks.remove', { site: l.site.label })}
              />
            </li>
          ))}
        </ul>
      )}
      {(loading || links.length < SUPPORT_LINK_MAX) && (
        <form className="settings-inline-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <div className="settings-inline-form-row">
            <input
              className={cx('v2-input', error && 'is-error')}
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label={t('settings.supportLinks.title')}
              aria-invalid={!!error}
              placeholder={t('settings.supportLinks.placeholder')}
              value={draft}
              onChange={(e) => { setDraft(e.target.value); setError(null); }}
              disabled={busy || loading}
            />
            <Button type="submit" variant="secondary" size={40} icon="add" disabled={busy || loading || !draft.trim()}>
              {busy ? t('common.actions.saving') : t('settings.supportLinks.add')}
            </Button>
          </div>
        </form>
      )}
      {error && <Status error={error} />}
      <p className="settings-hint">{t('settings.supportLinks.publicNote')}</p>
    </Section>
  );
}

// Material Symbols for the payment sites (lib/supportLinks.js); `link` otherwise.
const SUPPORT_SITE_ICON = {
  kofi: 'local_cafe',
  buymeacoffee: 'coffee',
  patreon: 'favorite',
  paypal: 'payments',
  github: 'code',
  liberapay: 'volunteer_activism',
  opencollective: 'groups',
};

/**
 * Where sats tipped over Lightning go. Default: the creator's v4v.app address,
 * which pays out on Hive. Or a Lightning address of their own, kept in their
 * posting_json_metadata (`3speak.lightning.address`), so any app can read it and
 * our API sends tippers' invoices there (server/lightning-tip.cjs).
 */
export function LightningReceiveSection() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  // null = loading, '' = v4v.app, else the saved address; 'unavailable' = no Hive account
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    setSaved(null);
    readOwnLightningAddress(user)
      .then((a) => { if (alive) { setSaved(a); setDraft(a); } })
      .catch(() => { if (alive) setSaved('unavailable'); });
    return () => { alive = false; };
  }, [user]);

  if (!user || saved === 'unavailable') return null;

  const next = draft.trim().toLowerCase();
  const changed = saved !== null && next !== saved;

  async function save(address) {
    if (busy) return;
    setError(null);
    if (address && !LIGHTNING_ADDRESS_RE.test(address)) {
      setError(t('settings.lightning.badAddress'));
      return;
    }
    setBusy(true);
    try {
      if (address) {
        try { await checkLightningAddress(address); } catch {
          setError(t('settings.lightning.unreachable'));
          return;
        }
      }
      await saveOwnLightningAddress(user, address);
      setSaved(address);
      setDraft(address);
      toast.success(address ? t('settings.lightning.savedOwn') : t('settings.lightning.savedV4v'));
    } catch (err) {
      setError(t('settings.lightning.saveFailed'));
      console.warn('[links] lightning address not saved:', err?.message || err);
    } finally {
      setBusy(false);
    }
  }

  // 38c / 31e: the address in a well with its label inside, outlined in accent
  // when it is wrong and in cyan while it is the saved own address; under it
  // either why it was refused or where tips go now.
  return (
    <Section title={t('settings.lightning.title')}>
      <p className="settings-note">{saved ? t('settings.lightning.ownDesc') : t('settings.lightning.v4vDesc')}</p>
      <form
        className="settings-inline-form"
        onSubmit={(e) => { e.preventDefault(); if (changed) save(next); }}
      >
        <label className={cx('settings-addr', error && 'is-error', saved && !changed && !error && 'is-ok')} htmlFor="settings-ln-address">
          <span className="settings-addr-label">{t('settings.lightning.inputLabel')}</span>
          <input
            id="settings-ln-address"
            className="settings-addr-input"
            type="text"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-label={t('settings.lightning.inputLabel')}
            aria-invalid={!!error}
            placeholder={t('settings.lightning.placeholder')}
            value={draft}
            onChange={(e) => { setDraft(e.target.value); setError(null); }}
            disabled={busy || saved === null}
          />
        </label>
        {error ? <Status error={error} /> : (
          <p className="settings-ok-line">
            <Icon name={saved === null ? 'progress_activity' : 'check_circle'} size={18} className={cx(saved === null && 'v2-spin')} />
            <span className="settings-ln-where">
              {saved === null ? t('settings.lightning.checking')
                : saved ? t('settings.lightning.toOwn', { address: saved })
                : t('settings.lightning.toV4v', { account: user })}
            </span>
          </p>
        )}
        <Button type="submit" variant="primary" size={44} block className="is-next" trailing={busy ? null : 'check'} disabled={busy || !changed} loading={busy}>
          {busy ? t('common.actions.saving') : t('common.actions.save')}
        </Button>
      </form>
      <p className="settings-hint">{t('settings.lightning.publicNote')} {t('settings.lightning.supportersNote')}</p>
      {saved && (
        <Button variant="secondary" size={44} block trailing="swap_horiz" className="is-next" onClick={() => save('')} disabled={busy}>
          {t('settings.lightning.useV4v')}
        </Button>
      )}
    </Section>
  );
}

/**
 * The section in Edit profile. `onNavigate`: a row's link leaves for another
 * page (the dialog closes itself). `scrollIntoView`: opened for the links (the
 * profile's "+" tile), so they come into view.
 */
export default function LinksPayoutsSection({ onNavigate, scrollIntoView = false, part = null }) {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const ref = useRef(null);
  useEffect(() => {
    if (scrollIntoView) ref.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [scrollIntoView]);
  if (!user) return null;
  // One part on its own: a tab of Edit profile (components/WelcomePrompt/ProfileEditModal).
  if (part === 'social') return <AddSocialLink_modal isOpen inline hiveUsername={user} onClose={() => {}} onNavigate={onNavigate} />;
  if (part === 'support-links') return <SupportLinksSection />;
  if (part === 'lightning') return <LightningReceiveSection />;
  return (
    <div className="links-payouts" ref={ref} id="links-payouts">
      <h3 className="links-payouts__title">{t('app.profileEdit.linksTitle')}</h3>
      <p className="links-payouts__note">{t('app.profileEdit.linksNote')}</p>
      <AddSocialLink_modal isOpen inline hiveUsername={user} onClose={() => {}} onNavigate={onNavigate} />
      <SupportLinksSection />
      <LightningReceiveSection />
    </div>
  );
}
