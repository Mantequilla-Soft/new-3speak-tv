import { useEffect, useState } from 'react';
import { isCreatorHidden } from '../utils/hiddenCreators';
import { fetchPlaySource } from '../lib/videoData';

export const RECHECK_MS = 60 * 1000;

/**
 * Was this creator hidden, or this video banned, by 3Speak? Asked when the page
 * opens and again every minute, so a page that is already open (and playing) is
 * blocked too, not only the next visit.
 *
 * The first ban answer comes from the page's own play-source query; this hook only
 * asks for it again later. `checkVideo: false` for a post with no published video
 * (a live stream, a scheduled one): only its creator is checked.
 *
 * Fails open, and a recheck that gets no answer keeps the last one: a lost request
 * must neither block a video nor bring a blocked one back.
 */
export default function useModerationBlock({ author, permlink, checkVideo = true }) {
  const key = `${author}/${permlink}`;
  const [state, setState] = useState({ key: null, hidden: false, banned: false });

  useEffect(() => {
    if (!author || author === 'unknown') return undefined;
    let alive = true;
    const put = (patch) => {
      if (!alive) return;
      setState((s) => ({ ...(s.key === key ? s : { key, hidden: false, banned: false }), ...patch }));
    };
    const checkCreator = () => isCreatorHidden(author).then((hidden) => put({ hidden }), () => {});
    checkCreator();
    const timer = setInterval(() => {
      checkCreator();
      if (!checkVideo || !permlink) return;
      fetchPlaySource(author, permlink).then((src) => { if (src) put({ banned: src.banned === true }); }, () => {});
    }, RECHECK_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [key, author, permlink, checkVideo]);

  const mine = state.key === key;
  return { authorHidden: mine && state.hidden, bannedSince: mine && state.banned };
}
