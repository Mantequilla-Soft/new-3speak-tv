import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { hasDecided } from '../../lib/consent';
import { usePromptsActive } from '../../utils/welcomeGate';
import { offerToast, withdrawOffer } from '../../utils/offerToast';
import { ensureServerSession } from '../../hive-api/aioha';

// A wallet login (Keychain, HiveAuth, PeakVault, Ledger) that has no session on
// our API: logged in before the login itself signed one, or away for over 30 days
// (a session in use renews itself, server/index.cjs renewWalletSession).
// Without it the API vouches for nobody, so points, listening progress and
// notification choices cannot be saved as this account. Offered as a toast
// (owner 2026-12-08: only consent popups open by themselves); the click has the
// wallet sign one message (hive-api/aioha.js ensureServerSession). Butter Auth
// always has its session; a HiveSigner login gets one without asking.
// At most once a day per account, whether it was clicked or not.
export const SNOOZE_MS = 24 * 60 * 60 * 1000;
const ASKED_KEY = '3speak_session_offer_at';
const TOAST_ID = 'server-session';
// A moment after the page settles, so a login that is still finishing is not asked.
const FIRST_LOOK_MS = 4000;

const loadAsked = () => {
  try { return JSON.parse(localStorage.getItem(ASKED_KEY) || '{}') || {}; } catch { return {}; }
};
const askedAt = (user) => Number(loadAsked()[user]) || 0;
const markAsked = (user) => {
  try { localStorage.setItem(ASKED_KEY, JSON.stringify({ ...loadAsked(), [user]: Date.now() })); } catch { /* ignore */ }
};

export default function SessionOffer() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);
  const authenticated = useAppStore((s) => s.authenticated);
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const promptsActive = usePromptsActive('sessionOffer');
  const offeredRef = useRef(false);

  useEffect(() => {
    if (!authenticated || !user || incubationHandle || promptsActive || offeredRef.current) return undefined;
    let alive = true;
    let timer;
    const run = async () => {
      // Never on top of the cookie banner: wait until it is answered.
      if (!hasDecided()) { timer = setTimeout(run, 2500); return; }
      if (Date.now() - askedAt(user) < SNOOZE_MS) return;
      let has = true;
      try { has = await ensureServerSession(user); } catch { /* ask another time */ }
      if (!alive || has) return;
      offeredRef.current = true;
      markAsked(user);
      offerToast('Wallet', {
        id: TOAST_ID,
        title: t('auth.sessionOffer.title'),
        description: t('auth.sessionOffer.description'),
        icon: 'verified_user',
        label: t('auth.sessionOffer.button'),
        onOpen: async () => {
          try {
            if (!(await ensureServerSession(user, { interactive: true }))) return;
            // Vouches refused while there was no session may be asked for again now.
            const { forgetFailedVouch } = await import('../../lib/podcastProgress');
            forgetFailedVouch(user);
          } catch { /* the wallet was closed: the offer comes back tomorrow */ }
        },
      });
    };
    timer = setTimeout(run, FIRST_LOOK_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [authenticated, user, incubationHandle, promptsActive, t]);

  // Signed out or another account: the offer leaves the bell.
  useEffect(() => () => { withdrawOffer(TOAST_ID); offeredRef.current = false; }, [user]);

  return null;
}
