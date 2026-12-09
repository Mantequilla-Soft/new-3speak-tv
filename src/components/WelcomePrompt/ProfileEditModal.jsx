import { lazy, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { LazyBoundary } from '../common/LazyMount';
import { fetchProfile } from '../../utils/profileMeta';
import { reconcileAvatarOverride } from '../../utils/avatarCache';
import ProfileFields, { useProfileEditor } from './ProfileFields';
import { Button, Dialog, Segmented } from '../v2/ui';
import './WelcomePrompt.scss';

// Links & payouts (linked profiles, support links, Lightning): their own module,
// loaded with the dialog's first open on the owner's own profile.
const LinksPayoutsSection = lazy(() => import('../LinksPayouts/LinksPayouts'));

/**
 * "Edit" on your own profile page: the same picture / name / bio / location
 * form the welcome flow uses, on its own. Controlled by the caller.
 *
 * `onSaved` fires after a successful broadcast so the page can refresh whatever
 * it renders from the profile.
 *
 * For the signed-in account's own Hive profile, the dialog is tabbed: Profile
 * (this form, Save changes), then the parts of Links & payouts
 * (components/LinksPayouts): Linked profiles, Support links, Lightning. Those
 * save on their own, so their tabs only offer Close. `section="links"` opens it
 * on Linked profiles (the profile's "+" tile, /profile?edit=links).
 */
const LINK_TABS = ['social', 'support-links', 'lightning'];
export default function ProfileEditModal({
  open, username, onClose, onSaved,
  // Where the profile comes from and goes to. Both default to Hive; an
  // incubating user has no Hive account, so they pass their own pair and get
  // the same form rather than a second one built to drift from this.
  loadProfile = null,
  onSave = null,
  fineprint = null,
  section = null,
}) {
  const { t } = useTranslation();
  const me = useAppStore((s) => s.user);
  // Hive profiles only (an incubating account passes its own loadProfile), and
  // only the owner's: every part of it writes to the signed-in account.
  const showLinks = !loadProfile && !!username && !!me && me.toLowerCase() === String(username).toLowerCase();
  const { form, seed, setField, pickImage, uploading, saving, save } = useProfileEditor(username, { onSave });
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState(section === 'links' ? 'social' : 'profile');
  // Each open starts on the tab it was asked for.
  useEffect(() => {
    if (open) setTab(section === 'links' ? 'social' : 'profile');
  }, [open, section]);
  const onLinksTab = showLinks && LINK_TABS.includes(tab);

  // Load the current profile every time it opens, so the form always reflects
  // what is on chain right now rather than a stale copy from a previous open.
  useEffect(() => {
    if (!open) return undefined;
    if (!loadProfile && !username) return undefined;
    let alive = true;
    setLoading(true);
    (async () => {
      const profile = loadProfile ? await loadProfile() : await fetchProfile(username);
      if (!alive) return;
      if (profile) {
        // Only meaningful for the Hive path: the override is keyed by account
        // name, and there is no account here otherwise.
        if (!loadProfile) reconcileAvatarOverride(username, profile.profile_image);
        seed(profile);
      }
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [open, username, seed, loadProfile]);

  if (!open) return null;

  const submit = async () => {
    const ok = await save(t('app.profileEdit.updated'));
    if (ok) {
      if (onSaved) onSaved(form);
      if (onClose) onClose();
    }
  };

  // The shared v2 dialog: Escape, the X and a click outside all close it,
  // except while a save is on its way.
  return (
    <Dialog
      open
      onClose={onClose}
      dismissible={!saving && !!onClose}
      title={t('app.profileEdit.title')}
      sub={t('app.profileEdit.subtitle')}
      closeLabel={t('common.actions.close')}
      width={560}
      className="welcome-modal profile-edit-modal"
      footer={onLinksTab ? (
        <Button variant="secondary" className="welcome-skip" onClick={() => onClose && onClose()}>
          {t('common.actions.close')}
        </Button>
      ) : (
        <>
          <Button variant="secondary" className="welcome-skip" onClick={() => onClose && onClose()} disabled={saving}>
            {t('common.actions.cancel')}
          </Button>
          <Button
            variant="primary"
            className="welcome-primary"
            onClick={submit}
            disabled={saving || uploading || loading}
            loading={saving}
          >
            {saving ? t('common.actions.saving') : t('app.profileEdit.saveChanges')}
          </Button>
        </>
      )}
    >
      {showLinks && (
        <Segmented
          className="profile-edit-tabs"
          scroll
          label={t('app.profileEdit.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'profile', label: t('app.profileEdit.tabs.profile') },
            { value: 'social', label: t('app.profileEdit.tabs.linked') },
            { value: 'support-links', label: t('settings.supportLinks.title') },
            { value: 'lightning', label: t('settings.lightning.title') },
          ]}
        />
      )}

      {onLinksTab ? (
        <LazyBoundary name="links & payouts">
          <LinksPayoutsSection part={tab} onNavigate={onClose} />
        </LazyBoundary>
      ) : (
        <>
          {loading ? (
            <p className="welcome-loading">{t('app.profileEdit.loading')}</p>
          ) : (
            <ProfileFields
              username={username}
              form={form}
              setField={setField}
              pickImage={pickImage}
              uploading={uploading}
              saving={saving}
            />
          )}
          <p className="welcome-fineprint">{fineprint ?? t('app.profileEdit.fineprint')}</p>
        </>
      )}
    </Dialog>
  );
}
