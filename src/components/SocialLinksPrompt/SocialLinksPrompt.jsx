import { lazy, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { getLinks } from '../../utils/socialVerifier';
import { usePromptsActive, setPromptActive } from '../../utils/welcomeGate';
import MountWhenOpened from '../common/LazyMount';
import { offerToast, withdrawOffer } from '../../utils/offerToast';
import { Button, Dialog } from '../v2/ui';
import { Icon } from '../v2/Icon';
import './SocialLinksPrompt.scss';

const ProfileEditModal = lazy(() => import('../WelcomePrompt/ProfileEditModal'));

// Per-account "already asked" flag (browser storage): the prompt shows once,
// however it was closed (owner 2026-11-17).
const PROMPTED_KEY = '3speak_social_links_prompted';
const TOAST_ID = 'social-links';
const loadPrompted = () => {
  try { return JSON.parse(localStorage.getItem(PROMPTED_KEY) || '[]'); } catch { return []; }
};
const wasPrompted = (username) => loadPrompted().includes(username);
const markPrompted = (username) => {
  try {
    const set = new Set(loadPrompted());
    set.add(username);
    localStorage.setItem(PROMPTED_KEY, JSON.stringify([...set]));
  } catch { /* ignore storage errors */ }
};

/**
 * One-time nudge for a Hive account with no linked social profiles: link
 * YouTube and the others and import from them. "Link profiles" opens Edit
 * profile at Links & payouts, where the linking is. Warm-up accounts are not asked.
 * Offered as a toast first (owner 2026-12-08, utils/offerToast): a click opens
 * the popup; the toast going away unclicked counts as asked.
 * Mounted once at the app root, after the other prompts (utils/welcomeGate).
 */
export default function SocialLinksPrompt() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const authenticated = useAppStore((s) => s.authenticated);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const promptsActive = usePromptsActive('socialLinks');
  const offeredRef = useRef(false);

  useEffect(() => {
    if (!authenticated || !user || incubationHandle || wasPrompted(user) || offeredRef.current) return undefined;
    if (promptsActive) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      // A link still being verified counts: they have found the place.
      const links = await getLinks(user, { includePending: true }).catch(() => null);
      if (!alive) return;
      if (links == null) return;     // checker unreachable: ask next session
      if (links.length > 0) { markPrompted(user); return; }
      offeredRef.current = true;
      offerToast('Profile', {
        id: TOAST_ID,
        title: t('app.socialLinks.title'),
        description: t('app.socialLinks.body'),
        icon: 'link',
        label: t('common.actions.view'),
        onOpen: () => { setPromptActive('socialLinks', true); setOpen(true); },
        onGone: () => markPrompted(user),
      });
    }, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, [authenticated, user, incubationHandle, promptsActive, t]);

  useEffect(() => () => setPromptActive('socialLinks', false), []);
  // Signed out or another account: the offer leaves the bell.
  useEffect(() => () => { withdrawOffer(TOAST_ID); offeredRef.current = false; }, [user]);

  const close = () => {
    markPrompted(user);
    setOpen(false);
    setPromptActive('socialLinks', false);
  };

  // The slot stays claimed while Edit profile is up, so no other prompt opens on it.
  const linkProfiles = () => {
    markPrompted(user);
    setOpen(false);
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    setSettingsOpen(false);
    setPromptActive('socialLinks', false);
  };

  return (
    <>
      {open && (
        <Dialog
          open
          onClose={close}
          title={t('app.socialLinks.title')}
          closeLabel={t('common.actions.close')}
          width={460}
          tone="cyan"
          className="social-links-prompt"
          footer={(
            <>
              <Button variant="secondary" size={44} onClick={close}>
                {t('common.actions.close')}
              </Button>
              <Button variant="cyan" size={44} icon="link" className="social-links-prompt__main" onClick={linkProfiles}>
                {t('app.socialLinks.link')}
              </Button>
            </>
          )}
        >
          <div className="social-links-prompt__icons" aria-hidden="true">
            <span><Icon name="smart_display" size={22} /></span>
            <span><Icon name="podcasts" size={22} /></span>
            <span><Icon name="music_note" size={22} /></span>
          </div>
          <p className="social-links-prompt__lede">{t('app.socialLinks.body')}</p>
          <p className="v2-meta-sm">{t('app.socialLinks.noteEditProfile')}</p>
        </Dialog>
      )}
      <MountWhenOpened when={settingsOpen} name="edit profile">
        <ProfileEditModal open={settingsOpen} username={user} section="links" onClose={closeSettings} />
      </MountWhenOpened>
    </>
  );
}
