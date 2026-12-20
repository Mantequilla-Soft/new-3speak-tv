import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from '../v2/ui';
import DialogShell from '../modal/DialogShell';
import { searchImages } from '../../lib/imageSearch';
import { LIMITS } from '../../lib/scriptsModel';

const EMPTY = { items: [], next: null, status: 'idle', error: '', query: '' };

/**
 * Find free pictures for the mood board on Wikimedia Commons. A result goes
 * on the board with one click (its credit and licence go with it); the ones on the board show a tick.
 * A bottom sheet on a phone, like every Scripts sheet.
 */
export default function MoodSearchSheet({ added, full, onAdd, onClose }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(EMPTY);
  const abort = useRef(null);
  const input = useRef(null);

  useEffect(() => { input.current?.focus(); return () => abort.current?.abort(); }, []);

  const run = async (query, cursor = null) => {
    const words = query.trim();
    if (!words) { setRes(EMPTY); return; }
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setRes((r) => (cursor ? { ...r, status: 'more' } : { ...EMPTY, status: 'loading', query: words }));
    try {
      const page = await searchImages(words, cursor, { signal: ctl.signal });
      if (ctl.signal.aborted) return;
      setRes((r) => {
        const seen = new Set(cursor ? r.items.map((x) => x.key) : []);
        const items = [...(cursor ? r.items : []), ...page.items.filter((x) => !seen.has(x.key))];
        return { items, next: page.next, status: 'done', error: '', query: words };
      });
    } catch (e) {
      if (e?.name === 'AbortError' || ctl.signal.aborted) return;
      setRes((r) => ({ ...r, status: cursor ? 'done' : 'error', error: e?.code === 'busy' ? 'busy' : 'failed', moreError: !!cursor }));
    }
  };

  const submit = (e) => { e.preventDefault(); run(q); };
  const loading = res.status === 'loading';

  return (
    <DialogShell open onClose={onClose} title={t('scripts.mood.searchTitle')} sub={t('scripts.mood.searchSub')} width={880}
      className="scripts-mood-search" bodyClassName="scripts-mood-search__body">
      <form className="scripts-mood-search__form" onSubmit={submit} role="search">
        <label className="scripts-search">
          <Icon name="search" size={18} />
          <input ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={120}
            placeholder={t('scripts.mood.searchPlaceholder')} aria-label={t('scripts.mood.searchTitle')} enterKeyHint="search" />
        </label>
        <Button variant="primary" size={40} type="submit" disabled={!q.trim() || loading}>{t('scripts.mood.search')}</Button>
      </form>

      {res.status === 'idle' && <p className="scripts-mood-search__msg">{t('scripts.mood.start')}</p>}
      {res.status === 'error' && (
        <p className="scripts-mood-search__msg is-error" role="alert">
          {t(res.error === 'busy' ? 'scripts.mood.busy' : 'scripts.mood.failed')}
          <Button variant="secondary" size={32} onClick={() => run(res.query || q)}>{t('common.actions.retry')}</Button>
        </p>
      )}
      {res.status === 'done' && res.items.length === 0 && <p className="scripts-mood-search__msg">{t('scripts.mood.none')}</p>}
      {full && <p className="scripts-mood-search__msg is-error">{t('scripts.mood.full', { n: LIMITS.moods })}</p>}

      {(loading || res.items.length > 0) && (
        <ul className="scripts-mood-search__grid" aria-busy={loading || undefined}>
          {loading
            ? Array.from({ length: 12 }, (_, i) => <li key={i} className="scripts-mood-search__skel" aria-hidden="true" />)
            : res.items.map((r) => {
              const on = added?.has(r.page);
              const credit = [r.credit || r.title, r.license].filter(Boolean).join(' · ');
              return (
                <li key={r.key}>
                  <button type="button" className={`scripts-mood-search__hit${on ? ' is-on' : ''}`} disabled={!on && full}
                    aria-pressed={on} onClick={() => { if (!on) onAdd(r); }}
                    aria-label={`${on ? t('scripts.mood.added') : t('scripts.mood.add')}: ${r.title}`} title={`${r.title}\n${credit}`}>
                    <img src={r.thumb} alt="" loading="lazy" draggable={false} />
                    <span className="scripts-mood-search__mark" aria-hidden="true"><Icon name={on ? 'check' : 'add'} size={18} /></span>
                    <span className="scripts-mood-search__credit">{credit}</span>
                  </button>
                </li>
              );
            })}
        </ul>
      )}
      {res.status !== 'loading' && res.next !== null && res.items.length > 0 && (
        <div className="scripts-mood-search__more">
          {res.moreError && <span className="scripts-error">{t(res.error === 'busy' ? 'scripts.mood.busy' : 'scripts.mood.failed')}</span>}
          <Button variant="secondary" size={36} loading={res.status === 'more'} onClick={() => run(res.query, res.next)}>{t('scripts.mood.more')}</Button>
        </div>
      )}
      <p className="scripts-mood-search__from"><Icon name="copyright" size={16} />{t('scripts.mood.from')}</p>
    </DialogShell>
  );
}
