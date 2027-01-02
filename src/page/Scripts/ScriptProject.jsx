import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, EmptyState, Icon, IconButton, Menu, MenuRow, Segmented } from '../../components/v2/ui';
import HiveAvatar from '../../components/HiveAvatar/HiveAvatar';
import { useAppStore } from '../../lib/store';
import useScriptProject, { SAVE } from '../../components/Scripts/useScriptProject';
import IdeaTab from '../../components/Scripts/IdeaTab';
import ScriptTab from '../../components/Scripts/ScriptTab';
import ShotsTab from '../../components/Scripts/ShotsTab';
import StoryboardTab from '../../components/Scripts/StoryboardTab';
import MoodTab from '../../components/Scripts/MoodTab';
import ScriptsTour from '../../components/Scripts/ScriptsTour';
import { deleteScript, listComments, removeCollaborator, scriptsAccount } from '../../lib/scriptsApi';
import { COLORS, KINDS, LIMITS, STAGES, can, projectStats, spokenText, uploadDescription, uploadTitle } from '../../lib/scriptsModel';
import { saveUploadHandoff, recordState } from '../../lib/scriptsHandoff';
import { markTourSeen, tourSeen } from '../../lib/scriptsTour';
import { exampleComments, exampleProject, isExample } from '../../lib/scriptsExample';
import { colorClass, kindName, stageName } from '../../components/Scripts/labels';
import { toastIn } from '../../utils/toast';
import './Scripts.scss';

// The overlays load when first opened.
const Teleprompter = lazy(() => import('../../components/Scripts/Teleprompter'));
const ShareSheet = lazy(() => import('../../components/Scripts/ShareSheet'));
const CommentsPanel = lazy(() => import('../../components/Scripts/CommentsPanel'));
const VersionsSheet = lazy(() => import('../../components/Scripts/VersionsSheet'));
const StoryboardPlayer = lazy(() => import('../../components/Scripts/StoryboardPlayer'));
const PrintView = lazy(() => import('../../components/Scripts/PrintView'));

const toast = toastIn('Scripts');
const TABS = ['idea', 'script', 'shots', 'storyboard', 'mood'];
const TAB_PART = { idea: 'idea', script: 'script', shots: 'shots', storyboard: 'frames', mood: 'mood' };
const noop = () => undefined;
// What useScriptProject gives, for the example plan: nothing to save or load.
const EXAMPLE_STATE = {
  loadError: null, reload: async () => true, status: SAVE.saved, saveError: null, conflict: null, here: [], commentsRev: 0,
  editPart: noop, editMeta: noop, flush: noop, loadTheirs: noop, keepMine: noop, ping: noop, setFromServer: noop,
};

function SaveState({ status, error }) {
  const { t } = useTranslation();
  const map = {
    [SAVE.saved]: ['check', 'saved'],
    [SAVE.saving]: ['progress_activity', 'saving'],
    [SAVE.retrying]: ['cloud_off', 'retrying'],
    [SAVE.failed]: ['error', 'failed'],
    [SAVE.conflict]: ['warning', 'conflict'],
  };
  const [icon, key] = map[status] || map[SAVE.saved];
  return (
    <span className={`scripts-save is-${key}`} role="status" aria-live="polite" title={error?.message || undefined}>
      <Icon name={icon} size={16} className={status === SAVE.saving ? 'v2-spin' : undefined} />
      {t(`scripts.save.${key}`)}
    </span>
  );
}

/** Who has this project open now (cyan ring) and who it is shared with. */
function People({ project, here }) {
  const { t } = useTranslation();
  const hereSet = new Map(here.map((h) => [h.user, h]));
  const people = [project.owner, ...(project.collaborators || []).map((c) => c.user)];
  return (
    <span className="scripts-people" aria-label={t('scripts.people.label')}>
      {people.slice(0, 6).map((u) => {
        const h = hereSet.get(u);
        const title = h ? t('scripts.people.here', { user: u, part: h.part ? t(`scripts.tabs.${h.part === 'frames' ? 'storyboard' : h.part}`, { defaultValue: '' }) : '' }) : `@${u}`;
        return (
          <span key={u} className={`scripts-people__one${h ? ' is-here' : ''}`} title={title}>
            <HiveAvatar username={u} size="small" alt="" badgeSize={0} className="scripts-avatar" />
          </span>
        );
      })}
      {people.length > 6 && <span className="scripts-people__more num">+{people.length - 6}</span>}
    </span>
  );
}

