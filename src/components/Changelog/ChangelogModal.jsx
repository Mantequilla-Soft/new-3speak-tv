import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../v2/ui';
import { Icon } from '../v2/Icon';
import { useAppStore } from '../../lib/store';
import { APP_VERSION } from '../../version';
import { changelogSince, groupChangelog } from '../../changelog';
import { markVersionSeen } from '../../utils/appVersion';
import { setPromptActive } from '../../utils/welcomeGate';
import { formatDaysAgo } from '../../i18n';
import { offerToast, withdrawOffer } from '../../utils/offerToast';
import logo from '../../assets/image/3S_logo.svg';
import logoDark from '../../assets/image/3S_logodark.png';
import './ChangelogModal.scss';

// "What's new" is a toast first (owner 2026-12-08, utils/offerToast): information
// never takes the screen on its own. Clicking the toast opens the notes; closing
// it, or letting it run out, counts as seen just like closing the notes.
const TOAST_ID = 'whats-new';
const TEASER_AREAS = 3;

/** "v2.0.258 · Shorts · Watch page · Chat +2": the version and the areas that changed. */
function changelogTeaser(from, t) {
  const areas = groupChangelog(changelogSince(from)).map((g) => t(`app.changelog.categories.${g.category}`));
  const more = areas.length > TEASER_AREAS ? ` +${areas.length - TEASER_AREAS}` : '';
  return [`v${APP_VERSION}`, ...areas.slice(0, TEASER_AREAS)].join(' · ') + more;
}

// Short, friendly relative date e.g. "2 weeks ago", in the reader's language.
const timeAgo = formatDaysAgo;

// One icon per category (src/changelog.js CHANGELOG_CATEGORIES).
const CATEGORY_ICONS = {
  home: 'home', watch: 'smart_display', comments: 'chat_bubble', shorts: 'smartphone', stories: 'auto_stories',
  editor: 'content_cut', upload: 'upload', audio: 'graphic_eq', podcasts: 'podcasts', live: 'live_tv',
  profile: 'person', groups: 'groups', playlists: 'playlist_play', tips: 'volunteer_activism', ads: 'campaign',
  chat: 'forum', notifications: 'notifications', leaderboard: 'leaderboard', sharing: 'share', account: 'login',
  settings: 'settings', general: 'auto_awesome',
};

// Few updates: every group open. Many (someone back after weeks): only the group
// with the newest change, the rest are headers with a count to open.
const OPEN_ALL_UP_TO = 6;
const initiallyOpen = (groups, total) => new Set(
  groups.length === 1 || total <= OPEN_ALL_UP_TO ? groups.map((g) => g.category) : groups.slice(0, 1).map((g) => g.category),
);

// Routes that must never be interrupted by "what's new". /advertise is a landing
// page we send people to from outside 3Speak, and a changelog for an app they have
// not used yet is the worst possible first thing to put in front of them.
const SILENT_ROUTES = ['/advertise'];
const isSilentRoute = (pathname) => {
  const p = String(pathname || '').toLowerCase();
  return SILENT_ROUTES.some((r) => p === r || p.startsWith(`${r}/`));
};

