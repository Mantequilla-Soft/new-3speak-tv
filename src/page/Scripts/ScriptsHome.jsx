import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Chip, EmptyState, Icon, IconButton, Segmented, StatusPill } from '../../components/v2/ui';
import DialogShell from '../../components/modal/DialogShell';
import HiveAvatar from '../../components/HiveAvatar/HiveAvatar';
import { useAppStore } from '../../lib/store';
import useLayoutMediaQuery from '../../hooks/useLayoutMediaQuery';
import { createScript, listScripts, patchScript, scriptsAccount } from '../../lib/scriptsApi';
import { KIND_ICONS, LIMITS, STAGES, formatClock, speakSeconds } from '../../lib/scriptsModel';
import { colorClass, kindName, roleName, stageName } from '../../components/Scripts/labels';
import ScriptsGuide from '../../components/Scripts/ScriptsGuide';
import { guideSeen, markGuideSeen } from '../../lib/scriptsTour';
import { EXAMPLE_ID } from '../../lib/scriptsExample';
import { formatDate, formatNumber, formatTimeAgo } from '../../i18n';
import { parseDay } from '../../lib/contentPlan';
import { toastIn } from '../../utils/toast';
import './Scripts.scss';

const toast = toastIn('Scripts');
const VIEW_KEY = '3speak_scripts_view';
const PHONE = '(max-width: 767px)';

const readView = () => {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'board'; } catch { return 'board'; }
};

/** A list Summary from a full project (a project just created). */
function summaryOf(p) {
  return {
    id: p.id, owner: p.owner, role: p.role || 'owner', title: p.title, stage: p.stage, kind: p.kind,
    color: p.color || '', score: p.idea?.score || 0, tags: p.idea?.tags || [], updatedAt: p.updatedAt,
    createdAt: p.createdAt, words: 0, blocks: 0, shots: 0, shotsDone: 0, frames: 0, mood: 0, cover: '',
    openComments: 0, collaborators: [], planDate: p.planDate || '', planTime: p.planTime || '',
  };
}

const matches = (s, q, tag) => {
  if (tag && !(s.tags || []).includes(tag)) return false;
  if (!q) return true;
  const hay = `${s.title} ${(s.tags || []).join(' ')} ${s.owner}`.toLowerCase();
  return hay.includes(q);
};

function Stars({ n }) {
  if (!n) return null;
  return (
    <span className="scripts-card__stars" aria-label={`${n}/5`}>
      {Array.from({ length: n }, (_, i) => <Icon key={i} name="star" size={14} fill />)}
    </span>
  );
}

/** One project on the board or in "Shared with me". */
function ProjectCard({ s, me, onMove, draggable }) {
  const { t } = useTranslation();
  const seconds = speakSeconds(s.words || 0);
  const shared = s.owner !== me;
  return (
    <article
      className={`scripts-card ${colorClass(s.color)}`}
      draggable={draggable}
      onDragStart={draggable ? (e) => { e.dataTransfer.setData('text/x-script', s.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}
      data-id={s.id}
    >
      <Link to={`/scripts/${s.id}`} className="scripts-card__link">
        {s.cover && <span className="scripts-card__cover"><img src={s.cover} alt="" loading="lazy" /></span>}
        <span className="scripts-card__top">
          <Icon name={KIND_ICONS[s.kind] || 'smart_display'} size={16} className="scripts-card__kind" aria-label={kindName(t, s.kind)} />
          <b className="scripts-card__title">{s.title || t('scripts.untitled')}</b>
        </span>
        {shared && <span className="scripts-card__owner">@{s.owner} · {roleName(t, s.role)}</span>}
        {(s.tags || []).length > 0 && (
          <span className="scripts-card__tags">{s.tags.slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>)}</span>
        )}
        <span className="scripts-card__facts">
          <Stars n={s.score} />
          {parseDay(s.planDate) && (
            <span className="num is-plan" title={t('scripts.plan.chip', { date: formatDate(parseDay(s.planDate), { dateStyle: 'long' }) })}>
              <Icon name="event" size={14} />{formatDate(parseDay(s.planDate), { day: 'numeric', month: 'short' })}
            </span>
          )}
          {s.words > 0 && <span className="num" title={t('scripts.card.words', { n: s.words })}><Icon name="article" size={14} />{formatClock(seconds)}</span>}
          {s.shots > 0 && <span className="num" title={t('scripts.card.shots', { done: s.shotsDone, n: s.shots })}><Icon name="photo_camera" size={14} />{s.shotsDone}/{s.shots}</span>}
          {s.frames > 0 && <span className="num" title={t('scripts.card.frames', { n: s.frames })}><Icon name="view_carousel" size={14} />{s.frames}</span>}
          {s.mood > 0 && <span className="num" title={t('scripts.card.mood', { n: s.mood })}><Icon name="palette" size={14} />{s.mood}</span>}
          {s.openComments > 0 && <span className="num is-cyan" title={t('scripts.card.comments', { n: s.openComments })}><Icon name="forum" size={14} />{s.openComments}</span>}
        </span>
        {(s.collaborators || []).length > 0 && (
          <span className="scripts-card__people">
            {s.collaborators.slice(0, 4).map((u) => <HiveAvatar key={u} username={u} size="small" alt="" badgeSize={0} className="scripts-avatar" />)}
          </span>
        )}
      </Link>
      {onMove && (
        <IconButton icon="more_horiz" label={t('scripts.card.move')} size={28} variant="ghost" className="scripts-card__more"
          onClick={() => onMove(s)} />
      )}
    </article>
  );
}

function MoveSheet({ item, onPick, onClose }) {
  const { t } = useTranslation();
  if (!item) return null;
  return (
    <DialogShell open onClose={onClose} title={t('scripts.card.moveTitle')} sub={item.title} width={400}>
      <div className="scripts-move">
        {STAGES.map((st) => (
          <button key={st} type="button" className={`scripts-move__row${item.stage === st ? ' is-on' : ''}`} onClick={() => onPick(item, st)}>
            <span>{stageName(t, st)}</span>
            {item.stage === st && <Icon name="check" size={18} />}
          </button>
        ))}
        <Link to={`/scripts/${item.id}`} className="scripts-move__row is-open" onClick={onClose}>
          <span>{t('scripts.card.open')}</span><Icon name="arrow_forward" size={18} />
        </Link>
      </div>
    </DialogShell>
  );
}

function BoardSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="scripts-board" aria-busy="true" aria-label={t('common.status.loading')}>
      {STAGES.slice(0, 4).map((st) => (
        <div key={st} className="scripts-col">
          <div className="scripts-col__head"><span className="scripts-skel scripts-skel--label" /></div>
          {[0, 1].map((i) => <div key={i} className="scripts-card scripts-skel scripts-skel--card" />)}
        </div>
      ))}
    </div>
  );
}