/**
 * /scripts/:id: one project. Tabs Idea, Script, Shots, Storyboard (?tab=),
 * each saving by itself (useScriptProject). Teleprompter, Record with this
 * script, Upload this video, Share, Comments and Versions sit on top. The
 * tour (ScriptsTour) opens by itself on the first project opened, with
 * ?tour=1 and from the ? button. /scripts/example is the example plan
 * (lib/scriptsExample): read-only, in the page only, no checker call at all;
 * the guide's "Take the tour" opens it with ?tour=1.
 */
export default function ScriptProject({ openLoginModal }) {
  const { t } = useTranslation();
  const { id } = useParams();
  const me = useAppStore((s) => scriptsAccount(s.user, s.incubationHandle));
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'idea';
  const setTab = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', v); return n; }, { replace: true });

  const example = isExample(id);
  const live = useScriptProject(example ? null : me, example ? null : id, { part: TAB_PART[tab] });
  const exampleData = useMemo(() => (example ? exampleProject(t) : null), [example, t]);
  const state = example ? { ...EXAMPLE_STATE, project: exampleData } : live;
  const { project, loadError, status, saveError, conflict, here, commentsRev, editPart, editMeta, loadTheirs, keepMine, setFromServer, flush } = state;

  const [overlay, setOverlay] = useState(null); // prompter | share | comments | versions | player | printout
  const [commentTarget, setCommentTarget] = useState(null);
  const [printWhat, setPrintWhat] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const [liveComments, setComments] = useState([]);
  const [focus, setFocus] = useState(null); // { kind, id } to scroll to
  const [tour, setTour] = useState(0); // 0 closed, else the run (a new run starts at step 1)

  // The example plan brings its own comments; a real project asks the checker.
  const exampleNotes = useMemo(() => (example ? exampleComments(t) : null), [example, t]);
  const comments = exampleNotes || liveComments;
  const loadComments = useCallback(async () => {
    if (example || !me || !id) return;
    try { setComments(await listComments(me, id) || []); } catch { /* the badges wait for the next try */ }
  }, [me, id, example]);
  useEffect(() => { if (project?.id) loadComments(); }, [project?.id, commentsRev, loadComments]);

  // On a phone the tab bar scrolls sideways: keep the open tab in sight.
  useEffect(() => {
    const bar = document.querySelector('.scripts-tabs');
    const on = bar?.querySelector('[aria-selected="true"]');
    if (!bar || !on || bar.scrollWidth <= bar.clientWidth) return;
    const off = on.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    bar.scrollLeft = Math.max(0, bar.scrollLeft + off - (bar.clientWidth - on.offsetWidth) / 2);
  }, [tab, project?.id]);

  // The tour: once by itself, or when asked with ?tour=1 (taken off the address again).
  const askedTour = useRef(params.get('tour') === '1');
  useEffect(() => {
    if (!project?.id) return;
    if (askedTour.current) {
      askedTour.current = false;
      setParams((p) => { const n = new URLSearchParams(p); n.delete('tour'); return n; }, { replace: true });
    } else if (tourSeen()) return;
    markTourSeen();
    setTour((n) => n + 1);
  }, [project?.id, setParams]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const role = project?.role || 'view';
  const canEdit = can(role, 'edit');
  const canComment = can(role, 'comment');
  const isOwner = role === 'owner';
  const stats = useMemo(() => (project ? projectStats(project) : null), [project]);

  const openByTarget = useMemo(() => {
    const m = {};
    for (const c of comments) if (!c.resolved) { const k = `${c.target?.kind}:${c.target?.id || ''}`; m[k] = (m[k] || 0) + 1; }
    return m;
  }, [comments]);
  const openComments = comments.filter((c) => !c.resolved).length;

  const showComments = (target = null) => { setCommentTarget(target); setOverlay('comments'); };
  const jumpTo = (target) => {
    if (!target) return;
    const tabFor = { block: 'script', shot: 'shots', frame: 'storyboard', mood: 'mood', project: 'idea' }[target.kind];
    if (tabFor) setTab(tabFor);
    setFocus({ ...target, at: Date.now() });
    if (window.matchMedia?.('(max-width: 767px)').matches) setOverlay(null);
  };

  const startUpload = () => {
    flush();
    if (project.kind === 'audio') { window.dispatchEvent(new CustomEvent('open-audio-upload')); return; }
    if (project.kind === 'live') { navigate('/openpods?create=1&mode=standalone'); return; }
    saveUploadHandoff({ title: uploadTitle(project), description: uploadDescription(project), tags: project.idea?.tags || [], projectId: project.id });
    navigate('/embed-studio');
  };
  const startRecording = () => {
    flush();
    navigate(`/embed-studio/record${project.kind === 'short' ? '?from=shorts' : ''}`, { state: recordState(spokenText(project.script)) });
  };
  const print = (what) => { setMenuOpen(false); setPrintWhat(what); setOverlay('printout'); };

  const remove = async () => {
    setMenuOpen(false);
    if (!window.confirm(t('scripts.project.deleteConfirm', { title: project.title || t('scripts.untitled') }))) return;
    try {
      await deleteScript(me, project.id);
      toast.success(t('scripts.project.deleted'));
      navigate('/scripts');
    } catch {
      toast.error(t('scripts.errors.delete'));
    }
  };
  const leave = async () => {
    setMenuOpen(false);
    if (!window.confirm(t('scripts.project.leaveConfirm'))) return;
    try {
      await removeCollaborator(me, project.id, me);
      navigate('/scripts');
    } catch {
      toast.error(t('scripts.errors.leave'));
    }
  };

  if (!me && !example) {
    return (
      <div className="scripts-project">
        <Banner tone="info" icon="login" title={t('scripts.signedOut.title')}
          action={<Button variant="primary" size={36} onClick={() => openLoginModal?.('login')}>{t('scripts.signedOut.action')}</Button>}>
          {t('scripts.signedOut.body')}
        </Banner>
      </div>
    );
  }
  if (loadError) {
    const notFound = loadError.code === 'not_found';
    const session = loadError.code === 'session';
    // A wallet signs in once; a session that still can't be proven needs a new login.
    const confirmIdentity = async () => { if (!(await state.reload({ interactive: true }))) openLoginModal?.('login'); };
    return (
      <div className="scripts-project">
        <Link to="/scripts" className="scripts-back"><Icon name="arrow_back" size={18} />{t('scripts.title')}</Link>
        <EmptyState icon={notFound ? 'lock' : session ? 'login' : 'cloud_off'} title={t(notFound ? 'scripts.project.notFound' : session ? 'scripts.errors.session' : 'scripts.errors.load')}
          action={notFound ? null : session
            ? <Button variant="primary" size={36} onClick={confirmIdentity}>{t('scripts.signedOut.confirm')}</Button>
            : <Button variant="secondary" size={36} onClick={() => state.reload()}>{t('common.actions.retry')}</Button>}>
          {notFound ? t('scripts.project.notFoundSub') : null}
        </EmptyState>
      </div>
    );
  }
  if (!project) {
    return (
      <div className="scripts-project" aria-busy="true">
        <span className="scripts-skel scripts-skel--title" />
        <span className="scripts-skel scripts-skel--bar" />
        <span className="scripts-skel scripts-skel--panel" />
      </div>
    );
  }

  const conflictBy = conflict?.current?.updatedBy;
  const tabs = [
    { value: 'idea', label: t('scripts.tabs.idea'), icon: 'lightbulb' },
    { value: 'script', label: t('scripts.tabs.script'), icon: 'article', count: stats.blocks || undefined },
    { value: 'shots', label: t('scripts.tabs.shots'), icon: 'photo_camera', count: stats.shots || undefined },
    { value: 'storyboard', label: t('scripts.tabs.storyboard'), icon: 'view_carousel', count: stats.frames || undefined },
    // A checker without the mood board sends no `mood` part: no tab then.
    ...(project.mood ? [{ value: 'mood', label: t('scripts.tabs.mood'), icon: 'palette', count: stats.moods || undefined }] : []),
  ];
  // ?tab=mood on a checker without the mood board shows the idea.
  const view = tab === 'mood' && !project.mood ? 'idea' : tab;
  // The example plan acts for nobody: no one's comment, share or upload.
  const who = example ? null : me;
  const tabProps = { project, canEdit, canComment, editPart, editMeta, openByTarget, onComment: showComments, focus, me: who };

  return (
    <div className={`scripts-project ${colorClass(project.color)}`}>
      <div className="scripts-project__top">
        <Link to="/scripts" className="scripts-back"><Icon name="arrow_back" size={18} />{t('scripts.title')}</Link>
        {!example && <SaveState status={status} error={saveError} />}
      </div>
      {/* The example plan says what it is first, above everything else. */}
      {example && (
        <Banner tone="info" icon="tour" className="scripts-readonly scripts-example" title={t('scripts.example.banner.title')}
          action={<Button variant="primary" size={36} icon="add" onClick={() => navigate('/scripts', { state: { focusIdea: true } })}>{t('scripts.example.banner.start')}</Button>}>
          {t('scripts.example.banner.body')}
        </Banner>
      )}

      <header className="scripts-project__head" data-tour="intro">
        <input
          className="scripts-project__title"
          value={project.title || ''}
          placeholder={t('scripts.untitled')}
          maxLength={LIMITS.title}
          readOnly={!canEdit}
          aria-label={t('scripts.project.titleLabel')}
          onChange={(e) => editMeta({ title: e.target.value })}
        />
        <div className="scripts-project__bar">
          <label className="scripts-select">
            <span className="v2-eyebrow">{t('scripts.project.stage')}</span>
            <select value={project.stage} disabled={!canEdit} onChange={(e) => editMeta({ stage: e.target.value })}>
              {STAGES.map((s) => <option key={s} value={s}>{stageName(t, s)}</option>)}
            </select>
          </label>
          <label className="scripts-select">
            <span className="v2-eyebrow">{t('scripts.project.kind')}</span>
            <select value={project.kind} disabled={!canEdit} onChange={(e) => editMeta({ kind: e.target.value })}>
              {KINDS.map((k) => <option key={k} value={k}>{kindName(t, k)}</option>)}
            </select>
          </label>
          {/* The day it is planned for: puts it on the content plan (/plan). */}
          <label className="scripts-select scripts-plan-day">
            <span className="v2-eyebrow">{t('scripts.plan.day')}</span>
            <span className="scripts-plan-day__row">
              <input type="date" value={project.planDate || ''} disabled={!canEdit || example} aria-label={t('scripts.plan.day')}
                onChange={(e) => editMeta(e.target.value ? { planDate: e.target.value } : { planDate: '', planTime: '' })} />
              {!example && (
                <IconButton as={Link} to="/plan" icon="calendar_month" size={36} label={t('scripts.plan.open')} title={t('scripts.plan.open')} />
              )}
            </span>
          </label>
          <span className="scripts-colors" role="radiogroup" aria-label={t('scripts.project.color')}>
            {COLORS.filter((c) => c === '' || c === 'red' || c === 'cyan').map((c) => (
              <button key={c || 'none'} type="button" role="radio" aria-checked={(project.color || '') === c} disabled={!canEdit}
                className={`scripts-colors__dot ${colorClass(c) || 'is-none'}${(project.color || '') === c ? ' is-on' : ''}`}
                title={t(`scripts.colors.${c || 'none'}`)} aria-label={t(`scripts.colors.${c || 'none'}`)}
                onClick={() => editMeta({ color: c })} />
            ))}
          </span>
          <span className="scripts-project__spacer" />
          <span className="scripts-project__team" data-tour="share">
            <People project={project} here={here} />
            <Button variant="secondary" size={36} icon="group_add" onClick={() => setOverlay('share')}>{t('scripts.project.share')}</Button>
            <Button variant="secondary" size={36} icon="forum" onClick={() => showComments(null)}>
              {t('scripts.project.comments')}{openComments > 0 && <span className="scripts-count num">{openComments}</span>}
            </Button>
          </span>
          <span className="scripts-menu-wrap" ref={menuRef}>
            <IconButton icon="more_horiz" label={t('scripts.project.more')} size={36} onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} />
            {menuOpen && (
              <Menu className="scripts-menu">
                {!example && <MenuRow icon="history" onClick={() => { setMenuOpen(false); setOverlay('versions'); }}>{t('scripts.project.versions')}</MenuRow>}
                <MenuRow icon="article" onClick={() => print('script')}>{t('scripts.print.script')}</MenuRow>
                <MenuRow icon="photo_camera" onClick={() => print('shots')}>{t('scripts.print.shots')}</MenuRow>
                <MenuRow icon="view_carousel" onClick={() => print('storyboard')}>{t('scripts.print.storyboard')}</MenuRow>
                {!example && (isOwner
                  ? <MenuRow icon="delete" danger onClick={remove}>{t('scripts.project.delete')}</MenuRow>
                  : <MenuRow icon="logout" danger onClick={leave}>{t('scripts.project.leave')}</MenuRow>)}
              </Menu>
            )}
          </span>
          <IconButton icon="help" label={t('scripts.tour.open')} size={36} onClick={() => { setMenuOpen(false); setTour((n) => n + 1); }} />
        </div>
        <div className="scripts-project__actions" data-tour="film">
          <Button variant="secondary" size={36} icon="subtitles" onClick={() => setOverlay('prompter')} disabled={!stats.words}>
            {t('scripts.project.teleprompter')}
          </Button>
          {!example && (project.kind === 'video' || project.kind === 'short') && (
            <Button variant="secondary" size={36} icon="videocam" onClick={startRecording} disabled={!stats.words}>
              {t('scripts.project.record')}
            </Button>
          )}
          {!example && (
            <Button variant="primary" size={36} icon={project.kind === 'live' ? 'sensors' : 'upload'} onClick={startUpload}>
              {t(project.kind === 'live' ? 'scripts.project.goLive' : 'scripts.project.upload')}
            </Button>
          )}
        </div>
      </header>

      {conflict && (
        <Banner tone="warn" icon="warning" className="scripts-conflict"
          title={conflictBy ? t('scripts.conflict.titleBy', { user: conflictBy, part: t(`scripts.parts.${conflict.part}`) }) : t('scripts.conflict.title', { part: t(`scripts.parts.${conflict.part}`) })}
          action={(
            <span className="scripts-conflict__actions">
              <Button variant="secondary" size={32} onClick={loadTheirs}>{t('scripts.conflict.theirs')}</Button>
              <Button variant="primary" size={32} onClick={keepMine}>{t('scripts.conflict.mine')}</Button>
            </span>
          )}>
          {t('scripts.conflict.body')}
        </Banner>
      )}
      {saveError && status === SAVE.failed && (
        <Banner tone="warn" icon="error" title={t(saveError.code === 'limit' ? 'scripts.errors.limit' : saveError.code === 'forbidden' ? 'scripts.errors.forbidden' : 'scripts.errors.save')} />
      )}
      {!canEdit && !example && (
        <Banner tone="info" icon="visibility" className="scripts-readonly"
          title={t(canComment ? 'scripts.project.canComment' : 'scripts.project.canView', { owner: project.owner })} />
      )}

      <Segmented
        value={view}
        onChange={setTab}
        options={tabs}
        size={40}
        scroll
        label={t('scripts.tabs.label')}
        className="scripts-tabs"
      />
      <p className="scripts-tabhint">{t(`scripts.tabHints.${view}`)}</p>

      <div className="scripts-panel" role="tabpanel" data-tour="panel">
        {view === 'idea' && <IdeaTab {...tabProps} />}
        {view === 'script' && <ScriptTab {...tabProps} stats={stats} onPrompter={() => setOverlay('prompter')} onVersions={example ? undefined : () => setOverlay('versions')} />}
        {view === 'shots' && <ShotsTab {...tabProps} onPrint={() => print('shots')} />}
        {view === 'storyboard' && <StoryboardTab {...tabProps} stats={stats} onPlay={() => setOverlay('player')} onPrint={() => print('storyboard')} />}
        {view === 'mood' && <MoodTab {...tabProps} />}
      </div>

      <Suspense fallback={null}>
        {overlay === 'prompter' && <Teleprompter text={spokenText(project.script)} onClose={() => setOverlay(null)} onRecord={!example && (project.kind === 'video' || project.kind === 'short') ? startRecording : null} />}
        {overlay === 'share' && (
          <ShareSheet project={project} me={who} onClose={() => setOverlay(null)}
            onChange={(collaborators) => setFromServer({ collaborators })} onLeft={() => navigate('/scripts')} />
        )}
        {overlay === 'comments' && (
          <CommentsPanel project={project} me={who} comments={comments} setComments={setComments} reload={loadComments}
            target={commentTarget} setTarget={setCommentTarget} onJump={jumpTo} onClose={() => setOverlay(null)} />
        )}
        {overlay === 'versions' && (
          <VersionsSheet project={project} me={me} canEdit={canEdit} onClose={() => setOverlay(null)}
            onRestore={(script) => { editPart('script', () => ({ format: script.format, wpm: script.wpm, blocks: script.blocks || [] })); setOverlay(null); setTab('script'); toast.success(t('scripts.versions.restored')); }} />
        )}
        {overlay === 'player' && <StoryboardPlayer project={project} onClose={() => setOverlay(null)} />}
        {overlay === 'printout' && printWhat && <PrintView project={project} what={printWhat} onDone={() => { setOverlay(null); setPrintWhat(null); }} />}
      </Suspense>
      {tour > 0 && <ScriptsTour key={tour} hasMood={!!project.mood} onTab={setTab} onClose={() => setTour(0)} />}
    </div>
  );
}