export default function ChangelogModal() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const silenced = isSilentRoute(pathname);
  const appUpdatedFrom = useAppStore((s) => s.appUpdatedFrom);
  const setAppUpdatedFrom = useAppStore((s) => s.setAppUpdatedFrom);
  const theme = useAppStore((s) => s.theme);
  const [open, setOpen] = useState(false);
  // The version the notes start from. Kept here because `appUpdatedFrom` is
  // cleared once the toast is gone, while the notes may still be open.
  const [from, setFrom] = useState(null);
  const offeredRef = useRef(false);
  // Which category groups are open (null until the popup first renders its groups).
  const [openGroups, setOpenGroups] = useState(null);

  // Write the version only AFTER the toast or the notes were on screen.
  const finish = useCallback(() => {
    markVersionSeen();
    setAppUpdatedFrom(null);
  }, [setAppUpdatedFrom]);

  useEffect(() => {
    // Held, not spent, on a silent route: `appUpdatedFrom` is left alone, so the
    // toast still appears the moment they leave it.
    if (silenced || !appUpdatedFrom || offeredRef.current) return;
    // Version bumped without a changelog entry for it: nothing to show, just advance.
    if (changelogSince(appUpdatedFrom).length === 0) {
      finish();
      return;
    }
    offeredRef.current = true;
    const since = appUpdatedFrom;
    offerToast('3Speak', {
      id: TOAST_ID,
      title: t('app.changelog.title'),
      // A taste of what is inside: the areas that changed, newest first.
      description: changelogTeaser(appUpdatedFrom, t),
      icon: 'auto_awesome',
      label: t('common.actions.view'),
      onOpen: () => { setFrom(since); setOpen(true); },
      onGone: finish,
    });
  }, [appUpdatedFrom, silenced, finish, t]);

  useEffect(() => () => withdrawOffer(TOAST_ID), []);

  // Holds the one-prompt slot while the notes are open, so the ad and rewards
  // prompts wait for them instead of opening on top (issue #578). The toast
  // alone holds nothing: it covers nothing.
  const showing = open && !silenced;
  useEffect(() => {
    setPromptActive('changelog', showing);
    return () => setPromptActive('changelog', false);
  }, [showing]);

  // Escape and the close button count as seen too.
  const close = () => {
    setOpen(false);
    finish();
  };

  // Also covers arriving at a silenced route with the popup already up: it goes
  // away, and comes back on the way out, because `open` is never cleared here.
  if (!open || silenced) return null;

  const entries = changelogSince(from);
  if (entries.length === 0) return null;
  const groups = groupChangelog(entries);
  const opened = openGroups || initiallyOpen(groups, entries.length);
  const toggle = (category) => {
    const next = new Set(opened);
    if (next.has(category)) next.delete(category); else next.add(category);
    setOpenGroups(next);
  };

  // Design 44a ("we shipped an update", with categories) on the v2 Dialog:
  // a sheet on phones, Esc and the close button both count as "seen".
  return (
    <Dialog
      open
      onClose={close}
      title={t('app.changelog.title')}
      closeLabel={t('common.actions.close')}
      width={520}
      head={false}
      className="changelog-modal"
      bodyClassName="changelog-scroll"
      footer={(
        <div className="changelog-footer">
          <a
            className="v2-btn v2-btn--secondary h44 changelog-repo"
            href="https://github.com/Mantequilla-Soft/new-3speak-tv/tree/production"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="code" size={18} />
            <span className="v2-btn__label">{t('app.changelog.readTheCode')}</span>
          </a>
          <button type="button" className="v2-btn v2-btn--primary h44 changelog-cta" onClick={close}>
            <span className="v2-btn__label">{t('app.changelog.gotIt')}</span>
            <Icon name="check" size={18} />
          </button>
        </div>
      )}
    >
        <div className="changelog-header">
          <div className="changelog-header-top">
            <img className="changelog-logo" src={theme === 'dark' ? logoDark : logo} alt="3Speak" />
            <button type="button" className="v2-iconbtn v2-btn--ghost h32 is-round changelog-close" onClick={close} aria-label={t('common.actions.close')} title={t('common.actions.close')}>
              <Icon name="close" size={18} />
            </button>
          </div>
          <span className="v2-pill changelog-version num">v{APP_VERSION}</span>
          <h2>{t('app.changelog.title')}</h2>
          <p className="changelog-subtitle">{t('app.changelog.subtitle', { version: APP_VERSION })}</p>
        </div>

        <div className="changelog-body">
          {groups.map(({ category, entries: list }) => {
            const icon = CATEGORY_ICONS[category] || 'auto_awesome';
            const isOpen = opened.has(category);
            const panelId = `changelog-group-${category}`;
            return (
              <section className={`changelog-group${isOpen ? ' open' : ''}`} key={category}>
                <button type="button" className="changelog-group-head" aria-expanded={isOpen} aria-controls={panelId} onClick={() => toggle(category)}>
                  <span className="changelog-group-icon"><Icon name={icon} size={18} /></span>
                  <span className="changelog-group-name">{t(`app.changelog.categories.${category}`)}</span>
                  <span className="changelog-group-count num">{list.length}</span>
                  <Icon name="expand_more" size={20} className="changelog-group-chevron" />
                </button>
                {isOpen && (
                  <div className="changelog-group-list" id={panelId}>
                    {list.map((entry) => (
                      <div className="changelog-entry" key={entry.version}>
                        <div className="changelog-entry-meta">
                          <span className="changelog-entry-version">v{entry.version}</span>
                          {entry.date && <span className="changelog-entry-date">{timeAgo(entry.date)}</span>}
                        </div>
                        <p className="changelog-entry-summary">{entry.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
    </Dialog>
  );
}