// "Take the tour" shows the example plan (lib/scriptsExample), signed out too.
const TOUR_PATH = `/scripts/${EXAMPLE_ID}?tour=1`;

function SignedOut({ openLoginModal }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <>
      <Banner tone="info" icon="login" title={t('scripts.signedOut.title')} className="scripts-home__signin"
        action={<Button variant="primary" size={36} onClick={() => openLoginModal?.('login')}>{t('scripts.signedOut.action')}</Button>}>
        {t('scripts.signedOut.body')}
      </Banner>
      <ScriptsGuide onTour={() => navigate(TOUR_PATH)} />
    </>
  );
}

/**
 * /scripts: every project of the signed-in account and the ones shared with
 * it. Type an idea and press Enter to keep it; drag a card to another stage
 * (a phone picks the stage from a sheet). Board or List, remembered. The
 * guide (ScriptsGuide) explains it all: open on the first visit, then from
 * "How it works"; its "Take the tour" opens the example plan. Coming from the
 * example's "Start my own", the idea box has the focus.
 */
export default function ScriptsHome({ openLoginModal }) {
  const { t } = useTranslation();
  const me = useAppStore((s) => scriptsAccount(s.user, s.incubationHandle));
  const navigate = useNavigate();
  const location = useLocation();
  const captureRef = useRef(null);
  const phone = useLayoutMediaQuery(PHONE);
  const [data, setData] = useState({ for: null, mine: [], shared: [], error: null, loaded: false });
  const [view, setViewState] = useState(readView);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [showDropped, setShowDropped] = useState(false);
  const [phoneStage, setPhoneStage] = useState('idea');
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState(null);
  const [overCol, setOverCol] = useState('');
  const [guideOpen, setGuideOpen] = useState(() => !guideSeen());

  const setView = (v) => {
    setViewState(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* private mode */ }
  };

  // `interactive`: the person asked (Confirm it is you), so a wallet may sign in once.
  const load = useCallback(async ({ interactive = false } = {}) => {
    if (!me) return false;
    try {
      const r = await listScripts(me, { interactive });
      setData({ for: me, mine: r?.mine || [], shared: r?.shared || [], error: null, loaded: true });
      return true;
    } catch (e) {
      setData((d) => ({ ...d, for: me, error: e, loaded: true }));
      return false;
    }
  }, [me]);
  useEffect(() => { load(); }, [load]);
  // A wallet signs in once; a session that still can't be proven needs a new login.
  const confirmIdentity = async () => { if (!(await load({ interactive: true }))) openLoginModal?.('login'); };

  const mine = useMemo(() => (data.for === me ? data.mine : []), [data, me]);
  const shared = useMemo(() => (data.for === me ? data.shared : []), [data, me]);
  const q = query.trim().toLowerCase();
  const visibleMine = useMemo(() => mine.filter((s) => matches(s, q, tag)), [mine, q, tag]);
  const visibleShared = useMemo(() => shared.filter((s) => matches(s, q, tag)), [shared, q, tag]);
  const topTags = useMemo(() => {
    const n = new Map();
    for (const s of [...mine, ...shared]) for (const tg of s.tags || []) n.set(tg, (n.get(tg) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tg]) => tg);
  }, [mine, shared]);

  const create = async (e) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title || creating) return;
    setCreating(true);
    try {
      const p = await createScript(me, { title, stage: 'idea', kind: 'video' });
      setData((d) => ({ ...d, mine: [summaryOf(p), ...d.mine] }));
      setDraft('');
      toast.success(t('scripts.home.created'), { action: { label: t('scripts.card.open'), onClick: () => navigate(`/scripts/${p.id}`) } });
    } catch (err) {
      toast.error(err?.code === 'limit' ? t('scripts.errors.limitProjects', { n: err.limit || 500 }) : t('scripts.errors.create'));
    } finally {
      setCreating(false);
    }
  };

  const moveTo = async (item, stage) => {
    setMoving(null);
    if (!item || item.stage === stage) return;
    const before = item.stage;
    const put = (st) => setData((d) => ({ ...d, mine: d.mine.map((s) => (s.id === item.id ? { ...s, stage: st, updatedAt: new Date().toISOString() } : s)) }));
    put(stage);
    try {
      await patchScript(me, item.id, { stage });
    } catch {
      put(before);
      toast.error(t('scripts.errors.move'));
    }
  };

  const onDrop = (stage) => (e) => {
    e.preventDefault();
    setOverCol('');
    const id = e.dataTransfer.getData('text/x-script');
    const item = mine.find((s) => s.id === id);
    if (item) moveTo(item, stage);
  };

  const stages = STAGES.filter((st) => st !== 'dropped' || showDropped);
  const byStage = (st) => visibleMine.filter((s) => s.stage === st);
  const loading = !!me && (!data.loaded || data.for !== me);
  const sessionLost = data.error?.code === 'session';
  const toggleGuide = () => {
    if (guideOpen) markGuideSeen();
    setGuideOpen(!guideOpen);
  };
  const closeGuide = () => { markGuideSeen(); setGuideOpen(false); };
  const takeTour = () => { markGuideSeen(); navigate(TOUR_PATH); };
  // "Start my own" on the example plan: straight to the idea box.
  const focusIdea = !!me && !!location.state?.focusIdea;
  useEffect(() => { if (focusIdea) captureRef.current?.focus(); }, [focusIdea]);

  return (
    <div className="scripts-home">
      <header className="scripts-head">
        <span className="scripts-head__bar" aria-hidden="true" />
        <div className="scripts-head__text">
          <h1>{t('scripts.title')}</h1>
          <p>{t('scripts.sub')}</p>
        </div>
        {me && (
          <Button variant="secondary" size={36} icon="help" className="scripts-head__help" aria-expanded={guideOpen}
            aria-controls={guideOpen ? 'scripts-guide' : undefined} onClick={toggleGuide}>
            {t('scripts.guide.open')}
          </Button>
        )}
      </header>

      {!me ? <SignedOut openLoginModal={openLoginModal} /> : (
        <>
          {guideOpen && (
            <div id="scripts-guide">
              <ScriptsGuide onDone={closeGuide} onTour={takeTour} />
            </div>
          )}
          <form className="scripts-capture" onSubmit={create}>
            <Icon name="lightbulb" size={20} className="scripts-capture__icon" />
            <input
              ref={captureRef}
              className="scripts-capture__input"
              value={draft}
              maxLength={LIMITS.title}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t('scripts.home.capture')}
              aria-label={t('scripts.home.captureLabel')}
            />
            <Button type="submit" variant="primary" size={40} icon="add" aria-label={t('scripts.home.add')} loading={creating} disabled={!draft.trim()}>
              {t('scripts.home.add')}
            </Button>
          </form>

          <div className="scripts-tools">
            <Segmented
              block={false}
              value={view}
              onChange={setView}
              label={t('scripts.home.viewLabel')}
              options={[
                { value: 'board', label: t('scripts.home.board'), icon: 'grid_view' },
                { value: 'list', label: t('scripts.home.list'), icon: 'list' },
              ]}
            />
            <label className="scripts-search">
              <Icon name="search" size={18} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('scripts.home.search')} aria-label={t('scripts.home.search')} />
            </label>
            <Chip selected={showDropped} icon="inventory_2" onClick={() => setShowDropped((v) => !v)}>
              {t('scripts.home.showDropped')}
            </Chip>
          </div>
          {topTags.length > 0 && (
            <div className="scripts-tags" role="group" aria-label={t('scripts.home.tags')}>
              {topTags.map((tg) => (
                <Chip key={tg} size={28} selected={tag === tg} onClick={() => setTag(tag === tg ? '' : tg)}>#{tg}</Chip>
              ))}
            </div>
          )}

          {sessionLost ? (
            <Banner tone="warn" icon="login" title={t('scripts.errors.session')}
              action={<Button variant="secondary" size={32} onClick={confirmIdentity}>{t('scripts.signedOut.confirm')}</Button>} />
          ) : data.error && !mine.length && !shared.length ? (
            <Banner tone="warn" title={t('scripts.errors.load')}
              action={<Button variant="secondary" size={32} onClick={() => load()}>{t('common.actions.retry')}</Button>} />
          ) : null}

          {loading ? <BoardSkeleton /> : !data.error && mine.length === 0 && shared.length === 0 ? (
            <EmptyState icon="edit_note" title={t('scripts.home.emptyTitle')}>{t('scripts.home.empty')}</EmptyState>
          ) : view === 'board' && !phone ? (
            <div className="scripts-board" tabIndex={0} role="group" aria-label={t('scripts.title')}>
              {stages.map((st) => {
                const items = byStage(st);
                return (
                  <section
                    key={st}
                    className={`scripts-col${overCol === st ? ' is-over' : ''}`}
                    aria-label={stageName(t, st)}
                    onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overCol !== st) setOverCol(st); }}
                    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverCol(''); }}
                    onDrop={onDrop(st)}
                  >
                    <div className="scripts-col__head">
                      <span>{stageName(t, st)}</span>
                      <span className="scripts-col__n num">{items.length}</span>
                    </div>
                    <div className="scripts-col__list">
                      {items.map((s) => <ProjectCard key={s.id} s={s} me={me} draggable onMove={setMoving} />)}
                      {items.length === 0 && <div className="scripts-col__empty">{t('scripts.home.dropHere')}</div>}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : view === 'board' ? (
            <>
              <Segmented
                scroll
                value={phoneStage}
                onChange={setPhoneStage}
                label={t('scripts.home.stageLabel')}
                className="scripts-phone-stages"
                options={stages.map((st) => ({ value: st, label: stageName(t, st), count: byStage(st).length }))}
              />
              <div className="scripts-phone-list">
                {byStage(phoneStage).map((s) => <ProjectCard key={s.id} s={s} me={me} onMove={setMoving} />)}
                {byStage(phoneStage).length === 0 && <div className="scripts-col__empty">{t('scripts.home.stageEmpty')}</div>}
              </div>
            </>
          ) : (
            <div className="scripts-list" role="table" aria-label={t('scripts.home.list')}>
              <div className="scripts-list__head" role="row">
                <span role="columnheader">{t('scripts.list.title')}</span>
                <span role="columnheader">{t('scripts.list.stage')}</span>
                <span role="columnheader" className="is-num">{t('scripts.list.length')}</span>
                <span role="columnheader" className="is-num">{t('scripts.list.shots')}</span>
                <span role="columnheader" className="is-num">{t('scripts.list.frames')}</span>
                <span role="columnheader" className="is-num">{t('scripts.list.updated')}</span>
              </div>
              {visibleMine.filter((s) => showDropped || s.stage !== 'dropped').map((s) => (
                <Link key={s.id} to={`/scripts/${s.id}`} className={`scripts-list__row ${colorClass(s.color)}`} role="row">
                  <span role="cell" className="scripts-list__title">
                    <Icon name={KIND_ICONS[s.kind] || 'smart_display'} size={16} />
                    <b>{s.title || t('scripts.untitled')}</b>
                  </span>
                  <span role="cell"><StatusPill tone={s.stage === 'published' ? 'cyan' : 'muted'} caps={false}>{stageName(t, s.stage)}</StatusPill></span>
                  <span role="cell" className="is-num num">{s.words ? formatClock(speakSeconds(s.words)) : '-'}</span>
                  <span role="cell" className="is-num num">{s.shots ? `${s.shotsDone}/${s.shots}` : '-'}</span>
                  <span role="cell" className="is-num num">{s.frames ? formatNumber(s.frames) : '-'}</span>
                  <span role="cell" className="is-num scripts-list__when">{s.updatedAt ? formatTimeAgo(s.updatedAt) : ''}</span>
                </Link>
              ))}
            </div>
          )}

          {!loading && visibleShared.length > 0 && (
            <section className="scripts-shared" aria-labelledby="scripts-shared-title">
              <h2 id="scripts-shared-title">{t('scripts.home.shared')}</h2>
              <div className="scripts-shared__grid">
                {visibleShared.map((s) => <ProjectCard key={s.id} s={s} me={me} />)}
              </div>
            </section>
          )}
        </>
      )}

      <MoveSheet item={moving} onPick={moveTo} onClose={() => setMoving(null)} />
    </div>
  );
}
