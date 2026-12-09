import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../lib/store';
import { getHiveClient } from '../../utils/hiveNode';
import { getUserReputation } from '../../utils/reputation';
import { hasDecided } from '../../lib/consent';
import { usePromptsActive, setPromptActive } from '../../utils/welcomeGate';
import { isInactiveWitness, MAX_WITNESS_VOTES } from '../../utils/witnesses';
import { offerToast, withdrawOffer } from '../../utils/offerToast';
import { Button, Dialog } from '../v2/ui';
import { Icon } from '../v2/Icon';
import './WitnessVotePrompt.scss';

// Owner 2026-12-02: an established account (Hive rep above 60) whose witness
// votes are not all working (votes on inactive witnesses, or fewer than 30)
// is asked to check them on /witnesses.
export const MIN_REPUTATION = 60;
// After a close it waits 14 days per account, unless things got worse since:
// more votes on inactive witnesses, or more unused votes (owner 2026-12-02).
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
const ASKED_KEY = '3speak_witness_prompt_closed';
const TOAST_ID = 'witness-votes';

const loadAsked = () => {
  try { return JSON.parse(localStorage.getItem(ASKED_KEY) || '{}') || {}; } catch { return {}; }
};
/** { at, inactive, unused } of the last close. */
const lastAsked = (user) => {
  const v = loadAsked()[user];
  return v && typeof v === 'object' ? { at: Number(v.at) || 0, inactive: Number(v.inactive) || 0, unused: Number(v.unused) || 0 } : null;
};
const markAsked = (user, { inactive, unused }) => {
  try { localStorage.setItem(ASKED_KEY, JSON.stringify({ ...loadAsked(), [user]: { at: Date.now(), inactive, unused } })); } catch { /* ignore */ }
};
/** Ask now? Never asked, the 14 days are over, or more is off than at the last close. */
export function shouldAsk(last, found, now = Date.now()) {
  if (!found) return false;
  if (!last || now - last.at >= SNOOZE_MS) return true;
  return found.inactive > last.inactive || found.unused > last.unused;
}

/**
 * What is not working in this account's witness votes, or null when nothing is
 * (or it uses a proxy, so its own votes do not count anyway). The witness lookup
 * only runs when all 30 votes are used: with fewer, there is already a reason.
 */
export async function checkWitnessVotes(user) {
  const client = getHiveClient();
  const [account] = await client.call('condenser_api', 'get_accounts', [[user]]);
  if (!account || account.proxy) return null;
  const votes = account.witness_votes || [];
  const unused = Math.max(0, MAX_WITNESS_VOTES - votes.length);
  let inactive = 0;
  if (votes.length) {
    const [dgp, found] = await Promise.all([
      client.call('condenser_api', 'get_dynamic_global_properties', []),
      client.call('database_api', 'find_witnesses', { owners: votes }),
    ]);
    const byOwner = new Map((found?.witnesses || []).map((w) => [w.owner, w]));
    inactive = votes.filter((v) => isInactiveWitness(byOwner.get(v), dgp.head_block_number)).length;
  }
  return unused || inactive ? { used: votes.length, unused, inactive } : null;
}

/** What is off, in the words of the popup: the toast's and the bell's line. */
export function witnessTeaser(found, t) {
  return [
    found.inactive > 0 && t('witnesses.prompt.inactive', { count: found.inactive }),
    found.unused > 0 && t('witnesses.prompt.unused', { used: found.used, max: MAX_WITNESS_VOTES }),
  ].filter(Boolean).join(' ');
}

export default function WitnessVotePrompt() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAppStore((s) => s.user);
  const authenticated = useAppStore((s) => s.authenticated);
  const incubationHandle = useAppStore((s) => s.incubationHandle);
  const promptsActive = usePromptsActive('witnessVotes');
  const [status, setStatus] = useState(null);
  const offeredRef = useRef(false);
  // Not while they are on the witness page already.
  const onWitnesses = String(pathname || '').toLowerCase().startsWith('/witnesses');

  useEffect(() => {
    if (!authenticated || !user || incubationHandle || onWitnesses || promptsActive || status || offeredRef.current) return undefined;
    let alive = true;
    let timer;
    const run = async () => {
      // Never on top of the cookie banner: wait until it is answered.
      if (!hasDecided()) { timer = setTimeout(run, 2500); return; }
      try {
        const rep = await getUserReputation(user);
        if (!alive || !(rep > MIN_REPUTATION)) return;
        const found = await checkWitnessVotes(user);
        if (!alive || !shouldAsk(lastAsked(user), found)) return;
        // Offered as a toast (owner 2026-12-08), the popup opens on a click.
        // A toast gone unclicked counts as a close: the 14 days start.
        offeredRef.current = true;
        offerToast('Vote', {
          id: TOAST_ID,
          title: t('witnesses.prompt.title'),
          description: witnessTeaser(found, t),
          icon: 'how_to_vote',
          label: t('common.actions.view'),
          onOpen: () => { setPromptActive('witnessVotes', true); setStatus(found); },
          onGone: () => markAsked(user, found),
        });
      } catch { /* node trouble: ask another time */ }
    };
    timer = setTimeout(run, 2500);
    return () => { alive = false; clearTimeout(timer); };
  }, [authenticated, user, incubationHandle, onWitnesses, promptsActive, status, t]);

  useEffect(() => () => setPromptActive('witnessVotes', false), []);
  // Signed out or another account: the offer leaves the bell.
  useEffect(() => () => { withdrawOffer(TOAST_ID); offeredRef.current = false; }, [user]);

  if (!status) return null;

  const close = () => {
    markAsked(user, status);
    setStatus(null);
    setPromptActive('witnessVotes', false);
  };
  const check = () => {
    close();
    navigate(`/witnesses?tab=${status.inactive ? 'inactive' : 'active'}`);
  };

  return (
    <Dialog
      open
      onClose={close}
      title={t('witnesses.prompt.title')}
      closeLabel={t('common.actions.close')}
      width={480}
      tone="cyan"
      // Closed only on purpose: a button, the X or Escape, never a click beside it.
      backdropClose={false}
      className="witness-prompt"
      footer={(
        <>
          <Button variant="secondary" size={44} onClick={close}>{t('witnesses.prompt.later')}</Button>
          <Button variant="cyan" size={44} icon="how_to_vote" className="witness-prompt__main" onClick={check}>
            {t('witnesses.prompt.check')}
          </Button>
        </>
      )}
    >
      <ul className="witness-prompt__status">
        {status.inactive > 0 && (
          <li><Icon name="person_remove" size={18} />{t('witnesses.prompt.inactive', { count: status.inactive })}</li>
        )}
        {status.unused > 0 && (
          <li><Icon name="how_to_vote" size={18} />{t('witnesses.prompt.unused', { used: status.used, max: MAX_WITNESS_VOTES })}</li>
        )}
      </ul>
      <p className="witness-prompt__lede">{t('witnesses.prompt.what')}</p>
      <p className="witness-prompt__lede">{t('witnesses.prompt.why')}</p>
      <p className="witness-prompt__count">{t('witnesses.prompt.everyVote')}</p>
    </Dialog>
  );
}
