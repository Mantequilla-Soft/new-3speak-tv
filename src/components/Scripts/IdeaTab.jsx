import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconButton } from '../v2/ui';
import AutoText from './AutoText';
import CommentBadge from './CommentBadge';
import { LIMITS, cleanTag, newId, watchLinkOf } from '../../lib/scriptsModel';

const httpUrl = (s) => {
  try {
    const u = new URL(String(s).trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : '';
  } catch {
    return '';
  }
};

/**
 * The Idea tab: the hook, title ideas (the picked one is the upload's title),
 * notes, tags, references and a score. Saved as the project's `idea` field by
 * field (useScriptProject editMeta).
 */
export default function IdeaTab({ project, canEdit, canComment, editMeta, openByTarget, onComment }) {
  const { t } = useTranslation();
  const idea = project.idea || {};
  const titles = idea.titles || [];
  const tags = idea.tags || [];
  const links = idea.links || [];
  const set = (field, value) => editMeta({ idea: { [field]: value } });
  const [titleDraft, setTitleDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState('');
  const [link, setLink] = useState({ url: '', note: '' });
  const [linkError, setLinkError] = useState('');

  const addTitle = (e) => {
    e.preventDefault();
    const text = titleDraft.trim().slice(0, LIMITS.titleText);
    if (!text || titles.length >= LIMITS.titles) return;
    set('titles', [...titles, { id: newId(), text, picked: titles.length === 0 }]);
    setTitleDraft('');
  };
  const pick = (id) => set('titles', titles.map((x) => ({ ...x, picked: x.id === id ? !x.picked : false })));

  const addTags = (raw) => {
    const parts = String(raw).split(/[,\s]+/).filter(Boolean);
    const next = [...tags];
    let bad = false;
    for (const p of parts) {
      const tag = cleanTag(p);
      if (!tag) { bad = true; continue; }
      if (!next.includes(tag) && next.length < LIMITS.tags) next.push(tag);
    }
    setTagError(bad ? t('scripts.idea.tagInvalid') : '');
    if (next.length !== tags.length) set('tags', next);
  };
  const onTagKey = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (tagDraft.trim()) { addTags(tagDraft); setTagDraft(''); }
    } else if (e.key === 'Backspace' && !tagDraft && tags.length) {
      set('tags', tags.slice(0, -1));
    }
  };

  const addLink = (e) => {
    e.preventDefault();
    const url = httpUrl(link.url);
    if (!url || url.length > LIMITS.url) { setLinkError(t('scripts.idea.linkInvalid')); return; }
    if (links.length >= LIMITS.links) return;
    set('links', [...links, { id: newId(), url, note: link.note.trim().slice(0, LIMITS.linkNote) }]);
    setLink({ url: '', note: '' });
    setLinkError('');
  };

  return (
    <div className="scripts-idea">
      <div className="scripts-idea__main">
        <section className="scripts-sect">
          <div className="scripts-sect__head">
            <h3>{t('scripts.idea.hook')}</h3>
            <CommentBadge n={openByTarget['project:']} canComment={canComment} onClick={() => onComment({ kind: 'project', id: '' })} />
          </div>
          <p className="scripts-hint">{t('scripts.idea.hookHint')}</p>
          <AutoText value={idea.hook} minRows={2} maxLength={LIMITS.hook} readOnly={!canEdit}
            placeholder={t('scripts.idea.hookPlaceholder')} aria-label={t('scripts.idea.hook')}
            onChange={(e) => set('hook', e.target.value)} />
        </section>

        <section className="scripts-sect">
          <h3>{t('scripts.idea.titles')}</h3>
          <p className="scripts-hint">{t('scripts.idea.titlesHint')}</p>
          <ul className="scripts-titles">
            {titles.map((x) => (
              <li key={x.id} className={x.picked ? 'is-picked' : ''}>
                <button type="button" className="scripts-titles__pick" role="radio" aria-checked={!!x.picked} disabled={!canEdit}
                  aria-label={t('scripts.idea.pickTitle')} title={t('scripts.idea.pickTitle')} onClick={() => pick(x.id)}>
                  <Icon name={x.picked ? 'check_circle' : 'radio_button_unchecked'} size={20} fill={!!x.picked} />
                </button>
                <input value={x.text} maxLength={LIMITS.titleText} readOnly={!canEdit} aria-label={t('scripts.idea.titleIdea')}
                  onChange={(e) => set('titles', titles.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))} />
                <span className="scripts-titles__n num">{x.text.length}/{LIMITS.titleText}</span>
                {canEdit && <IconButton icon="delete" label={t('scripts.actions.delete')} size={32} variant="ghost"
                  onClick={() => set('titles', titles.filter((y) => y.id !== x.id))} />}
              </li>
            ))}
          </ul>
          {canEdit && titles.length < LIMITS.titles && (
            <form className="scripts-inline-add" onSubmit={addTitle}>
              <input value={titleDraft} maxLength={LIMITS.titleText} onChange={(e) => setTitleDraft(e.target.value)}
                placeholder={t('scripts.idea.addTitle')} aria-label={t('scripts.idea.addTitle')} />
              <Button type="submit" variant="secondary" size={36} icon="add" disabled={!titleDraft.trim()}>{t('scripts.actions.add')}</Button>
            </form>
          )}
        </section>

        <section className="scripts-sect">
          <h3>{t('scripts.idea.notes')}</h3>
          <AutoText value={idea.note} minRows={6} maxLength={LIMITS.note} readOnly={!canEdit}
            placeholder={t('scripts.idea.notesPlaceholder')} aria-label={t('scripts.idea.notes')}
            onChange={(e) => set('note', e.target.value)} />
        </section>
      </div>

      <aside className="scripts-idea__side">
        <section className="scripts-sect">
          <h3>{t('scripts.idea.score')}</h3>
          <div className="scripts-stars" role="radiogroup" aria-label={t('scripts.idea.score')}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={(idea.score || 0) === n} disabled={!canEdit}
                aria-label={t('scripts.idea.scoreN', { n })} className={(idea.score || 0) >= n ? 'is-on' : ''}
                onClick={() => editMeta({ idea: { score: (idea.score || 0) === n ? 0 : n } })}>
                <Icon name="star" size={24} fill={(idea.score || 0) >= n} />
              </button>
            ))}
          </div>
          <p className="scripts-hint">{t('scripts.idea.scoreHint')}</p>
        </section>

        <section className="scripts-sect">
          <h3>{t('scripts.idea.tags')}</h3>
          <div className="scripts-tagbox">
            {tags.map((tag) => (
              <span key={tag} className="scripts-tagbox__tag">
                #{tag}
                {canEdit && (
                  <button type="button" aria-label={t('scripts.idea.removeTag', { tag })} onClick={() => set('tags', tags.filter((x) => x !== tag))}>
                    <Icon name="close" size={14} />
                  </button>
                )}
              </span>
            ))}
            {canEdit && tags.length < LIMITS.tags && (
              <input value={tagDraft} onChange={(e) => setTagDraft(e.target.value)} onKeyDown={onTagKey}
                onBlur={() => { if (tagDraft.trim()) { addTags(tagDraft); setTagDraft(''); } }}
                placeholder={tags.length ? '' : t('scripts.idea.tagsPlaceholder')} aria-label={t('scripts.idea.addTag')} />
            )}
          </div>
          {tagError ? <p className="scripts-error">{tagError}</p> : <p className="scripts-hint">{t('scripts.idea.tagsHint')}</p>}
        </section>

        <section className="scripts-sect">
          <h3>{t('scripts.idea.links')}</h3>
          <p className="scripts-hint">{t('scripts.idea.linksHint')}</p>
          <ul className="scripts-links">
            {links.map((l) => {
              const watch = watchLinkOf(l.url);
              return (
                <li key={l.id}>
                  <Icon name={watch ? 'smart_display' : 'link'} size={18} className={watch ? 'is-accent' : ''} />
                  <span className="scripts-links__body">
                    {watch
                      ? <Link to={`/watch?v=${watch.author}/${watch.permlink}`} className="scripts-links__url">{t('scripts.idea.videoBy', { author: watch.author })}</Link>
                      : <a href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="scripts-links__url">{l.url.replace(/^https?:\/\//, '')}</a>}
                    <input value={l.note} maxLength={LIMITS.linkNote} readOnly={!canEdit} placeholder={t('scripts.idea.linkNote')}
                      aria-label={t('scripts.idea.linkNote')}
                      onChange={(e) => set('links', links.map((x) => (x.id === l.id ? { ...x, note: e.target.value } : x)))} />
                  </span>
                  {canEdit && <IconButton icon="delete" label={t('scripts.actions.delete')} size={32} variant="ghost"
                    onClick={() => set('links', links.filter((x) => x.id !== l.id))} />}
                </li>
              );
            })}
          </ul>
          {canEdit && links.length < LIMITS.links && (
            <form className="scripts-link-add" onSubmit={addLink}>
              <input value={link.url} inputMode="url" onChange={(e) => setLink({ ...link, url: e.target.value })}
                placeholder={t('scripts.idea.linkUrl')} aria-label={t('scripts.idea.linkUrl')} />
              <input value={link.note} maxLength={LIMITS.linkNote} onChange={(e) => setLink({ ...link, note: e.target.value })}
                placeholder={t('scripts.idea.linkNote')} aria-label={t('scripts.idea.linkNote')} />
              <Button type="submit" variant="secondary" size={36} icon="add" disabled={!link.url.trim()}>{t('scripts.actions.add')}</Button>
              {linkError && <p className="scripts-error">{linkError}</p>}
            </form>
          )}
        </section>
      </aside>
    </div>
  );
}
