import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import './PageAnnouncer.scss';

/** The first stop of the Tab key on every page: past the top bar, to the page itself. */
export function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#content"
      className="skip-link"
      onClick={(e) => { e.preventDefault(); document.getElementById('content')?.focus(); }}
    >
      {t('simple.skip')}
    </a>
  );
}

/**
 * Tells a screen reader that another page is open. Links here change the page
 * without a reload, which a screen reader does not notice on its own: the new
 * page's title is read out once it is known. The first page is not (the browser
 * reads that one).
 */
export default function PageAnnouncer() {
  const { pathname } = useLocation();
  const first = useRef(true);
  const [title, setTitle] = useState('');
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const timer = setTimeout(() => setTitle(document.title), 700);
    return () => clearTimeout(timer);
  }, [pathname]);
  return <div className="v2-sr" role="status" aria-live="polite">{title}</div>;
}
