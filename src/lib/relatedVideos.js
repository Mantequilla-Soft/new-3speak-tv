// "More like this" from the video index (owner 2026-12-07: the old query, the
// whole title inside the first topic, found next to nothing; "Why I left the
// online autistic community" matched every "Why I …" title).
//
// The index has no "similar" call, so the related videos come from a few
// searches built out of what the analysis says the video is about:
//   1. the key words: the title, the AI summaries, the key phrases (analysis
//      `topics`) and takeaways, counted with weights, grouped by their first
//      five letters (autism / autistic) and cleared of small words and of the
//      words summaries always use ("the creator describes …");
//   2. one search with the top words together, and one per word in quotes:
//      quoted, a word matches exactly (the search is typo tolerant, so a bare
//      "autistic" also finds "artistic");
//   3. the results merged: a video found by several searches, by a word the
//      video is much about, by a rarer word, high in a list or sharing a topic
//      ranks higher.
import { searchIndex } from './videoIndex';

const STOP = new Set((
  // English
  'about above after again against also among another because been before being below between both could does doing down during each even ever '
  + 'every from further have having here hers herself himself into itself just like made make makes many more most much myself once only other '
  + 'ours over really same should some still such than that their them themselves then there these they this those through under until upon very '
  + 'were what when where which while whom whose will with would your yours yourself also around across within without while '
  // what summaries and titles always say
  + 'video videos vlog vlogs creator creators speaker host hosts talks talk talking shares share sharing describes describe describing explains '
  + 'explain explaining discusses discuss discussing recounts recount reflects reflect presents present presenting shows show showing personal '
  + 'people things thing time times ways part days year years first last including include includes using used well good great left right back '
  + 'going goes gives give takes take come comes said says tells tell looks look several various different watch viewers viewer channel episode '
  + 'today analysis analyst overview update updates review reviews discussion explanation introduction example examples story stories '
  + 'experience experiences thoughts opinion opinions moment moments '
  // Spanish, Portuguese, German, French, Italian (words of four letters and more)
  + 'para como este esta estos estas pero sobre todo todos todas desde cuando donde porque entre tambien hasta nuestra nuestro muy mucho mucha '
  + 'otra otro otros ella ellos hacer hace tiene tienen será puede pode isso essa esse está estão mais muito também quando onde porque '
  + 'nicht eine einen einem einer sind auch oder wird wenn noch mehr schon aber über durch dass diese dieser dieses haben habe heute '
  + 'pour avec dans mais nous vous sont cette comme plus tout tous leur leurs être faire aussi '
  + 'della delle degli sono anche come questo questa molto'
).split(' '));

const MIN_WEIGHT = 3;
const MAX_GROUPS = 3;
const FORMS_PER_GROUP = 2;
const PER_QUERY = 12;

const text = (x) => (typeof x === 'string' ? x
  : x && typeof x === 'object' ? Object.values(x).filter((v) => typeof v === 'string').join(' ') : '');

const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .match(/\p{L}[\p{L}'’-]{3,}/gu) || [];

/**
 * The searches for one video: [{ q, weight }], the combined one first, or []
 * when the analysis says too little.
 */
export function relatedQueries(analysis, title = '') {
  if (!analysis) return [];
  const groups = new Map(); // first five letters -> { n, forms: Map(word -> n) }
  const add = (s, w) => {
    for (const raw of words(s)) {
      const word = raw.replace(/['’]s$/, '').replace(/^-+|-+$/g, '');
      if (word.length < 4 || STOP.has(word)) continue;
      const stem = word.slice(0, 5);
      const g = groups.get(stem) || { n: 0, forms: new Map() };
      g.n += w;
      g.forms.set(word, (g.forms.get(word) || 0) + w);
      groups.set(stem, g);
    }
  };
  add(title, 3);
  add(text(analysis.suggested_title), 3);
  for (const p of analysis.topics || []) add(text(p), 3);
  add(analysis.summary_short_en, 2);
  add(analysis.summary_en, 1);
  for (const t of analysis.takeaways || []) add(text(t), 1);

  const top = [...groups.values()].filter((g) => g.n >= MIN_WEIGHT).sort((a, b) => b.n - a.n).slice(0, MAX_GROUPS);
  if (!top.length) return [];
  const terms = top.flatMap((g) => [...g.forms].sort((a, b) => b[1] - a[1]).slice(0, FORMS_PER_GROUP).map(([form]) => ({ form, n: g.n })));
  return [
    { q: terms.map((t) => t.form).join(' '), weight: top[0].n },
    ...terms.map((t) => ({ q: `"${t.form}"`, weight: t.n })),
  ];
}

/**
 * The hits of every search as one ranked list, the video itself left out.
 * `results`: [{ weight, total, hits }] in the order of relatedQueries.
 */
export function mergeRelated(results, { author, permlink, topics = [] } = {}) {
  const own = new Set(topics);
  const scored = new Map();
  for (const { weight, total, hits } of results) {
    // A word only this video has says nothing; a rarer word links more (but a
    // handful of matches is not worth more than a dozen).
    if (!(total > 1)) continue;
    const w = weight / Math.log2(2 + Math.max(total, 8));
    (hits || []).forEach((h, rank) => {
      if (!h?.author || !h.permlink) return;
      if (h.author === author && (h.permlink === permlink || h.hive_permlink === permlink)) return;
      const key = `${h.author}/${h.permlink}`;
      const shared = (h.topics || []).some((x) => own.has(x)) ? 1.5 : 1;
      const cur = scored.get(key) || { hit: h, score: 0 };
      cur.score += (w * shared) / (1 + rank * 0.15);
      scored.set(key, cur);
    });
  }
  return [...scored.values()].sort((a, b) => b.score - a.score).map((x) => x.hit);
}

/**
 * Related hits for a video, best first. Falls back to the title in its first
 * topic when the analysis gives no words to search for.
 */
export async function fetchRelated({ author, permlink, title, analysis, topic, safety = {} }, { signal } = {}) {
  const queries = relatedQueries(analysis, title);
  if (!queries.length) {
    const q = String(title || '').trim().slice(0, 200);
    if (!q) return [];
    const { hits } = await searchIndex({ q, topic, ...safety }, { limit: PER_QUERY, signal });
    return mergeRelated([{ weight: 1, total: hits.length + 1, hits }], { author, permlink });
  }
  const results = await Promise.all(queries.map((x) => searchIndex({ q: x.q, ...safety }, { limit: PER_QUERY, signal })
    .then((d) => ({ weight: x.weight, total: Number(d.total) || d.hits.length, hits: d.hits }))
    .catch((err) => { if (err?.name === 'AbortError') throw err; return { weight: 0, total: 0, hits: [] }; })));
  return mergeRelated(results, { author, permlink, topics: analysis?.classification?.topics || [] });
}
