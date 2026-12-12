/**
 * GDPR data-subject request form: "send me my data" (Art. 15) and "delete my
 * account data" (Art. 17), living in Settings → About / Contact.
 *
 * The explainer is the point of this component, not the form. It has to be honest
 * about the one thing a blockchain front-end cannot do: your posts, comments,
 * votes and reshares live on Hive, signed and broadcast by YOUR keys to a public,
 * immutable ledger. We can delete our copy. Nobody can delete the chain. Promising
 * otherwise with a delete button that quietly does nothing would be worse than
 * having no button at all.
 */
import { useEffect, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { toastIn } from '../../utils/toast';
import { CHECKER_URL } from '../../utils/config';
import { pointsAuthHeaders } from '../../utils/pointsApi';
import { useAppStore } from '../../lib/store';
import { Banner, Button, Checkbox, ChoiceCard, Icon } from '../v2/ui';
import './DataRequestForm.scss';

// Every toast from this module is headed "Settings"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Settings');

export default function DataRequestForm() {
  const { t } = useTranslation();
  const user = useAppStore((s) => s.user);

  const [type, setType] = useState('export');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);
  const [scope, setScope] = useState([]);

  // The request is always for the logged-in account — no free-text username field.
  // A request is tied to who you're signed in as, which stops anyone filing a
  // deletion/export against an account that isn't theirs.
  const username = user || '';

  // The scope list is served by the same module that fulfils the requests, so what
  // the user is promised here cannot drift from what the script actually touches.
  useEffect(() => {
    let alive = true;
    fetch(`${CHECKER_URL}/gdpr-request/scope`)
      .then((r) => r.json())
      .then((d) => { if (alive && d?.success) setScope(d.scope || []); })
      .catch(() => { /* explainer below covers it; the list is a nicety */ });
    return () => { alive = false; };
  }, []);

  const isDelete = type === 'delete';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username) { toast.error(t('common.status.loginRequired')); return; }
    if (!contact.trim()) { toast.error(t('settings.dataRequest.emailRequired')); return; }
    if (isDelete && !confirmed) { toast.error(t('settings.dataRequest.confirmRequired')); return; }

    setSubmitting(true);
    try {
      // The session vouch proves the request comes from the account it names; the
      // checker keeps a request without one as unproven and never fulfils it as is.
      const proof = await pointsAuthHeaders(username.trim(), { signIn: true }).catch(() => null);
      const res = await fetch(`${CHECKER_URL}/gdpr-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(proof || {}) },
        body: JSON.stringify({ username: username.trim(), type, contact: contact.trim(), message: message.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || t('settings.dataRequest.requestFailed', { status: res.status }));

      setDone(data);
      toast.success(isDelete ? t('settings.dataRequest.deletionReceived') : t('settings.dataRequest.dataReceived'));
    } catch (err) {
      toast.error(err.message || t('settings.dataRequest.sendFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    // 38c: the success card with the reference to keep (Settings tints the card)
    return (
      <div className="drf-done">
        <span className="drf-done-icon"><Icon name="mark_email_read" size={28} /></span>
        <h4>{t('settings.dataRequest.doneTitle')}</h4>
        <p>
          <Trans i18nKey="settings.dataRequest.doneBody" values={{ ref: done.ref, contact, dueBy: done.dueBy }} components={{ b: <strong /> }} />
        </p>
        <p className="drf-muted">
          {t('settings.dataRequest.keepRef')}
        </p>
      </div>
    );
  }

  // Login-gated: a data request is always about the signed-in account, so there's
  // nothing to fill in until you're logged in.
  if (!username) {
    return (
      <Banner tone="neutral" icon="lock" className="drf-signin">
        {t('settings.dataRequest.signIn')}
      </Banner>
    );
  }

  // 19j: what this is, the two requests as tiles, the address to reply to and an
  // optional note, then one inverse button at the bottom.
  return (
    <form className="drf" onSubmit={handleSubmit}>
      <p className="drf-intro">{t('settings.dataRequest.intro')}</p>
      <div className="drf-account">
        <Trans i18nKey="settings.dataRequest.requestFor" values={{ username }} components={{ b: <strong /> }} />
      </div>

      <div className="drf-choice" role="radiogroup" aria-label={t('settings.dataRequest.typeAria')}>
        <ChoiceCard
          icon={<Icon name="download" size={28} className="v2-choice__icon" />}
          tone="cyan"
          selected={!isDelete}
          onClick={() => setType('export')}
          title={t('settings.dataRequest.getData')}
          className="drf-tile"
        />
        <ChoiceCard
          icon={<Icon name="delete_forever" size={28} className="v2-choice__icon" />}
          selected={isDelete}
          onClick={() => setType('delete')}
          title={t('settings.dataRequest.deleteData')}
          className="drf-tile is-delete"
        />
      </div>

      <details className="drf-scope">
        <summary>
          {isDelete
            ? t('settings.dataRequest.ledeDelete')
            : t('settings.dataRequest.ledeExport')}
        </summary>
        {scope.length > 0 && (
          <div className="v2-well">
            <span className="v2-eyebrow">{t('settings.dataRequest.covers')}</span>
            <ul>
              {scope.map((s) => (
                <li key={s.key}>
                  <strong>{s.label}</strong>: {s.detail}
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>

      {/* The honest part. A front-end to a public ledger cannot unpublish from it,
          and users are entitled to know that BEFORE they ask us to try. */}
      {isDelete && (
        <div className="drf-warning v2-banner is-warn" role="note">
          <Icon name="warning" size={18} className="v2-banner__icon" />
          <div className="v2-banner__body">
            <b className="drf-warning-title">{t('settings.dataRequest.cannotTitle')}</b>
            <p>
              <Trans i18nKey="settings.dataRequest.cannotBody" components={{ b: <strong /> }} />
            </p>
            <p>{t('settings.dataRequest.cannotDelete')}</p>
          </div>
        </div>
      )}

      <input
        id="drf-contact"
        className="drf-input"
        type="email"
        value={contact}
        onChange={(e) => setContact(e.target.value)}
        placeholder={t('settings.dataRequest.emailLabel')}
        aria-label={t('settings.dataRequest.emailLabel')}
        autoComplete="email"
      />

      <textarea
        id="drf-msg"
        className="drf-input is-area"
        rows={3}
        maxLength={2000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={t('settings.dataRequest.messageLabel')}
        aria-label={t('settings.dataRequest.messageLabel')}
      />

      {isDelete && (
        <Checkbox
          className="drf-check"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          label={t('settings.dataRequest.confirmLabel')}
        />
      )}

      <Button
        type="submit"
        variant={isDelete ? 'danger' : 'inverse'}
        size={48}
        block
        trailing={isDelete ? 'delete_forever' : 'send'}
        loading={submitting}
        disabled={submitting || (isDelete && !confirmed)}
        className="drf-submit is-next"
      >
        {submitting ? t('settings.dataRequest.sending') : isDelete ? t('settings.dataRequest.requestDeletion') : t('settings.dataRequest.requestData')}
      </Button>

      <p className="drf-foot">
        <Trans i18nKey="settings.dataRequest.foot" components={{ mail: <a href="mailto:privacy@3speak.tv" /> }} />
      </p>
    </form>
  );
}
